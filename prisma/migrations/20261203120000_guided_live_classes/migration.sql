-- Additive only. No schedule, attendance, enrollment, financial or identity backfill.
ALTER TABLE "Section" ADD COLUMN "objectives" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Section" ADD CONSTRAINT section_objectives_bounds CHECK (
 cardinality(objectives)<=12 AND array_position(objectives,NULL) IS NULL
 AND length(array_to_string(objectives,''))<=3600
);
CREATE TABLE "BatchSessionLiveAccess" (
 "sessionId" TEXT PRIMARY KEY,
 "requestId" UUID NOT NULL UNIQUE,
 "fingerprint" TEXT NOT NULL UNIQUE,
 "revision" UUID NOT NULL,
 "timezone" TEXT NOT NULL,
 "meetingUrl" TEXT,
 "publishedAt" TIMESTAMPTZ(6),
 "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMPTZ(6) NOT NULL,
 CONSTRAINT "BatchSessionLiveAccess_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "BatchSession"(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
 CONSTRAINT live_access_bounds CHECK (
 length(timezone) BETWEEN 1 AND 100 AND fingerprint ~ '^[a-f0-9]{64}$'
 AND ("meetingUrl" IS NULL OR (length("meetingUrl")<=500 AND "meetingUrl" ~ '^https://webinar\.gg/[A-Za-z0-9/_-]+$'))
 AND ("publishedAt" IS NULL OR "meetingUrl" IS NOT NULL)
 )
);
CREATE INDEX "BatchSessionLiveAccess_publishedAt_idx" ON "BatchSessionLiveAccess"("publishedAt");
