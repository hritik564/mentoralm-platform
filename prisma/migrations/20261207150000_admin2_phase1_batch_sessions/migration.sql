-- Admin 2.0 Phase 1: optional Batch description and explicit Batch-to-curriculum
-- session linkage. Existing scheduled sessions remain unchanged and unlinked.
ALTER TABLE "Batch"
  ADD COLUMN "description" TEXT,
  ADD CONSTRAINT "Batch_description_length"
  CHECK ("description" IS NULL OR char_length("description") <= 2000);

ALTER TABLE "BatchSession"
  ADD COLUMN "sectionId" TEXT,
  ADD COLUMN "completedAt" TIMESTAMPTZ(6);

ALTER TABLE "BatchSession"
  ADD CONSTRAINT "BatchSession_sectionId_fkey"
  FOREIGN KEY ("sectionId") REFERENCES "Section"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "BatchSession"
  ADD CONSTRAINT "BatchSession_completedAt_requires_held_status"
  CHECK ("completedAt" IS NULL OR "status" = 'HELD');

CREATE INDEX "BatchSession_sectionId_idx" ON "BatchSession"("sectionId");
CREATE UNIQUE INDEX "BatchSession_batchId_sectionId_key"
  ON "BatchSession"("batchId", "sectionId");
