-- CreateTable
CREATE TABLE "EconomicProfileSnapshot" (
    "id" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "asOf" TIMESTAMPTZ(6) NOT NULL,
    "formulaVersion" VARCHAR(32) NOT NULL,
    "sourceCheckpoint" VARCHAR(200) NOT NULL,
    "sourceHash" VARCHAR(64) NOT NULL,
    "contentHash" VARCHAR(64) NOT NULL,
    "source" JSONB NOT NULL,
    "body" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EconomicProfileSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EconomicProfileConsent" (
    "id" UUID NOT NULL,
    "snapshotId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "recipientLabel" VARCHAR(80) NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "fields" TEXT[],
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EconomicProfileConsent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EconomicProfileCommand" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "snapshotId" UUID NOT NULL,
    "consentId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EconomicProfileCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EconomicProfileSnapshot_tenantId_farmId_ownerId_id_idx" ON "EconomicProfileSnapshot"("tenantId", "farmId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "EconomicProfileSnapshot_ownerId_idx" ON "EconomicProfileSnapshot"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "EconomicProfileSnapshot_id_farmId_tenantId_ownerId_key" ON "EconomicProfileSnapshot"("id", "farmId", "tenantId", "ownerId");

-- CreateIndex
CREATE INDEX "EconomicProfileConsent_recipientId_id_idx" ON "EconomicProfileConsent"("recipientId", "id");

-- CreateIndex
CREATE INDEX "EconomicProfileConsent_tenantId_farmId_snapshotId_id_idx" ON "EconomicProfileConsent"("tenantId", "farmId", "snapshotId", "id");

-- CreateIndex
CREATE INDEX "EconomicProfileConsent_ownerId_idx" ON "EconomicProfileConsent"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "EconomicProfileConsent_id_snapshotId_farmId_tenantId_key" ON "EconomicProfileConsent"("id", "snapshotId", "farmId", "tenantId");

-- CreateIndex
CREATE INDEX "EconomicProfileCommand_tenantId_farmId_id_idx" ON "EconomicProfileCommand"("tenantId", "farmId", "id");

-- CreateIndex
CREATE INDEX "EconomicProfileCommand_snapshotId_farmId_tenantId_actorId_idx" ON "EconomicProfileCommand"("snapshotId", "farmId", "tenantId", "actorId");

-- CreateIndex
CREATE INDEX "EconomicProfileCommand_consentId_snapshotId_farmId_tenantId_idx" ON "EconomicProfileCommand"("consentId", "snapshotId", "farmId", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "EconomicProfileCommand_actorId_requestId_key" ON "EconomicProfileCommand"("actorId", "requestId");

-- AddForeignKey
ALTER TABLE "EconomicProfileSnapshot" ADD CONSTRAINT "EconomicProfileSnapshot_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileSnapshot" ADD CONSTRAINT "EconomicProfileSnapshot_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT "EconomicProfileConsent_snapshotId_farmId_tenantId_ownerId_fkey" FOREIGN KEY ("snapshotId", "farmId", "tenantId", "ownerId") REFERENCES "EconomicProfileSnapshot"("id", "farmId", "tenantId", "ownerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT "EconomicProfileConsent_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT "EconomicProfileConsent_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT "EconomicProfileConsent_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileCommand" ADD CONSTRAINT "EconomicProfileCommand_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileCommand" ADD CONSTRAINT "EconomicProfileCommand_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileCommand" ADD CONSTRAINT "EconomicProfileCommand_snapshotId_farmId_tenantId_actorId_fkey" FOREIGN KEY ("snapshotId", "farmId", "tenantId", "actorId") REFERENCES "EconomicProfileSnapshot"("id", "farmId", "tenantId", "ownerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EconomicProfileCommand" ADD CONSTRAINT "EconomicProfileCommand_consentId_snapshotId_farmId_tenantI_fkey" FOREIGN KEY ("consentId", "snapshotId", "farmId", "tenantId") REFERENCES "EconomicProfileConsent"("id", "snapshotId", "farmId", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "EconomicProfileSnapshot" ADD CONSTRAINT economic_snapshot_shape CHECK (
 "formulaVersion"='P18_V1' AND "sourceHash" ~ '^[a-f0-9]{64}$' AND "contentHash" ~ '^[a-f0-9]{64}$'
 AND length("sourceCheckpoint") BETWEEN 1 AND 200 AND jsonb_typeof(source)='object' AND jsonb_typeof(body)='object');
ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT economic_consent_shape CHECK (
 "ownerId"<>"recipientId" AND length(btrim("recipientLabel"))>0 AND length(btrim(purpose))>0
 AND cardinality(fields) BETWEEN 1 AND 6 AND fields <@ ARRAY['HISTORY','FINANCES','PRODUCTION','TRANSACTIONS','REPAYMENT','COVERAGE']::text[]
 AND array_position(fields,NULL) IS NULL AND "expiresAt">"createdAt" AND "expiresAt"<="createdAt"+interval '30 days'
 AND (("revokedAt" IS NULL AND version=1) OR ("revokedAt">="createdAt" AND version=2)));
ALTER TABLE "EconomicProfileCommand" ADD CONSTRAINT economic_command_shape CHECK (
 "requestHash" ~ '^[a-f0-9]{64}$' AND ((kind='BUILD' AND "consentId" IS NULL) OR (kind IN ('GRANT','REVOKE') AND "consentId" IS NOT NULL)));
ALTER TABLE "EconomicProfileSnapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EconomicProfileConsent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EconomicProfileCommand" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "EconomicProfileConsent" ADD CONSTRAINT economic_consent_unique_fields CHECK(cardinality(fields)=
 ('HISTORY'=ANY(fields))::int+('FINANCES'=ANY(fields))::int+('PRODUCTION'=ANY(fields))::int+('TRANSACTIONS'=ANY(fields))::int+('REPAYMENT'=ANY(fields))::int+('COVERAGE'=ANY(fields))::int);
