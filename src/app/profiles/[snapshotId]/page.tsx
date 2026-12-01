import { cooperativePage } from "@/app/cooperatives/guard";
import { economicProfileService } from "@/modules/economic-profile/infrastructure/services";
import { ProfileWorkspace } from "@/components/economic-profile/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ snapshotId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const p = await params, q = await searchParams;
  return <ProfileWorkspace view={await cooperativePage(() => economicProfileService().read({ snapshotId: p.snapshotId, ...(q.cursor ? { cursor: q.cursor } : {}) }))} />;
}
