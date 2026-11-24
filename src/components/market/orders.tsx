import { MarketForm, quantityFields } from "./forms";
import type { OrderView } from "@/modules/market-linkages/contracts/market";
import { formatMoney } from "@/components/accounting/labels";
export function MarketOrder({actorId,order}:{actorId:string;order:OrderView}){
 const latest=order.collections.at(-1), active=!["EXPIRED","CANCELLED"].includes(order.status);
 const asSide=order.canSell?"SELLER":"BUYER", fixed={orderId:order.id,expectedVersion:order.version,asSide};
 return <article className="mt-5 rounded-xl border p-4 break-words"><h2 className="text-xl font-semibold">{order.product}: {order.sellerName} to {order.buyerName}</h2>
  <p>Order {order.id}</p><p>{order.quantity} kg · {order.grade} · {order.currency} {order.unitPrice} per kg</p><p>Status: {order.status.toLowerCase()}</p><p>Unused hold ends: {order.holdUntil}</p>{order.reason&&<p>Latest reason: {order.reason}</p>}
  {order.collections.map(c=><section key={c.id} className="mt-4 rounded-xl bg-muted p-3"><h3 className="font-semibold">{c.cancel?"Joint cancellation":c.receiptHash?"Digital trade receipt":"Collection proposal"} · revision {c.sequence}</h3>
   <p>{c.quantity} kg · {c.grade} · {formatMoney(c.unitPrice,order.currency)} per kg · {c.collectedOn}</p>{!c.cancel&&<p>Trade value: {formatMoney(c.total,order.currency)}. Bookkeeping is separate.</p>}<p>{c.reason}</p><p>Seller: {c.sellerApproved?"confirmed":"pending"}; buyer: {c.buyerApproved?"confirmed":"pending"}{c.disputed?" · disputed":""}</p>{c.receiptHash&&<><p className="break-all">Receipt hash: {c.receiptHash}</p><p>Issued: {c.issuedAt}</p></>}
  </section>)}
  {active&&<>
   {order.status==="RESERVED"&&<MarketForm actorId={actorId} title="Cancel unused order" fixed={{...fixed,type:"CANCEL"}} fields={[{name:"reason",label:"Cancellation reason"}]}/>}
   <MarketForm actorId={actorId} title={order.status==="COLLECTED"?"Propose receipt correction":"Propose collection"} fixed={{...fixed,type:"PROPOSE"}} fields={[...quantityFields,{name:"unitPrice",label:"Measured agreed price per kg",initial:order.unitPrice},{name:"grade",label:"Measured agreed grade",initial:order.grade},{name:"collectedOn",label:"Collection date",type:"date"},{name:"reason",label:"Collection or correction reason"}]} notice="Both parties must confirm these exact measured details. A proposal replaces any pending review; previous proposals and issued receipts remain in the history. An issued receipt correction keeps the same collected quantity; stock changes require a new order."/>
   {latest&&!latest.receiptHash&&<>
    {!latest.disputed&&<MarketForm actorId={actorId} title="Confirm exact collection" fixed={{...fixed,type:"CONFIRM",collectionId:latest.id}} notice={`${latest.quantity} kg, ${latest.grade}, ${order.currency} ${latest.unitPrice} per kg on ${latest.collectedOn}. ${latest.cancel?"This confirms cancellation and releases the hold without moving stock.":"Stock leaves and a receipt is issued only after both parties confirm."}`}/>}
    <MarketForm actorId={actorId} title="Dispute collection details" fixed={{...fixed,type:"DISPUTE"}} fields={[{name:"reason",label:"Dispute reason"}]} notice="The stock stays held until both parties agree a replacement collection or cancellation."/>
   </>}
   {order.status!=="COLLECTED"&&order.status!=="RESERVED"&&<MarketForm actorId={actorId} title="Propose joint cancellation" fixed={{...fixed,type:"RESOLVE_CANCEL"}} fields={[{name:"reason",label:"Joint cancellation reason"}]} notice="The other party must confirm this exact proposal before the hold is released."/>}
  </>}
 </article>;
}
