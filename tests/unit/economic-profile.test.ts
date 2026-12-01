import { describe, it, expect } from "vitest";
import { profileFactsSchema, profileCommandSchema } from "@/modules/economic-profile/contracts/profile";
import { buildEconomicProfile, discloseProfile } from "@/modules/economic-profile/domain/profile";
const id = () => crypto.randomUUID();
const empty = () => profileFactsSchema.parse({ farmId: id(), farmName: "Recorded farm", asOfDay: "2026-11-30", records: [], seasons: [], cycles: [], harvests: [], operations: [], production: [] });
describe("approved Farm Economic Profile", () => {
 it("shows empty years as missing, with unknown operating/repayment/consistency and no fabricated examples", () => {
  const p=buildEconomicProfile(empty());expect(p.finances.periods.map(x=>x.label)).toEqual(["2023","2024","2025","2026"]);expect(p.finances.periods[3].period).toBe("YEAR_TO_DATE");
  expect(p.finances.periods.every(x=>x.currencies.length===0&&x.recordCount===0)).toBe(true);expect(p.history.operatingYears.status).toBe("UNKNOWN");expect(p.repayment.status).toBe("UNKNOWN");expect(p.production.consistency.status).toBe("UNKNOWN");expect(p.transactions.assessment).toBe("NOT_SCORED");
 });
 it("reuses exact financial formulas, separates currencies and retains negative margins", () => {
  const f=empty(),enterprise=id();
  const record=(amount:string,kind:"INCOME"|"EXPENSE",currency="UGX")=>({recordId:id(),amount,kind,currency,occurredOn:"2026-01-01",status:"POSTED" as const,enterpriseId:enterprise,seasonId:null,version:1});
  f.records.push(record("100000","INCOME"),record("25000","EXPENSE"),record("0.0001","INCOME","USD"),record("0.0002","EXPENSE","USD"));
  const p=buildEconomicProfile(f).finances.periods[3];expect(p.currencies.find(x=>x.currency==="UGX")).toMatchObject({revenue:"100000",grossMargin:"75000",recordedSurplus:"75000",surplusMargin:{status:"AVAILABLE",value:"75"}});
  expect(p.currencies.find(x=>x.currency==="USD")).toMatchObject({revenue:"0.0001",recordedSurplus:"-0.0001",surplusMargin:{status:"AVAILABLE",value:"-100"}});
 });
 it("does not count reversed financial records or annualize current-year totals",()=>{
  const f=empty();f.records.push({recordId:id(),amount:"100",currency:"UGX",kind:"INCOME",occurredOn:"2026-11-01",status:"REVERSED",enterpriseId:null,seasonId:null,version:2});expect(buildEconomicProfile(f).finances.periods[3].currencies).toEqual([]);expect(buildEconomicProfile(f).finances.averageAnnualRevenue.status).toBe("UNKNOWN");
 });
 it("computes separate crop yields and excludes reversed harvests",()=>{
  const f=empty(),season=id(),cycle=id(),enterprise=id();f.seasons.push({id:season,label:"Recorded season",startDate:"2026-01-01",endDate:null,status:"ACTIVE",version:1});f.cycles.push({id:cycle,enterpriseId:enterprise,seasonId:season,cropId:id(),cropName:"Maize",plantingDate:"2026-01-01",areaPlanted:"2",areaUnit:"ACRE",status:"ACTIVE",version:1});
  const harvest=id();f.harvests.push({id:harvest,cycleId:cycle,occurredOn:"2026-06-01",quantity:"1000",lossQuantity:"10",version:1});expect(buildEconomicProfile(f).production.cycles[0]).toMatchObject({harvestedKg:"1000",keptKg:"990",yieldPerAcre:{status:"AVAILABLE",value:"500"},soFar:true});
  f.operations.push({id:id(),type:"REVERSE",targetType:"HARVEST",targetId:harvest,cycleId:null,quantity:"1000",occurredOn:"2026-11-01",version:1});expect(buildEconomicProfile(f).production.cycles[0].yieldPerAcre.status).toBe("UNAVAILABLE");
 });
 it.each(["HISTORY","FINANCES","PRODUCTION","TRANSACTIONS","REPAYMENT","COVERAGE"] as const)("discloses only the selected %s group",field=>{
  const result=discloseProfile(buildEconomicProfile(empty()),[field]);expect(Object.keys(result).sort()).toEqual(["title","formulaVersion","basis","asOfDay",field.toLowerCase()].sort());
 });
 it("rejects guessed sources, mixed parents, duplicates and wallet injection",()=>{
  const f=empty();expect(()=>buildEconomicProfile({...f,paymentOperations:[]})).toThrow();f.harvests.push({id:id(),cycleId:id(),occurredOn:"2026-01-01",quantity:"1",lossQuantity:"0",version:1});expect(()=>buildEconomicProfile(f)).toThrow();
 });
 it("requires exact confirmation, content identity, distinct fields and bounded recipient input",()=>{
  const cmd={type:"GRANT",requestId:id(),confirmed:true,snapshotId:id(),expectedContentHash:"a".repeat(64),recipientId:id(),recipientLabel:"Named recipient",purpose:"Recorded history review",fields:["FINANCES"],expiresAt:"2026-12-01T00:00:00Z"};
  expect(profileCommandSchema.parse(cmd)).toMatchObject({...cmd,expiresAt:"2026-12-01T00:00:00.000Z"});for(const changed of [{confirmed:false},{fields:[]},{fields:["FINANCES","FINANCES"]},{fields:["PHONE"]},{tenantId:id()},{expectedContentHash:"wrong"},{recipientLabel:" "},{expiresAt:"not-a-date"}])expect(profileCommandSchema.safeParse({...cmd,...changed}).success).toBe(false);
 });
});
