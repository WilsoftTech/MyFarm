-- Phase 20 image based crop intelligence (D-P20-002). Shared server role; repositories enforce the current end user.
-- Assessments are immutable apart from a one-way photo storage mark. Shares change only by withdrawal. Reviews are
-- appended and never edited. Nothing is deleted. One transaction and re-runnable.
BEGIN;
CREATE OR REPLACE FUNCTION myfarm_private.image_farm_member(user_id uuid, farm_id uuid, tenant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."User" u JOIN public."Membership" m ON m."userId"=u.id AND m."organizationId"=tenant_id
 JOIN public."FarmMember" fm ON fm."userId"=u.id AND fm."farmId"=farm_id AND fm."tenantId"=tenant_id
 WHERE u.id=user_id AND u.status='ACTIVE' AND m.status='ACTIVE' AND m.role='FARMER' AND fm.status='ACTIVE');
$$;
REVOKE ALL ON FUNCTION myfarm_private.image_farm_member(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION myfarm_private.image_farm_member(uuid,uuid,uuid) TO myfarm_runtime;
-- The farm owner who shares, the officer currently assigned to that farm, and the assessment's stored photo.
CREATE OR REPLACE FUNCTION myfarm_private.image_share_current(share_id uuid)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public."ImageReviewShare" s WHERE s.id=share_id AND s."revokedAt" IS NULL
 AND myfarm_private.officer_assigned(s."assignmentId",s."officerId",s."farmId",s."tenantId",'DASHBOARD'));
$$;
REVOKE ALL ON FUNCTION myfarm_private.image_share_current(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION myfarm_private.image_share_current(uuid) TO myfarm_runtime;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['ImageAssessment','ImageReviewShare','ImageReview'] LOOP
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC,anon,authenticated,myfarm_runtime',tab);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO myfarm_runtime',tab);
  EXECUTE format('DROP POLICY IF EXISTS myfarm_server_read ON %I',tab);
  EXECUTE format('CREATE POLICY myfarm_server_read ON %I FOR SELECT TO myfarm_runtime USING(true)',tab);
 END LOOP;
END $$;
-- Knowledge coverage is reference data released by migration: the runtime may only read it.
REVOKE ALL ON public."ImageKnowledgeCoverage" FROM PUBLIC,anon,authenticated,myfarm_runtime;
GRANT SELECT ON public."ImageKnowledgeCoverage" TO myfarm_runtime;
DROP POLICY IF EXISTS myfarm_server_read ON public."ImageKnowledgeCoverage";
CREATE POLICY myfarm_server_read ON public."ImageKnowledgeCoverage" FOR SELECT TO myfarm_runtime USING(true);
GRANT UPDATE("storedAt") ON "ImageAssessment" TO myfarm_runtime;
GRANT UPDATE("revokedAt","revokedBy",version,"updatedAt") ON "ImageReviewShare" TO myfarm_runtime;
DROP POLICY IF EXISTS myfarm_server_create ON "ImageAssessment";
CREATE POLICY myfarm_server_create ON "ImageAssessment" FOR INSERT TO myfarm_runtime WITH CHECK(
 "storedAt" IS NULL AND myfarm_private.image_farm_member("createdBy","farmId","tenantId"));
DROP POLICY IF EXISTS myfarm_server_store ON "ImageAssessment";
CREATE POLICY myfarm_server_store ON "ImageAssessment" FOR UPDATE TO myfarm_runtime
 USING("storedAt" IS NULL AND myfarm_private.image_farm_member("createdBy","farmId","tenantId")) WITH CHECK("storedAt" IS NOT NULL);
DROP POLICY IF EXISTS myfarm_server_create ON "ImageReviewShare";
CREATE POLICY myfarm_server_create ON "ImageReviewShare" FOR INSERT TO myfarm_runtime WITH CHECK(
 "revokedAt" IS NULL AND "revokedBy" IS NULL AND version=1
 AND myfarm_private.officer_assigned("assignmentId","officerId","farmId","tenantId",'DASHBOARD')
 AND EXISTS(SELECT 1 FROM "Farm" f WHERE f.id="ImageReviewShare"."farmId" AND f."tenantId"="ImageReviewShare"."tenantId" AND myfarm_private.officer_owner_active("ImageReviewShare"."sharedBy",f.id,f."tenantId",f."ownerFarmerId"))
 AND EXISTS(SELECT 1 FROM "ImageAssessment" a WHERE a.id="ImageReviewShare"."assessmentId" AND a."storedAt" IS NOT NULL));
-- The owner can always withdraw, including after the officer's assignment has ended.
DROP POLICY IF EXISTS myfarm_server_withdraw ON "ImageReviewShare";
CREATE POLICY myfarm_server_withdraw ON "ImageReviewShare" FOR UPDATE TO myfarm_runtime USING("revokedAt" IS NULL)
 WITH CHECK("revokedAt" IS NOT NULL AND EXISTS(SELECT 1 FROM "Farm" f WHERE f.id="ImageReviewShare"."farmId" AND f."tenantId"="ImageReviewShare"."tenantId" AND myfarm_private.officer_owner_active("ImageReviewShare"."revokedBy",f.id,f."tenantId",f."ownerFarmerId")));
DROP POLICY IF EXISTS myfarm_server_create ON "ImageReview";
CREATE POLICY myfarm_server_create ON "ImageReview" FOR INSERT TO myfarm_runtime WITH CHECK(
 EXISTS(SELECT 1 FROM "ImageReviewShare" s WHERE s.id="ImageReview"."shareId" AND s."officerId"="ImageReview"."reviewerId") AND myfarm_private.image_share_current("shareId"));
CREATE OR REPLACE FUNCTION myfarm_private.image_transition() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF TG_TABLE_NAME='ImageAssessment' THEN
  IF OLD."storedAt" IS NOT NULL OR NEW."storedAt" IS NULL OR (to_jsonb(NEW)-'storedAt')<>(to_jsonb(OLD)-'storedAt') THEN RAISE EXCEPTION 'Invalid image assessment change' USING ERRCODE='23514'; END IF;
 ELSE
  IF OLD."revokedAt" IS NOT NULL OR NEW."revokedAt" IS NULL OR NEW.version<>OLD.version+1
   OR (to_jsonb(NEW)-ARRAY['revokedAt','revokedBy','version','updatedAt'])<>(to_jsonb(OLD)-ARRAY['revokedAt','revokedBy','version','updatedAt']) THEN
   RAISE EXCEPTION 'Invalid image share change' USING ERRCODE='23514';
  END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION myfarm_private.image_transition() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE tab text; BEGIN
 FOREACH tab IN ARRAY ARRAY['ImageAssessment','ImageReviewShare'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS image_transition ON %I',tab);
  EXECUTE format('CREATE TRIGGER image_transition BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION myfarm_private.image_transition()',tab);
 END LOOP;
END $$;
-- Private photos in their own namespace, so an assessment can never point at a financial record photo.
-- Writes: the assessment's creator, while the photo is not yet marked stored. Reads: an active farm member, or the
-- officer named on an open share whose assignment is still current.
CREATE OR REPLACE FUNCTION myfarm_private.image_storage_access(object_name text, write_only boolean)
RETURNS boolean LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT object_name ~ '^[0-9a-f-]{36}/image-assessments/[0-9a-f-]{36}$'
 AND EXISTS(SELECT 1 FROM auth.sessions s WHERE s.id::text=auth.jwt()->>'session_id' AND s.user_id=auth.uid() AND (s.not_after IS NULL OR s.not_after>now()))
 AND EXISTS(SELECT 1 FROM public."ImageAssessment" a JOIN public."User" u ON u."authSubject"=auth.uid() AND u.status='ACTIVE'
 WHERE a.id::text=split_part(object_name,'/',3) AND a."tenantId"::text=split_part(object_name,'/',1)
 AND ((write_only AND a."storedAt" IS NULL AND a."createdBy"=u.id AND myfarm_private.image_farm_member(u.id,a."farmId",a."tenantId"))
 OR (NOT write_only AND a."storedAt" IS NOT NULL AND (myfarm_private.image_farm_member(u.id,a."farmId",a."tenantId")
 OR EXISTS(SELECT 1 FROM public."ImageReviewShare" s WHERE s."assessmentId"=a.id AND s."officerId"=u.id AND myfarm_private.image_share_current(s.id))))));
$$;
REVOKE ALL ON FUNCTION myfarm_private.image_storage_access(text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION myfarm_private.image_storage_access(text,boolean) TO authenticated;
DROP POLICY IF EXISTS myfarm_scoped_private_read ON storage.objects;
CREATE POLICY myfarm_scoped_private_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='myfarm-private' AND (myfarm_private.myfarm_can_read_storage(name) OR myfarm_private.officer_storage_access(name,false) OR myfarm_private.image_storage_access(name,false)));
DROP POLICY IF EXISTS myfarm_scoped_private_insert ON storage.objects;
CREATE POLICY myfarm_scoped_private_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='myfarm-private' AND (myfarm_private.myfarm_can_read_storage(name) OR myfarm_private.officer_storage_access(name,true) OR myfarm_private.image_storage_access(name,true)));
COMMIT;
