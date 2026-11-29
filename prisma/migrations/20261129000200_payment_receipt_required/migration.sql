-- SQL CHECK treats NULL as unknown; make a frozen payment receipt explicitly mandatory.
ALTER TABLE "PaymentOperation" ADD CONSTRAINT "PaymentOperation_payment_receipt_required"
CHECK (kind <> 'PAYMENT' OR "receiptHash" IS NOT NULL);
