import { cooperativePage } from "@/app/cooperatives/guard";
import { economicProfileService } from "@/modules/economic-profile/infrastructure/services";
import { ProfileWorkspace } from "@/components/economic-profile/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ shareId: string }> }) {
  const p = await params;
  return <ProfileWorkspace view={await cooperativePage(() => economicProfileService().read({ shareId: p.shareId }))} />;
}
