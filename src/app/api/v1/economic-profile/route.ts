import { economicProfileService } from "@/modules/economic-profile/infrastructure/services";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { commandBody, requireSameOrigin, privateHeaders, failureResponse } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try { requireSameOrigin(request); await authorizationService().account(); return Response.json(await economicProfileService().command(await commandBody(request)), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
export async function GET(request: Request) {
  try { return Response.json(await economicProfileService().read(Object.fromEntries(new URL(request.url).searchParams)), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
