"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { procurementTotal } from "@/modules/cooperatives/domain/operations";
import { createCooperativeSchema, operationCommandSchema, relationshipCommandSchema } from "@/modules/cooperatives/contracts/cooperative";
import { marketCommandSchema } from "@/modules/market-linkages/contracts/market";
import { profileCommandSchema } from "@/modules/economic-profile/contracts/profile";
import { partnerCommandSchema } from "@/modules/financing-insurance/contracts/partner";
import { paymentCommandSchema } from "@/modules/payments-wallet/contracts/payment";
export interface Field { name: string; label: string; type?: "text" | "date" | "checkbox" | "checkboxes" | "datetime-local"; options?: { value: string; label: string }[]; optional?: boolean; initial?: string }
const messages: Record<string, string> = { FORBIDDEN: "Your access has changed. Reload to check your access. Your details are still here.", CONFLICT: "These details conflict with the current records. Reload and review before making a new request.", INVALID_INPUT: "Check quantities, dates and other details. Your details are still here.", RATE_LIMITED: "Too many attempts. Wait a minute, then retry the same review.", UNAUTHENTICATED: "Your session has ended. Sign in again, then retry." };
/** A reviewed request remains identical through uncertain network failures. No success before commit. */
type CommandValue = string | number | boolean | null | string[];
function reviewedValue(value: CommandValue | undefined, field: Field): string {
  if (Array.isArray(value)) return value.map(item => field.options?.find(option => option.value === item)?.label ?? item).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return field.options?.find(option => option.value === value)?.label ?? String(value ?? "Not provided");
}
interface CommandFormProps {
  actorId: string; title: string; endpoint: string; fixed?: Record<string, CommandValue>; fields?: Field[]; destination?: string; notice?: string;
}
export function CommandForm(props: CommandFormProps) {
  return <ReviewedCommandForm key={JSON.stringify([props.actorId, props.endpoint, props.title, props.fixed ?? {}])} {...props} />;
}
function ReviewedCommandForm({ actorId, title, endpoint, fixed = {}, fields = [], destination, notice }: CommandFormProps) {
  const prefix = useId(), router = useRouter(), form = useRef<HTMLFormElement>(null);
  const [review, setReview] = useState<Record<string, CommandValue> | null>(null);
  const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false); const [offline, setOffline] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const recoveryKey = "myfarm:cooperative-review:v1:" + JSON.stringify([actorId, endpoint, title, fixed]);
  useEffect(() => {
    function restore() {
      try {
        const saved: unknown = JSON.parse(sessionStorage.getItem(recoveryKey) ?? "null");
        if (!saved || typeof saved !== "object" || !("review" in saved) || !("submitted" in saved)) return;
        const parsed = endpoint === "/api/v1/financing" ? partnerCommandSchema.safeParse(saved.review) : endpoint === "/api/v1/economic-profile" ? profileCommandSchema.safeParse(saved.review) : endpoint === "/api/v1/payments" ? paymentCommandSchema.safeParse(saved.review) : endpoint === "/api/v1/market" ? marketCommandSchema.safeParse(saved.review) : endpoint === "/api/v1/cooperatives" ? createCooperativeSchema.safeParse(saved.review) : endpoint.endsWith("/relationships") ? relationshipCommandSchema.safeParse(saved.review) : operationCommandSchema.safeParse(saved.review);
        if (parsed.success) { setReview(parsed.data); setUncertain(saved.submitted === true); setMessage("Recovered this tab’s exact review. Retry it to recover any saved result."); }
      } catch { /* A browser may deny session storage; saves check persistence before sending. */ }
    }
    restore();
  }, [recoveryKey, endpoint]);
  function retain(candidate: Record<string, CommandValue>, submitted: boolean): boolean {
    try { sessionStorage.setItem(recoveryKey, JSON.stringify({ review: candidate, submitted })); return true; }
    catch { setMessage("This browser cannot keep the review for safe retry. Nothing new was sent. Enable tab storage before saving."); return false; }
  }
  useEffect(() => { const update = () => setOffline(!navigator.onLine); update(); window.addEventListener("online", update); window.addEventListener("offline", update); return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); }; }, []);
  function prepare(data: FormData) {
    const values: Record<string, CommandValue> = { ...fixed };
    for (const field of fields) values[field.name] = field.type === "checkboxes" ? data.getAll(field.name).map(String) : field.type === "checkbox" ? data.get(field.name) === "on" : String(data.get(field.name) ?? "").trim();
    for (const field of fields.filter(field => field.type === "datetime-local")) {
      const date = new Date(String(values[field.name]));
      if (!Number.isFinite(date.getTime())) { setMessage("Choose a valid date and time."); return; }
      values[field.name] = date.toISOString();
    }
    if (values.type === "PROCURE" && !values.harvestId) values.harvestId = null;
    if (!values.type) values.organizationId = crypto.randomUUID();
    if (values.type === "PROCURE") {
      try { procurementTotal(String(values.quantity), String(values.unitPrice), String(values.unit)); }
      catch { setMessage("Check the quantity and price. Eggs and birds must be whole numbers, and the total must be greater than zero."); return; }
    }
    let candidate: Record<string, CommandValue> = { ...values, requestId: crypto.randomUUID(), confirmed: true };
    if (endpoint === "/api/v1/market" || endpoint === "/api/v1/payments" || endpoint === "/api/v1/economic-profile" || endpoint === "/api/v1/financing") {
      const parsed = endpoint === "/api/v1/financing" ? partnerCommandSchema.safeParse(candidate) : endpoint === "/api/v1/economic-profile" ? profileCommandSchema.safeParse(candidate) : endpoint === "/api/v1/payments" ? paymentCommandSchema.safeParse(candidate) : marketCommandSchema.safeParse(candidate);
      if (!parsed.success) { setMessage("Check the quantities, dates and other details before reviewing."); return; }
      // Use the same validated key order before the first send and after recovery.
      candidate = parsed.data;
    }
    if (!retain(candidate, false)) return;
    setReview(candidate); setUncertain(false); setMessage("");
  }
  async function save() {
    if (!review || busy || offline) return;
    if (!retain(review, true)) return;
    setBusy(true); setMessage("");
    setUncertain(true);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(review) });
      if (!response.ok) {
        const result: unknown = await response.json();
        const code = result && typeof result === "object" && "error" in result && typeof result.error === "string" ? result.error : "UNAVAILABLE";
        if (!uncertain && code in messages) { retain(review, false); setUncertain(false); }
        setMessage(messages[code] ?? "Unable to confirm the save. Keep this review and retry; the same request cannot create a duplicate."); return;
      }
      try { sessionStorage.removeItem(recoveryKey); } catch { /* A retained old request still replays safely. */ }
      setMessage("Saved and confirmed by MyFarm."); setReview(null); setUncertain(false); form.current?.reset();
      if (destination) router.push(destination);
      else if (!fixed.type) router.push("/cooperatives/" + String(review.organizationId));
      router.refresh();
    } catch { setMessage("Connection interrupted. Your review is still here. Retry this same review to recover the saved result without a duplicate."); }
    finally { setBusy(false); }
  }
  return <section className="mt-5 rounded-xl border border-border p-4"><h3 className="text-lg font-semibold">{title}</h3>{notice && <p className="mt-2 text-sm leading-6">{notice}</p>}
    <p className="mt-2 text-sm">Online confirmation required. Reviewed details are kept in this tab for retry through a reload. Closing the tab or clearing browser storage can lose them.</p>
    {offline && <p role="status" className="mt-3">You are offline. Reconnect before confirming. Unreviewed details are not saved on this device.</p>}
    <form ref={form} onSubmit={event => { event.preventDefault(); prepare(new FormData(event.currentTarget)); }} className="mt-4 space-y-4">
      <fieldset disabled={busy || review !== null} className="space-y-4">{fields.map(field => <div key={field.name}>
        {field.type === "checkboxes" ? <fieldset><legend className="mb-2 block font-medium">{field.label}</legend>{field.options?.map(option => <label key={option.value} className="flex min-h-12 items-center gap-3"><input type="checkbox" name={field.name} value={option.value} />{option.label}</label>)}</fieldset> : <><label htmlFor={prefix + field.name} className="mb-2 block font-medium">{field.label}{field.optional ? " (optional)" : ""}</label>
        {field.options ? <select id={prefix + field.name} name={field.name} required={!field.optional} defaultValue={field.initial ?? ""} className="min-h-12 w-full rounded-xl border bg-background p-3"><option value="">Choose</option>{field.options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
          : <Input id={prefix + field.name} name={field.name} type={field.type ?? "text"} defaultValue={field.initial} required={!field.optional && field.type !== "checkbox"} maxLength={field.type === "date" || field.type === "checkbox" ? undefined : 500} />}</>}
      </div>)}<Button type="submit" disabled={offline}>Review details</Button></fieldset>
      {review && <div className="rounded-xl bg-muted p-4"><h4 className="font-semibold">Confirm this exact review</h4><dl className="mt-3 space-y-2">{fields.map(field => <div key={field.name}><dt className="font-medium">{field.label}</dt><dd className="break-words">{reviewedValue(review[field.name], field)}</dd></div>)}</dl>
        {review.type === "PROCURE" && <p className="mt-3 font-semibold">Total: {String(review.currency)} {procurementTotal(String(review.quantity), String(review.unitPrice), String(review.unit))}</p>}
        {uncertain && <p className="mt-3">Recover this review’s result before making changes.</p>}
        <div className="mt-4 flex flex-wrap gap-3"><Button type="button" onClick={save} disabled={busy || offline}>{busy ? "Saving…" : "Confirm and save"}</Button><Button type="button" variant="outline" disabled={busy || uncertain} onClick={() => { try { sessionStorage.removeItem(recoveryKey); } catch { return; } setReview(null); setMessage(""); }}>Change details</Button></div>
      </div>}
      {message && <p role="status" aria-live="polite" className="leading-6">{message}</p>}
    </form>
  </section>;
}
