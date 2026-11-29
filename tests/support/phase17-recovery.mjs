// Restore an actual active synthetic wallet, including an uncertain outgoing reservation.
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import {Client} from 'pg';
const url=process.env.TEST_DATABASE_URL,wallet=process.env.MYFARM_RECOVERY_WALLET_ID;
if(!url || !/^postgresql:\/\/[^@]+@(127\.0\.0\.1|localhost):\d+\/myfarm_phase01_test(?:\?|$)/.test(url) || !/^[a-f0-9-]{36}$/.test(wallet||''))throw Error('Recovery requires isolated loopback test database and synthetic wallet');
const connection=new URL(url),container=process.env.MYFARM_TEST_CONTAINER,bin=process.env.MYFARM_PG_BIN;
if(container&&!/^[a-zA-Z0-9_-]+$/.test(container))throw Error('Invalid container');
if(!container&&!bin)throw Error('Local PostgreSQL tools required');
function pg(program,database,args,input){
 const options={input,maxBuffer:64*1024*1024};
 if(container)return execFileSync('docker',['exec',...(input?['-i']:[]),container,program,'-U',decodeURIComponent(connection.username),'-d',database,...args],options);
 return execFileSync(path.join(bin,program+(process.platform==='win32'?'.exe':'')),['-h',connection.hostname,'-p',connection.port,'-U',decodeURIComponent(connection.username),'-d',database,...args],{...options,env:{...process.env,PGPASSWORD:decodeURIComponent(connection.password)}});
}
const name='myfarm_p17_restore_'+randomUUID().replaceAll('-','');
if(!/^myfarm_p17_restore_[a-f0-9]{32}$/.test(name))throw Error('Unsafe restore target');
const restoredUrl=new URL(url);restoredUrl.pathname='/'+name;
const source=new Client({connectionString:url}),restored=new Client({connectionString:restoredUrl.toString()});let created=false,connected=false;
const tables=['PaymentWallet','PaymentOperation','PaymentAttempt','PaymentCommand','PaymentProviderEvent','WalletJournal','WalletEntry'];
async function snapshot(db){
 const rows={};
 for(const table of tables){
  const predicate=table==='PaymentWallet'?'id=$1':table==='PaymentCommand'?'"operationId" IN (SELECT id FROM "PaymentOperation" WHERE "walletId"=$1)':table==='PaymentProviderEvent'?'"attemptId" IN (SELECT id FROM "PaymentAttempt" WHERE "walletId"=$1)':'"walletId"=$1';
  rows[table]=(await db.query('SELECT * FROM "'+table+'" WHERE '+predicate+' ORDER BY id',[wallet])).rows;
 }
 rows.security=(await db.query(`SELECT c.relname,c.relrowsecurity,has_table_privilege('authenticated',c.oid,'SELECT') browser,has_table_privilege('myfarm_runtime',c.oid,'SELECT') runtime FROM pg_class c WHERE c.relname=ANY($1) ORDER BY c.relname`,[tables])).rows;
 rows.migrations=(await db.query('SELECT migration_name,checksum FROM "_prisma_migrations" ORDER BY migration_name')).rows;
 return rows;
}
await source.connect();
try{
 const before=await snapshot(source);
 if(!before.PaymentOperation.some(o=>o.kind==='PAYOUT'&&o.status==='PENDING') || !before.WalletEntry.some(e=>e.account==='RESERVED'&&Number(e.delta)>0))throw Error('An active uncertain reservation is required');
 await source.query('CREATE DATABASE "'+name+'"');created=true;
 // Keep ACLs: the restore replays the actual runtime/browser privilege boundary.
 const securedDump=pg('pg_dump','myfarm_phase01_test',['-Fc','--no-owner']);
 if(!securedDump.length)throw Error('Empty dump');
 pg('pg_restore',name,['--exit-on-error','--no-owner'],securedDump);
 await restored.connect();connected=true;
 if(JSON.stringify(before)!==JSON.stringify(await snapshot(restored)))throw Error('Restored source/security/migration mismatch');
 await restored.query('BEGIN');await restored.query('SET LOCAL ROLE myfarm_runtime');
 let denied=false;try{await restored.query('DELETE FROM "WalletEntry" WHERE "walletId"=$1',[wallet]);}catch{denied=true;}await restored.query('ROLLBACK');if(!denied)throw Error('Restored immutable history is writable');
 const counts=Object.fromEntries(tables.map(t=>[t,before[t].length]));console.log('PASS actual payment dump/restore; active reservation, all seven source tables, migration checksums and runtime/browser security preserved',JSON.stringify(counts));
}finally{if(connected)await restored.end();if(created)await source.query('DROP DATABASE "'+name+'"');await source.end();}
