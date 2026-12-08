import 'server-only';
import { z } from 'zod';
import { AcademicCore, sectionContext, itemContext } from './academic/core';
import { StudentError } from '../student/errors';
import { adminHandle } from './handles';
import { validatePublishedItem } from './academic/publication';

const cleanText = (max: number) => z.string().trim().min(1).max(max);
const questionSchema = z
  .object({
    ref: z
      .string()
      .regex(/^[a-zA-Z0-9_-]{1,100}$/)
      .nullable(),
    prompt: cleanText(12000),
    points: z.number().int().min(1).max(1000),
    options: z
      .array(
        z.object({ label: cleanText(2000), correct: z.boolean() }).strict(),
      )
      .min(2)
      .max(30),
  })
  .strict()
  .superRefine((question, ctx) => {
    if (question.options.filter((option) => option.correct).length !== 1)
      ctx.addIssue({
        code: 'custom',
        message: 'Each question needs exactly one correct answer.',
      });
  });
const saveSchema = z
  .object({
    action: z.enum(['SAVE_DRAFT', 'PUBLISH']),
    title: cleanText(160),
    instructions: cleanText(12000),
    passingPercent: z.number().min(0).max(100).nullable(),
    attemptLimit: z.number().int().min(1).max(100).nullable(),
    reviewAnswers: z.boolean(),
    questions: z.array(questionSchema).min(1).max(50),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      new Set(value.questions.map((question) => question.ref).filter(Boolean))
        .size !== value.questions.filter((question) => question.ref).length
    )
      ctx.addIssue({
        code: 'custom',
        message: 'A question may appear only once.',
      });
    const size =
      value.instructions.length +
      value.title.length +
      value.questions.reduce(
        (sum, question) =>
          sum +
          question.prompt.length +
          question.options.reduce(
            (total, option) => total + option.label.length,
            0,
          ),
        0,
      );
    if (size > 48_000)
      ctx.addIssue({
        code: 'custom',
        message: 'Quiz content exceeds the safe request size.',
      });
  });
export const quizBuilderSaveInput = saveSchema;
const privateBankTitle = (itemId: string) =>
  `__mentoralm_session_quiz_v1__${itemId}`;

export class QuizBuilder extends AcademicCore {
  async view(courseId: string, sectionId: string, itemId?: string) {
    await this.authorize();
    const section = await sectionContext(this.db, courseId, sectionId);
    const item = itemId
      ? await itemContext(this.db, courseId, sectionId, itemId)
      : null;
    if (item && item.type !== 'QUIZ') throw new StudentError('NOT_FOUND');
    const existing =
      item ||
      (await this.db.learningItem.findFirst({
        where: { sectionId, type: 'QUIZ' },
        orderBy: { position: 'asc' },
      }));
    if (!existing)
      return {
        courseTitle: (
          await this.db.course.findUniqueOrThrow({
            where: { id: courseId },
            select: { title: true },
          })
        ).title,
        sessionTitle: section.title,
        quiz: null,
      };
    const [activity, attempts] = await Promise.all([
      this.db.academicActivity.findUnique({
        where: { itemId: existing.id },
        include: {
          questions: {
            orderBy: { position: 'asc' },
            include: {
              question: {
                include: {
                  options: { orderBy: { position: 'asc' } },
                  bank: { select: { title: true } },
                },
              },
            },
          },
        },
      }),
      this.db.academicAttempt.count({ where: { activityId: existing.id } }),
    ]);
    return {
      courseTitle: (
        await this.db.course.findUniqueOrThrow({
          where: { id: courseId },
          select: { title: true },
        })
      ).title,
      sessionTitle: section.title,
      quiz: {
        ref: adminHandle('item', existing.id),
        title: existing.title,
        published: existing.published,
        required: existing.required,
        attempts,
        activity: activity
          ? {
              instructions: activity.instructions,
              passingPercent: activity.passingPercent,
              attemptLimit: activity.attemptLimit,
              reviewAnswers: activity.reviewAnswers,
              questions: activity.questions.map(({ question, points }) => ({
                ref: adminHandle('question', question.id),
                managed: question.bank.title === privateBankTitle(existing.id),
                prompt: question.prompt,
                points,
                options: question.options.map(({ label, correct }) => ({
                  label,
                  correct,
                })),
              })),
            }
          : null,
      },
    };
  }

  async save(
    courseId: string,
    sectionId: string,
    itemId: string | null,
    input: unknown,
  ) {
    const parsed = saveSchema.safeParse(input);
    if (!parsed.success) throw new StudentError('INVALID_INPUT');
    const data = parsed.data;
    return this.write('AcademicActivitySaved', async (tx) => {
      await sectionContext(tx, courseId, sectionId);
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`session-quiz:${sectionId}`},0))::text`;
      let item = itemId
        ? await itemContext(tx, courseId, sectionId, itemId)
        : null;
      if (item && item.type !== 'QUIZ') throw new StudentError('NOT_FOUND');
      if (!item) {
        const existing = await tx.learningItem.findFirst({
          where: { sectionId, type: 'QUIZ' },
          select: { id: true },
        });
        if (existing) throw new StudentError('CONFLICT');
        const count = await tx.learningItem.count({ where: { sectionId } });
        if (count >= 100) throw new StudentError('CONFLICT');
        const max = await tx.learningItem.aggregate({
          where: { sectionId },
          _max: { position: true },
        });
        item = await tx.learningItem.create({
          data: {
            sectionId,
            title: data.title,
            type: 'QUIZ',
            required: true,
            published: false,
            position: (max._max.position || 0) + 1,
          },
        });
      } else {
        if (item.published) throw new StudentError('CONFLICT');
        item = await tx.learningItem.update({
          where: { id: item.id },
          data: { title: data.title },
        });
      }
      const activity = await tx.academicActivity.findUnique({
        where: { itemId: item.id },
        include: {
          questions: { include: { question: { include: { bank: true } } } },
        },
      });
      const marker = privateBankTitle(item.id);
      const linkedQuestions = activity?.questions || [];
      const bankIds = [
        ...new Set(linkedQuestions.map((link) => link.question.bankId)),
      ];
      let bankId =
        bankIds.length === 1 &&
        linkedQuestions.every((link) => link.question.bank.title === marker)
          ? bankIds[0]
          : null;
      if (!bankId)
        bankId = (await tx.questionBank.create({ data: { title: marker } })).id;
      const previousOwnIds = linkedQuestions
        .filter((link) => link.question.bankId === bankId)
        .map((link) => link.questionId);
      const resolved: {
        questionId: string;
        points: number;
        position: number;
      }[] = [];
      for (const [position, question] of data.questions.entries()) {
        const existingId = question.ref;
        const prior =
          existingId && previousOwnIds.includes(existingId)
            ? await tx.question.findFirst({
                where: { id: existingId, bankId },
                select: { id: true },
              })
            : null;
        const row = prior
          ? await tx.question.update({
              where: { id: prior.id },
              data: {
                prompt: question.prompt,
                type: 'SINGLE_CHOICE',
                explanation: null,
                published: data.action === 'PUBLISH',
                position: position + 1,
              },
            })
          : await tx.question.create({
              data: {
                bankId,
                prompt: question.prompt,
                type: 'SINGLE_CHOICE',
                explanation: null,
                published: data.action === 'PUBLISH',
                position: position + 1,
              },
            });
        await tx.questionOption.deleteMany({ where: { questionId: row.id } });
        await tx.questionOption.createMany({
          data: question.options.map((option, index) => ({
            questionId: row.id,
            label: option.label,
            correct: option.correct,
            position: index + 1,
          })),
        });
        resolved.push({
          questionId: row.id,
          points: question.points,
          position: position + 1,
        });
      }
      await tx.academicActivity.upsert({
        where: { itemId: item.id },
        create: {
          itemId: item.id,
          itemType: 'QUIZ',
          instructions: data.instructions,
          passingPercent: data.passingPercent,
          attemptLimit: data.attemptLimit,
          reviewAnswers: data.reviewAnswers,
          published: data.action === 'PUBLISH',
        },
        update: {
          instructions: data.instructions,
          passingPercent: data.passingPercent,
          attemptLimit: data.attemptLimit,
          reviewAnswers: data.reviewAnswers,
          published: data.action === 'PUBLISH',
        },
      });
      await tx.activityQuestion.deleteMany({ where: { activityId: item.id } });
      await tx.activityQuestion.createMany({
        data: resolved.map(({ questionId, points, position }) => ({
          activityId: item!.id,
          questionId,
          points,
          position,
        })),
      });
      if (data.action === 'PUBLISH') {
        await tx.learningItem.update({
          where: { id: item.id },
          data: { published: true },
        });
        await validatePublishedItem(tx, item.id);
      }
      // Only remove unused questions from this builder's private bank. AcademicResponse stores immutable attempt snapshots.
      const removed = previousOwnIds.filter(
        (id) => !resolved.some((entry) => entry.questionId === id),
      );
      if (removed.length) {
        await tx.question.deleteMany({
          where: { id: { in: removed }, bankId, activities: { none: {} } },
        });
      }
      return {
        value: item.id,
        targetId: item.id,
        details: {
          courseId,
          sectionId,
          quiz: true,
          action: data.action,
          created: !activity,
          questions: resolved.length,
          attemptsPreserved: true,
        },
      };
    });
  }

  async unpublish(courseId: string, sectionId: string, itemId: string) {
    return this.write('AcademicActivitySaved', async (tx) => {
      const item = await itemContext(tx, courseId, sectionId, itemId);
      if (item.type !== 'QUIZ') throw new StudentError('NOT_FOUND');
      await tx.learningItem.update({
        where: { id: itemId },
        data: { published: false },
      });
      await tx.academicActivity.updateMany({
        where: { itemId },
        data: { published: false },
      });
      return {
        value: itemId,
        targetId: itemId,
        details: {
          courseId,
          sectionId,
          quiz: true,
          action: 'UNPUBLISH',
          attemptsPreserved: true,
        },
      };
    });
  }
}
