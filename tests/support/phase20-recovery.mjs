// Actual photo-check dump/restore (Phase 20), only on disposable local data.
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {Client} from 'pg';
const url=process.env.TEST_DATABASE_URL,tenant=process.env.MYFARM_IMAGE_TENANT_ID,shareId=process.env.MYFARM_IMAGE_SHARE_ID;
if(!url || !/^postgresql:\/\/[^@]+@(127\.0\.0\.1|localhost):\d+\/myfarm_phase01_test(?:\?|$)/.test(url) || !/^[a-f0-9-]{36}$/.test(tenant||'') || !/^[a-f0-9-]{36}$/.test(shareId||''))throw Error('Recovery requires isolated loopback test database and synthetic tenant and share');
const connection=new URL(url),container=process.env.MYFARM_TEST_CONTAINER,bin=process.env.MYFARM_PG_BIN;
if(container&&!/^[a-zA-Z0-9_-]+$/.test(container))throw Error('Invalid container');
if(!container&&!bin)throw Error('Local PostgreSQL tools required');
function pg(program,database,args,input){
 const options={input,maxBuffer:64*1024*1024};
 if(container)return execFileSync('docker',['exec',...(input?['-i']:[]),container,program,'-U',decodeURIComponent(connection.username),'-d',database,...args],options);
 return execFileSync(path.join(bin,program+(process.platform==='win32'?'.exe':'')),['-h',connection.hostname,'-p',connection.port,'-U',decodeURIComponent(connection.username),'-d',database,...args],{...options,env:{...process.env,PGPASSWORD:decodeURIComponent(connection.password)}});
}
const name='myfarm_p20_restore_'+randomUUID().replaceAll('-','');
if(!/^myfarm_p20_restore_[a-f0-9]{32}$/.test(name))throw Error('Unsafe restore target');
const restoredUrl=new URL(url);restoredUrl.pathname='/'+name;
const source=new Client({connectionString:url}),restored=new Client({connectionString:restoredUrl.toString()});let created=false,connected=false;
const tables=['ImageAssessment','ImageReviewShare','ImageReview'];
async function capture(db){
 const rows={};for(const table of tables)rows[table]=(await db.query('SELECT * FROM "'+table+'" WHERE "tenantId"=$1 ORDER BY id',[tenant])).rows;
 rows.coverage=(await db.query('SELECT "knowledgeVersion","conditionId",subject,"cropId","animalTypeId" FROM "ImageKnowledgeCoverage" ORDER BY 1,2,3,4,5')).rows;
 rows.receipts=(await db.query(`SELECT "requestId",action,"targetId" FROM "AuditEvent" WHERE "tenantId"=$1 AND action LIKE 'IMAGE_%' ORDER BY "requestId",action`,[tenant])).rows;
 rows.security=(await db.query(`SELECT c.relname,c.relrowsecurity,has_table_privilege('authenticated',c.oid,'SELECT') browser,has_table_privilege('myfarm_runtime',c.oid,'SELECT') runtime,has_table_privilege('myfarm_runtime',c.oid,'DELETE') del FROM pg_class c WHERE c.relname=ANY($1) ORDER BY c.relname`,[[...tables,'ImageKnowledgeCoverage']])).rows;
 rows.triggers=(await db.query(`SELECT tgname,tgrelid::regclass::text rel FROM pg_trigger WHERE NOT tgisinternal AND tgrelid::regclass::text=ANY($1) ORDER BY 1,2`,[tables.map(t=>'"'+t+'"')])).rows;
 rows.storagePolicies=(await db.query(`SELECT policyname,qual,with_check FROM pg_policies WHERE schemaname='storage' AND tablename='objects' ORDER BY 1`)).rows;
 rows.migrations=(await db.query('SELECT migration_name,checksum FROM "_prisma_migrations" ORDER BY migration_name')).rows;
 return rows;
}
async function asRuntime(sql,values){await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');try{const r=await restored.query(sql,values);await restored.query('COMMIT');return r;}catch(e){await restored.query('ROLLBACK');throw e;}}
async function refused(sql,values){try{await asRuntime(sql,values);return false;}catch{return true;}}
await source.connect();
try{
 const before=await capture(source),share=before.ImageReviewShare.find(s=>s.id===shareId&&!s.revokedAt);
 if(!share||!before.ImageReview.some(r=>r.shareId===shareId)||!before.ImageAssessment.length||!before.coverage.length||!before.triggers.length)throw Error('An open share with a review, assessments, coverage and triggers are required');
 const dump=pg('pg_dump','myfarm_phase01_test',['-Fc','--no-owner']);if(!dump.length)throw Error('Empty dump');
 await source.query('CREATE DATABASE "'+name+'"');created=true;pg('pg_restore',name,['--exit-on-error','--no-owner'],dump);await restored.connect();connected=true;
 if(JSON.stringify(before)!==JSON.stringify(await capture(restored)))throw Error('Restored photo-check rows/coverage/security/triggers/migration mismatch');
 const assessment=before.ImageAssessment.find(a=>a.id===share.assessmentId),review=before.ImageReview.find(r=>r.shareId===shareId);
 if(!(await refused('UPDATE "ImageAssessment" SET "riskClass"=\'LOW\' WHERE id=$1',[assessment.id])))throw Error('Restored assessment is mutable');
 if(!(await refused('UPDATE "ImageReview" SET note=\'Edited\' WHERE id=$1',[review.id])))throw Error('Restored review is mutable');
 if(!(await refused('DELETE FROM "ImageReviewShare" WHERE id=$1',[shareId])))throw Error('Restored share is deletable');
 if(!(await refused('DELETE FROM "ImageKnowledgeCoverage"',[])))throw Error('Restored coverage is deletable');
 if(!(await asRuntime('SELECT myfarm_private.image_share_current($1) ok',[shareId])).rows[0].ok)throw Error('Restored open share lost access');
 await asRuntime('UPDATE "ImageReviewShare" SET "revokedAt"=clock_timestamp(),"revokedBy"="sharedBy",version=version+1,"updatedAt"=clock_timestamp() WHERE id=$1',[shareId]);
 if((await asRuntime('SELECT myfarm_private.image_share_current($1) ok',[shareId])).rows[0].ok)throw Error('Restored withdrawal did not end access');
 if(!(await refused('INSERT INTO "ImageReview"(id,"tenantId","farmId","assessmentId","shareId","officerId","reviewerId",outcome,note) VALUES($1,$2,$3,$4,$5,$6,$6,\'LOOKS_REASONABLE\',\'\')',[randomUUID(),tenant,share.farmId,share.assessmentId,shareId,share.officerId])))throw Error('Restored withdrawn share accepts reviews');
 // The withdraw policy hides withdrawn rows from runtime updates (0 rows) and the trigger refuses reversal: either way it stays withdrawn.
 try{await asRuntime('UPDATE "ImageReviewShare" SET "revokedAt"=NULL,"revokedBy"=NULL,version=version+1 WHERE id=$1',[shareId]);}catch{}
 if((await restored.query('SELECT 1 FROM "ImageReviewShare" WHERE id=$1 AND "revokedAt" IS NULL',[shareId])).rows.length)throw Error('Restored withdrawal is reversible');
 console.log('PASS actual photo-check dump/restore: assessments, shares, reviews, receipts, knowledge coverage, RLS/grants, triggers, storage policies and migration checksums preserved; immutability, append-only reviews and withdrawal enforced',JSON.stringify(Object.fromEntries([...tables,'coverage','receipts'].map(t=>[t,before[t].length]))));
}finally{if(connected)await restored.end();if(created)await source.query('DROP DATABASE "'+name+'"');await source.end();}
