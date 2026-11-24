import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { isNonNegativeDecimal } from "@/modules/farmer-registry/domain/rules";
import { isCalendarDate } from "@/modules/enterprises-seasons/domain/production";
import { marketQuantityKg } from "../domain/availability";
const id = idSchema.transform(v => v.toLowerCase());
const text = (max: number) => z.string().trim().min(1).max(max);
const day = z.string().refine(isCalendarDate);
const instant = z.iso.datetime({ offset: true });
const money = z.string().refine(v => isNonNegativeDecimal(v,16,4));
const base = { requestId: id, confirmed: z.literal(true) };
const quantity = { quantity: z.string(), unit: z.enum(["KG","TONNE"]) };
const commercial = { product:text(120), grade:text(80), district:text(120), ...quantity };
const price = { unitPrice:money, currency:z.string().regex(/^[A-Z]{3}$/) };
const side = { asSide:z.enum(["SELLER","BUYER"]) };
const offer = { ...base, ...commercial, ...price, sellerName:text(120), availableOn:day, expiresAt:instant };
export const marketCommandSchema = z.discriminatedUnion("type", [
 z.object({ ...offer,type:z.literal("PUBLISH_FARM"),farmId:id,itemId:id,storageLocationId:id }).strict(),
 z.object({ ...offer,type:z.literal("PUBLISH_ORG"),organizationId:id,lotId:id,location:text(120) }).strict(),
 z.object({ ...base,...commercial,type:z.literal("REQUEST"),organizationId:id,buyerName:text(120),expiresAt:instant }).strict(),
 z.object({ ...base,type:z.literal("CLOSE_OFFER"),offerId:id,expectedVersion:z.int().positive() }).strict(),
 z.object({ ...base,type:z.literal("CLOSE_REQUEST"),marketRequestId:id,expectedVersion:z.int().positive() }).strict(),
 z.object({ ...base,...quantity,...price,type:z.literal("ACCEPT"),offerId:id,marketRequestId:id,grade:text(80),offerVersion:z.int().positive(),requestVersion:z.int().positive() }).strict(),
 z.object({ ...base,...side,type:z.literal("CANCEL"),orderId:id,expectedVersion:z.int().positive(),reason:text(500) }).strict(),
 z.object({ ...base,...side,...quantity,unitPrice:money,type:z.literal("PROPOSE"),orderId:id,expectedVersion:z.int().positive(),grade:text(80),collectedOn:day,reason:text(500) }).strict(),
 z.object({ ...base,...side,type:z.literal("CONFIRM"),orderId:id,collectionId:id,expectedVersion:z.int().positive() }).strict(),
 z.object({ ...base,...side,type:z.literal("DISPUTE"),orderId:id,expectedVersion:z.int().positive(),reason:text(500) }).strict(),
 z.object({ ...base,...side,type:z.literal("RESOLVE_CANCEL"),orderId:id,expectedVersion:z.int().positive(),reason:text(500) }).strict(),
]).superRefine((v,ctx) => {
 if ("quantity" in v) { try { if(marketQuantityKg(v.quantity,v.unit)==="0")throw new Error(); } catch {ctx.addIssue({code:"custom",path:["quantity"],message:"Use a positive exact KG or tonne quantity."});} }
});
export type MarketCommand = z.infer<typeof marketCommandSchema>;
export const marketIdSchema = id;
export const marketScopeSchema = z.union([z.object({organizationId:id}).strict(),z.object({farmId:id}).strict()]);
export type MarketScope = z.infer<typeof marketScopeSchema>;
export const marketSectionSchema = z.enum(["offers","requests","orders"]);
export type MarketSection = z.infer<typeof marketSectionSchema>;
export interface OfferView { id:string; sellerName:string; product:string; grade:string; district:string; quantity:string; available:string; unitPrice:string; currency:string; availableOn:string; expiresAt:string; closed:boolean; version:number; own:boolean }
export interface RequestView { id:string; buyerName:string; product:string; grade:string; district:string; quantity:string; remaining:string; expiresAt:string; closed:boolean; version:number; own:boolean; matchingKilograms:string; matchingTonnes:string }
export interface CollectionView { id:string; sequence:number; total:string; quantity:string; unitPrice:string; grade:string; collectedOn:string; reason:string; cancel:boolean; sellerApproved:boolean; buyerApproved:boolean; disputed:boolean; receiptHash:string|null; issuedAt:string|null }
export interface OrderView { id:string; offerId:string; requestId:string; sellerName:string; buyerName:string; product:string; quantity:string; unitPrice:string; currency:string; grade:string; status:string; holdUntil:string; version:number; reason:string; canSell:boolean; canBuy:boolean; collections:CollectionView[] }
export interface MarketView { actorId:string; scope:MarketScope; scopeLabel:string; section:MarketSection; canSell:boolean; canBuy:boolean; asOf:string; nextCursor:string|null; offers:OfferView[]; requests:RequestView[]; orders:OrderView[]; items:{id:string;label:string}[]; stores:{id:string;label:string}[]; lots:{id:string;label:string}[]; locations:{id:string;label:string}[]; buyerRequests:{id:string;version:number;product:string;grade:string;district:string;label:string}[] }
export interface MarketReceipt { targetId:string; version:number }
export interface MarketRepository {
 command(actorId:string,command:MarketCommand):Promise<MarketReceipt>;
 read(actorId:string,scope:MarketScope,section:MarketSection,cursor:string|null):Promise<MarketView>;
}
