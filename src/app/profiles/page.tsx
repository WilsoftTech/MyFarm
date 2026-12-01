import { cooperativePage } from "@/app/cooperatives/guard";
import { economicProfileService } from "@/modules/economic-profile/infrastructure/services";
import { ProfileWorkspace } from "@/components/economic-profile/workspace";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams, query = q.farmId ? { farmId: q.farmId, ...(q.cursor ? { cursor: q.cursor } : {}) } : { received: "true", ...(q.cursor ? { cursor: q.cursor } : {}) };
  return <ProfileWorkspace view={await cooperativePage(() => economicProfileService().read(query))} />;
}
