import Link from "next/link";
import { cooperativePage } from "@/app/cooperatives/guard";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { cooperativeService } from "@/modules/cooperatives/infrastructure/services";
import { marketService } from "@/modules/market-linkages/infrastructure/services";
import { MarketOffers,MarketRequests } from "@/components/market/availability";
import { MarketOrder } from "@/components/market/orders";
export const dynamic="force-dynamic";
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const q=await searchParams,account=await cooperativePage(()=>authorizationService().account());
 const scope=q.farmId?{farmId:q.farmId}:q.organizationId?{organizationId:q.organizationId}:null;
 if(!scope){
  const orgs=await cooperativePage(()=>cooperativeService().list());
  return <section><h1 className="text-3xl font-bold">Produce market</h1><p className="mt-4">Farm-to-business offers, requests and joint collection receipts. Membership is not independent business verification. No funds move here.</p><p className="mt-4">Choose a farm from your farm workspace to sell its confirmed produce, or choose an accepted business membership:</p><ul>{orgs.filter(o=>o.member.status==="ACTIVE"&&["MANAGER","BUYER"].includes(o.member.role)).map(o=><li key={o.id} className="mt-4"><Link className="underline" href={"/market?organizationId="+o.id}>{o.name}</Link></li>)}</ul><Link className="mt-5 inline-block underline" href="/workspace">My workspaces and farms</Link></section>;
 }
 const view=await cooperativePage(()=>marketService().read(scope,q.section??"offers",q.cursor??null));
 const query="farmId" in scope?"farmId="+scope.farmId:"organizationId="+scope.organizationId;
 const base="/market?"+query, destination=base+"&section=orders";
 return <section className="break-words"><h1 className="text-3xl font-bold">Produce market</h1><p className="mt-3">{view.scopeLabel} · checked {view.asOf}</p><p className="mt-3">Confirmed stock only. Exact product, district and grade labels must match. Membership does not verify a business. Arrange pickup together; MyFarm provides no delivery guarantee or funds transfer. Record bookkeeping separately, without entering the same sale twice.</p>
  <nav aria-label="Market sections" className="my-5 flex flex-wrap gap-5">{["offers","requests","orders"].map(s=><Link key={s} className="underline min-h-12 py-3" href={base+"&section="+s}>{s==="orders"?"Orders and buyer history":s}</Link>)}</nav>
  <p>Online confirmation is required. Availability is checked again when you accept. A collection proposal or dispute keeps stock held until joint resolution. If an offer disappears after an interrupted acceptance, open Orders and buyer history to check the saved result before trying another order.</p>
  {view.section==="offers"&&<MarketOffers view={view}/>}
  {view.section==="requests"&&<MarketRequests view={view}/>}
  {view.section==="orders"&&<>{!view.orders.length&&<p className="mt-5">No orders or buyer history on this page.</p>}{view.orders.map(order=><MarketOrder key={order.id} actorId={account.id} order={order}/>)}</>}
  {view.nextCursor&&<Link className="mt-5 block underline" href={base+"&section="+view.section+"&cursor="+view.nextCursor}>More records</Link>}
  <Link className="mt-5 block underline" href={destination}>Orders and buyer history</Link><Link className="mt-5 block underline" href="/market">Change market workspace</Link>
 </section>;
}
