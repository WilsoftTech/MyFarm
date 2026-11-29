import "server-only";
import { database } from "@/modules/engineering-foundation/infrastructure/database";
import { authorizationService } from "@/modules/engineering-foundation/infrastructure/services";
import { PaymentService } from "../application/payments";
import { preparePayment } from "./repository";
import { applyPaymentEvidence } from "./outcomes";
import { readPayments } from "./queries";
import { observeSimulation } from "./simulation";
export function paymentService() {
  return new PaymentService(authorizationService(), { prepare: (actor, cmd) => preparePayment(database(), actor, cmd), apply: (actor, request, evidence) => applyPaymentEvidence(database(), actor, request, evidence), read: (actor, scope, cursor) => readPayments(database(), actor, scope, cursor) }, observeSimulation);
}
