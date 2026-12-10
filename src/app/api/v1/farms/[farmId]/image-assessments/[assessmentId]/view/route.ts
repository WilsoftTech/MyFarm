import { z } from "zod";
import { imageBucket, imageServices, IMAGE_NAMESPACE } from "@/modules/image-intelligence/infrastructure/services";
import { supabaseServer } from "@/modules/engineering-foundation/infrastructure/supabase";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { auditService } from "@/modules/engineering-foundation/infrastructure/audit";
import { privateStorage } from "@/modules/engineering-foundation/infrastructure/private-storage";
import { PrivateFileService } from "@/modules/engineering-foundation/application/private-files";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { commandBody, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
const payload = z.object({ requestId: z.uuid() }).strict();
/** A short-lived, audited link, issued only after this farm is confirmed to hold the stored photo. */
export async function POST(request: Request, context: { params: Promise<{ farmId: string; assessmentId: string }> }) {
  try {
    const body = payload.safeParse(await commandBody(request));
    if (!body.success) throw new FoundationError("INVALID_INPUT");
    const { farmId, assessmentId } = await context.params;
    const photo = await imageServices().assessments.readable(farmId, assessmentId);
    const files = new PrivateFileService(authorizationService(), privateStorage(await supabaseServer(), imageBucket(), IMAGE_NAMESPACE), auditService(database()));
    return Response.json({ url: await files.read(photo.tenantId, photo.assessmentId, body.data.requestId), expiresInSeconds: 60 }, { headers: privateHeaders });
  } catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
