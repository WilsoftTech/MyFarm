"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IMAGE_SUBJECTS, type ImageSubject } from "@/modules/image-intelligence/domain/intake";
import { QUALITY_TEXT } from "@/modules/image-intelligence/domain/quality";
import { preparePhoto, type PreparedPhoto } from "@/modules/image-intelligence/client/capture";
import { Button } from "../ui/button";
import { Field } from "../farmer-registry/field";
import { INTAKE_TEXT, SIMULATION_NOTICE, SUBJECT_LABELS } from "./labels";

type Choice = { id: string; name: string };
const FAILURES: Record<number, string> = {
  400: "The photo or details could not be accepted. Check them and try again.", 401: "Your session ended. Sign in again; your photo stays on this page until you leave it.",
  403: "You no longer have access to this farm.", 409: "This photo was already sent with different details. Choose the photo again.",
  429: "Too many photos have been sent recently. Try again later.",
};
/** Guided capture (MYF-P20-R001): subject first, then a photo re-encoded on this phone, with quality guidance before sending. */
export function CaptureForm({ farmId, crops, animals }: { farmId: string; crops: Choice[]; animals: Choice[] }) {
  const router = useRouter(), form = useRef<HTMLFormElement>(null);
  const [subject, setSubject] = useState<ImageSubject>("LEAF"), [photo, setPhoto] = useState<PreparedPhoto | null>(null);
  const [message, setMessage] = useState(""), [busy, setBusy] = useState(false), [anyway, setAnyway] = useState(false);
  // Kept until the server accepts, so a retry after a failure is the same request and never creates a second check.
  const requestId = useRef<string | null>(null);
  const choices = subject === "ANIMAL" ? animals : crops;
  async function choose(file: File | undefined) {
    setPhoto(null); setAnyway(false); setMessage(""); requestId.current = null;
    if (!file) return;
    setBusy(true);
    try {
      const prepared = await preparePhoto(file);
      if ("problem" in prepared) setMessage(INTAKE_TEXT[prepared.problem]); else setPhoto(prepared);
    } catch { setMessage(INTAKE_TEXT.UNREADABLE); } finally { setBusy(false); }
  }
  async function send(fields: FormData) {
    if (!photo) { setMessage("Choose or take a photo first."); return; }
    if (photo.hints.length > 0 && !anyway) { setMessage("Retake the photo, or tick that you want to use it anyway."); return; }
    if (!navigator.onLine) { setMessage("Photo checks need a connection. Nothing was sent; connect and try again."); return; }
    requestId.current ??= crypto.randomUUID();
    const body = new FormData();
    body.set("requestId", requestId.current); body.set("subject", subject); body.set("subjectId", String(fields.get("subjectId") ?? ""));
    body.set("sha256", photo.sha256); body.set("qualityHints", photo.hints.join(",")); body.set("photo", photo.blob, "photo.jpg");
    setBusy(true); setMessage("Checking the photo…");
    try {
      const response = await fetch(`/api/v1/farms/${farmId}/image-assessments`, { method: "POST", body });
      if (!response.ok) { setMessage(FAILURES[response.status] ?? "Could not finish. Your photo is still here; try again."); return; }
      const result: { assessment: { assessmentId: string } } = await response.json();
      router.push(`/farms/${farmId}/crop-check/${result.assessment.assessmentId}`);
    } catch { setMessage("Could not reach MyFarm. Your photo is still here; try again when connected."); }
    finally { setBusy(false); }
  }
  return <form ref={form} className="space-y-5 rounded-2xl border border-border bg-white p-5" onSubmit={event => { event.preventDefault(); void send(new FormData(event.currentTarget)); }}>
    <h2 className="text-xl font-semibold">Check a photo</h2>
    <p role="note" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-3 font-semibold">{SIMULATION_NOTICE}</p>
    <fieldset className="space-y-2"><legend className="field-label">What does the photo show?</legend>
      <div className="grid gap-2 sm:grid-cols-2">{IMAGE_SUBJECTS.map(value => <label key={value} className="flex min-h-12 items-center gap-3 rounded-xl border p-3"><input type="radio" name="subject" value={value} checked={subject === value} onChange={() => { setSubject(value); requestId.current = null; }} className="size-5" />{SUBJECT_LABELS[value]}</label>)}</div>
    </fieldset>
    <Field id="image-subject-id" label={subject === "ANIMAL" ? "Which animal or bird?" : "Which crop?"}>{aria => <select {...aria} key={subject} name="subjectId" required defaultValue="" onChange={() => { requestId.current = null; }} className="min-h-12 w-full rounded-xl border p-3"><option value="" disabled>Choose one</option>{choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}</Field>
    <Field id="image-photo" label="Photo" hint="Fill the frame, use daylight and hold the phone steady. Location and camera details are removed on this phone before sending.">{aria => <input {...aria} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="block w-full min-h-12" onChange={event => void choose(event.target.files?.[0])} />}</Field>
    {photo && <div aria-live="polite" className="space-y-2">{photo.hints.length === 0 ? <p>Photo ready: {photo.width} × {photo.height} pixels.</p> : <>
      <ul className="list-disc space-y-1 pl-5" aria-label="Photo quality guidance">{photo.hints.map(hint => <li key={hint}>{QUALITY_TEXT[hint]}</li>)}</ul>
      <p>A photo like this will show "We can't tell". You can still send it to keep it and ask a reviewer.</p>
      <label className="flex min-h-12 items-center gap-3"><input type="checkbox" className="size-5" checked={anyway} onChange={event => setAnyway(event.target.checked)} />Use this photo anyway</label></>}</div>}
    <Button type="submit" disabled={busy}>Check photo</Button>
    {message && <p role="status">{message}</p>}
  </form>;
}
