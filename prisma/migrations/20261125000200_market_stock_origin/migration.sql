-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "marketOrderId" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "StockMovement_marketOrderId_key" ON "StockMovement"("marketOrderId");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_marketOrderId_fkey" FOREIGN KEY ("marketOrderId") REFERENCES "MarketOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preserve exactly one provenance source for every movement, including a joint trade.
ALTER TABLE "StockMovement" DROP CONSTRAINT "StockMovement_source_check";
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_source_check" CHECK (num_nonnulls("harvestId","productionEventId","openingBatchId","stockOperationId","marketOrderId")=1);
