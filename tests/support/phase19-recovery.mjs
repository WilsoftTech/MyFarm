// Actual immutable partner acceptance/consent restore, only on disposable local data.
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {Client} from 'pg';
const url=process.env.TEST_DATABASE_URL,snapshot=process.env.MYFARM_PROFILE_SNAPSHOT_ID;
if(!url || !/^postgresql:\/\/[^@]+@(127\.0\.0\.1|localhost):\d+\/myfarm_phase01_test(?:\?|$)/.test(url) || !/^[a-f0-9-]{36}$/.test(snapshot||''))throw Error('Recovery requires isolated loopback test database and synthetic snapshot');
const connection=new URL(url),container=process.env.MYFARM_TEST_CONTAINER,bin=process.env.MYFARM_PG_BIN;
if(container&&!/^[a-zA-Z0-9_-]+$/.test(container))throw Error('Invalid container');
if(!container&&!bin)throw Error('Local PostgreSQL tools required');
function pg(program,database,args,input){
 const options={input,maxBuffer:64*1024*1024};
 if(container)return execFileSync('docker',['exec',...(input?['-i']:[]),container,program,'-U',decodeURIComponent(connection.username),'-d',database,...args],options);
 return execFileSync(path.join(bin,program+(process.platform==='win32'?'.exe':'')),['-h',connection.hostname,'-p',connection.port,'-U',decodeURIComponent(connection.username),'-d',database,...args],{...options,env:{...process.env,PGPASSWORD:decodeURIComponent(connection.password)}});
}
const name='myfarm_p19_restore_'+randomUUID().replaceAll('-','');
if(!/^myfarm_p19_restore_[a-f0-9]{32}$/.test(name))throw Error('Unsafe restore target');
const restoredUrl=new URL(url);restoredUrl.pathname='/'+name;
const source=new Client({connectionString:url}),restored=new Client({connectionString:restoredUrl.toString()});let created=false,connected=false;
const tables=['EconomicProfileSnapshot','EconomicProfileConsent','EconomicProfileCommand'];
const partnerTables=['PartnerApplication','PartnerOffer','PartnerOfferAcceptance','PartnerStatusEvent','PartnerCommand'];
async function capture(db){
 const rows={};for(const table of tables)rows[table]=(await db.query('SELECT * FROM "'+table+'" WHERE '+(table==='EconomicProfileSnapshot'?'id':'"snapshotId"')+'=$1 ORDER BY id',[snapshot])).rows;
 for(const table of partnerTables)rows[table]=(await db.query('SELECT * FROM "'+table+'" WHERE '+(table==='PartnerApplication'?'"snapshotId"=$1':'"applicationId" IN (SELECT id FROM "PartnerApplication" WHERE "snapshotId"=$1)')+' ORDER BY id',[snapshot])).rows;
 rows.security=(await db.query(`SELECT c.relname,c.relrowsecurity,has_table_privilege('authenticated',c.oid,'SELECT') browser,has_table_privilege('myfarm_runtime',c.oid,'SELECT') runtime FROM pg_class c WHERE c.relname=ANY($1) ORDER BY c.relname`,[[...tables,...partnerTables,'FinancialPartner']])).rows;
 rows.migrations=(await db.query('SELECT migration_name,checksum FROM "_prisma_migrations" ORDER BY migration_name')).rows;
 return rows;
}
await source.connect();
try{
 const before=await capture(source),active=before.EconomicProfileConsent.find(c=>!c.revokedAt&&new Date(c.expiresAt)>new Date());
 if(!before.PartnerOfferAcceptance.length||!before.EconomicProfileSnapshot.length||!active)throw Error('A frozen snapshot and active consent are required');
 const dump=pg('pg_dump','myfarm_phase01_test',['-Fc','--no-owner']);if(!dump.length)throw Error('Empty dump');
 await source.query('CREATE DATABASE "'+name+'"');created=true;pg('pg_restore',name,['--exit-on-error','--no-owner'],dump);await restored.connect();connected=true;
 if(JSON.stringify(before)!==JSON.stringify(await capture(restored)))throw Error('Restored economic source/security/migration mismatch');
 await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');let immutable=false;
 try{await restored.query('DELETE FROM "PartnerOfferAcceptance" WHERE id=$1',[before.PartnerOfferAcceptance[0].id]);}catch{immutable=true;}await restored.query('ROLLBACK');if(!immutable)throw Error('Restored acceptance is mutable');
 await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');let denied=false;
 try{await restored.query('DELETE FROM "EconomicProfileSnapshot" WHERE id=$1',[snapshot]);}catch{denied=true;}await restored.query('ROLLBACK');if(!denied)throw Error('Restored snapshot is mutable');
 await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');await restored.query('UPDATE "EconomicProfileConsent" SET "revokedAt"=clock_timestamp(),version=version+1 WHERE id=$1',[active.id]);await restored.query('COMMIT');
 if((await restored.query('SELECT id FROM "EconomicProfileConsent" WHERE id=$1 AND "revokedAt" IS NULL AND "expiresAt">clock_timestamp()',[active.id])).rows.length)throw Error('Restored revocation did not deny future access');
 const app=before.PartnerApplication.find(a=>a.consentId===active.id);if(!app)throw Error('No accepted application consent');
 await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');const current=(await restored.query('SELECT myfarm_private.partner_application_current($1) ok',[app.id])).rows[0].ok;await restored.query('ROLLBACK');if(current)throw Error('Restored revoked application remains accessible');
 console.log('PASS actual partner dump/restore: accepted terms, scope, frozen profile, consents, events, receipts, migration checksums and read grants preserved; acceptance immutability and revocation enforced',JSON.stringify(Object.fromEntries([...tables,...partnerTables].map(t=>[t,before[t].length]))));
}finally{if(connected)await restored.end();if(created)await source.query('DROP DATABASE "'+name+'"');await source.end();}
