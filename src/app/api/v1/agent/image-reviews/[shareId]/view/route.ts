import { z } from "zod";
import { imageBucket, imageServices, IMAGE_NAMESPACE } from "@/modules/image-intelligence/infrastructure/services";
import { auditService } from "@/modules/engineering-foundation/infrastructure/audit";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { privateStorage } from "@/modules/engineering-foundation/infrastructure/private-storage";
import { supabaseServer } from "@/modules/engineering-foundation/infrastructure/supabase";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { commandBody, failureResponse, privateHeaders } from "@/modules/engineering-foundation/infrastructure/http";
export const dynamic = "force-dynamic";
/** Only while the share is open and the officer's assignment is current; the read is audited in the farm's tenant. */
export async function POST(request: Request, context: { params: Promise<{ shareId: string }> }) {
  try {
    const body = z.object({ requestId: z.uuid() }).strict().safeParse(await commandBody(request));
    if (!body.success) throw new FoundationError("INVALID_INPUT");
    const photo = await imageServices().reviews.readable(new URL(request.url).searchParams.get("scope"), (await context.params).shareId);
    await auditService(database()).append({ actorId: photo.actorId, tenantId: photo.tenantId, action: "PRIVATE_FILE_READ", targetId: photo.assessmentId, requestId: body.data.requestId });
    const storage = privateStorage(await supabaseServer(), imageBucket(), IMAGE_NAMESPACE);
    const url = await storage.signedRead({ actorId: photo.actorId, organizationId: photo.tenantId, role: "AGENT" }, photo.assessmentId);
    return Response.json({ url, expiresInSeconds: 60 }, { headers: privateHeaders });
  } catch (error) { return failureResponse(error, crypto.randomUUID()); }
}
