import type { RegistryAuthorization } from "@/modules/farmer-registry/application/registry";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { partnerCommandSchema, partnerReadSchema, type PartnerCommand, type PartnerRead, type PartnerReply, type PartnerSubmission, type PartnerView } from "../contracts/partner";
export interface PartnerRepository {
  command(actor: string, command: PartnerCommand): Promise<{ applicationId: string }>;
  prepareDispatch(actor: string, applicationId: string): Promise<PartnerSubmission | null>;
  applyReply(actor: string, submission: PartnerSubmission, reply: PartnerReply): Promise<void>;
  read(actor: string, query: PartnerRead): Promise<PartnerView>;
}
export interface PartnerAdapter { submit(submission: PartnerSubmission): Promise<unknown>; verify(submission: PartnerSubmission, input: unknown): PartnerReply }
export class PartnerService {
  constructor(private readonly auth: RegistryAuthorization, private readonly repo: PartnerRepository, private readonly adapter: PartnerAdapter) {}
  async command(input: unknown) {
    const actor = await this.auth.account(), parsed = partnerCommandSchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("INVALID_INPUT");
    const result = await this.repo.command(actor.id, parsed.data);
    if (parsed.data.type === "SUBMIT" || parsed.data.type === "RETRY") {
      const submission = await this.repo.prepareDispatch(actor.id, result.applicationId);
      if (submission) {
        let reply: PartnerReply;
        try { reply = this.adapter.verify(submission, await this.adapter.submit(submission)); }
        catch { throw new FoundationError("UNAVAILABLE"); }
        await this.repo.applyReply(actor.id, submission, reply);
      }
    }
    return result;
  }
  async read(input: unknown) {
    const actor = await this.auth.account(), parsed = partnerReadSchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("INVALID_INPUT");
    return this.repo.read(actor.id, parsed.data);
  }
}
