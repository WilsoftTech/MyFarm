-- DropForeignKey
ALTER TABLE "LivestockBatch" DROP CONSTRAINT "LivestockBatch_createdBy_fkey";

-- DropForeignKey
ALTER TABLE "LivestockBatch" DROP CONSTRAINT "LivestockBatch_enterpriseId_farmId_tenantId_fkey";

-- DropTable
DROP TABLE "LivestockBatch";

