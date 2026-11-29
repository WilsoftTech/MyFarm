import { paymentService } from "@/modules/payments-wallet/infrastructure/services";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { commandBody, requireSameOrigin, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try { requireSameOrigin(request); await authorizationService().account(); return Response.json(await paymentService().command(await commandBody(request)), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
export async function GET(request: Request) {
  try { const q = new URL(request.url).searchParams; return Response.json(await paymentService().read(q.has("farmId") ? { farmId: q.get("farmId") } : { organizationId: q.get("organizationId") }, q.get("cursor")), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
