import type { PartnerTerms } from "@/modules/financing-insurance/contracts/partner";
export function PartnerTermsView({ terms }: { terms: PartnerTerms }) {
  const amount = (value: string) => `${terms.currency} ${value}`;
  return <section className="mt-6 space-y-3 rounded-xl border p-4"><h2 className="text-xl font-semibold">Complete synthetic terms</h2><p>Version {terms.version}. Simulation only: no legal contract, real debt, insurance cover or payment.</p>
    {terms.kind === "INPUT_FINANCING" ? <><p>Example principal: {amount(terms.principal)}</p><p>Example interest: {amount(terms.interestAmount)}</p><h3 className="font-semibold">Complete repayment schedule (example only)</h3><ul>{terms.repayments.map((r, i) => <li key={i}>{r.dueOn}: {amount(r.amount)}</li>)}</ul></> : <><p>Example total premium, including all listed fees: {amount(terms.premium)}</p><p>Example coverage limit: {amount(terms.coverageLimit)}</p><h3 className="font-semibold">Example covered events</h3><ul>{terms.coveredEvents.map((s, i) => <li key={i}>{s}</li>)}</ul><h3 className="font-semibold">Exclusions</h3><ul>{terms.exclusions.map((s, i) => <li key={i}>{s}</li>)}</ul><h3 className="font-semibold">Claims procedure</h3><p>{terms.claimsProcedure}</p></>}
    <h3 className="font-semibold">All fees</h3><ul>{terms.fees.map((fee, i) => <li key={i}>{fee.label}: {amount(fee.amount)}</li>)}</ul><h3 className="font-semibold">Conditions</h3><ul>{terms.conditions.map((s, i) => <li key={i}>{s}</li>)}</ul>
  </section>;
}
