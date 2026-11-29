import { beforeEach,it,expect,vi } from "vitest";
import { render,screen,waitFor,cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CommandForm } from "@/components/cooperatives/command-form";


const navigation=vi.hoisted(()=>({refresh:vi.fn(),push:vi.fn()}));
vi.mock("next/navigation",()=>({useRouter:()=>navigation}));
beforeEach(()=>{vi.restoreAllMocks();sessionStorage.clear();navigation.refresh.mockClear();Object.defineProperty(navigator,"onLine",{configurable:true,value:true});});
const actor=crypto.randomUUID(),orderId=crypto.randomUUID();
const fixed={type:"PAYOUT",walletId:orderId};
function form(account=actor){return <CommandForm actorId={account} title="Simulate withdrawal" endpoint="/api/v1/payments" fixed={fixed} fields={[{name:"amount",label:"Simulated amount"},{name:"scenario",label:"Simulation result",initial:"SUCCESS"}]}/>;}
it("retains the exact payment review after reload and uncertain save",async()=>{
 const fetcher=vi.spyOn(globalThis,"fetch").mockRejectedValueOnce(new TypeError("response lost")).mockResolvedValueOnce(new Response("{}",{status:200}));const user=userEvent.setup();
 render(form());await user.type(screen.getByLabelText("Simulated amount"),"20000");await user.click(screen.getByRole("button",{name:"Review details"}));expect(fetcher).not.toHaveBeenCalled();await user.click(screen.getByRole("button",{name:"Confirm and save"}));await screen.findByText(/Connection interrupted/);
 cleanup();render(form());await screen.findByText(/Recovered this tab/);expect(screen.getByRole("button",{name:"Change details"})).toBeDisabled();await user.click(screen.getByRole("button",{name:"Confirm and save"}));await waitFor(()=>expect(navigation.refresh).toHaveBeenCalledOnce());expect(fetcher.mock.calls[0][1]?.body).toBe(fetcher.mock.calls[1][1]?.body);
});
it("keeps a recovered payment review private to its account",async()=>{
 vi.spyOn(globalThis,"fetch").mockRejectedValue(new TypeError("offline"));const user=userEvent.setup();render(form());await user.type(screen.getByLabelText("Simulated amount"),"20000");await user.click(screen.getByRole("button",{name:"Review details"}));cleanup();render(form(crypto.randomUUID()));expect(screen.queryByText(/Recovered this tab/)).not.toBeInTheDocument();expect(screen.queryByRole("button",{name:"Confirm and save"})).not.toBeInTheDocument();
});
it("refuses offline submission and preserves denied details",async()=>{
 const fetcher=vi.spyOn(globalThis,"fetch").mockResolvedValue(new Response(JSON.stringify({error:"FORBIDDEN"}),{status:403}));const user=userEvent.setup();render(form());await user.type(screen.getByLabelText("Simulated amount"),"20000");await user.click(screen.getByRole("button",{name:"Review details"}));await user.click(screen.getByRole("button",{name:"Confirm and save"}));await screen.findByText(/Your access has changed/);expect(screen.getByLabelText("Simulated amount")).toHaveValue("20000");expect(navigation.refresh).not.toHaveBeenCalled();
 Object.defineProperty(navigator,"onLine",{configurable:true,value:false});window.dispatchEvent(new Event("offline"));await waitFor(()=>expect(screen.getByRole("button",{name:"Confirm and save"})).toBeDisabled());expect(fetcher).toHaveBeenCalledOnce();
});
