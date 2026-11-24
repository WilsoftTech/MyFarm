-- CreateTable
CREATE TABLE "MarketOffer" (
    "id" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "organizationId" UUID,
    "farmId" UUID,
    "tenantId" UUID,
    "itemId" UUID,
    "storageLocationId" UUID,
    "lotId" UUID,
    "location" VARCHAR(120) NOT NULL,
    "sourceKey" VARCHAR(240) NOT NULL,
    "sellerName" VARCHAR(120) NOT NULL,
    "product" VARCHAR(120) NOT NULL,
    "grade" VARCHAR(80) NOT NULL,
    "district" VARCHAR(120) NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "unitPrice" DECIMAL(20,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "availableOn" DATE NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketOffer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketRequest" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "buyerName" VARCHAR(120) NOT NULL,
    "product" VARCHAR(120) NOT NULL,
    "grade" VARCHAR(80) NOT NULL,
    "district" VARCHAR(120) NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketOrder" (
    "id" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "unitPrice" DECIMAL(20,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "grade" VARCHAR(80) NOT NULL,
    "status" VARCHAR(16) NOT NULL,
    "reason" VARCHAR(500) NOT NULL DEFAULT '',
    "holdUntil" TIMESTAMPTZ(6) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCollection" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "quantity" DECIMAL(18,6) NOT NULL,
    "unitPrice" DECIMAL(20,4) NOT NULL,
    "grade" VARCHAR(80) NOT NULL,
    "collectedOn" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "sellerApproved" BOOLEAN NOT NULL,
    "buyerApproved" BOOLEAN NOT NULL,
    "disputed" BOOLEAN NOT NULL DEFAULT false,
    "cancel" BOOLEAN NOT NULL DEFAULT false,
    "sellerActorId" UUID,
    "buyerActorId" UUID,
    "receiptHash" VARCHAR(64),
    "issuedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketCommand" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "targetId" UUID NOT NULL,
    "targetVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketOffer_sourceKey_idx" ON "MarketOffer"("sourceKey");

-- CreateIndex
CREATE INDEX "MarketOffer_organizationId_id_idx" ON "MarketOffer"("organizationId", "id");

-- CreateIndex
CREATE INDEX "MarketOffer_farmId_tenantId_id_idx" ON "MarketOffer"("farmId", "tenantId", "id");

-- CreateIndex
CREATE INDEX "MarketOffer_createdBy_idx" ON "MarketOffer"("createdBy");

-- CreateIndex
CREATE INDEX "MarketOffer_closed_expiresAt_id_idx" ON "MarketOffer"("closed", "expiresAt", "id");

-- CreateIndex
CREATE INDEX "MarketRequest_organizationId_id_idx" ON "MarketRequest"("organizationId", "id");

-- CreateIndex
CREATE INDEX "MarketRequest_createdBy_idx" ON "MarketRequest"("createdBy");

-- CreateIndex
CREATE INDEX "MarketRequest_closed_expiresAt_id_idx" ON "MarketRequest"("closed", "expiresAt", "id");

-- CreateIndex
CREATE INDEX "MarketOrder_offerId_status_holdUntil_idx" ON "MarketOrder"("offerId", "status", "holdUntil");

-- CreateIndex
CREATE INDEX "MarketOrder_requestId_id_idx" ON "MarketOrder"("requestId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCollection_receiptHash_key" ON "MarketCollection"("receiptHash");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCollection_orderId_sequence_key" ON "MarketCollection"("orderId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "MarketCommand_actorId_requestId_key" ON "MarketCommand"("actorId", "requestId");

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_itemId_farmId_tenantId_fkey" FOREIGN KEY ("itemId", "farmId", "tenantId") REFERENCES "InventoryItem"("id", "farmId", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_storageLocationId_farmId_tenantId_fkey" FOREIGN KEY ("storageLocationId", "farmId", "tenantId") REFERENCES "StorageLocation"("id", "farmId", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_lotId_organizationId_fkey" FOREIGN KEY ("lotId", "organizationId") REFERENCES "CooperativeLot"("id", "organizationId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketRequest" ADD CONSTRAINT "MarketRequest_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketRequest" ADD CONSTRAINT "MarketRequest_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "MarketOffer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "MarketRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCollection" ADD CONSTRAINT "MarketCollection_sellerActorId_fkey" FOREIGN KEY ("sellerActorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCollection" ADD CONSTRAINT "MarketCollection_buyerActorId_fkey" FOREIGN KEY ("buyerActorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCollection" ADD CONSTRAINT "MarketCollection_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketCommand" ADD CONSTRAINT "MarketCommand_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MarketOffer" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketOrder" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketCollection" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketCommand" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_values" CHECK (version>0 AND quantity>0 AND "unitPrice">0 AND currency ~ '^[A-Z]{3}$' AND "expiresAt">"availableOn" AND
 (("organizationId" IS NULL AND "lotId" IS NULL AND "farmId" IS NOT NULL AND "tenantId" IS NOT NULL AND "itemId" IS NOT NULL AND "storageLocationId" IS NOT NULL AND "sourceKey"='farm:'||"itemId"::text||':'||"storageLocationId"::text) OR
 ("organizationId" IS NOT NULL AND "lotId" IS NOT NULL AND "farmId" IS NULL AND "tenantId" IS NULL AND "itemId" IS NULL AND "storageLocationId" IS NULL AND "sourceKey"='org:['||to_json("lotId"::text)::text||','||to_json(location)::text||']')));
ALTER TABLE "MarketRequest" ADD CONSTRAINT "MarketRequest_values" CHECK (version>0 AND quantity>0);
ALTER TABLE "MarketOrder" ADD CONSTRAINT "MarketOrder_values" CHECK (version>0 AND quantity>0 AND "unitPrice">0 AND currency ~ '^[A-Z]{3}$' AND status IN ('RESERVED','COLLECTION','DISPUTED','COLLECTED','CANCELLED'));
ALTER TABLE "MarketCollection" ADD CONSTRAINT "MarketCollection_values" CHECK (sequence>0 AND quantity>0 AND "unitPrice">0 AND "sellerApproved"=("sellerActorId" IS NOT NULL) AND "buyerApproved"=("buyerActorId" IS NOT NULL) AND ("receiptHash" IS NULL OR ("receiptHash" ~ '^[0-9a-f]{64}$' AND "sellerApproved" AND "buyerApproved" AND NOT disputed AND "sellerActorId"<>"buyerActorId")) AND (("receiptHash" IS NULL)=("issuedAt" IS NULL)));
ALTER TABLE "MarketCommand" ADD CONSTRAINT "MarketCommand_values" CHECK ("targetVersion">0 AND "requestHash" ~ '^[0-9a-f]{64}$');
