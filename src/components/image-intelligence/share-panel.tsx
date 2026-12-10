"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AssessmentDetail } from "@/modules/image-intelligence/contracts/assessment";
import { Button } from "../ui/button";
import { Field } from "../farmer-registry/field";
import { REVIEW_OUTCOME_LABELS, SHARE_STATE_LABELS } from "./labels";

const FAILURES: Record<number, string> = { 403: "This officer is no longer assigned to your farm, or you are not the farm owner.", 409: "Already shared with this officer, or the share changed. Reload and check." };
/** The owner's explicit, revocable choice to show one check and its photo to one assigned officer (D-P20-002 item 5). */
export function SharePanel({ farmId, detail }: { farmId: string; detail: Pick<AssessmentDetail, "shares" | "officers" | "canShare"> & { assessment: { assessmentId: string } } }) {
  const router = useRouter(), [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [confirmed, setConfirmed] = useState(false);
  async function post(body: Record<string, unknown>, done: string) {
    setBusy(true);
    try {
      const response = await fetch(`/api/v1/farms/${farmId}/image-shares`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId: crypto.randomUUID(), confirmed: true, ...body }) });
      setMessage(response.ok ? done : FAILURES[response.status] ?? "Could not save. Try again when connected.");
      if (response.ok) { setConfirmed(false); router.refresh(); }
    } catch { setMessage("Could not reach MyFarm. Try again when connected."); } finally { setBusy(false); }
  }
  return <section aria-labelledby="review-heading" className="space-y-4">
    <h2 id="review-heading" className="text-2xl font-semibold">Ask a reviewer</h2>
    <p>Only an extension officer you have assigned to this farm can review. They see this photo, the result and the farm name. No response time is promised.</p>
    {!detail.canShare && <p>Only the farm owner can share a photo check.</p>}
    {detail.canShare && detail.officers.length === 0 && <p>No assigned officer can receive this check now. <a className="underline" href={`/farms/${farmId}/officers`}>Manage officer access</a></p>}
    {detail.canShare && detail.officers.length > 0 && <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={event => { event.preventDefault(); const fields = new FormData(event.currentTarget); void post({ type: "SHARE", assessmentId: detail.assessment.assessmentId, assignmentId: fields.get("assignmentId") }, "Shared. You can withdraw it at any time."); }}>
      <Field id="share-officer" label="Assigned officer (account ID)">{aria => <select {...aria} name="assignmentId" required className="min-h-12 w-full rounded-xl border p-3">{detail.officers.map(o => <option key={o.assignmentId} value={o.assignmentId}>{o.officerId}</option>)}</select>}</Field>
      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />I choose to share this photo and result with this officer. I can withdraw it later.</label>
      <Button type="submit" disabled={busy || !confirmed}>Share with officer</Button>
    </form>}
    {detail.shares.length > 0 && <ul className="space-y-3">{detail.shares.map(share => <li key={share.shareId} className="rounded-xl border border-border p-4">
      <p className="break-all font-semibold">{share.officerId}</p><p>{SHARE_STATE_LABELS[share.state]}</p>
      {share.reviews.map(review => <div key={review.reviewId} className="mt-2 border-l-4 border-border pl-3"><p className="font-semibold">{REVIEW_OUTCOME_LABELS[review.outcome]}</p>{review.note && <p className="whitespace-pre-wrap">{review.note}</p>}<p className="text-sm"><time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}</time></p></div>)}
      {detail.canShare && share.state !== "WITHDRAWN" && <Button type="button" variant="outline" className="mt-3" disabled={busy} onClick={() => void post({ type: "WITHDRAW", shareId: share.shareId, expectedVersion: share.version }, "Withdrawn. The officer can no longer see this check.")}>Withdraw from this officer</Button>}
    </li>)}</ul>}
    {message && <p role="status">{message}</p>}
  </section>;
}
