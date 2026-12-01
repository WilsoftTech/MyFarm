import {beforeAll,afterAll,describe,it,expect} from 'vitest';
import {inventoryFixture} from '../support/inventory-fixture';
import {EconomicProfileService} from '@/modules/economic-profile/application/profile';
import {economicProfileRepository} from '@/modules/economic-profile/infrastructure/repository';
import {buildEconomicProfile} from '@/modules/economic-profile/domain/profile';
import {profileFactsSchema} from '@/modules/economic-profile/contracts/profile';
import {profileDigest} from '@/modules/economic-profile/infrastructure/source';
import {farmToday} from '@/modules/farm-activities/domain/activity';
import {Client} from 'pg';
import {execFileSync} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {farmExportRepository} from '@/modules/farm-export/infrastructure/export-repository';
const base=()=>({requestId:crypto.randomUUID(),confirmed:true as const});
describe('economic snapshots and consent on isolated PostgreSQL',()=>{
 let f:Awaited<ReturnType<typeof inventoryFixture>>,g:typeof f,h:typeof f,s: EconomicProfileService,recipient:EconomicProfileService,outsider:EconomicProfileService,snapshotId:string,contentHash:string;
 beforeAll(async()=>{f=await inventoryFixture();g=await inventoryFixture();h=await inventoryFixture();s=new EconomicProfileService(f.auth,economicProfileRepository(f.runtime));recipient=new EconomicProfileService(g.auth,economicProfileRepository(g.runtime));outsider=new EconomicProfileService(h.auth,economicProfileRepository(h.runtime));
  for(const [kind,amount]of [['INCOME','100000'],['EXPENSE','25000']] as const){const category=await f.owner.transactionCategory.findFirstOrThrow({where:{kind:kind==='INCOME'?'REVENUE':'COST',active:true}});await f.owner.accountingRecord.create({data:{id:crypto.randomUUID(),...{farmId:f.scope.farmId,tenantId:f.scope.tenantId,createdBy:f.scope.actorId},kind,amount,currency:'UGX',categoryId:category.id,categoryName:category.name,enterpriseId:f.cycle.enterpriseId,occurredOn:new Date(farmToday(new Date())+'T00:00:00Z')}});}
  await f.harvest.record(f.scope.farmId,{...f.command(),quantity:'1000',lossQuantity:'10'});
 },120000);
 afterAll(async()=>{if(!f)return;for(const x of [f,g,h]){const user=await x.owner.user.findUniqueOrThrow({where:{id:x.scope.actorId}});await x.owner.requestCount.deleteMany({where:{subject:user.authSubject}});await x.owner.economicProfileCommand.deleteMany({where:{tenantId:x.scope.tenantId}});await x.owner.economicProfileConsent.deleteMany({where:{tenantId:x.scope.tenantId}});await x.owner.economicProfileSnapshot.deleteMany({where:{tenantId:x.scope.tenantId}});}await f.cleanup();await g.cleanup();await h.cleanup();});
 const build=()=>({...base(),type:'BUILD',farmId:f.scope.farmId,expectedAsOfDay:farmToday(new Date())});
 const grant=(extra:Record<string,unknown>={})=>({...base(),type:'GRANT',snapshotId,expectedContentHash:contentHash,recipientId:g.scope.actorId,recipientLabel:'Named reviewer',purpose:'Review recorded farm history',fields:['FINANCES'],expiresAt:new Date(Date.now()+86400000).toISOString(),...extra});
 it('captures one reproducible snapshot through racing retries with exact records and crop yield',async()=>{
  const cmd=build(),[a,b]=await Promise.all([s.command(cmd),s.command(cmd)]);expect(a).toEqual(b);snapshotId=a.snapshotId;const row=await f.owner.economicProfileSnapshot.findUniqueOrThrow({where:{id:snapshotId}});contentHash=row.contentHash;
  expect(await f.owner.economicProfileSnapshot.count({where:{farmId:f.scope.farmId}})).toBe(1);
  expect(buildEconomicProfile(profileFactsSchema.parse(row.source))).toEqual(row.body);expect(profileDigest(profileFactsSchema.parse(row.source))).toBe(row.sourceHash);
  const view=await s.read({snapshotId});expect(view.kind).toBe('SNAPSHOT');if(view.kind!=='SNAPSHOT')throw Error('Wrong view');expect(view.body.finances.periods[3].currencies[0]).toMatchObject({revenue:'100000',grossMargin:'75000'});expect(view.body.production.cycles[0].yieldPerAcre).toMatchObject({status:'AVAILABLE',value:'1000'});expect(view.body.repayment.status).toBe('UNKNOWN');
  await expect(s.command({...cmd,expectedAsOfDay:'2026-01-01'})).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('denies other farms, wrong recipients, forged scope and stale content',async()=>{
  await expect(recipient.command(build())).rejects.toMatchObject({code:'FORBIDDEN'});await expect(recipient.read({snapshotId})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(s.command(grant({expectedContentHash:'b'.repeat(64)}))).rejects.toMatchObject({code:'CONFLICT'});await expect(s.command(grant({tenantId:h.scope.tenantId}))).rejects.toMatchObject({code:'INVALID_INPUT'});await expect(s.command(grant({recipientId:crypto.randomUUID()}))).rejects.toMatchObject({code:'FORBIDDEN'});
 });
 it('discloses only selected fields to the named active recipient and audits each fetch',async()=>{
  const cmd=grant(),a=await s.command(cmd);expect(await s.command(cmd)).toEqual(a);if(!a.consentId)throw Error('No consent');
  const before=await f.owner.auditEvent.count({where:{action:'ECONOMIC_PROFILE_DISCLOSED',targetId:a.consentId}});const v=await recipient.read({shareId:a.consentId});if(v.kind!=='SHARED')throw Error('Wrong view');expect(Object.keys(v.profile).sort()).toEqual(['asOfDay','basis','finances','formulaVersion','title']);expect(JSON.stringify(v)).not.toContain(f.scope.farmId);expect(JSON.stringify(v)).not.toContain(f.scope.actorId);expect(await f.owner.auditEvent.count({where:{action:'ECONOMIC_PROFILE_DISCLOSED',targetId:a.consentId}})).toBe(before+1);
  await expect(outsider.read({shareId:a.consentId})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(recipient.command({...base(),type:'REVOKE',consentId:a.consentId,expectedVersion:1})).rejects.toMatchObject({code:'FORBIDDEN'});
  await s.command({...base(),type:'REVOKE',consentId:a.consentId,expectedVersion:1});await expect(recipient.read({shareId:a.consentId})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(s.command(cmd)).rejects.toMatchObject({code:'CONFLICT'});
 });
 it('enforces exact expiry, 30-day maximum and current owner/recipient eligibility',async()=>{
  await expect(s.command(grant({expiresAt:new Date(Date.now()-1000).toISOString()}))).rejects.toMatchObject({code:'INVALID_INPUT'});await expect(s.command(grant({expiresAt:new Date(Date.now()+31*86400000).toISOString()}))).rejects.toMatchObject({code:'INVALID_INPUT'});
  const a=await s.command(grant({expiresAt:new Date(Date.now()+1500).toISOString()}));if(!a.consentId)throw Error('No consent');
  const pg=new Client({connectionString:process.env.TEST_DATABASE_URL});await pg.connect();try{await pg.query('SELECT pg_sleep(1.6)');}finally{await pg.end();}await expect(recipient.read({shareId:a.consentId})).rejects.toMatchObject({code:'FORBIDDEN'});
  const b=await s.command(grant());if(!b.consentId)throw Error('No consent');await f.owner.user.update({where:{id:g.scope.actorId},data:{status:'SUSPENDED'}});try{await expect(recipient.read({shareId:b.consentId})).rejects.toMatchObject({code:'FORBIDDEN'});}finally{await f.owner.user.update({where:{id:g.scope.actorId},data:{status:'ACTIVE'}});}
  await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:'REVOKED'}});try{await expect(recipient.read({shareId:b.consentId})).rejects.toMatchObject({code:'FORBIDDEN'});await expect(s.read({snapshotId})).rejects.toMatchObject({code:'FORBIDDEN'});}finally{await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:'ACTIVE'}});}
 });
 it('freezes source facts and refuses mutable history/browser SQL access',async()=>{
  const row=await f.owner.economicProfileSnapshot.findUniqueOrThrow({where:{id:snapshotId}});await f.harvest.record(f.scope.farmId,{...f.command(),quantity:'2',lossQuantity:'0'});expect((await f.owner.economicProfileSnapshot.findUniqueOrThrow({where:{id:snapshotId}})).body).toEqual(row.body);
  await expect(f.runtime.economicProfileSnapshot.update({where:{id:snapshotId},data:{contentHash:'0'.repeat(64)}})).rejects.toThrow();await expect(f.runtime.economicProfileSnapshot.deleteMany({where:{id:snapshotId}})).rejects.toThrow();await expect(f.runtime.economicProfileCommand.deleteMany({where:{snapshotId}})).rejects.toThrow();
  const pg=new Client({connectionString:process.env.TEST_DATABASE_URL});await pg.connect();try{for(const table of ['EconomicProfileSnapshot','EconomicProfileConsent','EconomicProfileCommand'])expect((await pg.query("SELECT has_table_privilege('anon',$1,'SELECT') a,has_table_privilege('authenticated',$1,'INSERT') b",['"'+table+'"'])).rows[0]).toEqual({a:false,b:false});}finally{await pg.end();}
 });
 it('restores the actual frozen source, consent and request history with revocation controls',async()=>{
  await s.command(grant());
  if(!process.env.MYFARM_TEST_CONTAINER&&!process.env.MYFARM_PG_BIN)throw Error('Actual PostgreSQL recovery tools are required');
  const output=execFileSync(process.execPath,['tests/support/phase18-recovery.mjs'],{env:{...process.env,MYFARM_PROFILE_SNAPSHOT_ID:snapshotId},encoding:'utf8'});expect(output).toContain('PASS actual profile dump/restore');mkdirSync('.cache/p18-final',{recursive:true});writeFileSync('.cache/p18-final/recovery.log',output);
 },120000);
 it('rechecks consent after a blocked fetch when revocation commits first',async()=>{
  const a=await s.command(grant());if(!a.consentId)throw Error('No consent');const key='economic-profile:'+f.scope.farmId;
  const pg=new Client({connectionString:process.env.TEST_DATABASE_URL});await pg.connect();
  async function waiting(n:number){for(let i=0;i<200;i++){const r=await pg.query("SELECT count(*)::int n FROM pg_locks WHERE locktype='advisory' AND NOT granted AND classid=((hashtextextended($1,0)>>32)&4294967295)::oid AND objid=(hashtextextended($1,0)&4294967295)::oid",[key]);if(r.rows[0].n>=n)return;await new Promise(resolve=>setTimeout(resolve,10));}throw Error('Expected blocked profile operations');}
  try{await pg.query('BEGIN');await pg.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);const revoked=s.command({...base(),type:'REVOKE',consentId:a.consentId,expectedVersion:1});await waiting(1);
   const fetched=recipient.read({shareId:a.consentId}).then(value=>({value,error:null}),error=>({value:null,error}));await waiting(2);await pg.query('COMMIT');await revoked;const result=await fetched;expect(result.value).toBeNull();expect(result.error).toMatchObject({code:'FORBIDDEN'});
  }finally{await pg.query('ROLLBACK');await pg.end();}
 },10000);
 it('exports only the actual owner snapshots and withholds profile files from other farm members',async()=>{
  const owned=await farmExportRepository(f.runtime).snapshot(f.scope,crypto.randomUUID());expect(owned.tables.find(x=>x.file==='economic-profile-snapshots.csv')?.rows.length).toBeGreaterThan(0);
  const text=JSON.stringify(owned.tables.filter(x=>x.file.startsWith('economic-profile')));expect(text).not.toContain(g.scope.actorId);expect(text).not.toContain('sourceCheckpoint');
  await f.owner.membership.create({data:{organizationId:f.scope.tenantId,userId:g.scope.actorId,role:'FARMER'}});await f.owner.farmMember.create({data:{farmId:f.scope.farmId,tenantId:f.scope.tenantId,userId:g.scope.actorId,role:'OWNER'}});
  try{const other=await farmExportRepository(f.runtime).snapshot({...f.scope,actorId:g.scope.actorId},crypto.randomUUID());for(const row of other.tables.filter(x=>x.file.startsWith('economic-profile')))expect(row.rows).toEqual([]);}finally{await f.owner.farmMember.delete({where:{farmId_userId:{farmId:f.scope.farmId,userId:g.scope.actorId}}});await f.owner.membership.delete({where:{userId_organizationId:{userId:g.scope.actorId,organizationId:f.scope.tenantId}}});}
 });
 it('limits repeated sensitive disclosures with the existing approved request-count infrastructure',async()=>{
  const a=await s.command(grant());if(!a.consentId)throw Error('No consent');const user=await f.owner.user.findUniqueOrThrow({where:{id:g.scope.actorId}});
  await f.owner.requestCount.createMany({data:Array.from({length:120},()=>({id:crypto.randomUUID(),subject:user.authSubject,action:'ECONOMIC_PROFILE_READ',occurredAt:new Date()}))});
  try{await expect(recipient.read({shareId:a.consentId})).rejects.toMatchObject({code:'RATE_LIMITED'});}finally{await f.owner.requestCount.deleteMany({where:{subject:user.authSubject,action:'ECONOMIC_PROFILE_READ'}});}
 });
 it('rechecks owner access after source capture and lock waits, rolling back a revoked build',async()=>{
  const cmd=build(),key='economic-profile:'+f.scope.farmId,pg=new Client({connectionString:process.env.TEST_DATABASE_URL});await pg.connect();
  try{await pg.query('BEGIN');await pg.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[key]);const attempted=s.command(cmd).then(value=>({value,error:null}),error=>({value:null,error}));
   let blocked=false;for(let i=0;i<200;i++){const r=await pg.query("SELECT count(*)::int n FROM pg_locks WHERE locktype='advisory' AND NOT granted AND classid=((hashtextextended($1,0)>>32)&4294967295)::oid AND objid=(hashtextextended($1,0)&4294967295)::oid",[key]);if(r.rows[0].n){blocked=true;break;}await new Promise(resolve=>setTimeout(resolve,10));}expect(blocked).toBe(true);
   await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:'REVOKED'}});await pg.query('COMMIT');const result=await attempted;expect(result.value).toBeNull();expect(result.error).toMatchObject({code:'FORBIDDEN'});expect(await f.owner.economicProfileCommand.count({where:{actorId:f.scope.actorId,requestId:cmd.requestId}})).toBe(0);
  }finally{await pg.query('ROLLBACK');await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:'ACTIVE'}});await pg.end();}
 },10000);
});
