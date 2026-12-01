import Link from "next/link";
import { redirect } from "next/navigation";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { Button } from "@/components/ui/button";
import { OfflineSetup } from "@/components/offline/offline-setup";
import { SignOutForm } from "@/components/offline/sign-out-form";
export const dynamic = "force-dynamic";
export default async function WorkspacePage() {
let overview;
try { overview = await authorizationService().overview(); }
catch (error) {
if (error instanceof FoundationError && error.code === "UNAUTHENTICATED") redirect("/sign-in?reason=session-required");
if (error instanceof FoundationError && error.code === "FORBIDDEN") redirect("/forbidden");
throw new FoundationError("UNAVAILABLE");
}
return <section><div className="flex flex-wrap items-start justify-between gap-5"><div><p className="text-sm text-primary">Your workspace</p><h1 className="mt-2 text-3xl font-bold">Welcome to MyFarm</h1></div><SignOutForm /><OfflineSetup /></div>
<p className="mt-6 leading-7">Your account is verified. Choose an available workspace below.</p>
<Link href="/market" className="mt-5 inline-block min-h-12 rounded-xl border px-5 py-3 underline">Produce market</Link>
<Link href="/financing" className="mt-5 inline-block min-h-12 rounded-xl border px-5 py-3 underline">Financing and insurance examples</Link>
<Link href="/profiles" className="mt-5 inline-block min-h-12 rounded-xl border px-5 py-3 underline">Farm Economic Profiles</Link>
<Link href="/payments" className="mt-5 inline-block min-h-12 rounded-xl border px-5 py-3 underline">Payment and wallet simulation</Link>
<Link href="/cooperatives" className="mt-5 inline-block min-h-12 rounded-xl border px-5 py-3 underline">My cooperatives and agribusinesses</Link>
<details className="mt-6 rounded-xl border p-4"><summary>Share my account ID for assisted registration</summary><p className="mt-3">Share directly with your officer. Review their private link using your own login before accepting any registration.</p><p className="break-all font-mono">{overview.accountId}</p></details><Button asChild className="mt-6"><Link href="/farmer">My farmer profile and farms</Link></Button>
{overview.scopes.length === 0 ? <div className="mt-8 rounded-2xl border border-border bg-white p-6"><h2 className="font-semibold">No workspace assigned</h2><p className="mt-3 leading-7">Register as a farmer above to start your farm records, or ask the project owner to assign access.</p></div> :
<ul className="mt-8 grid gap-4 sm:grid-cols-2">{overview.scopes.map(scope => <li key={scope.organizationId} className="rounded-2xl border border-border bg-white p-6"><h2 className="text-xl font-semibold">{scope.name}</h2><p className="mt-2 text-sm">Access: {scope.role.toLowerCase()}</p>{scope.role === "FARMER" ? <Link className="mt-4 block underline" href="/farms">Open my farms</Link> : <p className="mt-4 text-sm leading-6">Tools for this role are coming in later releases.</p>}{scope.role === "AGENT" && <Link className="mt-4 block underline" href={"/agent?scope=" + scope.organizationId}>Open agent workspace</Link>}{scope.role === "ADMIN" && <Link className="mt-4 block underline" href={"/admin?scope=" + scope.organizationId}>Open administrator workspace</Link>}</li>)}</ul>}
</section>;
}
