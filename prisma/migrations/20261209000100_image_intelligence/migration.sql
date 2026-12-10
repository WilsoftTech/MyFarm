-- CreateTable
CREATE TABLE "ImageAssessment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "subject" VARCHAR(10) NOT NULL,
    "cropId" UUID,
    "animalTypeId" UUID,
    "subjectLabel" VARCHAR(120) NOT NULL,
    "contentType" VARCHAR(40) NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "qualityHints" TEXT[],
    "adapter" VARCHAR(40) NOT NULL,
    "modelVersion" VARCHAR(60) NOT NULL,
    "knowledgeVersion" VARCHAR(60) NOT NULL,
    "rulesVersion" VARCHAR(40) NOT NULL,
    "outcome" VARCHAR(24) NOT NULL,
    "reason" VARCHAR(24),
    "candidates" JSONB NOT NULL,
    "riskClass" VARCHAR(12) NOT NULL,
    "reviewRecommended" BOOLEAN NOT NULL,
    "storedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImageAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageReviewShare" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "officerId" UUID NOT NULL,
    "sharedBy" UUID NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "revokedBy" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImageReviewShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImageReview" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "assessmentId" UUID NOT NULL,
    "shareId" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "outcome" VARCHAR(32) NOT NULL,
    "note" VARCHAR(1000) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImageReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImageAssessment_tenantId_farmId_createdAt_id_idx" ON "ImageAssessment"("tenantId", "farmId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ImageAssessment_farmId_tenantId_idx" ON "ImageAssessment"("farmId", "tenantId");

-- CreateIndex
CREATE INDEX "ImageAssessment_createdBy_idx" ON "ImageAssessment"("createdBy");

-- CreateIndex
CREATE INDEX "ImageAssessment_cropId_idx" ON "ImageAssessment"("cropId");

-- CreateIndex
CREATE INDEX "ImageAssessment_animalTypeId_idx" ON "ImageAssessment"("animalTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "ImageAssessment_id_farmId_tenantId_key" ON "ImageAssessment"("id", "farmId", "tenantId");

-- CreateIndex
CREATE INDEX "ImageReviewShare_officerId_createdAt_id_idx" ON "ImageReviewShare"("officerId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ImageReviewShare_assessmentId_farmId_tenantId_idx" ON "ImageReviewShare"("assessmentId", "farmId", "tenantId");

-- CreateIndex
CREATE INDEX "ImageReviewShare_assignmentId_farmId_tenantId_officerId_idx" ON "ImageReviewShare"("assignmentId", "farmId", "tenantId", "officerId");

-- CreateIndex
CREATE INDEX "ImageReviewShare_tenantId_farmId_createdAt_id_idx" ON "ImageReviewShare"("tenantId", "farmId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "ImageReviewShare_sharedBy_idx" ON "ImageReviewShare"("sharedBy");

-- CreateIndex
CREATE INDEX "ImageReviewShare_revokedBy_idx" ON "ImageReviewShare"("revokedBy");

-- CreateIndex
CREATE UNIQUE INDEX "ImageReviewShare_id_assessmentId_farmId_tenantId_officerId_key" ON "ImageReviewShare"("id", "assessmentId", "farmId", "tenantId", "officerId");

-- CreateIndex
CREATE INDEX "ImageReview_shareId_assessmentId_farmId_tenantId_reviewerId_idx" ON "ImageReview"("shareId", "assessmentId", "farmId", "tenantId", "reviewerId");

-- CreateIndex
CREATE INDEX "ImageReview_tenantId_farmId_createdAt_id_idx" ON "ImageReview"("tenantId", "farmId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "ImageAssessment" ADD CONSTRAINT "ImageAssessment_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageAssessment" ADD CONSTRAINT "ImageAssessment_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageAssessment" ADD CONSTRAINT "ImageAssessment_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "CropCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageAssessment" ADD CONSTRAINT "ImageAssessment_animalTypeId_fkey" FOREIGN KEY ("animalTypeId") REFERENCES "AnimalTypeCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageReviewShare" ADD CONSTRAINT "ImageReviewShare_assessmentId_farmId_tenantId_fkey" FOREIGN KEY ("assessmentId", "farmId", "tenantId") REFERENCES "ImageAssessment"("id", "farmId", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageReviewShare" ADD CONSTRAINT "ImageReviewShare_assignmentId_farmId_tenantId_officerId_fkey" FOREIGN KEY ("assignmentId", "farmId", "tenantId", "officerId") REFERENCES "OfficerAssignment"("id", "farmId", "tenantId", "officerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageReviewShare" ADD CONSTRAINT "ImageReviewShare_sharedBy_fkey" FOREIGN KEY ("sharedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageReviewShare" ADD CONSTRAINT "ImageReviewShare_revokedBy_fkey" FOREIGN KEY ("revokedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageReview" ADD CONSTRAINT "ImageReview_shareId_assessmentId_farmId_tenantId_reviewerI_fkey" FOREIGN KEY ("shareId", "assessmentId", "farmId", "tenantId", "reviewerId") REFERENCES "ImageReviewShare"("id", "assessmentId", "farmId", "tenantId", "officerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Phase 20 (D-P20-002): only the simulated adapter may write results; bands only, never numeric scores.
ALTER TABLE "ImageAssessment" ADD CONSTRAINT image_assessment_shape CHECK (
 subject IN ('LEAF','FRUIT','PLANT','PEST','ANIMAL')
 AND ((subject='ANIMAL' AND "animalTypeId" IS NOT NULL AND "cropId" IS NULL) OR (subject<>'ANIMAL' AND "cropId" IS NOT NULL AND "animalTypeId" IS NULL))
 AND length(btrim("subjectLabel"))>0 AND "contentType" IN ('image/jpeg','image/png','image/webp')
 AND "byteSize" BETWEEN 1 AND 2097152 AND least(width,height)>=240 AND greatest(width,height)<=1600
 AND sha256 ~ '^[a-f0-9]{64}$'
 AND "qualityHints" IS NOT NULL AND cardinality("qualityHints")<=4 AND array_position("qualityHints",NULL) IS NULL
 AND "qualityHints" <@ ARRAY['TOO_DARK','TOO_BRIGHT','LOW_DETAIL','TOO_SMALL']::text[]
 AND adapter='SIM_VISION_V1' AND length(btrim("modelVersion"))>0 AND length(btrim("knowledgeVersion"))>0 AND length(btrim("rulesVersion"))>0
 AND jsonb_typeof(candidates)='array' AND NOT jsonb_path_exists(candidates,'$[*].score')
 AND NOT jsonb_path_exists(candidates,'$[*] ? (!(@.band == "LOW" || @.band == "MEDIUM" || @.band == "HIGHER"))')
 AND ((outcome='POSSIBLE_CONDITIONS' AND reason IS NULL AND "riskClass" IN ('LOW','ELEVATED','URGENT') AND jsonb_array_length(candidates) BETWEEN 1 AND 3)
  OR (outcome='CANNOT_TELL' AND reason IN ('PHOTO_QUALITY','UNFAMILIAR_SUBJECT','NOT_RECOGNIZED','LOW_CONFIDENCE') AND "riskClass"='UNKNOWN' AND candidates='[]'::jsonb)
  OR (outcome='VISION_UNAVAILABLE' AND reason='SERVICE_UNAVAILABLE' AND "riskClass"='UNKNOWN' AND candidates='[]'::jsonb))
 AND (cardinality("qualityHints")=0 OR reason='PHOTO_QUALITY')
 AND ("reviewRecommended" OR (subject<>'ANIMAL' AND "riskClass" IN ('LOW','ELEVATED')))
 AND ("storedAt" IS NULL OR "storedAt">="createdAt"));
ALTER TABLE "ImageReviewShare" ADD CONSTRAINT image_share_shape CHECK (
 version>0 AND "sharedBy"<>"officerId"
 AND (("revokedAt" IS NULL AND "revokedBy" IS NULL) OR ("revokedAt" IS NOT NULL AND "revokedBy" IS NOT NULL AND "revokedAt">="createdAt")));
-- One open share per assessment and officer; withdrawn shares stay as history.
CREATE UNIQUE INDEX "ImageReviewShare_open_officer" ON "ImageReviewShare"("assessmentId","officerId") WHERE "revokedAt" IS NULL;
ALTER TABLE "ImageReview" ADD CONSTRAINT image_review_shape CHECK (
 outcome IN ('LOOKS_REASONABLE','DIFFERENT_CONDITION','NEEDS_FIELD_VISIT','CANNOT_TELL_FROM_PHOTO'));
ALTER TABLE "ImageAssessment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImageReviewShare" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ImageReview" ENABLE ROW LEVEL SECURITY;
