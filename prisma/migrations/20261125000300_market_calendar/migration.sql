-- Align calendar-date availability with the existing approved Uganda farm calendar.
ALTER TABLE "MarketOffer" DROP CONSTRAINT "MarketOffer_values";
ALTER TABLE "MarketOffer" ADD CONSTRAINT "MarketOffer_values" CHECK (version>0 AND quantity>0 AND "unitPrice">0 AND currency ~ '^[A-Z]{3}$' AND "expiresAt">("availableOn"::timestamp AT TIME ZONE 'Africa/Kampala') AND
 (("organizationId" IS NULL AND "lotId" IS NULL AND "farmId" IS NOT NULL AND "tenantId" IS NOT NULL AND "itemId" IS NOT NULL AND "storageLocationId" IS NOT NULL AND "sourceKey"='farm:'||"itemId"::text||':'||"storageLocationId"::text) OR
 ("organizationId" IS NOT NULL AND "lotId" IS NOT NULL AND "farmId" IS NULL AND "tenantId" IS NULL AND "itemId" IS NULL AND "storageLocationId" IS NULL AND "sourceKey"='org:['||to_json("lotId"::text)::text||','||to_json(location)::text||']')));
