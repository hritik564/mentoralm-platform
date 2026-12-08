-- Optional Batch metadata only. No institution authority, backfill or access grant.
ALTER TABLE "Batch"
 ADD COLUMN "schoolName" TEXT,
 ADD COLUMN "timezone" TEXT,
 ADD COLUMN "managementRevision" UUID;
ALTER TABLE "Batch" ADD CONSTRAINT batch_school_metadata_bounds CHECK (
 ("schoolName" IS NULL OR (length("schoolName") BETWEEN 1 AND 160 AND "schoolName" !~ '[<>]'))
 AND ("timezone" IS NULL OR length("timezone") BETWEEN 1 AND 100)
);
CREATE INDEX "Batch_courseId_status_id_idx" ON "Batch"("courseId","status","id");
