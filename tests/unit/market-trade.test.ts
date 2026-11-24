import { describe,it,expect } from "vitest";
import { activeHold,effectiveStatus,holdMilliseconds,measuredQuantity } from "@/modules/market-linkages/domain/trade";
import { marketCommandSchema } from "@/modules/market-linkages/contracts/market";
import { MarketService } from "@/modules/market-linkages/application/market";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
describe("approved Phase 16 trade rules",()=>{
 const now=new Date("2026-11-25T12:00:00Z"),until=new Date("2026-11-25T12:00:00Z");
 it("expires an unused hold at the exact deadline",()=>{
  expect(holdMilliseconds).toBe(86400000);expect(activeHold("RESERVED",until,now)).toBe(false);expect(effectiveStatus("RESERVED",until,now)).toBe("EXPIRED");expect(activeHold("RESERVED",new Date(until.getTime()+1),now)).toBe(true);
 });
 it.each(["COLLECTION","DISPUTED"])("retains %s stock past the deadline until explicit resolution",status=>{expect(activeHold(status,until,new Date(now.getTime()+86400000))).toBe(true);});
 it.each(["CANCELLED","COLLECTED"])("releases a %s hold",status=>{expect(activeHold(status,new Date(now.getTime()+86400000),now)).toBe(false);});
 it("preserves exact measured quantity and price limits",()=>{
  expect(()=>measuredQuantity("1","0.999999","2000.0001")).not.toThrow();
  for(const [q,p]of [["0","1"],["1.000001","1"],["1","0"],["-1","1"]])expect(()=>measuredQuantity("1",q,p)).toThrow();
 });
 it("rejects implicit caller identities, unknown roles and invented dates",()=>{
  const cmd={requestId:crypto.randomUUID(),confirmed:true,type:"PROPOSE",asSide:"SELLER",orderId:crypto.randomUUID(),expectedVersion:1,quantity:"1",unit:"KG",unitPrice:"2000",grade:"A",collectedOn:"2026-11-25",reason:"Exact review"};
  expect(marketCommandSchema.safeParse(cmd).success).toBe(true);
  for(const extra of [{actorId:crypto.randomUUID()},{asSide:"ADMIN"},{collectedOn:"2026-02-30"},{quantity:"1e3"},{confirmed:false}])expect(marketCommandSchema.safeParse({...cmd,...extra}).success).toBe(false);
 });
 it("authenticates before parsing or invoking any repository",async()=>{
  const service=new MarketService({scope:async()=>{throw new FoundationError("UNAUTHENTICATED");},account:async()=>{throw new FoundationError("UNAUTHENTICATED");}},{command:async()=>{throw Error("must not run");},read:async()=>{throw Error("must not run");}});
  await expect(service.command({})).rejects.toMatchObject({code:"UNAUTHENTICATED"});
 });
});
