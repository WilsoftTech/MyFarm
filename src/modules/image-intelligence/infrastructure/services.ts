import "server-only";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { supabaseServer } from "@/modules/engineering-foundation/infrastructure/supabase";
import { registryRepository } from "@/modules/farmer-registry/infrastructure/repository";
import { photoStorage } from "@/modules/offline-first/infrastructure/photo-storage";
import { ImageAssessmentService, ImageReviewService } from "../application/assessments";
import { imageAssessmentRepository } from "./repository";
import { simulatedVision } from "./simulated-vision";

export const IMAGE_NAMESPACE = "image-assessments";
const bucket = () => process.env.SUPABASE_PRIVATE_BUCKET ?? "myfarm-private";
/** D-P20-002: the simulated adapter is the only vision adapter; no provider package, key or network call exists. */
export function imageServices() {
  const auth = authorizationService(), repo = imageAssessmentRepository(database());
  return {
    assessments: new ImageAssessmentService(auth, { farmScopeForMember: input => registryRepository(database()).farmScopeForMember(input) }, repo, simulatedVision,
      async () => photoStorage(await supabaseServer(), bucket(), IMAGE_NAMESPACE)),
    reviews: new ImageReviewService(auth, repo),
  };
}
export const imageBucket = bucket;
