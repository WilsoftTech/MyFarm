import type { RegistryAuthorization } from "@/modules/farmer-registry/application/registry";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import { paymentCommandSchema, paymentId, paymentScopeSchema, type PaymentCommand, type PaymentScope, type PaymentResult, type PaymentView } from "../contracts/payment";
import type { ProviderIntent } from "../contracts/provider";
interface Prepared extends PaymentResult { intent: ProviderIntent; scenario: PaymentCommand["scenario"]; dispatch: boolean }
export interface PaymentRepository {
  prepare(actor: string, command: PaymentCommand): Promise<Prepared>;
  apply(actor: string, requestId: string, evidence: unknown): Promise<void>;
  read(actor: string, scope: PaymentScope, cursor: string | null): Promise<PaymentView>;
}
function parse<T>(schema: { parse(value: unknown): T }, value: unknown): T { try { return schema.parse(value); } catch { throw new FoundationError("INVALID_INPUT"); } }
export class PaymentService {
  constructor(private readonly auth: RegistryAuthorization, private readonly repo: PaymentRepository, private readonly observe: (intent: ProviderIntent, scenario: PaymentCommand["scenario"]) => Promise<unknown>) {}
  async command(input: unknown): Promise<PaymentResult> {
    const actor = await this.auth.account(), cmd = parse(paymentCommandSchema, input);
    const prepared = await this.repo.prepare(actor.id, cmd);
    // Intent, stable attempt identity and reservations are durable before leaving the transaction.
    if (prepared.dispatch) {
      let evidence: unknown;
      try { evidence = await this.observe(prepared.intent, prepared.scenario); }
      catch { evidence = { verification: "UNAVAILABLE", reason: "PROVIDER_UNAVAILABLE" }; }
      await this.repo.apply(actor.id, cmd.requestId, evidence);
    }
    return { operationId: prepared.operationId, attemptId: prepared.attemptId };
  }
  async read(scope: unknown, cursor: unknown = null) {
    const actor = await this.auth.account();
    return this.repo.read(actor.id, parse(paymentScopeSchema, scope), cursor === null ? null : parse(paymentId, cursor));
  }
}
