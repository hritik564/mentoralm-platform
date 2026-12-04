-- Add one provider webinar mapping per live-session access record.
-- Existing meeting links and publication state remain unchanged.
ALTER TABLE "BatchSessionLiveAccess"
  ADD COLUMN "providerWebinarId" TEXT;

CREATE UNIQUE INDEX "BatchSessionLiveAccess_providerWebinarId_key"
  ON "BatchSessionLiveAccess"("providerWebinarId");

ALTER TABLE "BatchSessionLiveAccess"
  ADD CONSTRAINT live_access_provider_webinar_id_bounds
  CHECK ("providerWebinarId" IS NULL OR "providerWebinarId" ~ '^[A-Za-z0-9_-]{1,100}$');
