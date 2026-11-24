-- Phase 16: trusted shared server connection; current caller authorization in services.
-- No browser/Data API grants. These policies do not impersonate end-user RLS.
BEGIN;
REVOKE ALL ON "MarketOffer","MarketRequest","MarketOrder","MarketCollection","MarketCommand" FROM PUBLIC,anon,authenticated,myfarm_runtime;
GRANT SELECT,INSERT ON "MarketOffer","MarketRequest","MarketOrder","MarketCollection","MarketCommand" TO myfarm_runtime;
GRANT UPDATE (closed,version) ON "MarketOffer","MarketRequest" TO myfarm_runtime;
GRANT UPDATE (status,reason,version) ON "MarketOrder" TO myfarm_runtime;
GRANT UPDATE ("sellerApproved","buyerApproved","sellerActorId","buyerActorId",disputed,"receiptHash","issuedAt") ON "MarketCollection" TO myfarm_runtime;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['MarketOffer','MarketRequest','MarketOrder','MarketCollection','MarketCommand'] LOOP
 EXECUTE format('DROP POLICY IF EXISTS market_server_read ON %I',tab);
 EXECUTE format('CREATE POLICY market_server_read ON %I FOR SELECT TO myfarm_runtime USING (true)',tab);
 END LOOP;
END $$;
DROP POLICY IF EXISTS market_offer_insert ON "MarketOffer";
CREATE POLICY market_offer_insert ON "MarketOffer" FOR INSERT TO myfarm_runtime WITH CHECK (
 ("organizationId" IS NOT NULL AND myfarm_private.cooperative_member_active("createdBy","organizationId",ARRAY['MANAGER'])) OR
 ("farmId" IS NOT NULL AND EXISTS(SELECT 1 FROM "Farm" f WHERE f.id="MarketOffer"."farmId" AND f."tenantId"="MarketOffer"."tenantId" AND myfarm_private.officer_owner_active("createdBy",f.id,f."tenantId",f."ownerFarmerId"))));
DROP POLICY IF EXISTS market_request_insert ON "MarketRequest";
CREATE POLICY market_request_insert ON "MarketRequest" FOR INSERT TO myfarm_runtime WITH CHECK (myfarm_private.cooperative_member_active("createdBy","organizationId",ARRAY['MANAGER','BUYER']));
DROP POLICY IF EXISTS market_order_insert ON "MarketOrder";
CREATE POLICY market_order_insert ON "MarketOrder" FOR INSERT TO myfarm_runtime WITH CHECK (EXISTS(SELECT 1 FROM "MarketRequest" r WHERE r.id="MarketOrder"."requestId" AND myfarm_private.cooperative_member_active("MarketOrder"."createdBy",r."organizationId",ARRAY['MANAGER','BUYER'])));
DROP POLICY IF EXISTS market_collection_insert ON "MarketCollection";
CREATE POLICY market_collection_insert ON "MarketCollection" FOR INSERT TO myfarm_runtime WITH CHECK (EXISTS(SELECT 1 FROM "MarketOrder" o WHERE o.id="orderId"));
DROP POLICY IF EXISTS market_command_insert ON "MarketCommand";
CREATE POLICY market_command_insert ON "MarketCommand" FOR INSERT TO myfarm_runtime WITH CHECK (EXISTS(SELECT 1 FROM "User" u WHERE u.id="actorId" AND u.status='ACTIVE'));
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['MarketOffer','MarketRequest','MarketOrder','MarketCollection'] LOOP
 EXECUTE format('DROP POLICY IF EXISTS market_server_update ON %I',tab);
 EXECUTE format('CREATE POLICY market_server_update ON %I FOR UPDATE TO myfarm_runtime USING (true) WITH CHECK (true)',tab);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION myfarm_private.market_transition() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE allowed text[];
BEGIN
 IF TG_TABLE_NAME='MarketCollection' THEN
  IF OLD."receiptHash" IS NOT NULL THEN RAISE EXCEPTION 'Issued market receipt is immutable' USING ERRCODE='23514'; END IF;
  allowed=ARRAY['sellerApproved','buyerApproved','sellerActorId','buyerActorId','disputed','receiptHash','issuedAt'];
 ELSE
  IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'Invalid market version' USING ERRCODE='23514'; END IF;
  IF TG_TABLE_NAME='MarketOrder' THEN
   allowed=ARRAY['version','status','reason'];
   IF OLD.status='CANCELLED' OR (OLD.status='COLLECTED' AND NEW.status<>'COLLECTED') THEN RAISE EXCEPTION 'Invalid terminal order transition' USING ERRCODE='23514'; END IF;
  ELSE
   allowed=ARRAY['version','closed'];
   IF OLD.closed OR NOT NEW.closed THEN RAISE EXCEPTION 'Invalid publication transition' USING ERRCODE='23514'; END IF;
  END IF;
 END IF;
 IF (to_jsonb(NEW)-allowed) IS DISTINCT FROM (to_jsonb(OLD)-allowed) THEN RAISE EXCEPTION 'Immutable market fields changed' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION myfarm_private.market_transition() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['MarketOffer','MarketRequest','MarketOrder','MarketCollection'] LOOP
 EXECUTE format('DROP TRIGGER IF EXISTS market_transition ON %I',tab);
 EXECUTE format('CREATE TRIGGER market_transition BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION myfarm_private.market_transition()',tab);
 END LOOP;
END $$;
COMMIT;
