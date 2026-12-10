"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { REVIEW_OUTCOMES } from "@/modules/image-intelligence/contracts/assessment";
import { Button } from "../ui/button";
import { Field } from "../farmer-registry/field";
import { REVIEW_OUTCOME_LABELS } from "./labels";

/** An officer's review is appended; earlier reviews stay as they were. */
export function ReviewForm({ scope, shareId }: { scope: string; shareId: string }) {
  const router = useRouter(), requestId = useRef<string | null>(null), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  return <form className="space-y-3 rounded-xl border border-border p-4" onSubmit={event => {
    event.preventDefault(); const form = event.currentTarget, fields = new FormData(form); setBusy(true);
    requestId.current ??= crypto.randomUUID();
    void fetch(`/api/v1/agent/image-reviews?scope=${encodeURIComponent(scope)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ requestId: requestId.current, shareId, outcome: fields.get("outcome"), note: String(fields.get("note") ?? "") }) })
      .then(response => { if (response.ok) { requestId.current = null; form.reset(); setMessage("Review saved. The farmer can now see it."); router.refresh(); } else setMessage(response.status === 403 ? "The farmer withdrew this photo or your assignment ended." : "Could not save. Your text is kept; try again."); })
      .catch(() => setMessage("Could not reach MyFarm. Your text is kept; try again when connected.")).finally(() => setBusy(false));
  }}><h2 className="text-xl font-semibold">Add your review</h2>
    <Field id="review-outcome" label="Your view">{aria => <select {...aria} name="outcome" required defaultValue="" onChange={() => { requestId.current = null; }} className="min-h-12 w-full rounded-xl border p-3"><option value="" disabled>Choose one</option>{REVIEW_OUTCOMES.map(value => <option key={value} value={value}>{REVIEW_OUTCOME_LABELS[value]}</option>)}</select>}</Field>
    <Field id="review-note" label="Note for the farmer" optional hint="At most 1000 characters.">{aria => <textarea {...aria} name="note" maxLength={1000} onChange={() => { requestId.current = null; }} className="min-h-24 w-full rounded-xl border p-3" />}</Field>
    <Button type="submit" disabled={busy}>Save review</Button>{message && <p role="status">{message}</p>}
  </form>;
}
