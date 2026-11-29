import { z } from "zod";
import { idSchema } from "@/modules/engineering-foundation/contracts/identity";
import { amountSchema, currencySchema } from "@/modules/farm-accounting/contracts/accounting";
import { marketScopeSchema } from "@/modules/market-linkages/contracts/market";
export const paymentId = idSchema.transform(v => v.toLowerCase());
export const simulationScenario = z.enum(["SUCCESS", "DECLINED", "TIMEOUT", "MISSING_EVENT", "UNKNOWN", "FAILURE"]);
const base = { requestId: paymentId, confirmed: z.literal(true), scenario: simulationScenario };
export const paymentCommandSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("PAY"), orderId: paymentId, collectionId: paymentId, receiptHash: z.string().regex(/^[a-f0-9]{64}$/), expectedAmount: amountSchema, currency: currencySchema }).strict(),
  z.object({ ...base, type: z.literal("SETTLE"), paymentId }).strict(),
  z.object({ ...base, type: z.literal("PAYOUT"), walletId: paymentId, amount: amountSchema }).strict(),
  z.object({ ...base, type: z.literal("REFUND"), paymentId, amount: amountSchema }).strict(),
  z.object({ ...base, type: z.literal("RETRY"), operationId: paymentId, expectedVersion: z.int().positive() }).strict(),
  z.object({ ...base, type: z.literal("RECONCILE"), operationId: paymentId, expectedVersion: z.int().positive() }).strict(),
]);
export const paymentScopeSchema = marketScopeSchema;
export type PaymentCommand = z.output<typeof paymentCommandSchema>;
export type PaymentScope = z.output<typeof paymentScopeSchema>;
export type Scenario = z.output<typeof simulationScenario>;
export interface OperationView { id: string; kind: string; paymentId: string | null; amount: string; currency: string; status: string; version: number; attemptId: string; attemptStatus: string; canManage: boolean; canRetry: boolean; canSettle: boolean; canRefund: boolean; createdAt: string }
export interface WalletView { id: string; currency: string; pending: string; available: string; reserved: string }
export interface PaymentView { actorId: string; label: string; wallets: WalletView[]; operations: OperationView[]; nextCursor: string | null; history: { id: string; journalId: string; account: string; delta: string; currency: string; createdAt: string }[]; receipts: { orderId: string; collectionId: string; receiptHash: string; amount: string; currency: string; sellerName: string }[] }
export interface PaymentResult { operationId: string; attemptId: string }
