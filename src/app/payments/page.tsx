import Link from "next/link";
import { cooperativePage } from "@/app/cooperatives/guard";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { cooperativeService } from "@/modules/cooperatives/infrastructure/services";
import { paymentService } from "@/modules/payments-wallet/infrastructure/services";
import { PaymentWorkspace } from "@/components/payments/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams; await cooperativePage(() => authorizationService().account());
  const scope = q.farmId ? { farmId: q.farmId } : q.organizationId ? { organizationId: q.organizationId } : null;
  if (!scope) {
    const orgs = await cooperativePage(() => cooperativeService().list());
    return <section><h1 className="text-3xl font-bold">Payment and wallet simulation</h1><p className="mt-4 font-semibold">Simulation only. No real funds move.</p><p className="mt-4">Choose a farm from its farm workspace or an accepted business workspace:</p><ul>{orgs.filter(o => o.member.status === "ACTIVE" && ["MANAGER", "BUYER"].includes(o.member.role)).map(o => <li key={o.id} className="mt-4"><Link className="underline" href={"/payments?organizationId=" + o.id}>{o.name}</Link></li>)}</ul><Link href="/farms" className="mt-5 block underline">My farms</Link></section>;
  }
  const view = await cooperativePage(() => paymentService().read(scope, q.cursor ?? null));
  const query = "farmId" in scope ? "farmId=" + scope.farmId : "organizationId=" + scope.organizationId;
  return <section><PaymentWorkspace view={view} />{view.nextCursor && <Link className="mt-4 block underline" href={"/payments?" + query + "&cursor=" + view.nextCursor}>More operations</Link>}<Link className="mt-5 block underline" href={"/payments?" + query}>Reload authoritative results</Link><Link className="mt-5 block underline" href="/payments">Change payment workspace</Link></section>;
}
