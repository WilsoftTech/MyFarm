import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import type { FarmScope } from "@/modules/enterprises-seasons/domain/production";
import type { ProductionWriteScope } from "@/modules/enterprises-seasons/contracts/production";
import { IMAGE_INTAKE, IMAGE_SUBJECTS, type ImageHeader, type ImageSubject } from "../domain/intake";
import { QUALITY_HINTS, type QualityHint } from "../domain/quality";
import type { AssessedRisk, Candidate, Interpretation, Outcome, Reason } from "../domain/assessment";

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
/** requestId becomes the assessment and stored photo ID, so a retried upload lands on the same record and object. */
export const createAssessmentSchema = z.object({
  requestId: idSchema, subject: z.enum(IMAGE_SUBJECTS), subjectId: idSchema,
  contentType: z.string().max(40), byteSize: z.number().int().positive().max(IMAGE_INTAKE.maxBytes), sha256,
  qualityHints: z.array(z.enum(QUALITY_HINTS)).max(QUALITY_HINTS.length).refine(values => new Set(values).size === values.length),
}).strict();
export type CreateAssessment = z.output<typeof createAssessmentSchema>;
export const assessmentListSchema = z.object({ cursor: idSchema.optional() }).strict();

export const shareCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SHARE"), requestId: idSchema, assessmentId: idSchema, assignmentId: idSchema, confirmed: z.literal(true) }).strict(),
  z.object({ type: z.literal("WITHDRAW"), requestId: idSchema, shareId: idSchema, expectedVersion: z.number().int().positive(), confirmed: z.literal(true) }).strict(),
]);
export type ShareCommand = z.output<typeof shareCommandSchema>;

export const REVIEW_OUTCOMES = ["LOOKS_REASONABLE", "DIFFERENT_CONDITION", "NEEDS_FIELD_VISIT", "CANNOT_TELL_FROM_PHOTO"] as const;
export type ReviewOutcome = typeof REVIEW_OUTCOMES[number];
export const reviewCommandSchema = z.object({ requestId: idSchema, shareId: idSchema, outcome: z.enum(REVIEW_OUTCOMES), note: z.string().trim().max(1000) }).strict();
export type ReviewCommand = z.output<typeof reviewCommandSchema>;
export const officerListSchema = z.object({ cursor: idSchema.optional() }).strict();

export interface AssessmentView {
  assessmentId: string; farmId: string; subject: ImageSubject; subjectLabel: string;
  contentType: string; byteSize: number; width: number; height: number; photoStored: boolean;
  qualityHints: QualityHint[]; adapter: string; modelVersion: string; knowledgeVersion: string; rulesVersion: string;
  outcome: Outcome; reason: Reason | null; candidates: Candidate[]; riskClass: AssessedRisk; reviewRecommended: boolean; createdAt: string;
}
export type ShareState = "PENDING" | "ANSWERED" | "WITHDRAWN";
export interface ReviewView { reviewId: string; outcome: ReviewOutcome; note: string; createdAt: string }
export interface ShareView { shareId: string; officerId: string; state: ShareState; version: number; sharedAt: string; withdrawnAt: string | null; reviews: ReviewView[] }
export interface ShareableOfficer { assignmentId: string; officerId: string }
export interface AssessmentDetail { assessment: AssessmentView; shares: ShareView[]; /** Only the farm owner may share; empty otherwise. */ officers: ShareableOfficer[]; canShare: boolean }
export interface AssessmentPage { items: (AssessmentView & { openShares: number; answeredShares: number })[]; nextCursor: string | null }
/** What an assigned officer sees: the shared assessment, the farm's name, and their own reviews. No farmer identity. */
export interface OfficerShareView { shareId: string; farmId: string; farmName: string; state: ShareState; sharedAt: string; assessment: AssessmentView; reviews: ReviewView[] }
export interface OfficerInbox { items: OfficerShareView[]; nextCursor: string | null }

export interface NewAssessment { command: CreateAssessment; header: ImageHeader; subjectLabel: string; adapter: string; modelVersion: string; knowledgeVersion: string; rulesVersion: string; result: Interpretation }
export interface StoredAssessment { view: AssessmentView; sha256: string; createdBy: string; subjectId: string; qualityHints: string[] }
/** Every farm query constrains tenant and farm; officer queries constrain the officer and a current assignment. */
export interface SubjectChoices { crops: { id: string; name: string }[]; animals: { id: string; name: string }[] }
export interface ImageAssessmentRepository {
  choices(): Promise<SubjectChoices>;
  subjectLabel(subject: ImageSubject, subjectId: string): Promise<string | null>;
  /** Condition IDs the versioned knowledge coverage data lists for this kind of photo of this crop or animal. */
  coverage(knowledgeVersion: string, subject: ImageSubject, subjectId: string): Promise<string[]>;
  find(scope: FarmScope, assessmentId: string): Promise<StoredAssessment | null>;
  create(scope: ProductionWriteScope, input: NewAssessment): Promise<StoredAssessment>;
  markStored(scope: ProductionWriteScope, assessmentId: string): Promise<AssessmentView>;
  list(scope: FarmScope, cursor: string | null): Promise<AssessmentPage>;
  detail(scope: ProductionWriteScope, assessmentId: string): Promise<AssessmentDetail>;
  share(scope: ProductionWriteScope, command: ShareCommand): Promise<{ shareId: string; version: number }>;
  officerInbox(actorId: string, organizationId: string, cursor: string | null): Promise<OfficerInbox>;
  officerShare(actorId: string, organizationId: string, shareId: string): Promise<OfficerShareView>;
  review(actorId: string, organizationId: string, command: ReviewCommand): Promise<{ reviewId: string }>;
  /** The share's tenant when the officer may still open the photo. */
  officerPhoto(actorId: string, organizationId: string, shareId: string): Promise<{ tenantId: string; assessmentId: string }>;
}
export interface ImageStoragePort { put(tenantId: string, objectId: string, bytes: Uint8Array, contentType: string): Promise<void> }
