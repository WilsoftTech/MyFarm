import { farmToday } from "@/modules/farm-activities/domain/activity";
import { test,expect,type BrowserContext,type Page } from "../support/browser-test";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readProductionBrowserFixtures } from "../support/production-browser-fixtures";
let db:PrismaClient,org:string;
let seedIds:{item:string;store:string;cycle:string;enterprise:string;season:string;plot:string}|undefined;
const fixtures=()=>readProductionBrowserFixtures();
const today=()=>farmToday(new Date());
async function signIn(context:BrowserContext,who:"a"|"b"|"admin"){
 await context.clearCookies();await context.addCookies([{name:"sb-127-auth-token",value:fixtures().accounts[who].cookie,url:"http://127.0.0.1:3102",httpOnly:true,sameSite:"Lax",secure:false}]);
}
const form=(page:Page,title:string)=>page.getByRole("heading",{name:title,exact:true}).locator("..");
async function confirm(page:Page,title:string){
 const region=form(page,title);await region.getByRole("button",{name:"Review details",exact:true}).click();await expect(region.getByRole("heading",{name:"Confirm this exact review"})).toBeVisible();
 const response=page.waitForResponse(r=>r.url().endsWith("/api/v1/payments")&&r.request().method()==="POST");await region.getByRole("button",{name:"Confirm and save"}).click();expect((await response).status()).toBe(200);
}
test.beforeEach(async()=>{db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.TEST_DATABASE_URL})});org=crypto.randomUUID();seedIds=undefined;});
test.afterEach(async()=>{
 const ids=[fixtures().users.a,fixtures().users.b];
 const offers=await db.marketOffer.findMany({where:{createdBy:{in:ids}},select:{id:true}});
 const orders=await db.marketOrder.findMany({where:{offerId:{in:offers.map(o=>o.id)}},select:{id:true}});
 const wallets=await db.paymentWallet.findMany({where:{createdBy:{in:ids}}}),wids=wallets.map(w=>w.id);
 await db.walletEntry.deleteMany({where:{walletId:{in:wids}}});await db.walletJournal.deleteMany({where:{walletId:{in:wids},reversalOfId:{not:null}}});await db.walletJournal.deleteMany({where:{walletId:{in:wids}}});await db.paymentProviderEvent.deleteMany({where:{actorId:{in:ids}}});await db.paymentCommand.deleteMany({where:{actorId:{in:ids}}});await db.paymentAttempt.deleteMany({where:{walletId:{in:wids}}});await db.paymentOperation.deleteMany({where:{walletId:{in:wids},paymentId:{not:null}}});await db.paymentOperation.deleteMany({where:{walletId:{in:wids}}});await db.paymentWallet.deleteMany({where:{id:{in:wids}}});
 await db.stockMovement.deleteMany({where:{marketOrderId:{in:orders.map(o=>o.id)}}});await db.marketCollection.deleteMany({where:{orderId:{in:orders.map(o=>o.id)}}});await db.marketOrder.deleteMany({where:{id:{in:orders.map(o=>o.id)}}});
 await db.marketOffer.deleteMany({where:{id:{in:offers.map(o=>o.id)}}});await db.marketRequest.deleteMany({where:{organizationId:org}});await db.marketCommand.deleteMany({where:{actorId:{in:ids}}});
 await db.cooperativeReceipt.deleteMany({where:{organizationId:org}});await db.cooperativeMember.deleteMany({where:{organizationId:org}});await db.auditEvent.deleteMany({where:{tenantId:org}});await db.organization.deleteMany({where:{id:org}});
 if(seedIds){
  await db.stockMovement.deleteMany({where:{itemId:seedIds.item}});await db.stockAdjustment.deleteMany({where:{operation:{itemId:seedIds.item}}});await db.stockOperation.deleteMany({where:{itemId:seedIds.item}});
  await db.inventoryItem.delete({where:{id:seedIds.item}});await db.storageLocation.delete({where:{id:seedIds.store}});await db.cropCycle.delete({where:{id:seedIds.cycle}});
  await db.enterprise.delete({where:{id:seedIds.enterprise}});await db.season.delete({where:{id:seedIds.season}});await db.plot.delete({where:{id:seedIds.plot}});
 }
 await db.$disconnect();
});
async function seed(context:BrowserContext){
 const f=fixtures(),s={tenantId:f.tenants.a,farmId:f.farms.a,createdBy:f.users.a};
 const enterprise=await db.enterprise.create({data:{...s,name:"Market maize "+crypto.randomUUID(),type:"CROP"}});
 const season=await db.season.create({data:{...s,label:"Market "+crypto.randomUUID(),startDate:new Date("2026-01-01T00:00:00Z")}});
 const plot=await db.plot.create({data:{...s,id:crypto.randomUUID(),name:"Market "+crypto.randomUUID()}});
 const cycle=await db.cropCycle.create({data:{...s,enterpriseId:enterprise.id,seasonId:season.id,plotId:plot.id,cropId:"f4030005-0000-4000-8000-000000000001",cropName:"Maize",areaPlanted:"1",areaUnit:"ACRE",plantingDate:new Date("2026-01-01T00:00:00Z")}});
 const store=await db.storageLocation.create({data:{...s,name:"Market store "+crypto.randomUUID(),nameKey:crypto.randomUUID()}});
 const item=await db.inventoryItem.create({data:{...s,name:"Maize",kind:"CROP",unit:"KG",cropCycleId:cycle.id}});
 seedIds={item:item.id,store:store.id,cycle:cycle.id,enterprise:enterprise.id,season:season.id,plot:plot.id};
 await signIn(context,"a");const stock=await context.request.post(`/api/v1/farms/${f.farms.a}/stock-operations`,{headers:{Origin:"http://127.0.0.1:3102"},data:{requestId:crypto.randomUUID(),itemId:item.id,locationId:store.id,type:"ADJUSTMENT",direction:"IN",quantity:"1250",unit:"KG",occurredOn:today(),reason:"Confirmed physical market stock"}});expect(stock.status()).toBe(201);
 await signIn(context,"b");const created=await context.request.post("/api/v1/cooperatives",{headers:{Origin:"http://127.0.0.1:3102"},data:{requestId:crypto.randomUUID(),confirmed:true,organizationId:org,name:"Market buyer"}});expect(created.status()).toBe(200);
 return{item,store};
}
async function trade(context:BrowserContext){
 const {item,store}=await seed(context),f=fixtures(),base=()=>({requestId:crypto.randomUUID(),confirmed:true}),expiresAt=new Date(Date.now()+86400000).toISOString();
 async function command(data:Record<string,unknown>){const r=await context.request.post('/api/v1/market',{headers:{Origin:'http://127.0.0.1:3102'},data:{...base(),...data}});expect(r.status()).toBe(200);return (await r.json()).targetId as string;}
 await signIn(context,'a');const offer=await command({type:'PUBLISH_FARM',farmId:f.farms.a,itemId:item.id,storageLocationId:store.id,sellerName:'Synthetic seller',product:'Maize',grade:'A',district:'Rukungiri',quantity:'50',unit:'KG',unitPrice:'2000',currency:'UGX',availableOn:today(),expiresAt});
 await signIn(context,'b');const request=await command({type:'REQUEST',organizationId:org,buyerName:'Synthetic buyer',product:'Maize',grade:'A',district:'Rukungiri',quantity:'50',unit:'KG',expiresAt});
 const order=await command({type:'ACCEPT',offerId:offer,marketRequestId:request,offerVersion:1,requestVersion:1,quantity:'50',unit:'KG',unitPrice:'2000',currency:'UGX',grade:'A'});
 await signIn(context,'a');await command({type:'PROPOSE',asSide:'SELLER',orderId:order,expectedVersion:1,quantity:'50',unit:'KG',unitPrice:'2000',grade:'A',collectedOn:today(),reason:'Synthetic agreed measurement'});
 const c=await db.marketCollection.findFirstOrThrow({where:{orderId:order}});await signIn(context,'b');await command({type:'CONFIRM',asSide:'BUYER',orderId:order,collectionId:c.id,expectedVersion:2});return order;
}
test('simulated trade payment, uncertain result, settlement and exact withdrawal on mobile and desktop',async({page,context})=>{
 const order=await trade(context),f=fixtures();await page.goto(`/payments?organizationId=${org}`);
 await expect(page.getByText(/SIMULATION ONLY/)).toBeVisible();await expect(page.getByText(/No seller wallet is available/)).toBeVisible();
 await form(page,'Simulate this trade payment').getByLabel('Simulation result').selectOption('TIMEOUT');await confirm(page,'Simulate this trade payment');
 await expect(page.getByRole('heading',{name:'PAYMENT — UGX 100000 — PENDING',exact:true})).toBeVisible();await confirm(page,'Reconcile this uncertain result');
 await signIn(context,'a');await page.goto(`/payments?farmId=${f.farms.a}`);await expect(page.getByText('100000',{exact:true})).toBeVisible();await confirm(page,'Simulate settlement of this payment');
 const withdrawal=form(page,'Simulate a withdrawal');await withdrawal.getByLabel('Simulated amount').fill('20000');await withdrawal.getByRole('button',{name:'Review details',exact:true}).click();
 await context.setOffline(true);await expect(withdrawal.getByRole('button',{name:'Confirm and save'})).toBeDisabled();await context.setOffline(false);
 await page.route('**/api/v1/payments',async route=>{if(route.request().method()!=='POST')return route.continue();await route.fetch();await route.abort('failed');});await withdrawal.getByRole('button',{name:'Confirm and save'}).click();await expect(withdrawal.getByText(/Connection interrupted/)).toBeVisible();await page.unroute('**/api/v1/payments');await page.reload();
 await expect(form(page,'Simulate a withdrawal').getByText(/Recovered this tab/)).toBeVisible();const response=page.waitForResponse(r=>r.url().endsWith('/api/v1/payments')&&r.request().method()==='POST');await form(page,'Simulate a withdrawal').getByRole('button',{name:'Confirm and save'}).click();expect((await response).status()).toBe(200);
 await expect(page.getByText('80000',{exact:true})).toBeVisible();expect(await db.paymentOperation.count({where:{wallet:{farmId:f.farms.a},kind:'PAYOUT'}})).toBe(1);expect(await db.paymentOperation.count({where:{orderId:order}})).toBe(1);
 await form(page,'Simulate a withdrawal').getByLabel('Simulated amount').fill('10000');await form(page,'Simulate a withdrawal').getByLabel('Simulation result').selectOption('TIMEOUT');await confirm(page,'Simulate a withdrawal');
 await expect(page.getByText('70000',{exact:true})).toBeVisible();await form(page,'Reconcile this uncertain result').getByLabel('Simulation result').selectOption('FAILURE');await confirm(page,'Reconcile this uncertain result');await expect(page.getByText('80000',{exact:true})).toBeVisible();
 const refund=form(page,'Simulate a refund to the original payer');await refund.getByLabel('Simulated amount').fill('10000');await refund.getByLabel('Simulation result').selectOption('FAILURE');await confirm(page,'Simulate a refund to the original payer');await expect(page.getByText('80000',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'REFUND — UGX 10000 — FAILED',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.screenshot({path:`.cache/p17-final/payments-${test.info().project.name}.png`,fullPage:true});
 await signIn(context,'admin');await page.goto(`/payments?farmId=${f.farms.a}`);await expect(page).toHaveURL(/\/forbidden/);
 expect((await context.request.get(`/api/v1/payments?farmId=${f.farms.a}`)).status()).toBe(403);
});
