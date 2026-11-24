import { beforeEach,it,expect,vi } from "vitest";
import { render,screen,waitFor,cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandForm } from "@/components/cooperatives/command-form";
import { MarketOrder } from "@/components/market/orders";
import type { OrderView } from "@/modules/market-linkages/contracts/market";
const navigation=vi.hoisted(()=>({refresh:vi.fn(),push:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>navigation}));
beforeEach(()=>{vi.restoreAllMocks();sessionStorage.clear();navigation.refresh.mockClear();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});});
const actor=crypto.randomUUID(),orderId=crypto.randomUUID();
const fixed={type:"CANCEL",asSide:"BUYER",orderId,expectedVersion:1};
function form(account=actor){return <CommandForm actorId={account} title="Cancel order" endpoint="/api/v1/market" fixed={fixed} fields={[{name:"reason",label:"Cancellation reason"}]}/>;}
it("retains the exact market review after reload and uncertain save",async()=>{
 const fetcher=vi.spyOn(globalThis,"fetch").mockRejectedValueOnce(new TypeError("response lost")).mockResolvedValueOnce(new Response("{}",{status:200}));const user=userEvent.setup();
 render(form());await user.type(screen.getByLabelText("Cancellation reason"),"Pickup cancelled together");await user.click(screen.getByRole("button",{name:"Review details"}));expect(fetcher).not.toHaveBeenCalled();await user.click(screen.getByRole("button",{name:"Confirm and save"}));await screen.findByText(/Connection interrupted/);
 cleanup();render(form());await screen.findByText(/Recovered this tab/);expect(screen.getByRole("button",{name:"Change details"})).toBeDisabled();await user.click(screen.getByRole("button",{name:"Confirm and save"}));await waitFor(()=>expect(navigation.refresh).toHaveBeenCalledOnce());expect(fetcher.mock.calls[0][1]?.body).toBe(fetcher.mock.calls[1][1]?.body);
});
it("keeps a recovered market review private to its account",async()=>{
 vi.spyOn(globalThis,"fetch").mockRejectedValue(new TypeError("offline"));const user=userEvent.setup();render(form());await user.type(screen.getByLabelText("Cancellation reason"),"Private review");await user.click(screen.getByRole("button",{name:"Review details"}));cleanup();render(form(crypto.randomUUID()));expect(screen.queryByText(/Recovered this tab/)).not.toBeInTheDocument();expect(screen.queryByRole("button",{name:"Confirm and save"})).not.toBeInTheDocument();
});
it("refuses offline submission and preserves denied details",async()=>{
 const fetcher=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({error:"FORBIDDEN"}),{status:403}));const user=userEvent.setup();render(form());await user.type(screen.getByLabelText("Cancellation reason"),"Keep this reason");await user.click(screen.getByRole("button",{name:"Review details"}));await user.click(screen.getByRole("button",{name:"Confirm and save"}));await screen.findByText(/Your access has changed/);expect(screen.getByLabelText("Cancellation reason")).toHaveValue("Keep this reason");expect(navigation.refresh).not.toHaveBeenCalled();
 Object.defineProperty(navigator,"onLine",{configurable:true,value:false});window.dispatchEvent(new Event("offline"));await waitFor(()=>expect(screen.getByRole("button",{name:"Confirm and save"})).toBeDisabled());expect(fetcher).toHaveBeenCalledOnce();
});
it("shows every immutable receipt revision and permits a linked correction",()=>{
 const order:OrderView={id:orderId,offerId:crypto.randomUUID(),requestId:crypto.randomUUID(),sellerName:"Farmer",buyerName:"Buyer",product:"Maize",quantity:"10",unitPrice:"2000",currency:"UGX",grade:"A",status:"COLLECTED",holdUntil:"2026-11-25T12:00:00Z",version:3,reason:"Joint pickup",canSell:true,canBuy:false,collections:[{id:crypto.randomUUID(),sequence:2,total:"18000",quantity:"9",unitPrice:"2000",grade:"Agreed A",collectedOn:"2026-11-25",reason:"Exact scale",cancel:false,sellerApproved:true,buyerApproved:true,disputed:false,receiptHash:"a".repeat(64),issuedAt:"2026-11-25T12:00:00Z"}]};
 render(<MarketOrder actorId={actor} order={order}/>);expect(screen.getByText(/Receipt hash:/)).toHaveTextContent("a".repeat(64));expect(screen.getByRole("heading",{name:"Propose receipt correction"})).toBeVisible();expect(screen.queryByRole("heading",{name:"Cancel unused order"})).not.toBeInTheDocument();
});
