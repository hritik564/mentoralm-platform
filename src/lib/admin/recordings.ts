import 'server-only';
import { requireAdminPermission } from '../auth/admin-policy';
import type { PrismaClient, Prisma } from '../../generated/prisma/client';
import { StudentError } from '../student/errors';
import { academicTransaction } from '../lms/completion';
import { courseAccessWhere } from '../lms/learning';
import { entitledStudentWhere } from '../lms/entitlement';
import { recordingInput, parseInput } from './validation';
import { LocalPrivateRecordingStore } from './local-recording-store';
import { configuredS3RecordingStore } from './s3-recording-store';
import type { Readable } from 'node:stream';
import { maxPrivateVideoBytes } from '../storage/object-storage';
/** Adapter must use revision-idempotent creation, private immutable assets and deletion that fences late creation. */
export interface RecordingStore {
  readonly name: string;
  begin: (revision: string) => Promise<{ assetRef: string }>;
  upload?: (
    revision: string,
    assetRef: string,
    file: File,
  ) => Promise<{
    assetRef: string;
    fileName: string;
    mimeType: string;
    bytes: bigint;
    durationSeconds?: number;
  }>;
  uploadStream?: (
    revision: string,
    assetRef: string,
    stream: Readable,
    size: number,
    fileName: string,
    mimeType: string,
    signal?: AbortSignal,
  ) => Promise<{
    assetRef: string;
    fileName: string;
    mimeType: string;
    bytes: bigint;
    durationSeconds?: number;
  }>;
  inspect: (
    revision: string,
    assetRef: string | null,
  ) => Promise<{
    ready: boolean;
    failed?: boolean;
    assetRef: string;
    fileName?: string;
    mimeType?: string;
    bytes?: bigint;
    durationSeconds?: number;
  }>;
  remove: (revision: string, assetRef: string | null) => Promise<void>;
  deliver: (assetRef: string, request: Request) => Promise<Response>;
}
function privateAssetRef(value: string) {
  if (
    !value.trim() ||
    value.length > 2000 ||
    /^[a-z][a-z0-9+.-]*:/i.test(value) ||
    /[?#\s]/.test(value)
  )
    throw new StudentError('INVALID_INPUT');
  return value;
}
/** Hosted recording delivery requires explicit private object storage; local disk is development-only. */
export function configuredRecordingStore(): RecordingStore | null {
  const cloud = configuredS3RecordingStore();
  if (cloud) return cloud;
  if (
    process.env.NODE_ENV === 'production' ||
    process.env.MENTORALM_ENV === 'staging' ||
    !process.env.LMS_FILES_ROOT
  )
    return null;
  // Local disk is a zero-cost Development adapter, never a Production provider.
  return new LocalPrivateRecordingStore(process.env.LMS_FILES_ROOT);
}
export async function assertAdmin(
  db: Prisma.TransactionClient,
  userId: string,
) {
  await requireAdminPermission(db, userId, 'BATCHES_MANAGE');
}
export async function recordingContext(
  db: Prisma.TransactionClient,
  sessionId: string,
) {
  const session = await db.batchSession.findUnique({
    where: { id: sessionId },
    include: {
      batch: true,
      item: { include: { section: { include: { course: true } } } },
      curriculumSession: { include: { course: true } },
    },
  });
  if (!session) throw new StudentError('NOT_FOUND');
  const curriculumSession =
    session.curriculumSession || session.item?.section || null;
  const course = curriculumSession?.course || null;
  if (
    !course ||
    !curriculumSession ||
    (session.item &&
      (session.item.type !== 'LIVE_SESSION' || !session.item.published)) ||
    (session.courseId && session.courseId !== course.id) ||
    (session.batch.courseId && session.batch.courseId !== course.id) ||
    (session.batch.programId && session.batch.programId !== course.programId) ||
    !course.published ||
    !curriculumSession.published
  )
    throw new StudentError('CONFLICT');
  return { session, course };
}
export class AdminRecordings {
  constructor(
    private db: PrismaClient,
    private actorId: string,
    private store: RecordingStore | null = configuredRecordingStore(),
  ) {}
  async change(
    sessionId: string,
    input: unknown,
    file?: File,
    streamed?: {
      body: Readable;
      size: number;
      fileName: string;
      mimeType: string;
      signal?: AbortSignal;
    },
  ) {
    const command = parseInput(recordingInput, input);
    await assertAdmin(this.db, this.actorId);
    const old = await this.db.batchSessionRecording.findUnique({
      where: { sessionId },
    });
    if (command.action === 'UPLOAD') {
      if (!this.store) throw new StudentError('UNAVAILABLE');
      if (file && streamed) throw new StudentError('INVALID_INPUT');
      if (file && !this.store.upload) throw new StudentError('UNAVAILABLE');
      if (streamed && !this.store.uploadStream)
        throw new StudentError('UNAVAILABLE');
      if (!file && !streamed) throw new StudentError('INVALID_INPUT');
      if (
        file &&
        (file.size <= 0 ||
          file.size > 50 * 1024 * 1024 ||
          !['video/mp4', 'video/webm'].includes(file.type))
      )
        throw new StudentError('INVALID_INPUT');
      if (
        streamed &&
        (streamed.size <= 0 ||
          streamed.size > maxPrivateVideoBytes ||
          !Number.isSafeInteger(streamed.size) ||
          !['video/mp4', 'video/webm'].includes(streamed.mimeType) ||
          !streamed.fileName ||
          streamed.fileName.length > 120 ||
          /[\\/]/.test(streamed.fileName) ||
          [...streamed.fileName].some((c) => c.charCodeAt(0) < 32))
      )
        throw new StudentError('INVALID_INPUT');
      const record = await academicTransaction(this.db, async (tx) => {
        await assertAdmin(tx, this.actorId);
        await recordingContext(tx, sessionId);
        if (await tx.batchSessionRecording.findUnique({ where: { sessionId } }))
          throw new StudentError('CONFLICT');
        const record = await tx.batchSessionRecording.create({
          data: {
            sessionId,
            storageProvider: this.store!.name,
            title: command.title,
            description: command.description,
          },
        });
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'RecordingUploadRequested',
            targetId: sessionId,
            details: { revision: record.revision },
          },
        });
        return record;
      });
      // The durable row exists before external creation. Uncertain outcomes retain revision for reconciliation.
      const asset = await this.store.begin(record.revision);
      await academicTransaction(this.db, async (tx) => {
        await assertAdmin(tx, this.actorId);
        const bound = await tx.batchSessionRecording.updateMany({
          where: {
            sessionId,
            revision: record.revision,
            status: 'UPLOADING',
            cleanupRequestedAt: null,
          },
          data: { assetRef: privateAssetRef(asset.assetRef) },
        });
        if (bound.count !== 1) throw new StudentError('CONFLICT');
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'RecordingUploadBound',
            targetId: sessionId,
            details: { revision: record.revision },
          },
        });
      });
      if (
        (file && this.store.upload) ||
        (streamed && this.store.uploadStream)
      ) {
        let saved: Awaited<
          ReturnType<NonNullable<RecordingStore['upload']>>
        > | null = null;
        try {
          saved = streamed
            ? await this.store.uploadStream!(
                record.revision,
                asset.assetRef,
                streamed.body,
                streamed.size,
                streamed.fileName,
                streamed.mimeType,
                streamed.signal,
              )
            : await this.store.upload!(record.revision, asset.assetRef, file!);
          const inspected = await this.store.inspect(
            record.revision,
            saved.assetRef,
          );
          if (
            !inspected.ready ||
            inspected.failed ||
            inspected.assetRef !== saved.assetRef
          )
            throw new StudentError('UNAVAILABLE');
          await academicTransaction(this.db, async (tx) => {
            await assertAdmin(tx, this.actorId);
            const n = await tx.batchSessionRecording.updateMany({
              where: {
                sessionId,
                revision: record.revision,
                status: 'UPLOADING',
                cleanupRequestedAt: null,
              },
              data: {
                assetRef: privateAssetRef(saved!.assetRef),
                status: 'READY',
                readyAt: new Date(),
                fileName: saved!.fileName,
                mimeType: saved!.mimeType,
                bytes: saved!.bytes,
                durationSeconds: saved!.durationSeconds,
              },
            });
            if (n.count !== 1) throw new StudentError('CONFLICT');
            await tx.academicAudit.create({
              data: {
                actorId: this.actorId,
                action: 'RecordingStorageConfirmed',
                targetId: sessionId,
                details: { revision: record.revision, after: 'READY' },
              },
            });
          });
        } catch (error) {
          try {
            await this.store.remove(record.revision, saved?.assetRef || null);
          } catch {
            // The UPLOADING row remains reconcilable by its immutable revision.
          }
          await academicTransaction(this.db, async (tx) => {
            await assertAdmin(tx, this.actorId);
            const n = await tx.batchSessionRecording.updateMany({
              where: {
                sessionId,
                revision: record.revision,
                status: 'UPLOADING',
                cleanupRequestedAt: null,
              },
              data: { status: 'FAILED', assetRef: null, readyAt: null },
            });
            if (n.count === 1)
              await tx.academicAudit.create({
                data: {
                  actorId: this.actorId,
                  action: 'RecordingUploadFailed',
                  targetId: sessionId,
                  details: { revision: record.revision },
                },
              });
          });
          throw error;
        }
      }
      return;
    }
    if (!old || old.revision !== command.revision)
      throw new StudentError('CONFLICT');
    if (['DELETE', 'REPLACE', 'RETRY_CLEANUP'].includes(command.action)) {
      if (!this.store || this.store.name !== old.storageProvider)
        throw new StudentError('UNAVAILABLE');
      await academicTransaction(this.db, async (tx) => {
        await assertAdmin(tx, this.actorId);
        const n = await tx.batchSessionRecording.updateMany({
          where: { sessionId, revision: old.revision },
          data: {
            status: old.readyAt ? 'READY' : 'FAILED',
            publishedAt: null,
            cleanupRequestedAt: new Date(),
          },
        });
        if (n.count !== 1) throw new StudentError('CONFLICT');
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'RecordingCleanupRequested',
            targetId: sessionId,
            details: {
              revision: old.revision,
              before: old.status,
              after: 'UNPUBLISHED',
            },
          },
        });
      });
      await this.store.remove(old.revision, old.assetRef);
      await academicTransaction(this.db, async (tx) => {
        await assertAdmin(tx, this.actorId);
        const n = await tx.batchSessionRecording.deleteMany({
          where: {
            sessionId,
            revision: old.revision,
            cleanupRequestedAt: { not: null },
          },
        });
        if (n.count !== 1) throw new StudentError('CONFLICT');
        await tx.academicAudit.create({
          data: {
            actorId: this.actorId,
            action: 'RecordingCleanupConfirmed',
            targetId: sessionId,
            details: { revision: old.revision },
          },
        });
      });
      // REPLACE intentionally requires a new explicit upload after cleanup; no automatic second asset.
      return;
    }
    let ready = false;
    if (command.action === 'PUBLISH') {
      if (!this.store || this.store.name !== old.storageProvider)
        throw new StudentError('UNAVAILABLE');
      const inspected = await this.store.inspect(old.revision, old.assetRef);
      ready =
        inspected.ready &&
        !inspected.failed &&
        inspected.assetRef === old.assetRef;
    }
    await academicTransaction(this.db, async (tx) => {
      await assertAdmin(tx, this.actorId);
      const record = await tx.batchSessionRecording.findUnique({
        where: { sessionId },
      });
      if (
        !record ||
        record.revision !== command.revision ||
        record.cleanupRequestedAt
      )
        throw new StudentError('CONFLICT');
      if (command.action === 'PUBLISH') {
        await recordingContext(tx, sessionId);
        if (record.status !== 'READY' || !record.readyAt || !ready)
          throw new StudentError('CONFLICT');
      }
      if (command.action === 'UNPUBLISH' && record.status !== 'PUBLISHED')
        throw new StudentError('CONFLICT');
      const data =
        command.action === 'METADATA'
          ? { title: command.title, description: command.description }
          : command.action === 'PUBLISH'
            ? { status: 'PUBLISHED' as const, publishedAt: new Date() }
            : { status: 'READY' as const, publishedAt: null };
      await tx.batchSessionRecording.update({ where: { sessionId }, data });
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: `Recording${command.action}`,
          targetId: sessionId,
          details: {
            revision: record.revision,
            before: {
              status: record.status,
              title: record.title,
              descriptionChanged:
                command.description !== undefined &&
                command.description !== record.description,
            },
            after: {
              status:
                command.action === 'PUBLISH'
                  ? 'PUBLISHED'
                  : command.action === 'UNPUBLISH'
                    ? 'READY'
                    : record.status,
              title: command.title === undefined ? record.title : command.title,
            },
          },
        },
      });
    });
  }
  /** Trusted adapter callback boundary, never a client action. Caller must verify provider signature. */
  async reconcile(sessionId: string, revision: string) {
    await assertAdmin(this.db, this.actorId);
    if (!this.store) throw new StudentError('UNAVAILABLE');
    const r = await this.db.batchSessionRecording.findUnique({
      where: { sessionId },
    });
    if (
      !r ||
      r.revision !== revision ||
      r.cleanupRequestedAt ||
      r.storageProvider !== this.store.name ||
      !['UPLOADING', 'PROCESSING'].includes(r.status)
    )
      throw new StudentError('CONFLICT');
    const confirmed = await this.store.inspect(revision, r.assetRef);
    await academicTransaction(this.db, async (tx) => {
      await assertAdmin(tx, this.actorId);
      const n = await tx.batchSessionRecording.updateMany({
        where: {
          sessionId,
          revision,
          cleanupRequestedAt: null,
          status: { in: ['UPLOADING', 'PROCESSING'] },
        },
        data: {
          assetRef: privateAssetRef(confirmed.assetRef),
          status: confirmed.failed
            ? 'FAILED'
            : confirmed.ready
              ? 'READY'
              : 'PROCESSING',
          readyAt: confirmed.ready && !confirmed.failed ? new Date() : null,
          fileName: confirmed.fileName,
          mimeType: confirmed.mimeType,
          bytes: confirmed.bytes,
          durationSeconds: confirmed.durationSeconds,
        },
      });
      if (n.count !== 1) throw new StudentError('CONFLICT');
      await tx.academicAudit.create({
        data: {
          actorId: this.actorId,
          action: 'RecordingStorageConfirmed',
          targetId: sessionId,
          details: {
            revision,
            after: confirmed.failed
              ? 'FAILED'
              : confirmed.ready
                ? 'READY'
                : 'PROCESSING',
          },
        },
      });
    });
  }
}
export async function authorizedRecording(
  db: PrismaClient,
  userId: string,
  courseId: string,
  itemId: string,
  sessionId: string,
) {
  const { session, course } = await recordingContext(db, sessionId);
  if (
    course.id !== courseId ||
    (session.itemId !== itemId && session.sectionId !== itemId) ||
    !(await db.course.findFirst({
      where: { id: courseId, ...courseAccessWhere(userId) },
      select: { id: true },
    }))
  )
    throw new StudentError('NOT_FOUND');
  const now = new Date();
  const membership = await db.batchMembership.findFirst({
    where: {
      userId,
      batchId: session.batchId,
      OR: [
        {
          joinedAt: { lte: session.startsAt },
          OR: [{ leftAt: null }, { leftAt: { gt: session.startsAt } }],
        },
        {
          status: 'ACTIVE',
          joinedAt: { lte: now },
          OR: [{ leftAt: null }, { leftAt: { gt: now } }],
        },
      ],
    },
    select: { id: true },
  });
  if (!membership) throw new StudentError('NOT_FOUND');
  const r = await db.batchSessionRecording.findFirst({
    where: {
      sessionId,
      status: 'PUBLISHED',
      readyAt: { not: null },
      cleanupRequestedAt: null,
    },
  });
  if (!r?.assetRef) throw new StudentError('NOT_FOUND');
  return r;
}

/** Resolve private recordings for one session through playback's same access gates. */
export async function accessibleSessionRecordings(
  db: PrismaClient,
  userId: string,
  courseId: string,
  sectionId: string,
  liveSessionItemIds: string[],
) {
  const store = configuredRecordingStore();
  if (!store) return { rows: [], playbackAvailable: false };
  const candidates = await db.batchSession.findMany({
    where: {
      OR: [
        { sectionId },
        ...(liveSessionItemIds.length
          ? [{ itemId: { in: liveSessionItemIds } }]
          : []),
      ],
      recording: {
        is: {
          status: 'PUBLISHED',
          readyAt: { not: null },
          cleanupRequestedAt: null,
          assetRef: { not: null },
          storageProvider: store.name,
        },
      },
    },
    orderBy: { startsAt: 'desc' },
    select: {
      id: true,
      title: true,
      startsAt: true,
      sectionId: true,
      itemId: true,
      recording: { select: { title: true } },
    },
  });
  const accessible: {
    id: string;
    itemId: string;
    title: string;
    recordingTitle: string | null;
    startsAt: string;
  }[] = [];
  for (const candidate of candidates) {
    const itemId = candidate.itemId || candidate.sectionId;
    if (!itemId || !candidate.recording) continue;
    try {
      await authorizedRecording(db, userId, courseId, itemId, candidate.id);
      accessible.push({
        id: candidate.id,
        itemId,
        title: candidate.title,
        recordingTitle: candidate.recording.title,
        startsAt: candidate.startsAt.toISOString(),
      });
    } catch (error) {
      if (error instanceof StudentError && error.code === 'NOT_FOUND') continue;
      throw error;
    }
  }
  return { rows: accessible, playbackAvailable: true };
}

export async function accessiblePublishedRecordings(
  db: PrismaClient,
  userId: string,
  offset = 0,
) {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 50000)
    throw new StudentError('INVALID_INPUT');
  if (
    !(await db.user.findFirst({
      where: entitledStudentWhere(userId),
      select: { id: true },
    }))
  )
    throw new StudentError('FORBIDDEN');
  const store = configuredRecordingStore();
  if (!store) return { rows: [], nextOffset: null, playbackAvailable: false };
  const allMemberships = await db.batchMembership.findMany({
    where: { userId },
    select: { batchId: true },
    take: 5001,
  });
  if (allMemberships.length > 5000) throw new StudentError('UNAVAILABLE');
  const memberBatchIds = [...new Set(allMemberships.map((row) => row.batchId))];
  if (!memberBatchIds.length)
    return { rows: [], nextOffset: null, playbackAvailable: true };
  const where = {
    status: 'PUBLISHED' as const,
    readyAt: { not: null },
    cleanupRequestedAt: null,
    storageProvider: store.name,
    session: {
      is: {
        OR: [
          {
            curriculumSession: {
              is: {
                published: true,
                course: courseAccessWhere(userId),
              },
            },
          },
          {
            item: {
              is: {
                type: 'LIVE_SESSION' as const,
                published: true,
                section: {
                  is: {
                    published: true,
                    course: courseAccessWhere(userId),
                  },
                },
              },
            },
          },
        ],
        batchId: { in: memberBatchIds },
      },
    },
  };
  const rows: {
    sessionId: string;
    courseId: string;
    itemId: string;
    title: string;
    courseTitle: string;
    batch: string;
    batchCode: string;
    startsAt: string;
    recordingTitle: string | null;
  }[] = [];
  let cursor = offset,
    hasMore = false,
    scanned = 0;
  while (rows.length < 20 && scanned < 500) {
    const candidates = await db.batchSessionRecording.findMany({
      where,
      orderBy: { session: { startsAt: 'desc' } },
      skip: cursor,
      take: 100,
      include: {
        session: {
          select: {
            id: true,
            itemId: true,
            sectionId: true,
            startsAt: true,
            title: true,
            courseId: true,
            batchId: true,
            batch: {
              select: {
                name: true,
                code: true,
                courseId: true,
                programId: true,
              },
            },
            item: {
              select: {
                title: true,
                section: {
                  select: {
                    courseId: true,
                    course: {
                      select: { id: true, title: true, programId: true },
                    },
                  },
                },
              },
            },
            curriculumSession: {
              select: {
                id: true,
                title: true,
                course: {
                  select: { id: true, title: true, programId: true },
                },
              },
            },
          },
        },
      },
    });
    if (!candidates.length) break;
    const now = new Date(),
      membershipConditions = candidates.map(({ session }) => ({
        batchId: session.batchId,
        OR: [
          {
            joinedAt: { lte: session.startsAt },
            OR: [{ leftAt: null }, { leftAt: { gt: session.startsAt } }],
          },
          {
            status: 'ACTIVE' as const,
            joinedAt: { lte: now },
            OR: [{ leftAt: null }, { leftAt: { gt: now } }],
          },
        ],
      })),
      memberships = await db.batchMembership.findMany({
        where: { userId, OR: membershipConditions },
        select: { batchId: true },
      }),
      membershipBatchIds = new Set(
        memberships.map((membership) => membership.batchId),
      );
    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index],
        session = candidate.session,
        canonicalCourse =
          session.curriculumSession?.course || session.item?.section.course,
        courseId = canonicalCourse?.id || '',
        itemId = session.itemId || session.sectionId || '';
      cursor++;
      scanned++;
      if (
        !membershipBatchIds.has(session.batchId) ||
        !canonicalCourse ||
        (!session.item && !session.curriculumSession) ||
        !courseId ||
        !itemId ||
        (session.courseId && session.courseId !== courseId) ||
        (session.batch.courseId && session.batch.courseId !== courseId) ||
        (session.batch.programId &&
          session.batch.programId !== canonicalCourse.programId)
      )
        continue;
      try {
        await authorizedRecording(db, userId, courseId, itemId, session.id);
      } catch {
        continue;
      }
      rows.push({
        sessionId: session.id,
        courseId,
        itemId,
        title: session.title,
        courseTitle: canonicalCourse.title,
        batch: session.batch.name,
        batchCode: session.batch.code,
        startsAt: session.startsAt.toISOString(),
        recordingTitle: candidate.title,
      });
      if (rows.length === 20) {
        hasMore = index + 1 < candidates.length || candidates.length === 100;
        break;
      }
    }
    if (rows.length === 20 || candidates.length < 100) break;
  }
  if (scanned >= 500) hasMore = true;
  const historyLimitReached = hasMore && cursor > 50000;
  return {
    rows,
    nextOffset: hasMore && !historyLimitReached ? cursor : null,
    historyLimitReached,
    playbackAvailable: true,
  };
}
