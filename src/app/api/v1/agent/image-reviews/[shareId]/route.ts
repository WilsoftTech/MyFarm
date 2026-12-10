import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ shareId: string }> }) {
  try { return Response.json(await imageServices().reviews.read(new URL(request.url).searchParams.get("scope"), (await context.params).shareId), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
