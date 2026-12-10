import { imageServices } from "@/modules/image-intelligence/infrastructure/services";
import { IMAGE_INTAKE } from "@/modules/image-intelligence/domain/intake";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { failureResponse, privateHeaders, requireSameOrigin } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ farmId: string }> };
export async function GET(request: Request, context: Context) {
  try { return Response.json(await imageServices().assessments.list((await context.params).farmId, Object.fromEntries(new URL(request.url).searchParams)), { headers: privateHeaders }); }
  catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
/** Multipart, like Phase 7 photos. The declared length is checked before the body is read. */
export async function POST(request: Request, context: Context) {
  try {
    requireSameOrigin(request);
    const length = Number(request.headers.get("content-length"));
    if (!Number.isFinite(length) || length <= 0 || length > IMAGE_INTAKE.maxBytes + 8192) throw new FoundationError("INVALID_INPUT");
    let form: FormData;
    try { form = await request.formData(); } catch { throw new FoundationError("INVALID_INPUT"); }
    const file = form.get("photo"), hints = form.get("qualityHints");
    if (!(file instanceof Blob) || file.size > IMAGE_INTAKE.maxBytes || (hints !== null && typeof hints !== "string")) throw new FoundationError("INVALID_INPUT");
    const command = { requestId: form.get("requestId"), subject: form.get("subject"), subjectId: form.get("subjectId"), sha256: form.get("sha256"), contentType: file.type, byteSize: file.size, qualityHints: hints ? hints.split(",") : [] };
    const assessment = await imageServices().assessments.assess((await context.params).farmId, command, new Uint8Array(await file.arrayBuffer()));
    return Response.json({ assessment }, { status: 201, headers: privateHeaders });
  } catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
