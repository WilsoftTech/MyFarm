import "server-only";
import { createHash } from "node:crypto";
import type { MarketOrder, MarketOffer, MarketRequest, Prisma } from "@/generated/prisma/client";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { member } from "@/modules/cooperatives/infrastructure/access";
import { reconstructStock } from "@/modules/harvest-inventory/domain/stock";
import { quantityUnits, quantityString } from "@/modules/harvest-inventory/domain/harvest";
import { ledger } from "@/modules/cooperatives/infrastructure/operations";
import { organizationReport, procurementTotal } from "@/modules/cooperatives/domain/operations";
import { moneyUnits } from "@/modules/farm-accounting/domain/money";
import { marketQuantityKg } from "../domain/availability";
import { farmToday } from "@/modules/farm-activities/domain/activity";
import { effectiveStatus, measuredQuantity, holdMilliseconds } from "../domain/trade";
import type { MarketCommand, MarketReceipt } from "../contracts/market";
import { holding, protectFarmHolds, protectOrganizationHolds } from "./holds";
import { seller, stockAvailable, type Tx } from "./sources";
export type OrderWithParties = MarketOrder & { offer: MarketOffer; request: MarketRequest };
const conflict = () => { throw new FoundationError("CONFLICT"); };
export async function authorizeSide(tx: Tx, actor: string, order: OrderWithParties, side: "SELLER" | "BUYER") {
  if (side === "SELLER") await seller(tx, actor, order.offer);
  else await member(tx, actor, order.request.organizationId, ["MANAGER", "BUYER"]);
}
export async function committedQuantity(tx: Tx, where: Prisma.MarketOrderWhereInput, now: Date): Promise<bigint> {
  const orders = await tx.marketOrder.findMany({ where: { AND: [where, { OR: [holding(now), { status: "COLLECTED" }] }] }, include: { collections: { where: { receiptHash: { not: null }, cancel: false }, orderBy: { sequence: "asc" }, take: 1 } }, take: 10_001 });
  if (orders.length > 10_000) throw new FoundationError("UNAVAILABLE");
  return orders.reduce((sum,o) => sum + quantityUnits((o.status === "COLLECTED" ? o.collections[0]?.quantity ?? o.quantity : o.quantity).toString()), 0n);
}
export async function offerAvailable(tx: Tx, offer: MarketOffer, now: Date): Promise<bigint> {
  if (offer.closed || offer.expiresAt <= now || offer.availableOn.toISOString().slice(0,10) > farmToday(now)) return 0n;
  const remaining = quantityUnits(offer.quantity.toString()) - await committedQuantity(tx,{ offerId: offer.id },now);
  const stock = await stockAvailable(tx,offer,now);
  return remaining <= 0n ? 0n : remaining < stock ? remaining : stock;
}
export async function accept(tx: Tx, actor: string, cmd: Extract<MarketCommand,{type:"ACCEPT"}>, now: Date, offer: MarketOffer): Promise<MarketReceipt> {
  const request = await tx.marketRequest.findUnique({ where: { id: cmd.marketRequestId } });
  if (!request) throw new FoundationError("FORBIDDEN");
  await member(tx,actor,request.organizationId,["MANAGER","BUYER"]);
  if (offer.organizationId === request.organizationId || offer.createdBy === actor) throw new FoundationError("FORBIDDEN");
  if (request.closed || request.expiresAt <= now || offer.version !== cmd.offerVersion || request.version !== cmd.requestVersion || request.product !== offer.product || request.grade !== offer.grade || request.district !== offer.district || cmd.grade !== offer.grade || cmd.currency !== offer.currency || moneyUnits(cmd.unitPrice) !== moneyUnits(offer.unitPrice.toString())) conflict();
  const quantity = marketQuantityKg(cmd.quantity,cmd.unit), q = quantityUnits(quantity);
  if (q > await offerAvailable(tx,offer,now) || q > quantityUnits(request.quantity.toString()) - await committedQuantity(tx,{requestId:request.id},now)) conflict();
  procurementTotal(quantity,cmd.unitPrice,"KG");
  const row = await tx.marketOrder.create({ data: { createdBy:actor,offerId:offer.id,requestId:request.id,quantity,unitPrice:offer.unitPrice,currency:offer.currency,grade:offer.grade,status:"RESERVED",holdUntil:new Date(now.getTime()+holdMilliseconds) } });
  return { targetId:row.id,version:1 };
}
export async function changeOrder(tx: Tx, actor: string, order: OrderWithParties, cmd: Extract<MarketCommand,{orderId:string}>, now: Date): Promise<MarketReceipt> {
  // Payment creation takes this same row lock before binding the current receipt.
  // Read the financial freeze only after waiting, so a racing correction cannot pass it.
  await tx.$queryRaw`SELECT id FROM "MarketOrder" WHERE id=${order.id}::uuid FOR UPDATE`;
  await authorizeSide(tx,actor,order,cmd.asSide);
  const state = effectiveStatus(order.status,order.holdUntil,now);
  if (order.version !== cmd.expectedVersion || ["EXPIRED","CANCELLED"].includes(state)) conflict();
  const latest = await tx.marketCollection.findFirst({ where:{orderId:order.id},orderBy:{sequence:"desc"} });
  const version = order.version+1;
  if (cmd.type === "CANCEL") {
    if (state !== "RESERVED" || latest) conflict();
    await tx.marketOrder.update({where:{id:order.id},data:{status:"CANCELLED",reason:cmd.reason,version}});
  } else if (cmd.type === "DISPUTE") {
    if (!latest || latest.receiptHash) conflict();
    await tx.marketCollection.update({where:{id:latest!.id},data:{disputed:true}});
    await tx.marketOrder.update({where:{id:order.id},data:{status:state==="COLLECTED"?state:"DISPUTED",reason:cmd.reason,version}});
  } else if (cmd.type === "PROPOSE" || cmd.type === "RESOLVE_CANCEL") {
    if (await tx.paymentOperation.findUnique({ where: { orderId: order.id } })) throw new FoundationError("CONFLICT");
    if (cmd.type === "RESOLVE_CANCEL" && state === "COLLECTED") conflict();
    const cancel = cmd.type === "RESOLVE_CANCEL";
    const quantity = cancel ? order.quantity.toString() : marketQuantityKg(cmd.quantity,cmd.unit);
    const price = cancel ? order.unitPrice.toString() : cmd.unitPrice;
    measuredQuantity(order.quantity.toString(),quantity,price);
    procurementTotal(quantity,price,"KG");
    if (state === "COLLECTED") {
      const original = await tx.marketCollection.findFirst({where:{orderId:order.id,receiptHash:{not:null},cancel:false},orderBy:{sequence:"asc"}});
      // A receipt correction cannot silently change stock that has already left.
      if (!original || quantityUnits(quantity) !== quantityUnits(original.quantity.toString())) conflict();
    }
    const collectedOn = cancel ? farmToday(now) : cmd.collectedOn;
    if (collectedOn > farmToday(now) || collectedOn < order.offer.availableOn.toISOString().slice(0,10)) throw new FoundationError("INVALID_INPUT");
    await tx.marketCollection.create({ data: { orderId:order.id,sequence:version,quantity,unitPrice:price,grade:cancel?order.grade:cmd.grade,collectedOn:new Date(collectedOn+"T00:00:00Z"),reason:cmd.reason,cancel,sellerApproved:cmd.asSide==="SELLER",buyerApproved:cmd.asSide==="BUYER",sellerActorId:cmd.asSide==="SELLER"?actor:null,buyerActorId:cmd.asSide==="BUYER"?actor:null } });
    await tx.marketOrder.update({where:{id:order.id},data:{status:state==="COLLECTED"?state:"COLLECTION",reason:cmd.reason,version}});
  } else {
    if (!latest || latest.id !== cmd.collectionId || latest.receiptHash || latest.disputed) conflict();
    const proposal = latest!;
    const sellerActorId = cmd.asSide === "SELLER" ? actor : proposal.sellerActorId;
    const buyerActorId = cmd.asSide === "BUYER" ? actor : proposal.buyerActorId;
    const both = sellerActorId !== null && buyerActorId !== null;
    if (both) {
      if (sellerActorId === buyerActorId) throw new FoundationError("FORBIDDEN");
      await authorizeSide(tx,sellerActorId!,order,"SELLER"); await authorizeSide(tx,buyerActorId!,order,"BUYER");
      procurementTotal(proposal.quantity.toString(),proposal.unitPrice.toString(),"KG");
    }
    const receiptHash = both ? createHash("sha256").update(JSON.stringify({ contract:"market-receipt-v1",orderId:order.id,collectionId:proposal.id,quantity:proposal.quantity.toString(),unit:"KG",unitPrice:proposal.unitPrice.toString(),currency:order.currency,grade:proposal.grade,collectedOn:proposal.collectedOn.toISOString().slice(0,10),sellerName:order.offer.sellerName,buyerName:order.request.buyerName,sellerActorId,buyerActorId,cancel:proposal.cancel,reason:proposal.reason })).digest("hex") : null;
    await tx.marketCollection.update({where:{id:proposal.id},data:{sellerApproved:sellerActorId!==null,buyerApproved:buyerActorId!==null,sellerActorId,buyerActorId,receiptHash,issuedAt:both?now:null}});
    await tx.marketOrder.update({where:{id:order.id},data:{version,status:both?(proposal.cancel?"CANCELLED":"COLLECTED"):order.status}});
    if (both && !proposal.cancel && state !== "COLLECTED") {
      const quantityDelta = "-"+quantityString(quantityUnits(proposal.quantity.toString()));
      if (order.offer.organizationId) {
        await tx.cooperativeEntry.create({data:{organizationId:order.offer.organizationId,lotId:order.offer.lotId!,operationId:order.id,createdBy:sellerActorId!,kind:"STOCK",location:order.offer.location,quantityDelta,amountDelta:"0",occurredOn:proposal.collectedOn,reason:"MARKET_COLLECTION"}});
        const state = await ledger(tx,order.offer.organizationId); organizationReport(state.lots,state.entries);
        await protectOrganizationHolds(tx,order.offer.organizationId);
      } else {
        const offer = order.offer;
        await tx.stockMovement.create({data:{tenantId:offer.tenantId!,farmId:offer.farmId!,itemId:offer.itemId!,locationId:offer.storageLocationId!,createdBy:sellerActorId!,quantityDelta,reason:"SALE",sourceKey:"market:"+order.id,marketOrderId:order.id,occurredOn:proposal.collectedOn}});
        const all = await tx.stockMovement.findMany({where:{itemId:offer.itemId!,farmId:offer.farmId!,tenantId:offer.tenantId!},take:10_001});
        if(all.length>10_000)throw new FoundationError("UNAVAILABLE");
        const deltas = all.map(r=>({itemId:r.itemId,locationId:r.locationId,quantityDelta:r.quantityDelta.toString(),occurredOn:r.occurredOn.toISOString().slice(0,10)}));
        reconstructStock(deltas); await protectFarmHolds(tx,offer.itemId!,deltas);
      }
    }
  }
  return {targetId:order.id,version};
}
