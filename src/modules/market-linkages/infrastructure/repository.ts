import "server-only";
import { createHash } from "node:crypto";
import { Prisma, type PrismaClient, type MarketOffer } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { activeAccount, member } from "@/modules/cooperatives/infrastructure/access";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { moneyString, moneyUnits, normalizeCurrency } from "@/modules/farm-accounting/domain/money";
import { procurementTotal } from "@/modules/cooperatives/domain/operations";
import { quantityUnits } from "@/modules/harvest-inventory/domain/harvest";
import { marketQuantityKg } from "../domain/availability";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import type { MarketCommand, MarketRepository, MarketReceipt } from "../contracts/market";
import { farmSourceKey, orgSourceKey, marketNow } from "./holds";
import { seller, lockSource, stockAvailable, type Tx } from "./sources";
import { readMarket } from "./queries";
import { accept, authorizeSide, changeOrder } from "./trading";
const bad = () => { throw new FoundationError("INVALID_INPUT"); };
async function sourceForPublication(tx: Tx, actor: string, cmd: Extract<MarketCommand,{type:"PUBLISH_FARM"|"PUBLISH_ORG"}>, now: Date) {
  const fields = { sellerName:cmd.sellerName,product:cmd.product,grade:cmd.grade,district:cmd.district,quantity:marketQuantityKg(cmd.quantity,cmd.unit),unitPrice:moneyString(moneyUnits(cmd.unitPrice)),currency:cmd.currency,availableOn:new Date(cmd.availableOn+"T00:00:00Z"),expiresAt:new Date(cmd.expiresAt),createdBy:actor };
  if (!normalizeCurrency(cmd.currency)) bad();
  procurementTotal(fields.quantity,fields.unitPrice,"KG");
  if (fields.expiresAt <= now || farmToday(new Date(fields.expiresAt.getTime()-1)) < cmd.availableOn) bad();
  let data: Prisma.MarketOfferUncheckedCreateInput;
  if(cmd.type==="PUBLISH_FARM") {
    const farm = await ownerFarm(tx,actor,cmd.farmId);
    const item = await tx.inventoryItem.findFirst({where:{id:cmd.itemId,farmId:farm.id,tenantId:farm.tenantId,kind:"CROP",unit:"KG"}});
    const location = await tx.storageLocation.findFirst({where:{id:cmd.storageLocationId,farmId:farm.id,tenantId:farm.tenantId}});
    if(!item||!location||item.name!==cmd.product||farm.district!==cmd.district) throw new FoundationError("FORBIDDEN");
    data={...fields,farmId:farm.id,tenantId:farm.tenantId,itemId:item.id,storageLocationId:location.id,sourceKey:farmSourceKey(item.id,location.id),location:location.name};
  } else {
    await member(tx,actor,cmd.organizationId,["MANAGER"]);
    const lot = await tx.cooperativeLot.findFirst({where:{id:cmd.lotId,organizationId:cmd.organizationId,unit:"KG"}});
    if(!lot||lot.product!==cmd.product||lot.grade!==cmd.grade) throw new FoundationError("FORBIDDEN");
    data={...fields,organizationId:cmd.organizationId,lotId:lot.id,sourceKey:orgSourceKey(lot.id,cmd.location),location:cmd.location};
  }
  // A provisional typed source is never persisted before authority/stock checks.
  const provisional: MarketOffer={...data,id:crypto.randomUUID(),organizationId:data.organizationId??null,farmId:data.farmId??null,tenantId:data.tenantId??null,itemId:data.itemId??null,storageLocationId:data.storageLocationId??null,lotId:data.lotId??null,quantity:new Prisma.Decimal(fields.quantity),unitPrice:new Prisma.Decimal(fields.unitPrice),availableOn:fields.availableOn,expiresAt:fields.expiresAt,closed:false,version:1,createdAt:now};
  return {data,provisional};
}
export function marketRepository(db: PrismaClient): MarketRepository {
  return { read:(actor,scope,section,cursor)=>readMarket(db,actor,scope,section,cursor), command:(actor,cmd)=>db.$transaction(async tx=>{
    // Lock ordering: market coordinator -> organization (sorted) -> stock item.
    // Existing ledgers acquire only their own source lock and then inspect holds.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'myfarm:market'},0))::text`;
    await activeAccount(tx,actor);
    let now=await marketNow(tx);
    let offer: MarketOffer|null=null;
    const order = "orderId" in cmd ? await tx.marketOrder.findUnique({where:{id:cmd.orderId},include:{offer:true,request:true}}) : null;
    if("orderId" in cmd && !order) throw new FoundationError("FORBIDDEN");
    if(order) offer=order.offer;
    else if("offerId" in cmd) offer=await tx.marketOffer.findUnique({where:{id:cmd.offerId}});
    if("offerId" in cmd && !offer) throw new FoundationError("FORBIDDEN");
    const publication = cmd.type==="PUBLISH_FARM"||cmd.type==="PUBLISH_ORG" ? await sourceForPublication(tx,actor,cmd,now) : null;
    if(publication) offer=publication.provisional;
    const orgs = new Set<string>();
    if(offer?.organizationId) orgs.add(offer.organizationId);
    if("organizationId" in cmd)orgs.add(cmd.organizationId);
    if(order)orgs.add(order.request.organizationId);
    if(cmd.type==="ACCEPT"||cmd.type==="CLOSE_REQUEST") {
      const rfq=await tx.marketRequest.findUnique({where:{id:cmd.marketRequestId}});
      if(!rfq)throw new FoundationError("FORBIDDEN"); orgs.add(rfq.organizationId);
    }
    for(const org of [...orgs].sort())await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${"cooperative:"+org},0))::text`;
    if(offer)await lockSource(tx,offer);
    // Time-dependent authority must be current after waiting for source locks.
    now=await marketNow(tx);
    // Recheck authority after waiting, including on all successful replays.
    if(order&&"asSide" in cmd)await authorizeSide(tx,actor,order,cmd.asSide);
    else if(cmd.type==="ACCEPT") {
      const rfq=await tx.marketRequest.findUniqueOrThrow({where:{id:cmd.marketRequestId}}); await member(tx,actor,rfq.organizationId,["MANAGER","BUYER"]);
    } else if(offer)await seller(tx,actor,offer);
    else if(cmd.type==="REQUEST")await member(tx,actor,cmd.organizationId,["MANAGER","BUYER"]);
    else if(cmd.type==="CLOSE_REQUEST") {
      const rfq=await tx.marketRequest.findUniqueOrThrow({where:{id:cmd.marketRequestId}}); await member(tx,actor,rfq.organizationId,["MANAGER","BUYER"]);
    }
    const digest=createHash("sha256").update(JSON.stringify(cmd)).digest("hex");
    const prior=await tx.marketCommand.findUnique({where:{actorId_requestId:{actorId:actor,requestId:cmd.requestId}}});
    if(prior) { if(prior.requestHash!==digest)throw new FoundationError("CONFLICT"); return {targetId:prior.targetId,version:prior.targetVersion}; }
    let result: MarketReceipt;
    if(publication) {
      if(publication.provisional.expiresAt<=now)bad();
      if(await tx.marketOffer.findFirst({where:{sourceKey:publication.provisional.sourceKey,closed:false,expiresAt:{gt:now}}}))throw new FoundationError("CONFLICT");
      if(quantityUnits(publication.provisional.quantity.toString())>await stockAvailable(tx,publication.provisional,now))throw new FoundationError("CONFLICT");
      const row=await tx.marketOffer.create({data:publication.data}); result={targetId:row.id,version:1};
    } else if(cmd.type==="REQUEST") {
      if(new Date(cmd.expiresAt)<=now)bad();
      const row=await tx.marketRequest.create({data:{organizationId:cmd.organizationId,createdBy:actor,buyerName:cmd.buyerName,product:cmd.product,grade:cmd.grade,district:cmd.district,quantity:marketQuantityKg(cmd.quantity,cmd.unit),expiresAt:new Date(cmd.expiresAt)}}); result={targetId:row.id,version:1};
    } else if(cmd.type==="CLOSE_OFFER") {
      if(!offer||offer.version!==cmd.expectedVersion||offer.closed)throw new FoundationError("CONFLICT");
      await tx.marketOffer.update({where:{id:offer.id},data:{closed:true,version:{increment:1}}}); result={targetId:offer.id,version:offer.version+1};
    } else if(cmd.type==="CLOSE_REQUEST") {
      const row=await tx.marketRequest.updateMany({where:{id:cmd.marketRequestId,version:cmd.expectedVersion,closed:false},data:{closed:true,version:{increment:1}}});
      if(row.count!==1)throw new FoundationError("CONFLICT"); result={targetId:cmd.marketRequestId,version:cmd.expectedVersion+1};
    } else if(cmd.type==="ACCEPT")result=await accept(tx,actor,cmd,now,offer!);
    else if("orderId" in cmd&&order)result=await changeOrder(tx,actor,order,cmd,now);
    else throw new FoundationError("INVALID_INPUT");
    const tenantId=offer?.organizationId??offer?.tenantId??("organizationId" in cmd?cmd.organizationId:orgs.values().next().value);
    if(!tenantId)throw new FoundationError("CONFLICT");
    if(await claimCommandReceipt(tx,{actorId:actor,tenantId,requestId:cmd.requestId,action:"MARKET_"+cmd.type,targetId:result.targetId})!==null)throw new FoundationError("CONFLICT");
    await tx.marketCommand.create({data:{actorId:actor,requestId:cmd.requestId,requestHash:digest,payload:{contract:"market-command-v1",command:cmd},targetId:result.targetId,targetVersion:result.version}});
    return result;
  },{timeout:30_000}) };
}
