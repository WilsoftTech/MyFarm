-- CreateTable
CREATE TABLE "FinancialPartner" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "status" VARCHAR(20) NOT NULL,
    "reviewVersion" VARCHAR(40) NOT NULL,
    "capabilities" TEXT[],
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerApplication" (
    "id" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "snapshotId" UUID NOT NULL,
    "consentId" UUID NOT NULL,
    "product" VARCHAR(32) NOT NULL,
    "consentHash" VARCHAR(64) NOT NULL,
    "disclosureHash" VARCHAR(64) NOT NULL,
    "disclosure" JSONB NOT NULL,
    "purpose" VARCHAR(500) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "lastAttemptAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerApplication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerOffer" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "termsVersion" VARCHAR(100) NOT NULL,
    "termsHash" VARCHAR(64) NOT NULL,
    "terms" JSONB NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerOfferAcceptance" (
    "id" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "acceptedBy" UUID NOT NULL,
    "termsHash" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerOfferAcceptance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerStatusEvent" (
    "id" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "recipientId" UUID NOT NULL,
    "partnerId" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "providerEventId" VARCHAR(100),
    "payloadHash" VARCHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerStatusEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PartnerCommand" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "applicationId" UUID NOT NULL,
    "farmId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PartnerCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialPartner_code_key" ON "FinancialPartner"("code");

-- CreateIndex
CREATE INDEX "PartnerApplication_tenantId_farmId_ownerId_id_idx" ON "PartnerApplication"("tenantId", "farmId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "PartnerApplication_recipientId_id_idx" ON "PartnerApplication"("recipientId", "id");

-- CreateIndex
CREATE INDEX "PartnerApplication_partnerId_idx" ON "PartnerApplication"("partnerId");

-- CreateIndex
CREATE INDEX "PartnerApplication_snapshotId_farmId_tenantId_ownerId_idx" ON "PartnerApplication"("snapshotId", "farmId", "tenantId", "ownerId");

-- CreateIndex
CREATE INDEX "PartnerApplication_consent_idx" ON "PartnerApplication"("consentId", "snapshotId", "farmId", "tenantId", "ownerId", "recipientId");

-- CreateIndex
CREATE INDEX "PartnerApplication_ownerId_idx" ON "PartnerApplication"("ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerApplication_scope_key" ON "PartnerApplication"("id", "farmId", "tenantId", "ownerId", "recipientId", "partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerApplication_owner_scope_key" ON "PartnerApplication"("id", "farmId", "tenantId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerOffer_applicationId_key" ON "PartnerOffer"("applicationId");

-- CreateIndex
CREATE INDEX "PartnerOffer_tenantId_farmId_ownerId_id_idx" ON "PartnerOffer"("tenantId", "farmId", "ownerId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerOffer_owner_scope_key" ON "PartnerOffer"("id", "applicationId", "farmId", "tenantId", "ownerId", "termsHash");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerOfferAcceptance_offerId_key" ON "PartnerOfferAcceptance"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerOfferAcceptance_applicationId_key" ON "PartnerOfferAcceptance"("applicationId");

-- CreateIndex
CREATE INDEX "PartnerOfferAcceptance_tenantId_farmId_ownerId_id_idx" ON "PartnerOfferAcceptance"("tenantId", "farmId", "ownerId", "id");

-- CreateIndex
CREATE INDEX "PartnerStatusEvent_applicationId_id_idx" ON "PartnerStatusEvent"("applicationId", "id");

-- CreateIndex
CREATE INDEX "PartnerStatusEvent_tenantId_farmId_ownerId_id_idx" ON "PartnerStatusEvent"("tenantId", "farmId", "ownerId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerStatusEvent_partnerId_providerEventId_key" ON "PartnerStatusEvent"("partnerId", "providerEventId");

-- CreateIndex
CREATE INDEX "PartnerCommand_applicationId_farmId_tenantId_actorId_idx" ON "PartnerCommand"("applicationId", "farmId", "tenantId", "actorId");

-- CreateIndex
CREATE INDEX "PartnerCommand_tenantId_farmId_id_idx" ON "PartnerCommand"("tenantId", "farmId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "PartnerCommand_actorId_requestId_key" ON "PartnerCommand"("actorId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "EconomicConsent_partner_scope_key" ON "EconomicProfileConsent"("id", "snapshotId", "farmId", "tenantId", "ownerId", "recipientId");

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_partnerId_fkey" FOREIGN KEY ("partnerId") REFERENCES "FinancialPartner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_snapshot_scope_fk" FOREIGN KEY ("snapshotId", "farmId", "tenantId", "ownerId") REFERENCES "EconomicProfileSnapshot"("id", "farmId", "tenantId", "ownerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerApplication" ADD CONSTRAINT "PartnerApplication_consent_scope_fk" FOREIGN KEY ("consentId", "snapshotId", "farmId", "tenantId", "ownerId", "recipientId") REFERENCES "EconomicProfileConsent"("id", "snapshotId", "farmId", "tenantId", "ownerId", "recipientId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerOffer" ADD CONSTRAINT "PartnerOffer_application_scope_fk" FOREIGN KEY ("applicationId", "farmId", "tenantId", "ownerId", "recipientId", "partnerId") REFERENCES "PartnerApplication"("id", "farmId", "tenantId", "ownerId", "recipientId", "partnerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerOfferAcceptance" ADD CONSTRAINT "PartnerAcceptance_offer_scope_fk" FOREIGN KEY ("offerId", "applicationId", "farmId", "tenantId", "ownerId", "termsHash") REFERENCES "PartnerOffer"("id", "applicationId", "farmId", "tenantId", "ownerId", "termsHash") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerStatusEvent" ADD CONSTRAINT "PartnerEvent_application_scope_fk" FOREIGN KEY ("applicationId", "farmId", "tenantId", "ownerId", "recipientId", "partnerId") REFERENCES "PartnerApplication"("id", "farmId", "tenantId", "ownerId", "recipientId", "partnerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PartnerCommand" ADD CONSTRAINT "PartnerCommand_owner_scope_fk" FOREIGN KEY ("applicationId", "farmId", "tenantId", "actorId") REFERENCES "PartnerApplication"("id", "farmId", "tenantId", "ownerId") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "FinancialPartner" ADD CONSTRAINT partner_catalog_shape CHECK (
 length(btrim(code))>0 AND length(btrim(name))>0 AND length(btrim("reviewVersion"))>0 AND status IN ('SIMULATION','DISABLED')
 AND capabilities IS NOT NULL AND cardinality(capabilities) BETWEEN 0 AND 2
 AND capabilities <@ ARRAY['INPUT_FINANCING','CROP_INSURANCE']::text[] AND array_position(capabilities,NULL) IS NULL
 AND cardinality(capabilities)=('INPUT_FINANCING'=ANY(capabilities))::int+('CROP_INSURANCE'=ANY(capabilities))::int);
INSERT INTO "FinancialPartner"(id,code,name,status,"reviewVersion",capabilities) VALUES
 ('a9190001-0000-4000-8000-000000000001','MYFARM_TEST_PARTNER','MyFarm local test partner','SIMULATION','Q29_SIM_V1',ARRAY['INPUT_FINANCING','CROP_INSURANCE']);
ALTER TABLE "PartnerApplication" ADD CONSTRAINT partner_application_shape CHECK (
 "ownerId"<>"recipientId" AND product IN ('INPUT_FINANCING','CROP_INSURANCE') AND "consentHash" ~ '^[a-f0-9]{64}$'
 AND "disclosureHash" ~ '^[a-f0-9]{64}$' AND jsonb_typeof(disclosure)='object' AND length(btrim(purpose))>0
 AND status IN ('PENDING','UNKNOWN','OFFERED','SIMULATED_ACCEPTED','DECLINED','WITHDRAWN') AND version>0 AND "attemptCount">=0
 AND (("attemptCount"=0 AND "lastAttemptAt" IS NULL) OR ("attemptCount">0 AND "lastAttemptAt" IS NOT NULL AND "lastAttemptAt">="createdAt")));
ALTER TABLE "PartnerOffer" ADD CONSTRAINT partner_offer_shape CHECK (
 "termsHash" ~ '^[a-f0-9]{64}$' AND jsonb_typeof(terms)='object' AND terms->>'mode'='SIMULATION'
 AND terms ?& ARRAY['mode','noRealContract','version'] AND terms->>'noRealContract'='true' AND terms->>'version'="termsVersion" AND "termsVersion" IN ('SIM_INPUT_V1','SIM_CROP_V1'));
ALTER TABLE "PartnerOfferAcceptance" ADD CONSTRAINT partner_acceptance_shape CHECK ("acceptedBy"="ownerId" AND "termsHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "PartnerStatusEvent" ADD CONSTRAINT partner_event_shape CHECK (
 "payloadHash" ~ '^[a-f0-9]{64}$' AND jsonb_typeof(payload)='object' AND kind IN ('SUBMITTED','DISPATCH_ATTEMPTED','OFFER_RECEIVED','ACCEPTED_SIMULATION','DECLINED','WITHDRAWN','SUPPORT_LOCAL')
 AND ((kind='OFFER_RECEIVED' AND "providerEventId" IS NOT NULL AND length(btrim("providerEventId"))>0) OR (kind<>'OFFER_RECEIVED' AND "providerEventId" IS NULL)));
ALTER TABLE "PartnerCommand" ADD CONSTRAINT partner_command_shape CHECK ("requestHash" ~ '^[a-f0-9]{64}$' AND kind IN ('SUBMIT','RETRY','ACCEPT','DECLINE','WITHDRAW','SUPPORT'));
ALTER TABLE "FinancialPartner" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerApplication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerOffer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerOfferAcceptance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerStatusEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PartnerCommand" ENABLE ROW LEVEL SECURITY;
