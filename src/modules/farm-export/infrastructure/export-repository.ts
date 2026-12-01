import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { claimCommandReceipt } from "@/modules/engineering-foundation/infrastructure/command-receipts";
import { requireProductionWriteAccess } from "@/modules/enterprises-seasons/infrastructure/production-access";
import { EXPORT_FILES, type ExportColumn, type ExportFile } from "../domain/catalog";
import { ownerFarm } from "@/modules/extension-officers/infrastructure/repository";
import { FoundationError } from "@/modules/engineering-foundation/domain/errors";
import type { ExportPhoto, FarmExportRepository } from "../contracts/export";

const ISO = `'YYYY-MM-DD"T"HH24:MI:SS"Z"'`;
const cell = (column: ExportColumn, index: number) =>
  (column.kind === "time" ? `to_char(${column.sql} AT TIME ZONE 'UTC', ${ISO})` : `${column.sql}::text`) + ` AS c${index}`;
/** Built only from the fixed catalog; the farm, tenant and (for "mine") the person exporting are bound parameters. */
function tableSql(file: ExportFile): string {
  const where = file.scope === "economic-profile" || file.scope === "partner" ? `"farmId"=$1::uuid AND "tenantId"=$2::uuid AND "ownerId"=$3::uuid` : file.scope === "market-order" ? `EXISTS(SELECT 1 FROM "MarketOffer" mo WHERE mo.id="MarketOrder"."offerId" AND mo."farmId"=$1::uuid AND mo."tenantId"=$2::uuid)`
    : file.scope === "market-collection" ? `EXISTS(SELECT 1 FROM "MarketOrder" mr JOIN "MarketOffer" mo ON mo.id=mr."offerId" WHERE mr.id="MarketCollection"."orderId" AND mo."farmId"=$1::uuid AND mo."tenantId"=$2::uuid)`
    : file.scope === "wallet" ? `EXISTS(SELECT 1 FROM "PaymentWallet" w WHERE w.id="${file.table}"."walletId" AND w."farmId"=$1::uuid AND w."tenantId"=$2::uuid)`
    : file.scope === "wallet-event" ? `EXISTS(SELECT 1 FROM "PaymentAttempt" a JOIN "PaymentWallet" w ON w.id=a."walletId" WHERE a.id="PaymentProviderEvent"."attemptId" AND w."farmId"=$1::uuid AND w."tenantId"=$2::uuid)`
    : file.scope === "wallet-command" ? `EXISTS(SELECT 1 FROM "PaymentOperation" p JOIN "PaymentWallet" w ON w.id=p."walletId" WHERE p.id="PaymentCommand"."operationId" AND w."farmId"=$1::uuid AND w."tenantId"=$2::uuid)`
    : file.scope === "self" ? `"id" = $1::uuid AND "tenantId" = $2::uuid`
    : file.scope === "mine" ? `"farmId" = $1::uuid AND "tenantId" = $2::uuid AND "actorId" = $3::uuid` : `"farmId" = $1::uuid AND "tenantId" = $2::uuid`;
  return `SELECT ${file.columns.map(cell).join(", ")} FROM "${file.table}" WHERE ${where}${file.only ? " AND " + file.only : ""} ORDER BY "createdAt", "id"`;
}
const tableParams = (file: ExportFile, scope: { farmId: string; tenantId: string; actorId: string }) => file.scope === "mine" || file.scope === "economic-profile" || file.scope === "partner" ? [scope.farmId, scope.tenantId, scope.actorId] : [scope.farmId, scope.tenantId];
// Every column gets its own name: rows are read in order, and two unnamed columns would collide.
const PROFILE_SQL = "SELECT " + [`p.name`, `p.phone`, `p."alternativePhone"`, `p.district`, `p.subcounty`, `p.village`, `p."preferredLanguage"`, `p."ownershipType"::text`,
  `array_to_string(p."mainActivities"::text[], ';')`, `to_char(p."createdAt" AT TIME ZONE 'UTC', ${ISO})`, `to_char(p."updatedAt" AT TIME ZONE 'UTC', ${ISO})`].map((sql, index) => sql + " AS c" + index).join(", ")
  + ` FROM "FarmerProfile" p JOIN "Farmer" f ON f.id = p."farmerId" WHERE f."userId" = $1::uuid`;
const text = (row: Record<string, unknown>) => Object.values(row).map(value => value === null || value === undefined ? "" : String(value));

export function farmExportRepository(db: PrismaClient): FarmExportRepository {
  return {
    snapshot: (scope, requestId) => db.$transaction(async (tx: Prisma.TransactionClient) => {
      await requireProductionWriteAccess(tx, scope);
      let ownerAccess = false;
      try { await ownerFarm(tx, scope.actorId, scope.farmId); ownerAccess = true; }
      catch (error) { if (!(error instanceof FoundationError) || error.code !== "FORBIDDEN") throw error; }
      const tables = [];
      for (const file of EXPORT_FILES) {
        const financial = file.scope === "partner" || file.table === "PartnerCommand" || file.scope === "economic-profile" || file.table === "EconomicProfileCommand" || file.table === "PaymentWallet" || file.scope === "wallet" || file.scope === "wallet-command" || file.scope === "wallet-event";
        tables.push({ file: file.file, rows: financial && !ownerAccess ? [] : (await tx.$queryRawUnsafe<Record<string, unknown>[]>(tableSql(file), ...tableParams(file, scope))).map(text) });
      }
      const profile = (await tx.$queryRawUnsafe<Record<string, unknown>[]>(PROFILE_SQL, scope.actorId)).map(text);
      await claimCommandReceipt(tx, { actorId: scope.actorId, tenantId: scope.tenantId, requestId, action: "FARM_EXPORTED", targetId: scope.farmId });
      return { tables, profile };
    }, { isolationLevel: "RepeatableRead", timeout: 30_000 }),
    async photos(scope, after, limit) {
      const anchor = after ? await db.recordPhoto.findFirst({ where: { id: after, farmId: scope.farmId, tenantId: scope.tenantId }, select: { id: true, createdAt: true } }) : null;
      const rows = await db.recordPhoto.findMany({
        where: { farmId: scope.farmId, tenantId: scope.tenantId, ...(anchor ? { OR: [{ createdAt: { gt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { gt: anchor.id } }] } : {}) },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: limit, select: { id: true, createdAt: true, activityId: true, accountingRecordId: true },
      });
      return rows.map((row): ExportPhoto => ({ photoId: row.id, createdAt: row.createdAt.toISOString(), target: row.activityId ? "ACTIVITY" : row.accountingRecordId ? "ACCOUNTING_RECORD" : null, recordId: row.activityId ?? row.accountingRecordId }));
    },
  };
}
