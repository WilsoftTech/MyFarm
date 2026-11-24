import "server-only";
import type { PrismaClient, Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { member, activeAccount } from "@/modules/cooperatives/infrastructure/access";
import { procurementTotal } from "@/modules/cooperatives/domain/operations";
import { quantityString, quantityUnits } from "@/modules/harvest-inventory/domain/harvest";
import { aggregateAvailableKilograms } from "../domain/availability";
import { effectiveStatus } from "../domain/trade";
import type { MarketScope, MarketSection, MarketView } from "../contracts/market";
import { offerAvailable, committedQuantity } from "./trading";
import { marketNow } from "./holds";
export function readMarket(db:PrismaClient, actorId:string, scope:MarketScope, section:MarketSection, cursor:string|null):Promise<MarketView> {
 return db.$transaction(async tx=>{
  await activeAccount(tx,actorId);
  const canBuy="organizationId" in scope;
  const role=canBuy?(await member(tx,actorId,scope.organizationId,["MANAGER","BUYER"])).role:null;
  const scopeLabel="farmId" in scope?(await ownerFarm(tx,actorId,scope.farmId)).name:(await tx.organization.findUniqueOrThrow({where:{id:scope.organizationId},select:{name:true}})).name;
  const canSell=!canBuy||role==="MANAGER", now=await marketNow(tx);
  const own:Prisma.MarketOfferWhereInput="organizationId" in scope?{organizationId:scope.organizationId}:{farmId:scope.farmId};
  const result:MarketView={actorId,scope,scopeLabel,section,canBuy,canSell,asOf:now.toISOString(),nextCursor:null,offers:[],requests:[],orders:[],items:[],stores:[],lots:[],locations:[],buyerRequests:[]};
  if(section==="offers"&&canSell){
   if("farmId" in scope){
    const items=await tx.inventoryItem.findMany({where:{farmId:scope.farmId,unit:"KG",kind:"CROP"},select:{id:true,name:true},orderBy:{id:"asc"},take:51});
    const stores=await tx.storageLocation.findMany({where:{farmId:scope.farmId},select:{id:true,name:true},orderBy:{id:"asc"},take:51});
    if(items.length>50||stores.length>50)throw new FoundationError("UNAVAILABLE");
    result.items=items.map(x=>({id:x.id,label:x.name}));result.stores=stores.map(x=>({id:x.id,label:x.name}));
   }else{
    const lots=await tx.cooperativeLot.findMany({where:{organizationId:scope.organizationId,unit:"KG"},select:{id:true,product:true,grade:true,occurredOn:true},orderBy:{id:"asc"},take:51});
    const locations=await tx.cooperativeEntry.findMany({where:{organizationId:scope.organizationId,kind:"STOCK"},distinct:["location"],select:{location:true},take:51});
    if(lots.length>50||locations.length>50)throw new FoundationError("UNAVAILABLE");
    result.lots=lots.map(x=>({id:x.id,label:x.product+" ? "+x.grade+" ? "+x.occurredOn.toISOString().slice(0,10)}));result.locations=locations.map(x=>({id:x.location,label:x.location}));
   }
  }
  if(section==="offers"&&"organizationId" in scope){
   const requests=await tx.marketRequest.findMany({where:{organizationId:scope.organizationId,closed:false,expiresAt:{gt:now}},orderBy:{id:"asc"},take:51});
   if(requests.length>50)throw new FoundationError("UNAVAILABLE");
   result.buyerRequests=requests.map(r=>({id:r.id,version:r.version,product:r.product,grade:r.grade,district:r.district,label:r.buyerName+" ? "+r.quantity.toString()+" kg"}));
  }
  const page={orderBy:{id:"asc" as const},take:51,...(cursor?{cursor:{id:cursor},skip:1}:{})};
  if(section==="offers") {
   // Only explicitly published commercial fields leave this module. Source IDs,
   // origin farms, personal contacts and bookkeeping records are never projected.
   const where:Prisma.MarketOfferWhereInput=canBuy?(canSell?{OR:[{...own}, {closed:false,expiresAt:{gt:now}}]}:{closed:false,expiresAt:{gt:now}}):own;
   if(cursor&&!await tx.marketOffer.findFirst({where:{AND:[where,{id:cursor}]}}))throw new FoundationError("FORBIDDEN");
   const rows=await tx.marketOffer.findMany({where,...page});
   if(rows.length>50)result.nextCursor=rows[49].id;
   for(const row of rows.slice(0,50)) {
    const isOwn=canSell&&("organizationId" in scope?row.organizationId===scope.organizationId:row.farmId===scope.farmId);
    let available=0n;
    try {available=await offerAvailable(tx,row,now);}catch(error){if(!(error instanceof FoundationError)||!["FORBIDDEN","CONFLICT"].includes(error.code))throw error;}
    if(!isOwn&&available===0n)continue;
    result.offers.push({id:row.id,sellerName:row.sellerName,product:row.product,grade:row.grade,district:row.district,quantity:row.quantity.toString(),available:quantityString(available),unitPrice:row.unitPrice.toString(),currency:row.currency,availableOn:row.availableOn.toISOString().slice(0,10),expiresAt:row.expiresAt.toISOString(),closed:row.closed,version:row.version,own:isOwn});
   }
  } else if(section==="requests") {
   const where:Prisma.MarketRequestWhereInput="organizationId" in scope?{organizationId:scope.organizationId}:{closed:false,expiresAt:{gt:now}};
   if(cursor&&!await tx.marketRequest.findFirst({where:{AND:[where,{id:cursor}]}}))throw new FoundationError("FORBIDDEN");
   const rows=await tx.marketRequest.findMany({where,...page});
   if(rows.length>50)result.nextCursor=rows[49].id;
   const supplyByMatch=new Map<string,{kilograms:string;tonnes:string}>();
   for(const row of rows.slice(0,50)) {
    const matchKey=JSON.stringify([row.product,row.grade,row.district]);
    let total=supplyByMatch.get(matchKey);
    if(!total){
    const facts:{sourceKey:string;eligible:boolean;stockKg:string;reservations:[]}[]=[];
    const matching=await tx.marketOffer.findMany({where:{closed:false,expiresAt:{gt:now},product:row.product,grade:row.grade,district:row.district},take:51});
    if(matching.length>50)throw new FoundationError("UNAVAILABLE");
    for(const offer of matching) {
     try {facts.push({sourceKey:offer.sourceKey,eligible:true,stockKg:quantityString(await offerAvailable(tx,offer,now)),reservations:[]});}catch(error){if(!(error instanceof FoundationError)||!["FORBIDDEN","CONFLICT"].includes(error.code))throw error;}
    }
    total=aggregateAvailableKilograms(facts);supplyByMatch.set(matchKey,total);
    }
    const remaining=quantityUnits(row.quantity.toString())-await committedQuantity(tx,{requestId:row.id},now);
    result.requests.push({id:row.id,buyerName:row.buyerName,product:row.product,grade:row.grade,district:row.district,quantity:row.quantity.toString(),remaining:quantityString(remaining<0n?0n:remaining),expiresAt:row.expiresAt.toISOString(),closed:row.closed,version:row.version,own:"organizationId" in scope&&row.organizationId===scope.organizationId,matchingKilograms:total.kilograms,matchingTonnes:total.tonnes});
   }
  } else {
   const where:Prisma.MarketOrderWhereInput={OR:[{offer:own},...("organizationId" in scope?[{request:{organizationId:scope.organizationId}}]:[])]};
   if(cursor&&!await tx.marketOrder.findFirst({where:{AND:[where,{id:cursor}]}}))throw new FoundationError("FORBIDDEN");
   const rows=await tx.marketOrder.findMany({where,...page,include:{offer:true,request:true,collections:{orderBy:{sequence:"asc"},take:101}}});
   if(rows.length>50)result.nextCursor=rows[49].id;
   for(const row of rows.slice(0,50)) {
    if(row.collections.length>100)throw new FoundationError("UNAVAILABLE");
    const isSeller="organizationId" in scope?row.offer.organizationId===scope.organizationId:row.offer.farmId===scope.farmId;
    if(!isSeller&&!canBuy)throw new FoundationError("FORBIDDEN");
    // A BUYER role in a seller organization never gains its order history.
    const isBuyer="organizationId" in scope&&row.request.organizationId===scope.organizationId;
    if(!isBuyer&&!canSell)continue;
    result.orders.push({id:row.id,offerId:row.offerId,requestId:row.requestId,sellerName:row.offer.sellerName,buyerName:row.request.buyerName,product:row.offer.product,quantity:row.quantity.toString(),unitPrice:row.unitPrice.toString(),currency:row.currency,grade:row.grade,status:effectiveStatus(row.status,row.holdUntil,now),holdUntil:row.holdUntil.toISOString(),version:row.version,reason:row.reason,canSell:isSeller&&canSell,canBuy:isBuyer,collections:row.collections.map(c=>({id:c.id,sequence:c.sequence,total:procurementTotal(c.quantity.toString(),c.unitPrice.toString(),"KG"),quantity:c.quantity.toString(),unitPrice:c.unitPrice.toString(),grade:c.grade,collectedOn:c.collectedOn.toISOString().slice(0,10),reason:c.reason,cancel:c.cancel,sellerApproved:c.sellerApproved,buyerApproved:c.buyerApproved,disputed:c.disputed,receiptHash:c.receiptHash,issuedAt:c.issuedAt?.toISOString()??null}))});
   }
  }
  return result;
 },{isolationLevel:"RepeatableRead",timeout:30_000});
}
