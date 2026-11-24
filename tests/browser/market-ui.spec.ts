import { farmToday } from "@/modules/farm-activities/domain/activity";
import { test,expect,type BrowserContext,type Page } from "../support/browser-test";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readProductionBrowserFixtures } from "../support/production-browser-fixtures";
let db:PrismaClient,org:string;
const fixtures=()=>readProductionBrowserFixtures();
const today=()=>farmToday(new Date());
async function signIn(context:BrowserContext,who:"a"|"b"|"admin"){
 await context.clearCookies();await context.addCookies([{name:"sb-127-auth-token",value:fixtures().accounts[who].cookie,url:"http://127.0.0.1:3102",httpOnly:true,sameSite:"Lax",secure:false}]);
}
const form=(page:Page,title:string)=>page.getByRole("heading",{name:title,exact:true}).locator("..");
async function confirm(page:Page,title:string){
 const region=form(page,title);await region.getByRole("button",{name:"Review details",exact:true}).click();await expect(region.getByRole("heading",{name:"Confirm this exact review"})).toBeVisible();
 const response=page.waitForResponse(r=>r.url().endsWith("/api/v1/market")&&r.request().method()==="POST");await region.getByRole("button",{name:"Confirm and save"}).click();expect((await response).status()).toBe(200);
}
test.beforeEach(async()=>{db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.TEST_DATABASE_URL})});org=crypto.randomUUID();});
test.afterEach(async()=>{
 const ids=[fixtures().users.a,fixtures().users.b];
 const offers=await db.marketOffer.findMany({where:{createdBy:{in:ids}},select:{id:true}});
 const orders=await db.marketOrder.findMany({where:{offerId:{in:offers.map(o=>o.id)}},select:{id:true}});
 await db.stockMovement.deleteMany({where:{marketOrderId:{in:orders.map(o=>o.id)}}});await db.marketCollection.deleteMany({where:{orderId:{in:orders.map(o=>o.id)}}});await db.marketOrder.deleteMany({where:{id:{in:orders.map(o=>o.id)}}});
 await db.marketOffer.deleteMany({where:{id:{in:offers.map(o=>o.id)}}});await db.marketRequest.deleteMany({where:{organizationId:org}});await db.marketCommand.deleteMany({where:{actorId:{in:ids}}});
 await db.cooperativeReceipt.deleteMany({where:{organizationId:org}});await db.cooperativeMember.deleteMany({where:{organizationId:org}});await db.auditEvent.deleteMany({where:{tenantId:org}});await db.organization.deleteMany({where:{id:org}});await db.$disconnect();
});
async function seed(context:BrowserContext){
 const f=fixtures(),s={tenantId:f.tenants.a,farmId:f.farms.a,createdBy:f.users.a};
 const enterprise=await db.enterprise.create({data:{...s,name:"Market maize "+crypto.randomUUID(),type:"CROP"}});
 const season=await db.season.create({data:{...s,label:"Market "+crypto.randomUUID(),startDate:new Date("2026-01-01T00:00:00Z")}});
 const plot=await db.plot.create({data:{...s,id:crypto.randomUUID(),name:"Market "+crypto.randomUUID()}});
 const cycle=await db.cropCycle.create({data:{...s,enterpriseId:enterprise.id,seasonId:season.id,plotId:plot.id,cropId:"f4030005-0000-4000-8000-000000000001",cropName:"Maize",areaPlanted:"1",areaUnit:"ACRE",plantingDate:new Date("2026-01-01T00:00:00Z")}});
 const store=await db.storageLocation.create({data:{...s,name:"Market store "+crypto.randomUUID(),nameKey:crypto.randomUUID()}});
 const item=await db.inventoryItem.create({data:{...s,name:"Maize",kind:"CROP",unit:"KG",cropCycleId:cycle.id}});
 await signIn(context,"a");const stock=await context.request.post(`/api/v1/farms/${f.farms.a}/stock-operations`,{headers:{Origin:"http://127.0.0.1:3102"},data:{requestId:crypto.randomUUID(),itemId:item.id,locationId:store.id,type:"ADJUSTMENT",direction:"IN",quantity:"1250",unit:"KG",occurredOn:today(),reason:"Confirmed physical market stock"}});expect(stock.status()).toBe(201);
 await signIn(context,"b");const created=await context.request.post("/api/v1/cooperatives",{headers:{Origin:"http://127.0.0.1:3102"},data:{requestId:crypto.randomUUID(),confirmed:true,organizationId:org,name:"Market buyer"}});expect(created.status()).toBe(200);
 return{item,store};
}
test("RFQ to published supply, exact reservation, joint pickup and immutable receipt",async({page,context})=>{
 const s=await seed(context),f=fixtures();const moneyBefore=await db.accountingRecord.count({where:{farmId:f.farms.a}});
 await page.goto(`/market?organizationId=${org}&section=requests`);const rfq=form(page,"Publish buyer request");
 for(const[label,value]of [["Public buyer display name","Market buyer"],["Product","Maize"],["Grade (exact label)","A"],["District (exact name)","Rukungiri"],["Quantity","20"],["Request expiry","2026-12-31T18:00"]])await rfq.getByLabel(label,{exact:true}).fill(value);
 await rfq.getByLabel("Quantity unit").selectOption("TONNE");await confirm(page,"Publish buyer request");
 await signIn(context,"a");await page.goto(`/market?farmId=${f.farms.a}`);const offer=form(page,"Publish confirmed produce");
 await offer.getByLabel("Recorded produce",{exact:true}).selectOption(s.item.id);await offer.getByLabel("Store",{exact:true}).selectOption(s.store.id);
 for(const[label,value]of [["Public seller display name","Consenting farmer"],["Product","Maize"],["Grade (exact label)","A"],["District (exact name)","Rukungiri"],["Quantity","1250"],["Agreed price per kg","2000"],["Available date",today()],["Offer expiry","2026-12-31T18:00"]])await offer.getByLabel(label,{exact:true}).fill(value);
 await confirm(page,"Publish confirmed produce");
 await expect(page.getByRole("heading",{name:/Maize.*A.*Consenting farmer/})).toBeVisible();
 await page.screenshot({path:`.cache/phase16-final/market-seller-${test.info().project.name}.png`,fullPage:true});
 await signIn(context,"b");await page.goto(`/market?organizationId=${org}&section=requests`);await expect(page.getByText("Matching unreserved supply: 1250 kg = 1.25 tonnes")).toBeVisible();
 await page.goto(`/market?organizationId=${org}`);const accept=form(page,"Accept offer and reserve stock");await accept.getByLabel("Quantity",{exact:true}).fill("1250");
 await accept.getByRole("button",{name:"Review details"}).click();
 await page.route("**/api/v1/market",async route=>{if(route.request().method()!=="POST")return route.continue();await route.fetch();await route.abort("failed");});
 await accept.getByRole("button",{name:"Confirm and save"}).click();await expect(accept.getByText(/Connection interrupted/)).toBeVisible();await page.unroute("**/api/v1/market");await page.reload();
 expect(await db.marketOrder.count({where:{request:{organizationId:org}}})).toBe(1);
 await page.goto(`/market?organizationId=${org}&section=orders`);await expect(page.getByText("Status: reserved",{exact:true})).toBeVisible();
 await signIn(context,"a");await page.goto(`/market?farmId=${f.farms.a}&section=orders`);const pickup=form(page,"Propose collection");
 for(const[label,value]of [["Quantity","1249.5"],["Collection date",today()],["Collection or correction reason","Exact joint scale measurement"]])await pickup.getByLabel(label,{exact:true}).fill(value);
 await confirm(page,"Propose collection");await expect(page.getByText("Status: collection",{exact:true})).toBeVisible();
 await signIn(context,"b");await page.goto(`/market?organizationId=${org}&section=orders`);await expect(form(page,"Confirm exact collection")).toContainText("1249.5 kg");await confirm(page,"Confirm exact collection");
 await expect(page.getByText("Status: collected",{exact:true})).toBeVisible();await expect(page.getByText(/Receipt hash:/)).toBeVisible();
 const order=await db.marketOrder.findFirstOrThrow({where:{request:{organizationId:org}}});expect(await db.stockMovement.count({where:{marketOrderId:order.id}})).toBe(1);
 expect(await db.accountingRecord.count({where:{farmId:f.farms.a}})).toBe(moneyBefore);
 await page.screenshot({path:`.cache/phase16-final/market-buyer-${test.info().project.name}.png`,fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test("market review survives response loss/reload; other accounts and offline writes are refused",async({page,context})=>{
 await seed(context);await page.goto(`/market?organizationId=${org}&section=requests`);const rfq=form(page,"Publish buyer request");
 for(const[label,value]of [["Public buyer display name","Recovery buyer"],["Product","Maize"],["Grade (exact label)","A"],["District (exact name)","Rukungiri"],["Quantity","1"],["Request expiry","2026-12-31T18:00"]])await rfq.getByLabel(label,{exact:true}).fill(value);
 await rfq.getByRole("button",{name:"Review details"}).click();
 await page.route("**/api/v1/market",async route=>{if(route.request().method()!=="POST")return route.continue();await route.fetch();await route.abort("failed");});
 await rfq.getByRole("button",{name:"Confirm and save"}).click();await expect(rfq.getByText(/Connection interrupted/)).toBeVisible();await page.unroute("**/api/v1/market");await page.reload();await expect(form(page,"Publish buyer request").getByText(/Recovered this tab/)).toBeVisible();
 await context.setOffline(true);await expect(form(page,"Publish buyer request").getByRole("button",{name:"Confirm and save"})).toBeDisabled();await context.setOffline(false);
 const response=page.waitForResponse(r=>r.url().endsWith("/api/v1/market")&&r.request().method()==="POST");await form(page,"Publish buyer request").getByRole("button",{name:"Confirm and save"}).click();expect((await response).status()).toBe(200);expect(await db.marketRequest.count({where:{organizationId:org}})).toBe(1);
 await signIn(context,"admin");await page.goto(`/market?organizationId=${org}&section=orders`);await expect(page).toHaveURL(/\/forbidden/);
 const denial=await context.request.get(`/api/v1/market?organizationId=${org}`);expect(denial.status()).toBe(403);
 await context.clearCookies();const anon=await context.request.get(`/api/v1/market?organizationId=${org}`);expect(anon.status()).toBe(401);
});
