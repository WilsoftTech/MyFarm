import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { inventoryFixture } from "../support/inventory-fixture";
import { MarketService } from "@/modules/market-linkages/application/market";
import { marketRepository } from "@/modules/market-linkages/infrastructure/repository";
import { CooperativeService } from "@/modules/cooperatives/application/cooperative";
import { cooperativeRepository } from "@/modules/cooperatives/infrastructure/repository";
import { PaymentService } from "@/modules/payments-wallet/application/payments";
import { preparePayment } from "@/modules/payments-wallet/infrastructure/repository";
import { applyPaymentEvidence } from "@/modules/payments-wallet/infrastructure/outcomes";
import { readPayments } from "@/modules/payments-wallet/infrastructure/queries";
import { observeSimulation } from "@/modules/payments-wallet/infrastructure/simulation";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import { Client } from "pg";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { farmExportRepository } from "@/modules/farm-export/infrastructure/export-repository";
import { EXPORT_FILES } from "@/modules/farm-export/domain/catalog";
const marketBase=()=>({requestId:crypto.randomUUID(),confirmed:true as const});
const base=()=>({requestId:crypto.randomUUID(),confirmed:true as const,scenario:"SUCCESS" as const});
describe("simulation payments against isolated PostgreSQL",()=>{
 let f:Awaited<ReturnType<typeof inventoryFixture>>,g:typeof f,org:string,sellerOrg:string|undefined,seller:MarketService,buyer:MarketService;
 const service=(fixture:typeof f)=>new PaymentService(fixture.auth,{prepare:(a,c)=>preparePayment(f.runtime,a,c),apply:(a,r,e)=>applyPaymentEvidence(f.runtime,a,r,e),read:(a,s,c)=>readPayments(f.runtime,a,s,c)},observeSimulation);
 beforeAll(async()=>{f=await inventoryFixture();g=await inventoryFixture();org=crypto.randomUUID();await new CooperativeService(g.auth,cooperativeRepository(g.runtime)).create({...marketBase(),organizationId:org,name:"Synthetic buyer"});seller=new MarketService(f.auth,marketRepository(f.runtime));buyer=new MarketService(g.auth,marketRepository(g.runtime));},120000);
 afterAll(async()=>{
  if(!f)return;
  const actors=[f.scope.actorId,g.scope.actorId],wallets=await f.owner.paymentWallet.findMany({where:{createdBy:{in:actors}}}),ids=wallets.map(w=>w.id);
  await f.owner.walletEntry.deleteMany({where:{walletId:{in:ids}}});
  await f.owner.walletJournal.deleteMany({where:{walletId:{in:ids},reversalOfId:{not:null}}});await f.owner.walletJournal.deleteMany({where:{walletId:{in:ids}}});
  await f.owner.paymentProviderEvent.deleteMany({where:{actorId:{in:actors}}});await f.owner.paymentCommand.deleteMany({where:{actorId:{in:actors}}});await f.owner.paymentAttempt.deleteMany({where:{walletId:{in:ids}}});
  await f.owner.paymentOperation.deleteMany({where:{walletId:{in:ids},paymentId:{not:null}}});await f.owner.paymentOperation.deleteMany({where:{walletId:{in:ids}}});await f.owner.paymentWallet.deleteMany({where:{id:{in:ids}}});
  const offers=await f.owner.marketOffer.findMany({where:{createdBy:{in:actors}},select:{id:true}}),orders=await f.owner.marketOrder.findMany({where:{offerId:{in:offers.map(x=>x.id)}},select:{id:true}}),orderIds=orders.map(x=>x.id);
  await f.owner.stockMovement.deleteMany({where:{marketOrderId:{in:orderIds}}});await f.owner.marketCollection.deleteMany({where:{orderId:{in:orderIds}}});await f.owner.marketOrder.deleteMany({where:{id:{in:orderIds}}});await f.owner.marketCommand.deleteMany({where:{actorId:{in:actors}}});await f.owner.marketOffer.deleteMany({where:{id:{in:offers.map(x=>x.id)}}});await f.owner.marketRequest.deleteMany({where:{createdBy:{in:actors}}});
  for(const organizationId of [org,...(sellerOrg?[sellerOrg]:[])]){
   for(const table of ["CooperativeReceipt","CooperativeEntry","CooperativeForecast","CooperativeLot","CooperativeShare","CooperativeMember"])await f.owner.$executeRawUnsafe('DELETE FROM "'+table+'" WHERE "organizationId"=$1::uuid',organizationId);
   await f.owner.auditEvent.deleteMany({where:{tenantId:organizationId}});await f.owner.organization.delete({where:{id:organizationId}});
  }
  await f.owner.auditEvent.deleteMany({where:{actorId:{in:actors}}});await f.cleanup();await g.cleanup();
 });
 async function receipt(){
  const store=await f.harvest.createLocation(f.scope.farmId,{requestId:crypto.randomUUID(),name:crypto.randomUUID()});const harvest=await f.harvest.record(f.scope.farmId,{...f.command(),quantity:"50",lossQuantity:"0",storageLocationId:store.storageLocationId});
  const expiresAt=new Date(Date.now()+7*86400000).toISOString();
  const offer=await seller.command({...marketBase(),type:"PUBLISH_FARM",farmId:f.scope.farmId,itemId:harvest.itemId,storageLocationId:store.storageLocationId,sellerName:"Synthetic seller",product:"Maize",grade:"A",district:"Rukungiri",quantity:"50",unit:"KG",unitPrice:"2000",currency:"UGX",availableOn:farmToday(new Date()),expiresAt});
  const request=await buyer.command({...marketBase(),type:"REQUEST",organizationId:org,buyerName:"Synthetic buyer",product:"Maize",grade:"A",district:"Rukungiri",quantity:"50",unit:"KG",expiresAt});
  const order=await buyer.command({...marketBase(),type:"ACCEPT",offerId:offer.targetId,marketRequestId:request.targetId,offerVersion:1,requestVersion:1,quantity:"50",unit:"KG",unitPrice:"2000",currency:"UGX",grade:"A"});
  await seller.command({...marketBase(),type:"PROPOSE",asSide:"SELLER",orderId:order.targetId,expectedVersion:1,quantity:"50",unit:"KG",unitPrice:"2000",grade:"A",collectedOn:farmToday(new Date()),reason:"Synthetic joint measurement"});
  const c=await f.owner.marketCollection.findFirstOrThrow({where:{orderId:order.targetId}});await buyer.command({...marketBase(),type:"CONFIRM",asSide:"BUYER",orderId:order.targetId,collectionId:c.id,expectedVersion:2});
  const issued=await f.owner.marketCollection.findUniqueOrThrow({where:{id:c.id}});
  return {...base(),type:"PAY",orderId:order.targetId,collectionId:c.id,receiptHash:issued.receiptHash,expectedAmount:"100000",currency:"UGX"};
 }
 it("holds uncertainty, settles once, reserves atomically, compensates failure and preserves immutable sources",async()=>{
  const s=service(f),b=service(g),pay={...await receipt(),scenario:"TIMEOUT"};
  await expect(s.command(pay)).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(b.command({...pay,...base(),collectionId:crypto.randomUUID()})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(b.command({...pay,...base(),expectedAmount:"99999"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(b.command({...pay,...base(),currency:"USD"})).rejects.toMatchObject({code:"CONFLICT"});
  // Market inputs are strict; payment scenario belongs only to payment commands.
  const result=await b.command(pay);expect(await b.command(pay)).toEqual(result);
  await expect(b.command({...pay,scenario:"SUCCESS"})).rejects.toMatchObject({code:"CONFLICT"});
  expect(await f.owner.walletEntry.count({where:{wallet:{farmId:f.scope.farmId}}})).toBe(0);
  let op=await f.owner.paymentOperation.findUniqueOrThrow({where:{id:result.operationId}});
  await expect(s.command({...base(),type:"RETRY",operationId:op.id,expectedVersion:op.version})).rejects.toMatchObject({code:"CONFLICT"});
  await b.command({...base(),type:"RECONCILE",operationId:op.id,expectedVersion:op.version});
  expect((await s.read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({pending:"100000",available:"0"});
  await expect(b.command({...base(),type:"PAYOUT",walletId:op.walletId,amount:"1"})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(b.read({farmId:f.scope.farmId})).rejects.toMatchObject({code:"FORBIDDEN"});
  const settlement=await s.command({...base(),type:"SETTLE",paymentId:op.id,scenario:"MISSING_EVENT"});
  expect((await s.read({farmId:f.scope.farmId})).wallets[0].available).toBe("0");
  const settling=await f.owner.paymentOperation.findUniqueOrThrow({where:{id:settlement.operationId}});
  await s.command({...base(),type:"RECONCILE",operationId:settling.id,expectedVersion:settling.version});
  await expect(s.command({...base(),type:"SETTLE",paymentId:op.id})).rejects.toMatchObject({code:"CONFLICT"});
  const withdrawal={...base(),type:"PAYOUT",walletId:op.walletId,amount:"20000"};await s.command(withdrawal);await s.command(withdrawal);
  expect((await s.read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({pending:"0",available:"80000",reserved:"0"});
  const race=await Promise.allSettled([s.command({...base(),type:"PAYOUT",walletId:op.walletId,amount:"60000",scenario:"TIMEOUT"}),s.command({...base(),type:"PAYOUT",walletId:op.walletId,amount:"60000",scenario:"TIMEOUT"})]);
  expect(race.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  expect((await s.read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({available:"20000",reserved:"60000"});
  const hold=await f.owner.paymentOperation.findFirstOrThrow({where:{walletId:op.walletId,kind:"PAYOUT",status:"PENDING"}});
  if(process.env.MYFARM_TEST_CONTAINER || process.env.MYFARM_PG_BIN){
   const output=execFileSync(process.execPath,["tests/support/phase17-recovery.mjs"],{env:{...process.env,MYFARM_RECOVERY_WALLET_ID:op.walletId},encoding:"utf8"});expect(output).toContain("PASS");mkdirSync(".cache/p17-final",{recursive:true});writeFileSync(".cache/p17-final/recovery.log",output);
  }else throw Error("Payment acceptance requires the local PostgreSQL recovery tool");
  await s.command({...base(),type:"RECONCILE",operationId:hold.id,expectedVersion:hold.version,scenario:"FAILURE"});
  expect((await s.read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({available:"80000",reserved:"0"});
  const failed=await f.owner.paymentOperation.findUniqueOrThrow({where:{id:hold.id}});await s.command({...base(),type:"RETRY",operationId:hold.id,expectedVersion:failed.version,scenario:"DECLINED"});
  expect(await f.owner.paymentAttempt.count({where:{operationId:hold.id}})).toBe(2);
  const refund={...base(),type:"REFUND",paymentId:op.id,amount:"10000"};await s.command(refund);await s.command(refund);
  expect((await s.read({farmId:f.scope.farmId})).wallets[0].available).toBe("70000");
  await expect(s.command({...base(),type:"REFUND",paymentId:op.id,amount:"100001"})).rejects.toMatchObject({code:"CONFLICT"});
  op=await f.owner.paymentOperation.findUniqueOrThrow({where:{id:op.id}});
  await expect(b.command({...base(),type:"RECONCILE",operationId:op.id,expectedVersion:op.version,scenario:"DECLINED"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(f.runtime.walletEntry.deleteMany({where:{walletId:op.walletId}})).rejects.toThrow();
  await expect(f.runtime.walletEntry.updateMany({where:{walletId:op.walletId},data:{delta:"1"}})).rejects.toThrow();
  expect(await f.owner.paymentOperation.count({where:{orderId:pay.orderId}})).toBe(1);
 },120000);
 it("rechecks ownership after dispatch and recovers the same durable reservation",async()=>{
  const wallet=await f.owner.paymentWallet.findFirstOrThrow({where:{farmId:f.scope.farmId}}),cmd={...base(),type:"PAYOUT",walletId:wallet.id,amount:"1"};
  const interrupted=new PaymentService(f.auth,{prepare:(a,c)=>preparePayment(f.runtime,a,c),apply:(a,r,e)=>applyPaymentEvidence(f.runtime,a,r,e),read:(a,s,c)=>readPayments(f.runtime,a,s,c)},async(i,s)=>{
   await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:"REVOKED"}});return observeSimulation(i,s);
  });
  try{await expect(interrupted.command(cmd)).rejects.toMatchObject({code:"FORBIDDEN"});}
  finally{await f.owner.farmMember.update({where:{farmId_userId:{farmId:f.scope.farmId,userId:f.scope.actorId}},data:{status:"ACTIVE"}});}
  const before=await f.owner.paymentCommand.findUniqueOrThrow({where:{actorId_requestId:{actorId:f.scope.actorId,requestId:cmd.requestId}}});
  expect(before.applied).toBe(false);await service(f).command(cmd);expect(await f.owner.paymentAttempt.count({where:{operationId:before.operationId}})).toBe(1);
  expect((await service(f).read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({available:"69999",reserved:"0"});
 });
 it("caps aggregate concurrent refunds at the original settled amount",async()=>{
  const pay=await service(g).command(await receipt());await service(f).command({...base(),type:"SETTLE",paymentId:pay.operationId});
  const original=await f.owner.paymentOperation.findFirstOrThrow({where:{kind:"PAYMENT",id:{not:pay.operationId},wallet:{farmId:f.scope.farmId}}});
  const results=await Promise.allSettled([service(f).command({...base(),type:"REFUND",paymentId:original.id,amount:"60000",scenario:"TIMEOUT"}),service(f).command({...base(),type:"REFUND",paymentId:original.id,amount:"60000",scenario:"TIMEOUT"})]);expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const pending=await f.owner.paymentOperation.findFirstOrThrow({where:{paymentId:original.id,kind:"REFUND",status:"PENDING"}});
  await service(f).command({...base(),type:"RECONCILE",operationId:pending.id,expectedVersion:pending.version,scenario:"FAILURE"});
  await service(f).command({...base(),type:"REFUND",paymentId:original.id,amount:"90000"});
  await expect(service(f).command({...base(),type:"REFUND",paymentId:original.id,amount:"1"})).rejects.toMatchObject({code:"CONFLICT"});
  expect((await service(f).read({farmId:f.scope.farmId})).wallets[0]).toMatchObject({available:"79999",reserved:"0"});
 });
 it("denies browser roles, immutable writes and unbalanced SQL journals",async()=>{
  const pg=new Client({connectionString:process.env.TEST_DATABASE_URL});await pg.connect();
  const tables=["PaymentWallet","PaymentOperation","PaymentAttempt","PaymentCommand","PaymentProviderEvent","WalletJournal","WalletEntry"];
  try{
   for(const table of tables){const r=await pg.query("SELECT has_table_privilege('anon',$1,'SELECT') a,has_table_privilege('authenticated',$1,'INSERT') b",['"'+table+'"']);expect(r.rows[0]).toEqual({a:false,b:false});}
   const op=await f.owner.paymentOperation.findFirstOrThrow({where:{wallet:{farmId:f.scope.farmId},kind:"PAYOUT",status:"SUCCEEDED"},include:{attempts:true}});
   await pg.query("BEGIN");
   await pg.query('INSERT INTO "WalletJournal"(id,"walletId","operationId","attemptId",currency,stage,"createdBy") VALUES($1,$2,$3,$4,$5,\'COMPENSATE\',$6)',[crypto.randomUUID(),op.walletId,op.id,op.attempts[0].id,op.currency,f.scope.actorId]);
   await expect(pg.query("COMMIT")).rejects.toThrow();await pg.query("ROLLBACK");
   expect(await f.owner.walletJournal.count({where:{operationId:op.id,stage:"COMPENSATE"}})).toBe(0);
  }finally{await pg.query("ROLLBACK");await pg.end();}
 });
 it("rejects mismatched trusted evidence and recovers one attempt after dispatch interruption",async()=>{
  const cmd=await receipt();
  const repo={prepare:(a:string,c:Parameters<typeof preparePayment>[2])=>preparePayment(f.runtime,a,c),apply:(a:string,r:string,e:unknown)=>applyPaymentEvidence(f.runtime,a,r,e),read:(a:string,s:Parameters<typeof readPayments>[2],c:string|null)=>readPayments(f.runtime,a,s,c)};
  const bad=new PaymentService(g.auth,repo,async i=>({...i,verification:"VERIFIED",status:"SUCCEEDED",amount:"1",providerReference:"Synthetic-mismatched-proof"}));
  await expect(bad.command(cmd)).rejects.toMatchObject({code:"CONFLICT"});
  const durable=await f.owner.paymentCommand.findUniqueOrThrow({where:{actorId_requestId:{actorId:g.scope.actorId,requestId:cmd.requestId}}});
  expect(await f.owner.walletJournal.count({where:{operationId:durable.operationId}})).toBe(0);
  const recovered=await service(g).command(cmd);expect(recovered.attemptId).toBe(durable.attemptId);expect(await f.owner.walletJournal.count({where:{operationId:durable.operationId}})).toBe(1);
  const attempt=await f.owner.paymentAttempt.findUniqueOrThrow({where:{id:durable.attemptId}}),op=await f.owner.paymentOperation.findUniqueOrThrow({where:{id:durable.operationId}});
  const evidence=await observeSimulation({operationId:op.id,attemptId:attempt.id,commandId:attempt.commandId,adapterId:"LOCAL_SIMULATION_V1",kind:"PAYMENT",amount:op.amount.toString(),currency:op.currency},"SUCCESS");
  await applyPaymentEvidence(f.runtime,g.scope.actorId,cmd.requestId,evidence);
  await expect(applyPaymentEvidence(f.runtime,g.scope.actorId,cmd.requestId,{...evidence,providerReference:"Changed-proof"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(seller.command({...marketBase(),type:"PROPOSE",asSide:"SELLER",orderId:cmd.orderId,expectedVersion:3,quantity:"49",unit:"KG",unitPrice:"2000",grade:"A",collectedOn:farmToday(new Date()),reason:"Must retain referenced receipt"})).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("exports source journals to the owner while withholding wallet files from other farm members",async()=>{
  const financial=EXPORT_FILES.filter(x=>x.table==="PaymentWallet"||x.scope.startsWith("wallet")).map(x=>x.file);
  const owned=await farmExportRepository(f.runtime).snapshot(f.scope,crypto.randomUUID());
  for(const file of financial)expect(owned.tables.find(x=>x.file===file)?.rows.length).toBeGreaterThan(0);
  expect(JSON.stringify(owned.tables.filter(x=>financial.includes(x.file)))).not.toContain(g.scope.actorId);
  await f.owner.membership.create({data:{organizationId:f.scope.tenantId,userId:g.scope.actorId,role:"FARMER"}});
  await f.owner.farmMember.create({data:{farmId:f.scope.farmId,tenantId:f.scope.tenantId,userId:g.scope.actorId,role:"OWNER"}});
  try{const denied=await farmExportRepository(f.runtime).snapshot({...f.scope,actorId:g.scope.actorId},crypto.randomUUID());for(const file of financial)expect(denied.tables.find(x=>x.file===file)?.rows).toEqual([]);}
  finally{await f.owner.farmMember.delete({where:{farmId_userId:{farmId:f.scope.farmId,userId:g.scope.actorId}}});await f.owner.membership.delete({where:{userId_organizationId:{userId:g.scope.actorId,organizationId:f.scope.tenantId}}});}
 });
 it("serializes receipt correction against the first payment intent",async()=>{
  const pay=await receipt();
  const results=await Promise.allSettled([service(g).command(pay),seller.command({...marketBase(),type:"PROPOSE",asSide:"SELLER",orderId:pay.orderId,expectedVersion:3,quantity:"50",unit:"KG",unitPrice:"1900",grade:"A",collectedOn:farmToday(new Date()),reason:"Racing agreed-price proposal"})]);
  expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const operation=await f.owner.paymentOperation.findUnique({where:{orderId:pay.orderId}}),latest=await f.owner.marketCollection.findFirstOrThrow({where:{orderId:pay.orderId},orderBy:{sequence:"desc"}});
  if(operation)expect(latest.id).toBe(operation.collectionId);else expect(latest.receiptHash).toBeNull();
 });
 it("settles an organization-owned sale only into that organization's manager-controlled wallet",async()=>{
  sellerOrg=crypto.randomUUID();const manager=new CooperativeService(f.auth,cooperativeRepository(f.runtime)),farmer=new CooperativeService(g.auth,cooperativeRepository(g.runtime));
  await manager.create({...marketBase(),organizationId:sellerOrg,name:"Synthetic seller cooperative"});
  const invite=await manager.relationship(sellerOrg,{...marketBase(),type:"INVITE",userId:g.scope.actorId,role:"FARMER"});await farmer.relationship(sellerOrg,{...marketBase(),type:"ACCEPT",memberId:invite.targetId,expectedVersion:1});
  const share=await farmer.relationship(sellerOrg,{...marketBase(),type:"SHARE",farmId:g.scope.farmId,shareProduction:true,shareLocation:false}),harvest=await g.harvest.record(g.scope.farmId,{...g.command(),quantity:"10",lossQuantity:"0"});
  const lot=await manager.operation(sellerOrg,{...marketBase(),type:"PROCURE",shareId:share.targetId,harvestId:harvest.harvestId,product:"Maize",unit:"KG",quantity:"10",unitPrice:"2000",currency:"UGX",grade:"A",location:"Store",occurredOn:farmToday(new Date())});
  const expiresAt=new Date(Date.now()+86400000).toISOString();
  const offer=await seller.command({...marketBase(),type:"PUBLISH_ORG",organizationId:sellerOrg,lotId:lot.targetId,location:"Store",sellerName:"Synthetic cooperative",product:"Maize",grade:"A",district:"Rukungiri",quantity:"10",unit:"KG",unitPrice:"2000",currency:"UGX",availableOn:farmToday(new Date()),expiresAt});
  const demand=await buyer.command({...marketBase(),type:"REQUEST",organizationId:org,buyerName:"Synthetic buyer",product:"Maize",grade:"A",district:"Rukungiri",quantity:"10",unit:"KG",expiresAt});
  const order=await buyer.command({...marketBase(),type:"ACCEPT",offerId:offer.targetId,marketRequestId:demand.targetId,offerVersion:1,requestVersion:1,quantity:"10",unit:"KG",unitPrice:"2000",currency:"UGX",grade:"A"});
  await seller.command({...marketBase(),type:"PROPOSE",asSide:"SELLER",orderId:order.targetId,expectedVersion:1,quantity:"10",unit:"KG",unitPrice:"2000",grade:"A",collectedOn:farmToday(new Date()),reason:"Synthetic cooperative pickup"});
  const c=await f.owner.marketCollection.findFirstOrThrow({where:{orderId:order.targetId}});await buyer.command({...marketBase(),type:"CONFIRM",asSide:"BUYER",orderId:order.targetId,collectionId:c.id,expectedVersion:2});const issued=await f.owner.marketCollection.findUniqueOrThrow({where:{id:c.id}});
  const payment=await service(g).command({...base(),type:"PAY",orderId:order.targetId,collectionId:c.id,receiptHash:issued.receiptHash,expectedAmount:"20000",currency:"UGX"});await service(f).command({...base(),type:"SETTLE",paymentId:payment.operationId});
  const view=await service(f).read({organizationId:sellerOrg});expect(view.wallets).toHaveLength(1);expect(view.wallets[0]).toMatchObject({available:"20000",pending:"0",reserved:"0"});
  await expect(service(g).read({organizationId:sellerOrg})).rejects.toMatchObject({code:"FORBIDDEN"});await expect(service(g).command({...base(),type:"PAYOUT",walletId:view.wallets[0].id,amount:"1"})).rejects.toMatchObject({code:"FORBIDDEN"});
  const membership=await f.owner.cooperativeMember.findFirstOrThrow({where:{organizationId:sellerOrg,userId:f.scope.actorId}});await f.owner.cooperativeMember.update({where:{id:membership.id},data:{status:"REVOKED",version:{increment:1}}});
  await expect(service(f).command({...base(),type:"PAYOUT",walletId:view.wallets[0].id,amount:"1"})).rejects.toMatchObject({code:"FORBIDDEN"});
 },120000);
});
