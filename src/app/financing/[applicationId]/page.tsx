import { cooperativePage } from "@/app/cooperatives/guard";
import { partnerService } from "@/modules/financing-insurance/infrastructure/services";
import { PartnerWorkspace } from "@/components/financing-insurance/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ applicationId: string }>; searchParams: Promise<{ cursor?: string }> }) {
  const { applicationId } = await params, { cursor } = await searchParams;
  return <PartnerWorkspace view={await cooperativePage(() => partnerService().read({ applicationId, ...(cursor ? { cursor } : {}) }))} />;
}
