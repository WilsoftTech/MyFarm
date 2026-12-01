-- Private shared server role: current end-user ownership/consent is checked by the application.
BEGIN;
CREATE OR REPLACE FUNCTION myfarm_private.profile_owner(farm_id uuid,actor_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."Farm" f JOIN public."Farmer" p ON p.id=f."ownerFarmerId"
 JOIN public."User" u ON u.id=p."userId" AND u.status='ACTIVE'
 JOIN public."FarmMember" m ON m."farmId"=f.id AND m."tenantId"=f."tenantId" AND m."userId"=u.id AND m.role='OWNER' AND m.status='ACTIVE'
 JOIN public."Membership" n ON n."organizationId"=f."tenantId" AND n."userId"=u.id AND n.role='FARMER' AND n.status='ACTIVE'
 WHERE f.id=farm_id AND u.id=actor_id);
$$;
REVOKE ALL ON FUNCTION myfarm_private.profile_owner(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION myfarm_private.profile_owner(uuid,uuid) TO myfarm_runtime;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['EconomicProfileSnapshot','EconomicProfileConsent','EconomicProfileCommand'] LOOP
 EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,myfarm_runtime',tab);
 EXECUTE format('GRANT SELECT,INSERT ON %I TO myfarm_runtime',tab);
 EXECUTE format('DROP POLICY IF EXISTS myfarm_server_read ON %I',tab);
 EXECUTE format('CREATE POLICY myfarm_server_read ON %I FOR SELECT TO myfarm_runtime USING(true)',tab);
 END LOOP;
END $$;
DROP POLICY IF EXISTS myfarm_server_create ON "EconomicProfileSnapshot";
CREATE POLICY myfarm_server_create ON "EconomicProfileSnapshot" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","ownerId"));
DROP POLICY IF EXISTS myfarm_server_create ON "EconomicProfileConsent";
CREATE POLICY myfarm_server_create ON "EconomicProfileConsent" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","ownerId") AND EXISTS(SELECT 1 FROM "User" WHERE id="EconomicProfileConsent"."recipientId" AND status='ACTIVE'));
DROP POLICY IF EXISTS myfarm_server_create ON "EconomicProfileCommand";
CREATE POLICY myfarm_server_create ON "EconomicProfileCommand" FOR INSERT TO myfarm_runtime WITH CHECK(myfarm_private.profile_owner("farmId","actorId"));
GRANT UPDATE("revokedAt",version) ON "EconomicProfileConsent" TO myfarm_runtime;
DROP POLICY IF EXISTS myfarm_server_revoke ON "EconomicProfileConsent";
CREATE POLICY myfarm_server_revoke ON "EconomicProfileConsent" FOR UPDATE TO myfarm_runtime USING(myfarm_private.profile_owner("farmId","ownerId")) WITH CHECK(myfarm_private.profile_owner("farmId","ownerId"));
CREATE OR REPLACE FUNCTION myfarm_private.profile_revoke() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL OR NEW.version<>OLD.version+1 OR NEW."revokedAt"<OLD."createdAt" THEN RAISE EXCEPTION 'Invalid profile revocation' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION myfarm_private.profile_revoke() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS profile_revoke ON "EconomicProfileConsent";
CREATE TRIGGER profile_revoke BEFORE UPDATE ON "EconomicProfileConsent" FOR EACH ROW EXECUTE FUNCTION myfarm_private.profile_revoke();
COMMIT;
