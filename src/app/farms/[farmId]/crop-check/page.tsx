import Link from "next/link";
import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { loadPage } from "@/app/farmer/guard";
import { CaptureForm } from "@/components/image-intelligence/capture-form";
import { OUTCOME_HEADINGS, RISK_LABELS, SUBJECT_LABELS } from "@/components/image-intelligence/labels";
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ farmId: string }>; searchParams: Promise<{ cursor?: string }> }) {
  const { farmId } = await params, query = await searchParams, services = imageServices().assessments;
  const [choices, page] = await loadPage(() => Promise.all([services.choices(farmId), services.list(farmId, query.cursor ? { cursor: query.cursor } : {})]));
  return <section className="space-y-6"><Link href={`/farms/${farmId}`} className="underline">Back to farm</Link>
    <h1 className="text-3xl font-bold">Photo check</h1><p>{choices.farm.name}</p>
    <p>Take a photo of a leaf, fruit, plant, pest or animal. MyFarm suggests possible conditions or says it can't tell. It never confirms a diagnosis or gives treatment advice. Ask an assigned officer to review anything you are unsure about.</p>
    <CaptureForm farmId={farmId} crops={choices.crops} animals={choices.animals} />
    <h2 className="text-xl font-semibold">Earlier checks</h2>
    {page.items.length === 0 && <p>No photo checks yet on this farm.</p>}
    <ul className="space-y-3">{page.items.map(item => <li key={item.assessmentId}><Link className="block rounded-xl border border-border p-4" href={`/farms/${farmId}/crop-check/${item.assessmentId}`}>
      <span className="block font-semibold">{SUBJECT_LABELS[item.subject]} · {item.subjectLabel}: {item.outcome === "POSSIBLE_CONDITIONS" ? item.candidates.map(c => c.name).join(", ") : OUTCOME_HEADINGS[item.outcome]}</span>
      <span className="block">{RISK_LABELS[item.riskClass]}{item.reviewRecommended ? " · review recommended" : ""}</span>
      <span className="block text-sm">{item.answeredShares > 0 ? "Reviewed by an officer" : item.openShares > 0 ? "Shared, waiting for a reply" : "Not shared"} · <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}</time></span></Link></li>)}</ul>
    {page.nextCursor && <Link className="inline-block rounded-xl border border-border px-5 py-3" href={`/farms/${farmId}/crop-check?cursor=${page.nextCursor}`}>Older checks</Link>}
  </section>;
}
