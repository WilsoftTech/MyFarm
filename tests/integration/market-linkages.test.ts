import { farmToday } from "@/modules/farm-activities/domain/activity";
import { beforeAll, afterAll, describe, it, expect } from "vitest";
import { Client } from "pg";
import { inventoryFixture } from "../support/inventory-fixture";
import { MarketService } from "@/modules/market-linkages/application/market";
import { marketRepository } from "@/modules/market-linkages/infrastructure/repository";
import { CooperativeService } from "@/modules/cooperatives/application/cooperative";
import { cooperativeRepository } from "@/modules/cooperatives/infrastructure/repository";
import { StockService } from "@/modules/harvest-inventory/application/stock";
import { stockRepository } from "@/modules/harvest-inventory/infrastructure/stock-repository";
import { farmExportRepository } from "@/modules/farm-export/infrastructure/export-repository";
import { registryRepository } from "@/modules/farmer-registry/infrastructure/repository";
const base=()=>({requestId:crypto.randomUUID(),confirmed:true as const});
const expires=()=>new Date(Date.now()+7*86400000).toISOString();
const today=()=>farmToday(new Date());
describe("Phase 16 market against isolated PostgreSQL",()=>{
 let f:Awaited<ReturnType<typeof inventoryFixture>>,g:typeof f,seller:MarketService,buyer:MarketService,stock:StockService,fc:CooperativeService,gc:CooperativeService;
 let buyerOrg:string,sellerOrg:string,share:string;
 beforeAll(async()=>{
  f=await inventoryFixture();g=await inventoryFixture();
  seller=new MarketService(f.auth,marketRepository(f.runtime));buyer=new MarketService(g.auth,marketRepository(g.runtime));
  stock=new StockService(f.auth,registryRepository(f.runtime),stockRepository(f.runtime));
  fc=new CooperativeService(f.auth,cooperativeRepository(f.runtime));gc=new CooperativeService(g.auth,cooperativeRepository(g.runtime));
  buyerOrg=crypto.randomUUID();sellerOrg=crypto.randomUUID();
  await gc.create({...base(),organizationId:buyerOrg,name:"Business buyer"});await fc.create({...base(),organizationId:sellerOrg,name:"Produce cooperative"});
  const invite=await fc.relationship(sellerOrg,{...base(),type:"INVITE",userId:g.scope.actorId,role:"FARMER"});
  await gc.relationship(sellerOrg,{...base(),type:"ACCEPT",memberId:invite.targetId,expectedVersion:1});
  share=(await gc.relationship(sellerOrg,{...base(),type:"SHARE",farmId:g.scope.farmId,shareProduction:true,shareLocation:false})).targetId;
 },120000);
 afterAll(async()=>{
  if(!f)return;
  const offers=await f.owner.marketOffer.findMany({where:{createdBy:{in:[f.scope.actorId,g.scope.actorId]}},select:{id:true}});
  const requests=await f.owner.marketRequest.findMany({where:{createdBy:{in:[f.scope.actorId,g.scope.actorId]}},select:{id:true}});
  const orders=await f.owner.marketOrder.findMany({where:{OR:[{offerId:{in:offers.map(o=>o.id)}},{requestId:{in:requests.map(o=>o.id)}}]},select:{id:true}});
  await f.owner.stockMovement.deleteMany({where:{marketOrderId:{in:orders.map(o=>o.id)}}});
  await f.owner.marketCollection.deleteMany({where:{orderId:{in:orders.map(o=>o.id)}}});await f.owner.marketOrder.deleteMany({where:{id:{in:orders.map(o=>o.id)}}});
  await f.owner.marketCommand.deleteMany({where:{actorId:{in:[f.scope.actorId,g.scope.actorId]}}});await f.owner.marketOffer.deleteMany({where:{id:{in:offers.map(o=>o.id)}}});await f.owner.marketRequest.deleteMany({where:{id:{in:requests.map(o=>o.id)}}});
  for(const organizationId of [buyerOrg,sellerOrg]){
   for(const table of ["CooperativeReceipt","CooperativeEntry","CooperativeForecast","CooperativeLot","CooperativeShare","CooperativeMember"])await f.owner.$executeRawUnsafe('DELETE FROM "'+table+'" WHERE "organizationId"=$1::uuid',organizationId);
   await f.owner.auditEvent.deleteMany({where:{tenantId:organizationId}});await f.owner.organization.delete({where:{id:organizationId}});
  }
  await f.owner.auditEvent.deleteMany({where:{actorId:{in:[f.scope.actorId,g.scope.actorId]}}});await f.cleanup();await g.cleanup();
 });
 async function supply(quantity="10",expiry=expires()){
  const store=await f.harvest.createLocation(f.scope.farmId,{requestId:crypto.randomUUID(),name:"Market "+crypto.randomUUID()});
  const harvest=await f.harvest.record(f.scope.farmId,{...f.command(),quantity,lossQuantity:"0",storageLocationId:store.storageLocationId});
  const cmd={...base(),type:"PUBLISH_FARM",farmId:f.scope.farmId,itemId:harvest.itemId,storageLocationId:store.storageLocationId,sellerName:"Consenting farmer",product:"Maize",grade:"A",district:"Rukungiri",quantity,unit:"KG",unitPrice:"2000",currency:"UGX",availableOn:today(),expiresAt:expiry};
  const offer=await seller.command(cmd);return{offer,cmd,harvest,store};
 }
 async function demand(quantity="20",unit="KG",extra:Record<string,unknown>={}){return buyer.command({...base(),type:"REQUEST",organizationId:buyerOrg,buyerName:"Business buyer",product:"Maize",grade:"A",district:"Rukungiri",quantity,unit,expiresAt:expires(),...extra});}
 const acceptance=(offerId:string,requestId:string,quantity="10")=>({...base(),type:"ACCEPT",offerId,marketRequestId:requestId,offerVersion:1,requestVersion:1,quantity,unit:"KG",unitPrice:"2000",currency:"UGX",grade:"A"});
 async function ordered(){const s=await supply(),r=await demand();const order=await buyer.command(acceptance(s.offer.targetId,r.targetId));return{...s,r,order};}
 const propose=(orderId:string,expectedVersion=1,extra:Record<string,unknown>={})=>({...base(),type:"PROPOSE",asSide:"SELLER",orderId,expectedVersion,quantity:"9",unit:"KG",unitPrice:"2000",grade:"A",collectedOn:today(),reason:"Jointly measured at pickup",...extra});
 async function latest(orderId:string){return f.owner.marketCollection.findFirstOrThrow({where:{orderId},orderBy:{sequence:"desc"}});}
 async function collect(){const o=await ordered();await seller.command(propose(o.order.targetId));const c=await latest(o.order.targetId);const cmd={...base(),type:"CONFIRM",asSide:"BUYER",orderId:o.order.targetId,collectionId:c.id,expectedVersion:2};await buyer.command(cmd);return{...o,c,cmd};}
 it("matches 1250 kg = 1.25 tonnes against a 20-tonne buyer request",async()=>{
  const s=await supply("1250"),r=await demand("20","TONNE");
  const view=await buyer.read({organizationId:buyerOrg},"requests");expect(view.requests.find(x=>x.id===r.targetId)).toMatchObject({quantity:"20000",matchingKilograms:"1250",matchingTonnes:"1.25"});
  await seller.command({...base(),type:"CLOSE_OFFER",offerId:s.offer.targetId,expectedVersion:1});
 });
 it("enforces current ownership, nested source scope and strict input",async()=>{
  const s=await supply();await expect(buyer.command({...s.cmd,...base()})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(seller.command({...s.cmd,...base(),storageLocationId:g.location.storageLocationId})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(seller.command({...s.cmd,...base(),actorId:g.scope.actorId})).rejects.toMatchObject({code:"INVALID_INPUT"});
  await expect(buyer.read({farmId:f.scope.farmId})).rejects.toMatchObject({code:"FORBIDDEN"});
 });
 it("publishes only confirmed stock and prevents duplicate live offers for a bucket",async()=>{
  const s=await supply();await expect(seller.command({...s.cmd,...base()})).rejects.toMatchObject({code:"CONFLICT"});
  await seller.command({...base(),type:"CLOSE_OFFER",offerId:s.offer.targetId,expectedVersion:1});
  await expect(seller.command({...s.cmd,...base(),quantity:"10.000001"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(seller.command({...s.cmd,...base(),expiresAt:"2026-01-01T00:00:00Z"})).rejects.toMatchObject({code:"INVALID_INPUT"});
 });
 it("replays one acceptance exactly and rejects changed request bodies",async()=>{
  const s=await supply(),r=await demand(),cmd=acceptance(s.offer.targetId,r.targetId);
  const [a,b]=await Promise.all([buyer.command(cmd),buyer.command(cmd)]);expect(a).toEqual(b);
  expect(await f.owner.marketOrder.count({where:{offerId:s.offer.targetId}})).toBe(1);
  await expect(buyer.command({...cmd,quantity:"9"})).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("serializes racing orders without overselling a source",async()=>{
  const s=await supply(),a=await demand(),b=await demand();
  const result=await Promise.allSettled([buyer.command(acceptance(s.offer.targetId,a.targetId,"7")),buyer.command(acceptance(s.offer.targetId,b.targetId,"7"))]);
  expect(result.filter(r=>r.status==="fulfilled")).toHaveLength(1);
 });
 it("serializes competing offers against one buyer request demand",async()=>{
  const a=await supply(),b=await supply(),r=await demand("10");
  const result=await Promise.allSettled([buyer.command(acceptance(a.offer.targetId,r.targetId,"7")),buyer.command(acceptance(b.offer.targetId,r.targetId,"7"))]);expect(result.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 });
 it("does not rank grades or match other products or districts",async()=>{
  const s=await supply();for(const extra of [{grade:"B"},{product:"Beans"},{district:"Kabale"}]){const r=await demand("20","KG",extra);await expect(buyer.command(acceptance(s.offer.targetId,r.targetId))).rejects.toMatchObject({code:"CONFLICT"});}
 });
 it("requires exact accepted price, currency, grade and versions",async()=>{
  const s=await supply(),r=await demand();for(const extra of [{unitPrice:"2001"},{currency:"USD"},{grade:"B"},{offerVersion:2},{requestVersion:2}])await expect(buyer.command({...acceptance(s.offer.targetId,r.targetId),...extra})).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("protects farm loss, transfer, adjustment and source reversal paths",async()=>{
  const o=await ordered();const common={requestId:crypto.randomUUID(),itemId:o.harvest.itemId,locationId:o.store.storageLocationId,quantity:"1",unit:"KG",occurredOn:today(),reason:"Cannot remove held stock"};
  const category=await f.owner.transactionCategory.findFirstOrThrow({where:{kind:"REVENUE",active:true}});
  for(const type of ["SALE","LOSS","TRANSFER","ADJUSTMENT"]){await expect(stock.post(f.scope.farmId,{...common,requestId:crypto.randomUUID(),type,...(type==="TRANSFER"?{destinationLocationId:f.location.storageLocationId}:{}),...(type==="ADJUSTMENT"?{direction:"OUT"}:{}),...(type==="SALE"?{sale:{categoryId:category.id,amount:"2000",currency:"UGX"}}:{})})).rejects.toMatchObject({code:"CONFLICT"});}
  await expect(stock.reverse(f.scope.farmId,{requestId:crypto.randomUUID(),confirmed:true,targetType:"HARVEST",targetId:o.harvest.harvestId,occurredOn:today(),reason:"Cannot reverse held harvest"})).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("allows cancellation before collection and immediately releases the unused hold",async()=>{
  const o=await ordered();await buyer.command({...base(),type:"CANCEL",asSide:"BUYER",orderId:o.order.targetId,expectedVersion:1,reason:"Pickup no longer needed"});
  await buyer.command(acceptance(o.offer.targetId,o.r.targetId));expect(await f.owner.marketOrder.count({where:{offerId:o.offer.targetId,status:"RESERVED"}})).toBe(1);
 });
 it("requires two distinct parties and issues one immutable receipt/stock release",async()=>{
  const o=await collect();const row=await latest(o.order.targetId);expect(row.receiptHash).toMatch(/^[0-9a-f]{64}$/);
  expect(await f.owner.stockMovement.count({where:{sourceKey:"market:"+o.order.targetId}})).toBe(1);
  expect((await f.owner.stockMovement.aggregate({where:{itemId:o.harvest.itemId,locationId:o.store.storageLocationId},_sum:{quantityDelta:true}}))._sum.quantityDelta?.toString()).toBe("1");
  await buyer.command(o.cmd);expect(await f.owner.stockMovement.count({where:{sourceKey:"market:"+o.order.targetId}})).toBe(1);
  await expect(f.runtime.marketCollection.update({where:{id:row.id},data:{disputed:true}})).rejects.toThrow();
  expect(await f.owner.accountingRecord.count({where:{farmId:f.scope.farmId}})).toBe(0);
 });
 it("blocks unilateral release after a proposal or dispute; new details require fresh approval",async()=>{
  const o=await ordered();await seller.command(propose(o.order.targetId));await buyer.command({...base(),type:"DISPUTE",asSide:"BUYER",orderId:o.order.targetId,expectedVersion:2,reason:"Scale disagreed"});
  const c=await latest(o.order.targetId);await expect(buyer.command({...base(),type:"CONFIRM",asSide:"BUYER",orderId:o.order.targetId,collectionId:c.id,expectedVersion:3})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(seller.command({...base(),type:"CANCEL",asSide:"SELLER",orderId:o.order.targetId,expectedVersion:3,reason:"Unilateral"})).rejects.toMatchObject({code:"CONFLICT"});
  await seller.command(propose(o.order.targetId,3,{grade:"Agreed after sorting",quantity:"8"}));
  expect((await latest(o.order.targetId)).buyerApproved).toBe(false);
 });
 it("resolves a disputed pickup by bilateral cancellation with no stock movement",async()=>{
  const o=await ordered();await seller.command(propose(o.order.targetId));await buyer.command({...base(),type:"DISPUTE",asSide:"BUYER",orderId:o.order.targetId,expectedVersion:2,reason:"Pickup cancelled"});
  await seller.command({...base(),type:"RESOLVE_CANCEL",asSide:"SELLER",orderId:o.order.targetId,expectedVersion:3,reason:"Both agree to cancel"});const c=await latest(o.order.targetId);
  await buyer.command({...base(),type:"CONFIRM",asSide:"BUYER",orderId:o.order.targetId,collectionId:c.id,expectedVersion:4});
  expect((await f.owner.marketOrder.findUniqueOrThrow({where:{id:o.order.targetId}})).status).toBe("CANCELLED");expect(await f.owner.stockMovement.count({where:{sourceKey:"market:"+o.order.targetId}})).toBe(0);
 });
 it("retains original receipts through joint corrections without a second stock deduction",async()=>{
  const o=await collect();const before=await latest(o.order.targetId);
  await seller.command(propose(o.order.targetId,3,{quantity:"9",unitPrice:"2100",grade:"Corrected grade",reason:"Corrected written grade and price"}));const correction=await latest(o.order.targetId);
  await buyer.command({...base(),type:"CONFIRM",asSide:"BUYER",orderId:o.order.targetId,collectionId:correction.id,expectedVersion:4});
  expect((await f.owner.marketCollection.findUniqueOrThrow({where:{id:before.id}})).receiptHash).toBe(before.receiptHash);
  expect((await latest(o.order.targetId)).receiptHash).not.toBe(before.receiptHash);expect(await f.owner.stockMovement.count({where:{sourceKey:"market:"+o.order.targetId}})).toBe(1);
  await expect(seller.command(propose(o.order.targetId,5,{quantity:"8"}))).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("rejects weight above reservation and rolls back invalid proposals",async()=>{
  const o=await ordered();await expect(seller.command(propose(o.order.targetId,1,{quantity:"10.000001"}))).rejects.toMatchObject({code:"INVALID_INPUT"});expect(await f.owner.marketCollection.count({where:{orderId:o.order.targetId}})).toBe(0);expect((await f.owner.marketOrder.findUniqueOrThrow({where:{id:o.order.targetId}})).version).toBe(1);
 });
 it("rechecks revoked access on command replay and hides other-party records",async()=>{
  const o=await ordered();await expect(seller.command({...base(),type:"CANCEL",asSide:"BUYER",orderId:o.order.targetId,expectedVersion:1,reason:"Forged buyer"})).rejects.toMatchObject({code:"FORBIDDEN"});
  const command={...base(),type:"CANCEL",asSide:"BUYER",orderId:o.order.targetId,expectedVersion:1,reason:"Done"};await buyer.command(command);
  const m=await f.owner.cooperativeMember.findFirstOrThrow({where:{organizationId:buyerOrg,userId:g.scope.actorId}});
  await f.owner.cooperativeMember.update({where:{id:m.id},data:{status:"REVOKED",version:{increment:1}}});
  try{await expect(buyer.command(command)).rejects.toMatchObject({code:"FORBIDDEN"});await expect(buyer.read({organizationId:buyerOrg},"orders")).rejects.toMatchObject({code:"FORBIDDEN"});}
  finally{await f.owner.cooperativeMember.update({where:{id:m.id},data:{status:"INVITED",version:{increment:1}}});await f.owner.cooperativeMember.update({where:{id:m.id},data:{status:"ACTIVE",version:{increment:1}}});}
 });
 it("protects cooperative stock releases, moves and acquisition reversals",async()=>{
  const lot=await fc.operation(sellerOrg,{...base(),type:"PROCURE",shareId:share,harvestId:null,product:"Maize",unit:"KG",quantity:"10",unitPrice:"1000",currency:"UGX",grade:"A",location:"Main store",occurredOn:today()});
  const offer=await seller.command({...base(),type:"PUBLISH_ORG",organizationId:sellerOrg,lotId:lot.targetId,location:"Main store",sellerName:"Cooperative",product:"Maize",grade:"A",district:"Rukungiri",quantity:"10",unit:"KG",unitPrice:"2000",currency:"UGX",availableOn:today(),expiresAt:expires()});
  const r=await demand();const order=await buyer.command(acceptance(offer.targetId,r.targetId));
  for(const command of [{type:"RELEASE",lotId:lot.targetId,location:"Main store",quantity:"1",occurredOn:today(),reason:"Held"},{type:"MOVE",lotId:lot.targetId,from:"Main store",to:"Other",quantity:"1",occurredOn:today()},{type:"REVERSE",operationId:lot.targetId,reason:"Held"}])await expect(fc.operation(sellerOrg,{...base(),...command})).rejects.toMatchObject({code:"CONFLICT"});
  await seller.command(propose(order.targetId));const c=await latest(order.targetId);await buyer.command({...base(),type:"CONFIRM",asSide:"BUYER",orderId:order.targetId,collectionId:c.id,expectedVersion:2});
  expect((await f.owner.cooperativeEntry.aggregate({where:{lotId:lot.targetId,kind:"STOCK"},_sum:{quantityDelta:true}}))._sum.quantityDelta?.toString()).toBe("1");
  await expect(fc.operation(sellerOrg,{...base(),type:"REVERSE",operationId:order.targetId,reason:"Cannot undo a joint trade alone"})).rejects.toMatchObject({code:"FORBIDDEN"});
  const ordinary=await fc.operation(sellerOrg,{...base(),type:"RELEASE",lotId:lot.targetId,location:"Main store",quantity:"0.5",occurredOn:today(),reason:"MARKET_COLLECTION"});
  await fc.operation(sellerOrg,{...base(),type:"REVERSE",operationId:ordinary.targetId,reason:"Correct this ordinary release; a label is not an order link"});
 });
 it("projects only commercial buyer fields and bilateral trade history",async()=>{
  const view=await buyer.read({organizationId:buyerOrg},"offers");expect(JSON.stringify(view)).not.toMatch(/farmId|tenantId|authSubject|phone|AccountingRecord|harvestId|shareId/);
  expect((await seller.read({farmId:f.scope.farmId},"orders")).orders.length).toBeGreaterThan(0);
  await expect(buyer.read({organizationId:sellerOrg},"orders")).rejects.toMatchObject({code:"FORBIDDEN"});
 });
 it("serializes a racing legacy depletion and a new market hold",async()=>{
  const s=await supply(),r=await demand();
  const result=await Promise.allSettled([buyer.command(acceptance(s.offer.targetId,r.targetId,"7")),stock.post(f.scope.farmId,{requestId:crypto.randomUUID(),itemId:s.harvest.itemId,locationId:s.store.storageLocationId,type:"LOSS",quantity:"7",unit:"KG",occurredOn:today(),reason:"Racing legitimate depletion"})]);
  expect(result.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 });
 it("keeps expired holds out of stock availability and hides expired publications",async()=>{
  const s=await supply(),r=await demand();
  await f.owner.marketOrder.create({data:{createdBy:g.scope.actorId,offerId:s.offer.targetId,requestId:r.targetId,quantity:"10",unitPrice:"2000",currency:"UGX",grade:"A",status:"RESERVED",holdUntil:new Date(Date.now()-1)}});
  const accepted=await buyer.command(acceptance(s.offer.targetId,r.targetId));expect(accepted.version).toBe(1);
  await seller.command({...base(),type:"CLOSE_OFFER",offerId:s.offer.targetId,expectedVersion:1});
  const original=await f.owner.marketOffer.findUniqueOrThrow({where:{id:s.offer.targetId}});
  const expired=await f.owner.marketOffer.create({data:{...original,id:crypto.randomUUID(),closed:false,version:1,availableOn:new Date("2020-01-01T00:00:00Z"),expiresAt:new Date("2020-01-02T00:00:00Z")}});
  const visible=await buyer.read({organizationId:buyerOrg},"offers");expect(visible.offers.some(x=>x.id===expired.id)).toBe(false);
  await expect(buyer.command(acceptance(expired.id,r.targetId))).rejects.toMatchObject({code:"CONFLICT"});
 });
 it("preserves holds after offer withdrawal and after a collection deadline",async()=>{
  const s=await supply(),r=await demand();
  const order=await f.owner.marketOrder.create({data:{createdBy:g.scope.actorId,offerId:s.offer.targetId,requestId:r.targetId,quantity:"10",unitPrice:"2000",currency:"UGX",grade:"A",status:"COLLECTION",holdUntil:new Date(Date.now()-86400000)}});
  await seller.command({...base(),type:"CLOSE_OFFER",offerId:s.offer.targetId,expectedVersion:1});
  await expect(stock.post(f.scope.farmId,{requestId:crypto.randomUUID(),itemId:s.harvest.itemId,locationId:s.store.storageLocationId,type:"LOSS",quantity:"1",unit:"KG",occurredOn:today(),reason:"Still reserved"})).rejects.toMatchObject({code:"CONFLICT"});
  await seller.command(propose(order.id));expect((await f.owner.marketOrder.findUniqueOrThrow({where:{id:order.id}})).status).toBe("COLLECTION");
 });
 it("rolls back receipt, stock release and audit when the final command receipt fails",async()=>{
  const o=await ordered();await seller.command(propose(o.order.targetId));const c=await latest(o.order.targetId);
  const cmd={...base(),type:"CONFIRM",asSide:"BUYER",orderId:o.order.targetId,collectionId:c.id,expectedVersion:2};
  await f.owner.$executeRawUnsafe(`CREATE FUNCTION myfarm_private.market_test_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic final receipt failure'; END $$`);
  await f.owner.$executeRawUnsafe(`REVOKE ALL ON FUNCTION myfarm_private.market_test_fail() FROM PUBLIC,anon,authenticated`);
  await f.owner.$executeRawUnsafe(`CREATE TRIGGER market_test_fail BEFORE INSERT ON "MarketCommand" FOR EACH ROW WHEN (NEW."requestId"='${cmd.requestId}'::uuid) EXECUTE FUNCTION myfarm_private.market_test_fail()`);
  try{await expect(buyer.command(cmd)).rejects.toThrow();expect((await latest(o.order.targetId)).receiptHash).toBeNull();expect(await f.owner.stockMovement.count({where:{marketOrderId:o.order.targetId}})).toBe(0);expect((await f.owner.marketOrder.findUniqueOrThrow({where:{id:o.order.targetId}})).version).toBe(2);expect(await f.owner.auditEvent.count({where:{requestId:cmd.requestId}})).toBe(0);}
  finally{await f.owner.$executeRawUnsafe('DROP TRIGGER market_test_fail ON "MarketCommand"');await f.owner.$executeRawUnsafe('DROP FUNCTION myfarm_private.market_test_fail()');}
  await buyer.command(cmd);expect(await f.owner.stockMovement.count({where:{marketOrderId:o.order.targetId}})).toBe(1);
 });
 it("exports only the owning farm's complete market and receipt history",async()=>{
  const o=await collect();const snapshot=await farmExportRepository(f.runtime).snapshot(f.scope,crypto.randomUUID());
  expect(snapshot.tables.find(t=>t.file==="market-offers.csv")?.rows.some(r=>r[0]===o.offer.targetId)).toBe(true);
  expect(snapshot.tables.find(t=>t.file==="market-orders.csv")?.rows.some(r=>r[0]===o.order.targetId)).toBe(true);
  const receipt=await latest(o.order.targetId);expect(JSON.stringify(snapshot.tables.find(t=>t.file==="market-collections.csv"))).toContain(receipt.receiptHash);
  const foreign=await farmExportRepository(g.runtime).snapshot(g.scope,crypto.randomUUID());expect(foreign.tables.find(t=>t.file==="market-orders.csv")?.rows).toEqual([]);expect(foreign.tables.find(t=>t.file==="market-offers.csv")?.rows).toEqual([]);
 });
 it("rechecks database-clock expiry after waiting for the source stock lock",async()=>{
  const s=await supply("10",new Date(Date.now()+3000).toISOString()),r=await demand();
  const lock=new Client({connectionString:process.env.TEST_DATABASE_URL});await lock.connect();await lock.query('BEGIN');
  try{
   await lock.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',["myfarm:stock-item:"+s.harvest.itemId]);
   const outcome=buyer.command(acceptance(s.offer.targetId,r.targetId)).then(value=>value,error=>error);
   await new Promise(resolve=>setTimeout(resolve,3300));await lock.query('COMMIT');
   expect(await outcome).toMatchObject({code:"CONFLICT"});expect(await f.owner.marketOrder.count({where:{offerId:s.offer.targetId}})).toBe(0);
  }finally{await lock.query('ROLLBACK');await lock.end();}
 });
 it("serializes a cooperative release racing acceptance without overselling",async()=>{
  const lot=await fc.operation(sellerOrg,{...base(),type:"PROCURE",shareId:share,harvestId:null,product:"Maize",unit:"KG",quantity:"10",unitPrice:"1000",currency:"UGX",grade:"A",location:"Race store",occurredOn:today()});
  const offer=await seller.command({...base(),type:"PUBLISH_ORG",organizationId:sellerOrg,lotId:lot.targetId,location:"Race store",sellerName:"Cooperative",product:"Maize",grade:"A",district:"Rukungiri",quantity:"10",unit:"KG",unitPrice:"2000",currency:"UGX",availableOn:today(),expiresAt:expires()});const r=await demand();
  const results=await Promise.allSettled([buyer.command(acceptance(offer.targetId,r.targetId,"7")),fc.operation(sellerOrg,{...base(),type:"RELEASE",lotId:lot.targetId,location:"Race store",quantity:"7",occurredOn:today(),reason:"Racing confirmed release"})]);expect(results.filter(x=>x.status==="fulfilled")).toHaveLength(1);
 });
 it("denies browser SQL and runtime history deletion or agreement rewriting",async()=>{
  const db=new Client({connectionString:process.env.TEST_DATABASE_URL});await db.connect();try{
   for(const role of ["anon","authenticated"]){await db.query('SET ROLE '+role);for(const table of ["MarketOffer","MarketRequest","MarketOrder","MarketCollection","MarketCommand"])await expect(db.query('SELECT * FROM "'+table+'" LIMIT 1')).rejects.toMatchObject({code:"42501"});await db.query('RESET ROLE');}
   await db.query('SET ROLE myfarm_runtime');for(const table of ["MarketCommand","MarketCollection","MarketOrder"])await expect(db.query('DELETE FROM "'+table+'" WHERE false')).rejects.toMatchObject({code:"42501"});
   await expect(db.query('UPDATE "MarketOrder" SET quantity=1 WHERE false')).rejects.toMatchObject({code:"42501"});
  }finally{await db.end();}
 });
});
