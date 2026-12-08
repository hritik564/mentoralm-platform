-- School-managed Batch admission attests external guardian-record responsibility.
-- No guardian documents or identity data are copied into MentoraLM.
CREATE TABLE "SchoolBatchAdmissionAuthorization" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "schoolName" TEXT NOT NULL,
    "representativeName" TEXT NOT NULL,
    "representativeRole" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "representativeVerifiedAt" TIMESTAMPTZ(6) NOT NULL,
    "guardianRecordsConfirmedAt" TIMESTAMPTZ(6) NOT NULL,
    "verifiedById" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "revision" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "SchoolBatchAdmissionAuthorization_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "SchoolBatchAdmissionAuthorization_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SchoolBatchAdmissionAuthorization_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT "SchoolBatchAdmissionAuthorization_maximum_fields" CHECK (
      char_length("schoolName") BETWEEN 1 AND 160 AND
      char_length("representativeName") BETWEEN 2 AND 120 AND
      char_length("representativeRole") BETWEEN 2 AND 100 AND
      char_length("externalReference") BETWEEN 3 AND 120 AND
      "externalReference" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$' AND
      char_length("policyVersion") BETWEEN 1 AND 120
    )
);

ALTER TABLE "BatchRegistrationLink" ADD COLUMN "schoolAuthorizationId" TEXT;
ALTER TABLE "BatchRosterEntry" ADD COLUMN "schoolAuthorizationId" TEXT;

CREATE UNIQUE INDEX "SchoolBatchAdmissionAuthorization_externalReference_key" ON "SchoolBatchAdmissionAuthorization"("externalReference");
CREATE UNIQUE INDEX "SchoolBatchAdmissionAuthorization_id_batchId_key" ON "SchoolBatchAdmissionAuthorization"("id", "batchId");
CREATE INDEX "SchoolBatchAdmissionAuthorization_batchId_expiresAt_revoked_idx" ON "SchoolBatchAdmissionAuthorization"("batchId", "expiresAt", "revokedAt");

ALTER TABLE "BatchRegistrationLink" ADD CONSTRAINT "BatchRegistrationLink_schoolAuthorizationId_batchId_fkey" FOREIGN KEY ("schoolAuthorizationId", "batchId") REFERENCES "SchoolBatchAdmissionAuthorization"("id", "batchId") ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE "BatchRosterEntry" ADD CONSTRAINT "BatchRosterEntry_schoolAuthorizationId_batchId_fkey" FOREIGN KEY ("schoolAuthorizationId", "batchId") REFERENCES "SchoolBatchAdmissionAuthorization"("id", "batchId") ON DELETE RESTRICT ON UPDATE RESTRICT;
