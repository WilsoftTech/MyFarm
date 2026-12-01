-- Shared backend role only; end-user isolation is enforced by current scoped services.
BEGIN;
CREATE OR REPLACE FUNCTION myfarm_private.payment_wallet_owner(wallet_id uuid,actor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."PaymentWallet" w JOIN public."User" u ON u.id=actor_id AND u.status='ACTIVE' WHERE w.id=wallet_id AND
 ((w."farmId" IS NOT NULL AND EXISTS(SELECT 1 FROM public."Farm" f JOIN public."Farmer" p ON p.id=f."ownerFarmerId" JOIN public."FarmMember" m ON m."farmId"=f.id AND m."userId"=u.id AND m.role='OWNER' AND m.status='ACTIVE' JOIN public."Membership" n ON n."userId"=u.id AND n."organizationId"=f."tenantId" AND n.role='FARMER' AND n.status='ACTIVE' WHERE f.id=w."farmId" AND f."tenantId"=w."tenantId" AND p."userId"=u.id))
 OR (w."organizationId" IS NOT NULL AND EXISTS(SELECT 1 FROM public."CooperativeMember" m JOIN public."Organization" o ON o.id=m."organizationId" AND o.kind='ORGANIZATION' WHERE m."organizationId"=w."organizationId" AND m."userId"=u.id AND m.role='MANAGER' AND m.status='ACTIVE'))));
$$;
CREATE OR REPLACE FUNCTION myfarm_private.payment_operation_actor(operation_id uuid,actor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."PaymentOperation" p WHERE p.id=operation_id AND (myfarm_private.payment_wallet_owner(p."walletId",actor_id) OR (p.kind='PAYMENT' AND EXISTS(SELECT 1 FROM public."CooperativeMember" m JOIN public."User" u ON u.id=m."userId" AND u.status='ACTIVE' WHERE m."organizationId"=p."payerOrganizationId" AND m."userId"=actor_id AND m.role IN ('MANAGER','BUYER') AND m.status='ACTIVE'))));
$$;
REVOKE ALL ON FUNCTION myfarm_private.payment_wallet_owner(uuid,uuid),myfarm_private.payment_operation_actor(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION myfarm_private.payment_wallet_owner(uuid,uuid),myfarm_private.payment_operation_actor(uuid,uuid),myfarm_private.payment_journal_lock(),myfarm_private.payment_journal_valid(),myfarm_private.payment_attempt_valid() TO myfarm_runtime;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['PaymentWallet','PaymentOperation','PaymentAttempt','PaymentCommand','PaymentProviderEvent','WalletJournal','WalletEntry'] LOOP
 EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,myfarm_runtime',tab);
 EXECUTE format('GRANT SELECT,INSERT ON %I TO myfarm_runtime',tab);
 EXECUTE format('DROP POLICY IF EXISTS myfarm_server_read ON %I',tab);
 EXECUTE format('CREATE POLICY myfarm_server_read ON %I FOR SELECT TO myfarm_runtime USING(true)',tab);
 END LOOP;
END $$;
GRANT UPDATE(status,version) ON "PaymentOperation" TO myfarm_runtime;
GRANT UPDATE(status) ON "PaymentAttempt" TO myfarm_runtime;
GRANT UPDATE(applied) ON "PaymentCommand" TO myfarm_runtime;
DROP POLICY IF EXISTS myfarm_server_create ON "PaymentWallet";
CREATE POLICY myfarm_server_create ON "PaymentWallet" FOR INSERT TO myfarm_runtime WITH CHECK(EXISTS(SELECT 1 FROM "User" WHERE id="PaymentWallet"."createdBy" AND status='ACTIVE'));
DROP POLICY IF EXISTS myfarm_server_create ON "PaymentOperation";
CREATE POLICY myfarm_server_create ON "PaymentOperation" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.payment_wallet_owner("walletId","createdBy") OR (kind='PAYMENT' AND EXISTS(SELECT 1 FROM "CooperativeMember" m JOIN "User" u ON u.id=m."userId" AND u.status='ACTIVE' WHERE m."organizationId"="PaymentOperation"."payerOrganizationId" AND m."userId"="PaymentOperation"."createdBy" AND m.status='ACTIVE' AND (m.role='MANAGER' OR m.role='BUYER'))));
DROP POLICY IF EXISTS myfarm_server_create ON "PaymentAttempt";
CREATE POLICY myfarm_server_create ON "PaymentAttempt" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.payment_operation_actor("operationId","createdBy"));
DROP POLICY IF EXISTS myfarm_server_create ON "PaymentCommand";
CREATE POLICY myfarm_server_create ON "PaymentCommand" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.payment_operation_actor("operationId","actorId") AND EXISTS(SELECT 1 FROM "PaymentAttempt" a WHERE a.id="attemptId" AND a."operationId"="PaymentCommand"."operationId"));
DROP POLICY IF EXISTS myfarm_server_create ON "PaymentProviderEvent";
CREATE POLICY myfarm_server_create ON "PaymentProviderEvent" FOR INSERT TO myfarm_runtime WITH CHECK(EXISTS(SELECT 1 FROM "PaymentCommand" c WHERE c."actorId"="PaymentProviderEvent"."actorId" AND c."requestId"="PaymentProviderEvent"."requestId" AND c."attemptId"="PaymentProviderEvent"."attemptId" AND myfarm_private.payment_operation_actor(c."operationId",c."actorId")));
DROP POLICY IF EXISTS myfarm_server_create ON "WalletJournal";
CREATE POLICY myfarm_server_create ON "WalletJournal" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.payment_operation_actor("operationId","createdBy"));
DROP POLICY IF EXISTS myfarm_server_create ON "WalletEntry";
CREATE POLICY myfarm_server_create ON "WalletEntry" FOR INSERT TO myfarm_runtime WITH CHECK(EXISTS(SELECT 1 FROM "WalletJournal" j WHERE j.id="journalId" AND j."walletId"="WalletEntry"."walletId" AND j.currency="WalletEntry".currency));
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['PaymentOperation','PaymentAttempt','PaymentCommand'] LOOP
 EXECUTE format('DROP POLICY IF EXISTS myfarm_server_update ON %I',tab);
 EXECUTE format('CREATE POLICY myfarm_server_update ON %I FOR UPDATE TO myfarm_runtime USING(true) WITH CHECK(true)',tab);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION myfarm_private.payment_transition() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='PaymentOperation' THEN
 IF NEW.version<>OLD.version+1 OR NOT ((OLD.status='PENDING' AND NEW.status IN ('SUCCEEDED','FAILED')) OR (OLD.status='FAILED' AND NEW.status='PENDING')) THEN RAISE EXCEPTION 'Invalid operation transition' USING ERRCODE='23514'; END IF;
 ELSIF TG_TABLE_NAME='PaymentAttempt' THEN
 IF OLD.status<>'PENDING' OR NEW.status NOT IN ('SUCCEEDED','FAILED') THEN RAISE EXCEPTION 'Invalid attempt transition' USING ERRCODE='23514'; END IF;
 ELSE IF OLD.applied OR NOT NEW.applied THEN RAISE EXCEPTION 'Immutable completed command' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION myfarm_private.payment_transition() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE tab text; BEGIN FOREACH tab IN ARRAY ARRAY['PaymentOperation','PaymentAttempt','PaymentCommand'] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS payment_transition ON %I',tab);
 EXECUTE format('CREATE TRIGGER payment_transition BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION myfarm_private.payment_transition()',tab);
END LOOP; END $$;
COMMIT;
