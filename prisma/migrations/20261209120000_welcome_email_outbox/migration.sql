CREATE TYPE "WelcomeEmailStatus" AS ENUM (
  'WAITING_VERIFICATION',
  'PROCESSING',
  'RETRY',
  'SENT',
  'REVIEW',
  'SUPPRESSED'
);

CREATE TABLE "WelcomeEmailOutbox" (
  "id" TEXT NOT NULL,
  "clerkUserId" TEXT NOT NULL,
  "status" "WelcomeEmailStatus" NOT NULL DEFAULT 'WAITING_VERIFICATION',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "firstAttemptAt" TIMESTAMPTZ(6),
  "nextAttemptAt" TIMESTAMPTZ(6),
  "leaseExpiresAt" TIMESTAMPTZ(6),
  "recipientEmail" TEXT,
  "firstName" TEXT,
  "resendEmailId" TEXT,
  "lastErrorCode" TEXT,
  "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WelcomeEmailOutbox_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WelcomeEmailOutbox_attemptCount_check" CHECK ("attemptCount" >= 0),
  CONSTRAINT "WelcomeEmailOutbox_lease_check" CHECK (
    ("status" = 'PROCESSING' AND "leaseExpiresAt" IS NOT NULL)
    OR ("status" <> 'PROCESSING' AND "leaseExpiresAt" IS NULL)
  ),
  CONSTRAINT "WelcomeEmailOutbox_sent_check" CHECK (
    "status" <> 'SENT' OR "resendEmailId" IS NOT NULL
  )
);

CREATE UNIQUE INDEX "WelcomeEmailOutbox_clerkUserId_key"
  ON "WelcomeEmailOutbox"("clerkUserId");
CREATE UNIQUE INDEX "WelcomeEmailOutbox_resendEmailId_key"
  ON "WelcomeEmailOutbox"("resendEmailId");
CREATE INDEX "WelcomeEmailOutbox_claim_idx"
  ON "WelcomeEmailOutbox"("status", "nextAttemptAt", "leaseExpiresAt", "createdAt");

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mentoralm_runtime') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE "WelcomeEmailOutbox" TO mentoralm_runtime';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'mentoralm_dev_app') THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE ON TABLE "WelcomeEmailOutbox" TO mentoralm_dev_app';
  END IF;
END
$$;
