import type { AssessmentView } from "@/modules/image-intelligence/contracts/assessment";
import { conditionEntry, CONFIRMATION_NOTICE, SYNTHETIC_CONTENT_NOTICE } from "@/modules/image-intelligence/domain/knowledge";
import { BAND_LABELS, OUTCOME_HEADINGS, REASON_TEXT, RISK_LABELS, SIMULATION_NOTICE, SUBJECT_LABELS, UNVALIDATED_NOTICE } from "./labels";

/** MYF-P20-AC002 view: uncertainty, risk, escalation and versions are always visible; nothing reads as a diagnosis. */
export function ResultView({ assessment }: { assessment: AssessmentView }) {
  const unknown = assessment.outcome !== "POSSIBLE_CONDITIONS";
  return <div className="space-y-5">
    <p role="note" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-3 font-semibold">{SIMULATION_NOTICE}</p>
    <p>{SUBJECT_LABELS[assessment.subject]} · {assessment.subjectLabel} · checked <time dateTime={assessment.createdAt}>{new Date(assessment.createdAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}</time> (East Africa Time)</p>
    <section aria-labelledby="result-heading" className="space-y-3">
      <h2 id="result-heading" className="text-2xl font-semibold">{OUTCOME_HEADINGS[assessment.outcome]}</h2>
      {unknown && assessment.reason && <p>{REASON_TEXT[assessment.reason]}</p>}
      {!unknown && <><p>{UNVALIDATED_NOTICE} {CONFIRMATION_NOTICE}</p>
        <ul className="space-y-3">{assessment.candidates.map(candidate => <li key={candidate.conditionId} className="rounded-xl border border-border p-4">
          <h3 className="text-lg font-semibold">Possible: {candidate.name}</h3>
          <p>{BAND_LABELS[candidate.band]} (not validated)</p><p>{RISK_LABELS[candidate.risk]}</p>
          {conditionEntry(candidate.conditionId) && <p className="mt-2">{conditionEntry(candidate.conditionId)!.summary}</p>}
        </li>)}</ul>
        <p className="text-sm">{SYNTHETIC_CONTENT_NOTICE}</p></>}
    </section>
    <p className={assessment.riskClass === "URGENT" || assessment.reviewRecommended ? "rounded-xl border-2 border-red-700 bg-red-50 p-3 font-semibold" : ""}>
      {assessment.riskClass === "UNKNOWN" ? "Risk unknown." : RISK_LABELS[assessment.riskClass] + "."}{" "}
      {assessment.reviewRecommended ? "We recommend a qualified person reviews this photo." : "You can ask a reviewer if you are unsure."}</p>
    <details className="rounded-xl border border-border p-4"><summary className="cursor-pointer font-semibold">Versions used</summary>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm"><dt>Check</dt><dd>{assessment.adapter}</dd><dt>Model</dt><dd>{assessment.modelVersion}</dd><dt>Knowledge</dt><dd>{assessment.knowledgeVersion}</dd><dt>Rules</dt><dd>{assessment.rulesVersion}</dd></dl>
    </details>
  </div>;
}
