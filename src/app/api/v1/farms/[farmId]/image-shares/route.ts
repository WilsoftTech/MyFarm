import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { commandBody, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
/** The farm owner shares one assessment with an assigned officer, or withdraws that share. */
export async function POST(request: Request, context: { params: Promise<{ farmId: string }> }) {
  try { return Response.json(await imageServices().assessments.share((await context.params).farmId, await commandBody(request)), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
