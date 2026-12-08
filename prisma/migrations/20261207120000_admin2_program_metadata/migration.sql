-- Optional Program presentation metadata for the Admin Programs directory.
-- Existing Programs remain valid and are not backfilled.
ALTER TABLE "Program"
  ADD COLUMN "description" TEXT,
  ADD COLUMN "thumbnailPath" TEXT;

ALTER TABLE "Program"
  ADD CONSTRAINT program_description_length
  CHECK ("description" IS NULL OR char_length("description") <= 2000),
  ADD CONSTRAINT program_thumbnail_path_allowed
  CHECK (
    "thumbnailPath" IS NULL OR "thumbnailPath" IN (
      '/images/campus.webp',
      '/images/learner.webp',
      '/images/collaboration.webp',
      '/images/entrepreneurship.webp',
      '/images/counsellor.webp'
    )
  );
