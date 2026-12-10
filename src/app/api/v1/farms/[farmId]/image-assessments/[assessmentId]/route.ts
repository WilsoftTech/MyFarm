import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
export async function GET(_request: Request, context: { params: Promise<{ farmId: string; assessmentId: string }> }) {
  try { const { farmId, assessmentId } = await context.params; return Response.json(await imageServices().assessments.detail(farmId, assessmentId), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
