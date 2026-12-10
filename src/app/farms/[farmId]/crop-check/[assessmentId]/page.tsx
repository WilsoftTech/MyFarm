import Link from "next/link";
import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { loadPage } from "@/app/farmer/guard";
import { ResultView } from "@/components/image-intelligence/result-view";
import { PhotoButton } from "@/components/image-intelligence/photo-button";
import { SharePanel } from "@/components/image-intelligence/share-panel";
export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ farmId: string; assessmentId: string }> }) {
  const { farmId, assessmentId } = await params;
  const detail = await loadPage(() => imageServices().assessments.detail(farmId, assessmentId));
  return <section className="space-y-6"><Link href={`/farms/${farmId}/crop-check`} className="underline">Back to photo checks</Link>
    <h1 className="text-3xl font-bold">Photo check result</h1><p>{detail.farm.name}</p>
    <ResultView assessment={detail.assessment} />
    <PhotoButton endpoint={`/api/v1/farms/${farmId}/image-assessments/${assessmentId}/view`} />
    <SharePanel farmId={farmId} detail={detail} />
  </section>;
}
