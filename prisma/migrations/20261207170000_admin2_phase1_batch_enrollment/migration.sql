-- Admin 2.0 Phase 1: capacity-aware, identity-verified Batch enrollment.
-- These additive structures do not create users, enrollments, or memberships.
ALTER TABLE "Batch"
  ADD COLUMN "seatLimit" INTEGER,
  ADD CONSTRAINT "Batch_seatLimit_positive"
  CHECK ("seatLimit" IS NULL OR "seatLimit" > 0);

CREATE TYPE "BatchRegistrationMode" AS ENUM ('ENROLLMENT_CODE', 'ROSTER_MATCH');
CREATE TYPE "BatchRosterStatus" AS ENUM ('PENDING_CLAIM', 'ENROLLED', 'REVOKED');

CREATE TABLE "BatchRegistrationLink" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "mode" "BatchRegistrationMode" NOT NULL,
  "tokenDigest" TEXT NOT NULL,
  "codeDigest" TEXT,
  "createdById" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ(6) NOT NULL,
  "revokedAt" TIMESTAMPTZ(6),
  "usedCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "BatchRegistrationLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BatchRegistrationLink_tokenDigest_format"
    CHECK ("tokenDigest" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "BatchRegistrationLink_codeDigest_format"
    CHECK ("codeDigest" IS NULL OR "codeDigest" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "BatchRegistrationLink_usedCount_nonnegative"
    CHECK ("usedCount" >= 0),
  CONSTRAINT "BatchRegistrationLink_code_mode"
    CHECK (("mode" = 'ENROLLMENT_CODE' AND "codeDigest" IS NOT NULL) OR
           ("mode" = 'ROSTER_MATCH' AND "codeDigest" IS NULL)),
  CONSTRAINT "BatchRegistrationLink_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "BatchRegistrationLink_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BatchRegistrationLink_batchId_key" ON "BatchRegistrationLink"("batchId");
CREATE UNIQUE INDEX "BatchRegistrationLink_tokenDigest_key" ON "BatchRegistrationLink"("tokenDigest");
CREATE INDEX "BatchRegistrationLink_expiresAt_revokedAt_idx" ON "BatchRegistrationLink"("expiresAt", "revokedAt");

CREATE TABLE "BatchRosterEntry" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "emailDigest" TEXT NOT NULL,
  "status" "BatchRosterStatus" NOT NULL DEFAULT 'PENDING_CLAIM',
  "userId" TEXT,
  "importedById" TEXT NOT NULL,
  "claimedAt" TIMESTAMPTZ(6),
  "enrolledAt" TIMESTAMPTZ(6),
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "BatchRosterEntry_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BatchRosterEntry_emailDigest_format"
    CHECK ("emailDigest" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "BatchRosterEntry_state_timestamps"
    CHECK (("status" = 'PENDING_CLAIM' AND "claimedAt" IS NULL AND "enrolledAt" IS NULL) OR
           ("status" = 'ENROLLED' AND "claimedAt" IS NOT NULL AND "enrolledAt" IS NOT NULL) OR
           ("status" = 'REVOKED')),
  CONSTRAINT "BatchRosterEntry_batchId_fkey"
    FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "BatchRosterEntry_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "BatchRosterEntry_importedById_fkey"
    FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BatchRosterEntry_batchId_emailDigest_key" ON "BatchRosterEntry"("batchId", "emailDigest");
CREATE UNIQUE INDEX "BatchRosterEntry_batchId_userId_key" ON "BatchRosterEntry"("batchId", "userId");
CREATE INDEX "BatchRosterEntry_batchId_status_createdAt_idx" ON "BatchRosterEntry"("batchId", "status", "createdAt");
