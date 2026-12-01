-- Synthetic catalog only. Shared server role; repositories enforce current end-user scope.
BEGIN;
CREATE OR REPLACE FUNCTION myfarm_private.partner_application_current(application_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."PartnerApplication" a JOIN public."EconomicProfileConsent" c ON c.id=a."consentId"
 JOIN public."User" u ON u.id=a."recipientId" AND u.status='ACTIVE'
 JOIN public."FinancialPartner" p ON p.id=a."partnerId" AND p.status='SIMULATION' AND p.code='MYFARM_TEST_PARTNER' AND p."reviewVersion"='Q29_SIM_V1' AND a.product=ANY(p.capabilities)
 WHERE a.id=application_id AND myfarm_private.profile_owner(a."farmId",a."ownerId") AND c."revokedAt" IS NULL AND c."expiresAt">clock_timestamp()
 AND c."ownerId"=a."ownerId" AND c."recipientId"=a."recipientId" AND c."snapshotId"=a."snapshotId" AND c."farmId"=a."farmId" AND c."tenantId"=a."tenantId");
$$;
REVOKE ALL ON FUNCTION myfarm_private.partner_application_current(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION myfarm_private.partner_application_current(uuid) TO myfarm_runtime;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['FinancialPartner','PartnerApplication','PartnerOffer','PartnerOfferAcceptance','PartnerStatusEvent','PartnerCommand'] LOOP
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,myfarm_runtime',tab);
  EXECUTE format('GRANT SELECT ON %I TO myfarm_runtime',tab);
  EXECUTE format('DROP POLICY IF EXISTS myfarm_server_read ON %I',tab);
  EXECUTE format('CREATE POLICY myfarm_server_read ON %I FOR SELECT TO myfarm_runtime USING(true)',tab);
 END LOOP;
END $$;
GRANT INSERT ON "PartnerApplication","PartnerOffer","PartnerOfferAcceptance","PartnerStatusEvent","PartnerCommand" TO myfarm_runtime;
GRANT UPDATE(status,version,"attemptCount","lastAttemptAt") ON "PartnerApplication" TO myfarm_runtime;
DROP POLICY IF EXISTS myfarm_server_create ON "PartnerApplication";
CREATE POLICY myfarm_server_create ON "PartnerApplication" FOR INSERT TO myfarm_runtime WITH CHECK (
 myfarm_private.profile_owner("farmId","ownerId") AND EXISTS(SELECT 1 FROM "EconomicProfileConsent" c JOIN "User" u ON u.id=c."recipientId" AND u.status='ACTIVE'
 WHERE c.id="PartnerApplication"."consentId" AND c."revokedAt" IS NULL AND c."expiresAt">clock_timestamp())
 AND EXISTS(SELECT 1 FROM "FinancialPartner" p WHERE p.id="PartnerApplication"."partnerId" AND p.status='SIMULATION' AND p."reviewVersion"='Q29_SIM_V1' AND "PartnerApplication".product=ANY(p.capabilities)));
DROP POLICY IF EXISTS myfarm_server_update ON "PartnerApplication";
CREATE POLICY myfarm_server_update ON "PartnerApplication" FOR UPDATE TO myfarm_runtime USING(myfarm_private.profile_owner("farmId","ownerId")) WITH CHECK(myfarm_private.profile_owner("farmId","ownerId"));
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['PartnerOffer','PartnerOfferAcceptance'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS myfarm_server_create ON %I',tab);
  EXECUTE format('CREATE POLICY myfarm_server_create ON %I FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","ownerId") AND myfarm_private.partner_application_current("applicationId"))',tab);
 END LOOP;
END $$;
DROP POLICY IF EXISTS myfarm_server_create ON "PartnerStatusEvent";
CREATE POLICY myfarm_server_create ON "PartnerStatusEvent" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","ownerId"));
DROP POLICY IF EXISTS myfarm_server_create ON "PartnerCommand";
CREATE POLICY myfarm_server_create ON "PartnerCommand" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","actorId"));
CREATE OR REPLACE FUNCTION myfarm_private.partner_application_version() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF NEW.version<>OLD.version+1 OR NEW."attemptCount"<OLD."attemptCount" OR NEW."attemptCount">OLD."attemptCount"+1 THEN RAISE EXCEPTION 'Invalid partner application version' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION myfarm_private.partner_application_version() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS partner_application_version ON "PartnerApplication";
CREATE TRIGGER partner_application_version BEFORE UPDATE ON "PartnerApplication" FOR EACH ROW EXECUTE FUNCTION myfarm_private.partner_application_version();
COMMIT;
