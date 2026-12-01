import { cooperativePage } from "@/app/cooperatives/guard";
import { partnerService } from "@/modules/financing-insurance/infrastructure/services";
import { PartnerWorkspace } from "@/components/financing-insurance/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const query = q.farmId ? { farmId: q.farmId, ...(q.cursor ? { cursor: q.cursor } : {}), ...(q.consentCursor ? { consentCursor: q.consentCursor } : {}) }
    : q.consentId ? { consentId: q.consentId } : { received: "true", ...(q.cursor ? { cursor: q.cursor } : {}) };
  return <PartnerWorkspace view={await cooperativePage(() => partnerService().read(query))} />;
}
