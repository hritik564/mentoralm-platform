-- CreateTable
CREATE TABLE "SchoolSponsorshipAuthorization" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "externalReference" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "maxSeats" INTEGER NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "revision" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SchoolSponsorshipAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolRegistrationInvitation" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "creatorId" TEXT NOT NULL,
    "tokenDigest" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "sponsorshipId" TEXT,
    "maxRegistrations" INTEGER NOT NULL,
    "usedCount" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SchoolRegistrationInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SchoolRegistrationApplication" (
    "id" TEXT NOT NULL,
    "publicRef" UUID NOT NULL,
    "invitationId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "claimedAt" TIMESTAMPTZ(6),
    "browserDigest" TEXT NOT NULL,
    "userId" TEXT,
    "state" TEXT NOT NULL DEFAULT 'INVITED',
    "revision" UUID NOT NULL,
    "acknowledgedVersion" TEXT,
    "submittedAt" TIMESTAMPTZ(6),
    "consentReference" TEXT,
    "consentKind" TEXT,
    "consentVerifiedAt" TIMESTAMPTZ(6),
    "consentVerifiedById" TEXT,
    "consentBoundUserId" TEXT,
    "reviewerId" TEXT,
    "reviewedAt" TIMESTAMPTZ(6),
    "sponsorshipId" TEXT,
    "enrollmentId" TEXT,
    "enrollmentProvenance" TEXT,
    "membershipProvenance" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "SchoolRegistrationApplication_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolSponsorshipAuthorization_externalReference_key" ON "SchoolSponsorshipAuthorization"("externalReference");

-- CreateIndex
CREATE INDEX "SchoolSponsorshipAuthorization_batchId_expiresAt_idx" ON "SchoolSponsorshipAuthorization"("batchId", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolSponsorshipAuthorization_id_batchId_key" ON "SchoolSponsorshipAuthorization"("id", "batchId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolRegistrationInvitation_tokenDigest_key" ON "SchoolRegistrationInvitation"("tokenDigest");

-- CreateIndex
CREATE INDEX "SchoolRegistrationInvitation_batchId_createdAt_id_idx" ON "SchoolRegistrationInvitation"("batchId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolRegistrationInvitation_id_batchId_key" ON "SchoolRegistrationInvitation"("id", "batchId");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolRegistrationApplication_publicRef_key" ON "SchoolRegistrationApplication"("publicRef");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolRegistrationApplication_browserDigest_key" ON "SchoolRegistrationApplication"("browserDigest");

-- CreateIndex
CREATE INDEX "SchoolRegistrationApplication_invitationId_state_idx" ON "SchoolRegistrationApplication"("invitationId", "state");

-- CreateIndex
CREATE INDEX "SchoolRegistrationApplication_batchId_state_createdAt_id_idx" ON "SchoolRegistrationApplication"("batchId", "state", "createdAt", "id");

-- CreateIndex
CREATE INDEX "SchoolRegistrationApplication_userId_idx" ON "SchoolRegistrationApplication"("userId");

-- CreateIndex
CREATE INDEX "SchoolRegistrationApplication_enrollmentId_idx" ON "SchoolRegistrationApplication"("enrollmentId");

-- CreateIndex
CREATE INDEX "SchoolRegistrationApplication_sponsorshipId_state_idx" ON "SchoolRegistrationApplication"("sponsorshipId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "SchoolRegistrationApplication_batchId_userId_key" ON "SchoolRegistrationApplication"("batchId", "userId");

-- AddForeignKey
ALTER TABLE "SchoolSponsorshipAuthorization" ADD CONSTRAINT "SchoolSponsorshipAuthorization_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolSponsorshipAuthorization" ADD CONSTRAINT "SchoolSponsorshipAuthorization_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationInvitation" ADD CONSTRAINT "SchoolRegistrationInvitation_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "Batch"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationInvitation" ADD CONSTRAINT "SchoolRegistrationInvitation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationInvitation" ADD CONSTRAINT "SchoolRegistrationInvitation_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationInvitation" ADD CONSTRAINT "SchoolRegistrationInvitation_sponsorshipId_batchId_fkey" FOREIGN KEY ("sponsorshipId", "batchId") REFERENCES "SchoolSponsorshipAuthorization"("id", "batchId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_invitationId_batchId_fkey" FOREIGN KEY ("invitationId", "batchId") REFERENCES "SchoolRegistrationInvitation"("id", "batchId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_consentVerifiedById_fkey" FOREIGN KEY ("consentVerifiedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_sponsorshipId_batchId_fkey" FOREIGN KEY ("sponsorshipId", "batchId") REFERENCES "SchoolSponsorshipAuthorization"("id", "batchId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT "SchoolRegistrationApplication_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE SET NULL ON UPDATE RESTRICT;


-- State invariants. No data rewrite/backfill or commercial/identity migration.
ALTER TABLE "SchoolSponsorshipAuthorization" ADD CONSTRAINT school_sponsor_bounds CHECK (
 "maxSeats" BETWEEN 1 AND 10000 AND "expiresAt">"createdAt"
 AND "externalReference" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$'
 AND "policyVersion"='school-manual-review-v1'
);
ALTER TABLE "SchoolRegistrationInvitation" ADD CONSTRAINT school_invitation_bounds CHECK (
 "maxRegistrations" BETWEEN 1 AND 2000 AND "usedCount" BETWEEN 0 AND "maxRegistrations"
 AND "expiresAt">"createdAt" AND "tokenDigest" ~ '^[a-f0-9]{64}$'
 AND "policyVersion"='school-manual-review-v1'
);
ALTER TABLE "SchoolRegistrationApplication" ADD CONSTRAINT school_application_state CHECK (
 "state" IN ('INVITED','PENDING_APPROVAL','APPROVED','REJECTED')
 AND "browserDigest" ~ '^[a-f0-9]{64}$'
 AND ("state"='INVITED' OR ("userId" IS NOT NULL AND "submittedAt" IS NOT NULL AND "acknowledgedVersion" IS NOT NULL))
 AND (("consentReference" IS NULL AND "consentKind" IS NULL AND "consentVerifiedAt" IS NULL AND "consentVerifiedById" IS NULL AND "consentBoundUserId" IS NULL)
 OR ("consentReference" IS NOT NULL AND "consentKind" IS NOT NULL AND "consentReference" ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$' AND "consentKind" IN ('GUARDIAN','ADULT') AND "consentVerifiedAt" IS NOT NULL AND "consentVerifiedById" IS NOT NULL AND ("consentBoundUserId" IS NULL OR ("userId" IS NOT NULL AND "consentBoundUserId"="userId"))))
 AND ("state" NOT IN ('APPROVED','REJECTED') OR ("reviewerId" IS NOT NULL AND "reviewedAt" IS NOT NULL))
 AND ("state"<>'APPROVED' OR ("sponsorshipId" IS NOT NULL AND "consentBoundUserId" IS NOT NULL AND "consentBoundUserId"="userId" AND "consentVerifiedAt" IS NOT NULL AND "enrollmentProvenance" IS NOT NULL AND "membershipProvenance" IS NOT NULL AND "enrollmentProvenance" IN ('CREATED','REUSED') AND "membershipProvenance" IN ('CREATED','REUSED')))
);
