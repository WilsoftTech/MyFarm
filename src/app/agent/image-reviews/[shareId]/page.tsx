import { redirect } from "next/navigation";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { RoleWorkspace } from "@/components/role-workspace";
import { ResultView } from "@/components/image-intelligence/result-view";
import { PhotoButton } from "@/components/image-intelligence/photo-button";
import { ReviewForm } from "@/components/image-intelligence/review-form";
import { REVIEW_OUTCOME_LABELS, SHARE_STATE_LABELS } from "@/components/image-intelligence/labels";
export const dynamic = "force-dynamic";
export default async function Page({ params, searchParams }: { params: Promise<{ shareId: string }>; searchParams: Promise<{ scope?: string }> }) {
  const { shareId } = await params, query = await searchParams, scope = query.scope ?? "";
  let share;
  try { share = await imageServices().reviews.read(query.scope, shareId); }
  catch (error) {
    if (error instanceof FoundationError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    if (error instanceof FoundationError && (error.code === "FORBIDDEN" || error.code === "INVALID_INPUT")) redirect("/forbidden");
    throw new FoundationError("UNAVAILABLE");
  }
  return <RoleWorkspace title="Review a photo check"><div className="mt-6 space-y-6">
    <a className="underline" href={`/agent/image-reviews?scope=${encodeURIComponent(scope)}`}>Back to shared checks</a>
    <h2 className="text-2xl font-semibold">{share.farmName}</h2><p>{SHARE_STATE_LABELS[share.state]}</p>
    <ResultView assessment={share.assessment} />
    <PhotoButton endpoint={`/api/v1/agent/image-reviews/${shareId}/view?scope=${encodeURIComponent(scope)}`} />
    {share.reviews.length > 0 && <section aria-labelledby="your-reviews" className="space-y-2"><h2 id="your-reviews" className="text-xl font-semibold">Your reviews</h2>
      {share.reviews.map(review => <div key={review.reviewId} className="border-l-4 border-border pl-3"><p className="font-semibold">{REVIEW_OUTCOME_LABELS[review.outcome]}</p>{review.note && <p className="whitespace-pre-wrap">{review.note}</p>}</div>)}</section>}
    <ReviewForm scope={scope} shareId={shareId} />
  </div></RoleWorkspace>;
}
