import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { commandBody, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  try { const query = Object.fromEntries(new URL(request.url).searchParams), { scope, ...rest } = query; return Response.json(await imageServices().reviews.inbox(scope, rest), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
/** Appends the officer's review; earlier reviews are never changed. */
export async function POST(request: Request) {
  try { const body = await commandBody(request); return Response.json(await imageServices().reviews.review(new URL(request.url).searchParams.get("scope"), body), { status: 201, headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
