import { redirect } from "next/navigation";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { RoleWorkspace } from "@/components/role-workspace";
import { OUTCOME_HEADINGS, SHARE_STATE_LABELS, SUBJECT_LABELS } from "@/components/image-intelligence/labels";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ scope?: string; cursor?: string }> }) {
  const query = await searchParams, scope = query.scope ?? "";
  let inbox;
  try { inbox = await imageServices().reviews.inbox(query.scope, query.cursor ? { cursor: query.cursor } : {}); }
  catch (error) {
    if (error instanceof FoundationError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (error instanceof FoundationError && (error.code === "FORBIDDEN" || error.code === "INVALID_INPUT")) redirect("/forbidden");
    throw new FoundationError("UNAVAILABLE");
  }
  return <RoleWorkspace title="Photo checks shared with me"><div className="mt-6 space-y-4">
    <a className="underline" href={`/agent?scope=${encodeURIComponent(scope)}`}>Back to assigned work</a>
    <p>Farmers choose which photo checks to share with you. A check disappears when the farmer withdraws it or your assignment ends.</p>
    {inbox.items.length === 0 && <p>No photo checks are shared with you right now.</p>}
    <ul className="space-y-3">{inbox.items.map(item => <li key={item.shareId}><a className="block rounded-xl border border-border p-4" href={`/agent/image-reviews/${item.shareId}?scope=${encodeURIComponent(scope)}`}>
      <span className="block font-semibold">{item.farmName}</span><span className="block">{SUBJECT_LABELS[item.assessment.subject]} · {item.assessment.subjectLabel} · {OUTCOME_HEADINGS[item.assessment.outcome]}</span>
      <span className="block text-sm">{SHARE_STATE_LABELS[item.state]}{item.assessment.reviewRecommended ? " · review recommended" : ""}</span></a></li>)}</ul>
    {inbox.nextCursor && <a className="inline-block rounded-xl border border-border px-5 py-3" href={`/agent/image-reviews?scope=${encodeURIComponent(scope)}&cursor=${inbox.nextCursor}`}>More shared checks</a>}
  </div></RoleWorkspace>;
}
