import { describe, expect, it } from "vitest";
import { journalLines, walletBalances } from "@/modules/payments-wallet/domain/journal";
function journal(kind:string,stage:string,amount:string,id=crypto.randomUUID()) {
 return journalLines(kind,stage,amount).map((line,i)=>({...line,id:id+i,journalId:id,currency:"UGX"}));
}
describe("simulation wallet source journals",()=>{
 it("rebuilds the approved 100000 minus 20000 golden answer",()=>{
  const captured=journal("PAYMENT","CAPTURE","100000");
  expect(walletBalances(captured,"UGX")).toEqual({pending:"100000",available:"0",reserved:"0"});
  const settled=[...captured,...journal("SETTLEMENT","SETTLE","100000")];
  const reserved=[...settled,...journal("PAYOUT","RESERVE","20000")];
  expect(walletBalances(reserved,"UGX")).toEqual({pending:"0",available:"80000",reserved:"20000"});
  expect(walletBalances([...reserved,...journal("PAYOUT","COMPLETE","20000")],"UGX")).toEqual({pending:"0",available:"80000",reserved:"0"});
  expect(walletBalances([...reserved,...journal("PAYOUT","COMPENSATE","20000")],"UGX").available).toBe("100000");
 });
 it.each(["PAYOUT","REFUND"])("preserves fractional precision for %s",kind=>{
  const rows=[...journal("PAYMENT","CAPTURE","0.0003"),...journal("SETTLEMENT","SETTLE","0.0003"),...journal(kind,"RESERVE","0.0001"),...journal(kind,"COMPLETE","0.0001")];
  expect(walletBalances(rows,"UGX").available).toBe("0.0002");
 });
 it.each([["PAYMENT","RESERVE"],["SETTLEMENT","CAPTURE"],["REFUND","SETTLE"],["PAYOUT","CAPTURE"]])("rejects invalid %s/%s",(kind,stage)=>expect(()=>journal(kind,stage,"1")).toThrow());
 it("rejects spending pending money",()=>expect(()=>walletBalances([...journal("PAYMENT","CAPTURE","10"),...journal("PAYOUT","RESERVE","1")],"UGX")).toThrow());
 it("rejects duplicate, unbalanced, mixed currency, invalid and zero entries",()=>{
  const rows=journal("PAYMENT","CAPTURE","1");
  for(const invalid of [[...rows,...rows],[rows[0]],[...rows,{...rows[1],id:"other",currency:"USD"}],[{...rows[0],account:"MYSTERY"},rows[1]],[{...rows[0],delta:"0"},rows[1]]])expect(()=>walletBalances(invalid,"UGX")).toThrow();
 });
 it("refuses zero, excessive precision and overflow",()=>{
  for(const amount of ["0","0.00001","10000000000000000"])expect(()=>journal("PAYMENT","CAPTURE",amount)).toThrow();
  expect(()=>walletBalances([...journal("PAYMENT","CAPTURE","9999999999999999"),...journal("PAYMENT","CAPTURE","1")],"UGX")).toThrow();
 });
 it("refuses unbounded reconstruction",()=>expect(()=>walletBalances(Array.from({length:10001},()=>({id:"a",journalId:"j",account:"PENDING",delta:"1",currency:"UGX"})),"UGX")).toThrow());
});
