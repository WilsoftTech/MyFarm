-- CreateTable
CREATE TABLE "PaymentWallet" (
    "id" UUID NOT NULL,
    "scopeKey" VARCHAR(80) NOT NULL,
    "farmId" UUID,
    "tenantId" UUID,
    "organizationId" UUID,
    "currency" VARCHAR(3) NOT NULL,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentOperation" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "kind" VARCHAR(16) NOT NULL,
    "paymentId" UUID,
    "orderId" UUID,
    "collectionId" UUID,
    "receiptHash" VARCHAR(64),
    "payerOrganizationId" UUID,
    "amount" DECIMAL(20,4) NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "sequence" INTEGER NOT NULL,
    "commandId" UUID NOT NULL,
    "createdBy" UUID NOT NULL,
    "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentCommand" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "payload" JSONB NOT NULL,
    "operationId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentCommand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProviderEvent" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "payloadHash" VARCHAR(64) NOT NULL,
    "evidence" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentProviderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletJournal" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "operationId" UUID NOT NULL,
    "attemptId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "stage" VARCHAR(16) NOT NULL,
    "reversalOfId" UUID,
    "createdBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletJournal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WalletEntry" (
    "id" UUID NOT NULL,
    "journalId" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "currency" VARCHAR(3) NOT NULL,
    "account" VARCHAR(16) NOT NULL,
    "delta" DECIMAL(20,4) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentWallet_farmId_tenantId_idx" ON "PaymentWallet"("farmId", "tenantId");

-- CreateIndex
CREATE INDEX "PaymentWallet_organizationId_idx" ON "PaymentWallet"("organizationId");

-- CreateIndex
CREATE INDEX "PaymentWallet_createdBy_idx" ON "PaymentWallet"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWallet_scopeKey_currency_key" ON "PaymentWallet"("scopeKey", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWallet_id_currency_key" ON "PaymentWallet"("id", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_orderId_key" ON "PaymentOperation"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_collectionId_key" ON "PaymentOperation"("collectionId");

-- CreateIndex
CREATE INDEX "PaymentOperation_walletId_id_idx" ON "PaymentOperation"("walletId", "id");

-- CreateIndex
CREATE INDEX "PaymentOperation_paymentId_idx" ON "PaymentOperation"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentOperation_payerOrganizationId_id_idx" ON "PaymentOperation"("payerOrganizationId", "id");

-- CreateIndex
CREATE INDEX "PaymentOperation_createdBy_idx" ON "PaymentOperation"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentOperation_id_walletId_currency_key" ON "PaymentOperation"("id", "walletId", "currency");

-- CreateIndex
CREATE INDEX "PaymentAttempt_createdBy_idx" ON "PaymentAttempt"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_operationId_sequence_key" ON "PaymentAttempt"("operationId", "sequence");

-- CreateIndex
CREATE INDEX "PaymentCommand_operationId_idx" ON "PaymentCommand"("operationId");

-- CreateIndex
CREATE INDEX "PaymentCommand_attemptId_idx" ON "PaymentCommand"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentCommand_actorId_requestId_key" ON "PaymentCommand"("actorId", "requestId");

-- CreateIndex
CREATE INDEX "PaymentProviderEvent_attemptId_idx" ON "PaymentProviderEvent"("attemptId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProviderEvent_actorId_requestId_key" ON "PaymentProviderEvent"("actorId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "WalletJournal_reversalOfId_key" ON "WalletJournal"("reversalOfId");

-- CreateIndex
CREATE INDEX "WalletJournal_walletId_idx" ON "WalletJournal"("walletId");

-- CreateIndex
CREATE INDEX "WalletJournal_operationId_idx" ON "WalletJournal"("operationId");

-- CreateIndex
CREATE INDEX "WalletJournal_createdBy_idx" ON "WalletJournal"("createdBy");

-- CreateIndex
CREATE UNIQUE INDEX "WalletJournal_attemptId_stage_key" ON "WalletJournal"("attemptId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "WalletJournal_id_walletId_currency_key" ON "WalletJournal"("id", "walletId", "currency");

-- CreateIndex
CREATE INDEX "WalletEntry_walletId_id_idx" ON "WalletEntry"("walletId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "WalletEntry_journalId_account_key" ON "WalletEntry"("journalId", "account");

-- AddForeignKey
ALTER TABLE "PaymentWallet" ADD CONSTRAINT "PaymentWallet_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWallet" ADD CONSTRAINT "PaymentWallet_farmId_tenantId_fkey" FOREIGN KEY ("farmId", "tenantId") REFERENCES "Farm"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWallet" ADD CONSTRAINT "PaymentWallet_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_walletId_currency_fkey" FOREIGN KEY ("walletId", "currency") REFERENCES "PaymentWallet"("id", "currency") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PaymentOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "MarketOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_collectionId_fkey" FOREIGN KEY ("collectionId") REFERENCES "MarketCollection"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_payerOrganizationId_fkey" FOREIGN KEY ("payerOrganizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_operationId_walletId_currency_fkey" FOREIGN KEY ("operationId", "walletId", "currency") REFERENCES "PaymentOperation"("id", "walletId", "currency") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentCommand" ADD CONSTRAINT "PaymentCommand_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentCommand" ADD CONSTRAINT "PaymentCommand_operationId_fkey" FOREIGN KEY ("operationId") REFERENCES "PaymentOperation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentCommand" ADD CONSTRAINT "PaymentCommand_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletJournal" ADD CONSTRAINT "WalletJournal_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletJournal" ADD CONSTRAINT "WalletJournal_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "PaymentWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletJournal" ADD CONSTRAINT "WalletJournal_operationId_walletId_currency_fkey" FOREIGN KEY ("operationId", "walletId", "currency") REFERENCES "PaymentOperation"("id", "walletId", "currency") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletJournal" ADD CONSTRAINT "WalletJournal_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletJournal" ADD CONSTRAINT "WalletJournal_reversalOfId_fkey" FOREIGN KEY ("reversalOfId") REFERENCES "WalletJournal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_journalId_walletId_currency_fkey" FOREIGN KEY ("journalId", "walletId", "currency") REFERENCES "WalletJournal"("id", "walletId", "currency") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletEntry" ADD CONSTRAINT "WalletEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "PaymentWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Financial simulation only. No provider secrets, real funds or mutable balance.
ALTER TABLE "PaymentWallet" ADD CONSTRAINT payment_wallet_scope CHECK (
 ("farmId" IS NOT NULL AND "tenantId" IS NOT NULL AND "organizationId" IS NULL AND "scopeKey"='FARM:'||"farmId"::text)
 OR ("farmId" IS NULL AND "tenantId" IS NULL AND "organizationId" IS NOT NULL AND "scopeKey"='ORG:'||"organizationId"::text));
ALTER TABLE "PaymentWallet" ADD CONSTRAINT payment_wallet_currency CHECK(currency ~ '^[A-Z]{3}$');
ALTER TABLE "PaymentOperation" ADD CONSTRAINT payment_operation_shape CHECK (
 kind IN ('PAYMENT','SETTLEMENT','PAYOUT','REFUND') AND status IN ('PENDING','SUCCEEDED','FAILED') AND version>0 AND amount>0 AND amount::text NOT IN ('NaN','Infinity','-Infinity') AND currency ~ '^[A-Z]{3}$'
 AND ((kind='PAYMENT' AND "paymentId" IS NULL AND "orderId" IS NOT NULL AND "collectionId" IS NOT NULL AND "payerOrganizationId" IS NOT NULL AND "receiptHash" ~ '^[a-f0-9]{64}$')
 OR (kind IN ('SETTLEMENT','REFUND') AND "paymentId" IS NOT NULL AND "orderId" IS NULL AND "collectionId" IS NULL AND "payerOrganizationId" IS NULL AND "receiptHash" IS NULL)
 OR (kind='PAYOUT' AND "paymentId" IS NULL AND "orderId" IS NULL AND "collectionId" IS NULL AND "payerOrganizationId" IS NULL AND "receiptHash" IS NULL)));
CREATE UNIQUE INDEX payment_one_settlement ON "PaymentOperation"("paymentId") WHERE kind='SETTLEMENT';
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT payment_attempt_shape CHECK(sequence>0 AND status IN ('PENDING','SUCCEEDED','FAILED'));
ALTER TABLE "PaymentCommand" ADD CONSTRAINT payment_command_digest CHECK("requestHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT payment_event_digest CHECK("payloadHash" ~ '^[a-f0-9]{64}$');
ALTER TABLE "WalletEntry" ADD CONSTRAINT wallet_entry_shape CHECK(account IN ('PENDING','AVAILABLE','RESERVED','CLEARING') AND delta<>0 AND delta::text NOT IN ('NaN','Infinity','-Infinity'));
ALTER TABLE "WalletJournal" ADD CONSTRAINT wallet_journal_stage CHECK(stage IN ('CAPTURE','SETTLE','RESERVE','COMPLETE','COMPENSATE'));
CREATE SCHEMA IF NOT EXISTS myfarm_private;
CREATE FUNCTION myfarm_private.payment_journal_lock() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN PERFORM pg_advisory_xact_lock(hashtextextended('payment-wallet:'||NEW."walletId"::text,0)); RETURN NEW; END $$;
CREATE TRIGGER payment_journal_lock BEFORE INSERT ON "WalletJournal" FOR EACH ROW EXECUTE FUNCTION myfarm_private.payment_journal_lock();
CREATE FUNCTION myfarm_private.payment_journal_valid() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j public."WalletJournal"; op public."PaymentOperation"; a public."PaymentAttempt"; n integer; total numeric; f text; t text;
BEGIN
 IF TG_TABLE_NAME='WalletEntry' THEN SELECT * INTO j FROM public."WalletJournal" WHERE id=NEW."journalId";
 ELSE SELECT * INTO j FROM public."WalletJournal" WHERE id=NEW.id; END IF;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO op FROM public."PaymentOperation" WHERE id=j."operationId";
 SELECT * INTO a FROM public."PaymentAttempt" WHERE id=j."attemptId";
 IF a."operationId"<>op.id OR a."walletId"<>j."walletId" OR a.currency<>j.currency THEN RAISE EXCEPTION 'Journal parent mismatch' USING ERRCODE='23514'; END IF;
 IF j.stage='CAPTURE' AND op.kind='PAYMENT' THEN f:='CLEARING'; t:='PENDING';
 ELSIF j.stage='SETTLE' AND op.kind='SETTLEMENT' THEN f:='PENDING'; t:='AVAILABLE';
 ELSIF j.stage='RESERVE' AND op.kind IN ('PAYOUT','REFUND') THEN f:='AVAILABLE'; t:='RESERVED';
 ELSIF j.stage='COMPLETE' AND op.kind IN ('PAYOUT','REFUND') THEN f:='RESERVED'; t:='CLEARING';
 ELSIF j.stage='COMPENSATE' AND op.kind IN ('PAYOUT','REFUND') THEN f:='RESERVED'; t:='AVAILABLE';
 ELSE RAISE EXCEPTION 'Invalid journal stage' USING ERRCODE='23514'; END IF;
 SELECT count(*),sum(delta) INTO n,total FROM public."WalletEntry" WHERE "journalId"=j.id;
 IF n<>2 OR total<>0 OR NOT EXISTS(SELECT 1 FROM public."WalletEntry" WHERE "journalId"=j.id AND account=f AND delta=-op.amount) OR NOT EXISTS(SELECT 1 FROM public."WalletEntry" WHERE "journalId"=j.id AND account=t AND delta=op.amount) THEN RAISE EXCEPTION 'Unbalanced journal' USING ERRCODE='23514'; END IF;
 IF (j.stage='COMPENSATE')<>(j."reversalOfId" IS NOT NULL) OR (j.stage='COMPENSATE' AND NOT EXISTS(SELECT 1 FROM public."WalletJournal" r WHERE r.id=j."reversalOfId" AND r.stage='RESERVE' AND r."attemptId"=j."attemptId")) THEN RAISE EXCEPTION 'Invalid compensation link' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public."WalletEntry" WHERE "walletId"=j."walletId" GROUP BY account HAVING (account<>'CLEARING' AND sum(delta)<0) OR abs(sum(delta))>=10000000000000000) THEN RAISE EXCEPTION 'Invalid wallet balance' USING ERRCODE='23514'; END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_journal_valid AFTER INSERT ON "WalletJournal" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION myfarm_private.payment_journal_valid();
CREATE CONSTRAINT TRIGGER payment_entry_valid AFTER INSERT ON "WalletEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION myfarm_private.payment_journal_valid();
CREATE FUNCTION myfarm_private.payment_attempt_valid() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE a public."PaymentAttempt"; op public."PaymentOperation"; reserve_count integer; final_count integer;
BEGIN
 SELECT * INTO a FROM public."PaymentAttempt" WHERE id=NEW.id; IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO op FROM public."PaymentOperation" WHERE id=a."operationId";
 IF a.sequence=(SELECT max(sequence) FROM public."PaymentAttempt" WHERE "operationId"=op.id) AND a.status<>op.status THEN RAISE EXCEPTION 'Attempt state mismatch' USING ERRCODE='23514'; END IF;
 IF op."paymentId" IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public."PaymentOperation" p WHERE p.id=op."paymentId" AND p.kind='PAYMENT' AND p."walletId"=op."walletId" AND p.currency=op.currency AND (op.kind<>'SETTLEMENT' OR p.amount=op.amount)) THEN RAISE EXCEPTION 'Payment parent mismatch' USING ERRCODE='23514'; END IF;
 SELECT count(*) INTO reserve_count FROM public."WalletJournal" WHERE "attemptId"=a.id AND stage='RESERVE';
 SELECT count(*) INTO final_count FROM public."WalletJournal" WHERE "attemptId"=a.id AND stage<>'RESERVE';
 IF op.kind IN ('PAYOUT','REFUND') THEN
 IF reserve_count<>1 OR final_count<>(CASE WHEN a.status='PENDING' THEN 0 ELSE 1 END) OR (a.status='SUCCEEDED' AND NOT EXISTS(SELECT 1 FROM public."WalletJournal" WHERE "attemptId"=a.id AND stage='COMPLETE')) OR (a.status='FAILED' AND NOT EXISTS(SELECT 1 FROM public."WalletJournal" WHERE "attemptId"=a.id AND stage='COMPENSATE')) THEN RAISE EXCEPTION 'Incomplete outgoing posting' USING ERRCODE='23514'; END IF;
 ELSE
 IF reserve_count<>0 OR final_count<>(CASE WHEN a.status='SUCCEEDED' THEN 1 ELSE 0 END) THEN RAISE EXCEPTION 'Incomplete incoming posting' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER payment_attempt_valid AFTER INSERT OR UPDATE ON "PaymentAttempt" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION myfarm_private.payment_attempt_valid();
DO $$ DECLARE tab text; BEGIN FOREACH tab IN ARRAY ARRAY['PaymentWallet','PaymentOperation','PaymentAttempt','PaymentCommand','PaymentProviderEvent','WalletJournal','WalletEntry'] LOOP EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',tab); END LOOP; END $$;
REVOKE ALL ON FUNCTION myfarm_private.payment_journal_lock(),myfarm_private.payment_journal_valid(),myfarm_private.payment_attempt_valid() FROM PUBLIC;
