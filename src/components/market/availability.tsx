import type { MarketView } from "@/modules/market-linkages/contracts/market";
import { MarketForm,commercialFields,priceFields,quantityFields } from "./forms";
export function MarketOffers({view}:{view:MarketView}){
 const scope=view.scope,account={id:view.actorId};
 return <>
   {view.offers.length===0&&<p className="mt-5">No eligible offers on this page.</p>}
   {view.offers.map(o=><article key={o.id} className="mt-5 rounded-xl border p-4"><h2 className="text-xl font-semibold">{o.product} · {o.grade} · {o.sellerName}</h2><p>{o.available} kg available ({o.quantity} kg published) · {o.district}</p><p>{o.currency} {o.unitPrice} per kg · available {o.availableOn} · expires {o.expiresAt}{o.closed?" · withdrawn":""}</p>
    {o.own&&view.canSell&&!o.closed&&<MarketForm actorId={account.id} title="Withdraw offer" fixed={{type:"CLOSE_OFFER",offerId:o.id,expectedVersion:o.version}} notice="Existing orders and holds remain in effect."/>}
    {!o.own&&view.canBuy&&view.buyerRequests.filter(r=>r.product===o.product&&r.grade===o.grade&&r.district===o.district).map(r=><MarketForm key={r.id} actorId={account.id} title="Accept offer and reserve stock" fixed={{type:"ACCEPT",offerId:o.id,offerVersion:o.version,grade:o.grade,unitPrice:o.unitPrice,currency:o.currency,marketRequestId:r.id,requestVersion:r.version}} fields={quantityFields} notice={`Request ${r.label}: you accept ${o.grade} at ${o.currency} ${o.unitPrice} per kg from ${o.sellerName}. Acceptance holds the exact reviewed quantity for 24 hours. After saving, open Orders and buyer history.`}/> )}
   </article>)}
   {view.canSell&&<MarketForm actorId={account.id} title="Publish confirmed produce" fixed={{type:"farmId" in scope?"PUBLISH_FARM":"PUBLISH_ORG",...("farmId" in scope?{farmId:scope.farmId!}:{organizationId:scope.organizationId!})}} fields={[...("farmId" in scope?[{name:"itemId",label:"Recorded produce",options:view.items.map(x=>({value:x.id,label:x.label}))},{name:"storageLocationId",label:"Store",options:view.stores.map(x=>({value:x.id,label:x.label}))}]:[{name:"lotId",label:"Accepted produce lot",options:view.lots.map(x=>({value:x.id,label:x.label}))},{name:"location",label:"Store",options:view.locations.map(x=>({value:x.id,label:x.label}))}]),{name:"sellerName",label:"Public seller display name"},...commercialFields,...priceFields,{name:"availableOn",label:"Available date",type:"date"},{name:"expiresAt",label:"Offer expiry",type:"datetime-local"}]} notice="Publishing explicitly shares the reviewed commercial fields with accepted business buyers. Choose produce and a store from your stock records. One active offer is allowed for each recorded produce item or lot in a store. Future-dated stock and forecasts cannot back an offer."/>}
  </>;
}
export function MarketRequests({view}:{view:MarketView}){
 const scope=view.scope,account={id:view.actorId};
 return <>
   {!view.requests.length&&<p className="mt-5">No buyer requests on this page.</p>}
   {view.requests.map(r=><article className="mt-5 rounded-xl border p-4" key={r.id}><h2 className="text-xl font-semibold">{r.buyerName}: {r.product}</h2><p>{r.quantity} kg requested; {r.remaining} kg unfilled · {r.grade} · {r.district}{r.closed?" · closed":""}</p><p>Matching unreserved supply: {r.matchingKilograms} kg = {r.matchingTonnes} tonnes</p><p>Expires {r.expiresAt}</p>{r.own&&!r.closed&&<MarketForm actorId={account.id} title="Close buyer request" fixed={{type:"CLOSE_REQUEST",marketRequestId:r.id,expectedVersion:r.version}} notice="Existing accepted orders remain in effect."/>}</article>)}
   {"organizationId" in scope&&view.canBuy&&<MarketForm actorId={account.id} title="Publish buyer request" fixed={{type:"REQUEST",organizationId:scope.organizationId!}} fields={[{name:"buyerName",label:"Public buyer display name"},...commercialFields,{name:"expiresAt",label:"Request expiry",type:"datetime-local"}]}/>}
  </>;
}
