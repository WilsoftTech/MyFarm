-- CreateTable
CREATE TABLE "ImageKnowledgeCoverage" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "knowledgeVersion" VARCHAR(60) NOT NULL,
    "conditionId" VARCHAR(40) NOT NULL,
    "subject" VARCHAR(10) NOT NULL,
    "cropId" UUID,
    "animalTypeId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImageKnowledgeCoverage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImageKnowledgeCoverage_crop_lookup_idx" ON "ImageKnowledgeCoverage"("knowledgeVersion", "subject", "cropId");

-- CreateIndex
CREATE INDEX "ImageKnowledgeCoverage_animal_lookup_idx" ON "ImageKnowledgeCoverage"("knowledgeVersion", "subject", "animalTypeId");

-- CreateIndex
CREATE INDEX "ImageKnowledgeCoverage_cropId_idx" ON "ImageKnowledgeCoverage"("cropId");

-- CreateIndex
CREATE INDEX "ImageKnowledgeCoverage_animalTypeId_idx" ON "ImageKnowledgeCoverage"("animalTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "ImageKnowledgeCoverage_crop_key" ON "ImageKnowledgeCoverage"("knowledgeVersion", "conditionId", "subject", "cropId");

-- CreateIndex
CREATE UNIQUE INDEX "ImageKnowledgeCoverage_animal_key" ON "ImageKnowledgeCoverage"("knowledgeVersion", "conditionId", "subject", "animalTypeId");

-- AddForeignKey
ALTER TABLE "ImageKnowledgeCoverage" ADD CONSTRAINT "ImageKnowledgeCoverage_cropId_fkey" FOREIGN KEY ("cropId") REFERENCES "CropCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImageKnowledgeCoverage" ADD CONSTRAINT "ImageKnowledgeCoverage_animalTypeId_fkey" FOREIGN KEY ("animalTypeId") REFERENCES "AnimalTypeCatalog"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- D-P20-002 / D-P03-012: coverage is reference data, never code. Exactly one catalog subject, matching the photo kind.
ALTER TABLE "ImageKnowledgeCoverage" ADD CONSTRAINT image_knowledge_coverage_shape CHECK (
  "knowledgeVersion" ~ '^[A-Z0-9_]{1,60}$'
  AND "conditionId" ~ '^[A-Z_]{1,40}$'
  AND subject IN ('LEAF', 'FRUIT', 'PLANT', 'PEST', 'ANIMAL')
  AND (("cropId" IS NULL) <> ("animalTypeId" IS NULL))
  AND (("animalTypeId" IS NOT NULL) = (subject = 'ANIMAL'))
);
ALTER TABLE "ImageKnowledgeCoverage" ENABLE ROW LEVEL SECURITY;

-- Synthetic knowledge release SIM_KNOWLEDGE_2026_12_09 (placeholder text; needs qualified review before real use).
INSERT INTO "ImageKnowledgeCoverage" ("knowledgeVersion", "conditionId", subject, "cropId")
SELECT 'SIM_KNOWLEDGE_2026_12_09', v.condition, v.subject, v.crop::uuid
FROM (VALUES
  ('LEAF_SPOTS', 'LEAF', 'f4030005-0000-4000-8000-000000000001'),
  ('LEAF_SPOTS', 'LEAF', 'f4030011-0000-4000-8000-000000000001'),
  ('LEAF_SPOTS', 'LEAF', 'f4030005-0000-4000-8000-000000000002'),
  ('LEAF_SPOTS', 'LEAF', 'f4030011-0000-4000-8000-000000000011'),
  ('RUST_LIKE_SPOTS', 'LEAF', 'f4030005-0000-4000-8000-000000000001'),
  ('RUST_LIKE_SPOTS', 'LEAF', 'f4030011-0000-4000-8000-000000000001'),
  ('RUST_LIKE_SPOTS', 'LEAF', 'f4030005-0000-4000-8000-000000000002'),
  ('LEAF_YELLOWING', 'LEAF', 'f4030005-0000-4000-8000-000000000001'),
  ('LEAF_YELLOWING', 'LEAF', 'f4030011-0000-4000-8000-000000000001'),
  ('LEAF_YELLOWING', 'LEAF', 'f4030011-0000-4000-8000-000000000011'),
  ('LEAF_YELLOWING', 'LEAF', 'f4030011-0000-4000-8000-000000000012'),
  ('LEAF_YELLOWING', 'PLANT', 'f4030005-0000-4000-8000-000000000001'),
  ('LEAF_YELLOWING', 'PLANT', 'f4030011-0000-4000-8000-000000000001'),
  ('LEAF_YELLOWING', 'PLANT', 'f4030011-0000-4000-8000-000000000011'),
  ('LEAF_YELLOWING', 'PLANT', 'f4030011-0000-4000-8000-000000000012'),
  ('WILTING', 'PLANT', 'f4030005-0000-4000-8000-000000000001'),
  ('WILTING', 'PLANT', 'f4030011-0000-4000-8000-000000000001'),
  ('WILTING', 'PLANT', 'f4030011-0000-4000-8000-000000000011'),
  ('FRUIT_ROT', 'FRUIT', 'f4030011-0000-4000-8000-000000000001'),
  ('FRUIT_ROT', 'FRUIT', 'f4030011-0000-4000-8000-000000000011'),
  ('FRUIT_ROT', 'FRUIT', 'f4030005-0000-4000-8000-000000000002'),
  ('CHEWING_DAMAGE', 'PEST', 'f4030005-0000-4000-8000-000000000001'),
  ('CHEWING_DAMAGE', 'PEST', 'f4030011-0000-4000-8000-000000000001'),
  ('CHEWING_DAMAGE', 'PEST', 'f4030011-0000-4000-8000-000000000012'),
  ('CHEWING_DAMAGE', 'LEAF', 'f4030005-0000-4000-8000-000000000001'),
  ('CHEWING_DAMAGE', 'LEAF', 'f4030011-0000-4000-8000-000000000001'),
  ('CHEWING_DAMAGE', 'LEAF', 'f4030011-0000-4000-8000-000000000012')
) AS v(condition, subject, crop)
JOIN "CropCatalog" c ON c.id = v.crop::uuid;

INSERT INTO "ImageKnowledgeCoverage" ("knowledgeVersion", "conditionId", subject, "animalTypeId")
SELECT 'SIM_KNOWLEDGE_2026_12_09', 'BIRD_BREATHING_SIGNS', 'ANIMAL', a.id
FROM "AnimalTypeCatalog" a WHERE a.id = 'f4030008-0000-4000-8000-000000000004'::uuid;
