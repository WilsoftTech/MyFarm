import type { RegistryAuthorization } from "@/modules/farmer-registry/application/registry";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { profileCommandSchema, profileReadSchema, type ProfileCommand, type ProfileRead, type ProfileView } from "../contracts/profile";
export interface EconomicProfileRepository {
  command(actor: string, command: ProfileCommand): Promise<{ snapshotId: string; consentId: string | null }>;
  read(actor: string, query: ProfileRead): Promise<ProfileView>;
}
export class EconomicProfileService {
  constructor(private readonly auth: RegistryAuthorization, private readonly repo: EconomicProfileRepository) {}
  async command(input: unknown) {
    const actor = await this.auth.account(), parsed = profileCommandSchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("INVALID_INPUT");
    return this.repo.command(actor.id, parsed.data);
  }
  async read(input: unknown) {
    const actor = await this.auth.account(), parsed = profileReadSchema.safeParse(input);
    if (!parsed.success) throw new FoundationError("INVALID_INPUT");
    return this.repo.read(actor.id, parsed.data);
  }
}
