/**
 * What the full farm export holds (D-P09-012, D-P09-013): one CSV per kind of record on the farm, the farm itself and
 * the requesting farmer's own profile. Internal keys (tenant, request IDs, hashes, versions) and other people's user
 * IDs are left out. Record IDs are kept so files can be matched to each other. Every identifier here is fixed in code;
 * nothing a person sends reaches the SQL.
 */
export type ExportColumnKind = "text" | "time";
export interface ExportColumn { header: string; sql: string; kind?: ExportColumnKind }
export interface ExportFile {
  file: string; table: string;
  /** How rows are found: by farm, by the farm's own id, or by farm and the person exporting (rows private to them). */
  scope: "farm" | "self" | "mine" | "market-order" | "market-collection" | "wallet" | "wallet-event" | "wallet-command" | "economic-profile" | "partner";
  /** A fixed extra condition written in code, never from a request. */
  only?: string;
  description: string; columns: readonly ExportColumn[];
}

const col = (header: string, sql = header, kind: ExportColumnKind = "text"): ExportColumn => ({ header, sql: '"' + sql + '"', kind });
const time = (header: string, sql = header) => col(header, sql, "time");
const created = time("createdAt");

// Frozen farmer facts are exportable; internal version/checkpoint/hash keys remain private.
const profileSourceExport = `jsonb_build_object('farmName',source->'farmName','asOfDay',source->'asOfDay',${["records","seasons","cycles","harvests","operations","production"].map(key => "'"+key+"',COALESCE((SELECT jsonb_agg(v-'version') FROM jsonb_array_elements(source->'"+key+"') v),'[]'::jsonb)").join(",")})`;
export const EXPORT_FILES: readonly ExportFile[] = Object.freeze([
  {file:"synthetic-partner-applications.csv",table:"PartnerApplication",scope:"partner",description:"Your simulation applications and selected disclosure only; no real lending or cover",columns:[col("applicationId","id"),col("snapshotId"),col("consentId"),col("product"),col("status"),col("purpose"),col("selectedProfile","disclosure"),col("attemptCount"),time("lastAttemptAt"),created]},
  {file:"synthetic-partner-offers.csv",table:"PartnerOffer",scope:"partner",description:"Immutable complete synthetic terms and provider expiry",columns:[col("offerId","id"),col("applicationId"),col("termsVersion"),col("terms"),time("expiresAt"),created]},
  {file:"synthetic-partner-acceptances.csv",table:"PartnerOfferAcceptance",scope:"partner",description:"Your immutable synthetic confirmations; no real contracts",columns:[col("acceptanceId","id"),col("applicationId"),col("offerId"),created]},
  {file:"synthetic-partner-status.csv",table:"PartnerStatusEvent",scope:"partner",description:"Your simulation status and private local notes; internal payloads omitted",columns:[col("eventId","id"),col("applicationId"),col("kind"),{header:"privateNote",sql:"COALESCE(payload->>'note',payload->>'reason')"},created]},
  {file:"synthetic-partner-commands.csv",table:"PartnerCommand",scope:"mine",description:"Your simulation command receipts, without payloads or request identifiers",columns:[col("commandId","id"),col("applicationId"),col("kind"),created]},
  {file:"economic-profile-snapshots.csv",table:"EconomicProfileSnapshot",scope:"economic-profile",description:"Your frozen profile and recorded evidence; harvest quantities are kg; internal versions and user identities omitted",columns:[col("snapshotId","id"),time("asOf"),col("formulaVersion"),col("profile","body"),{header:"recordedSource",sql:profileSourceExport},created]},
  {file:"economic-profile-consents.csv",table:"EconomicProfileConsent",scope:"economic-profile",description:"Your named-recipient consent and revocation history; account identifiers omitted",columns:[col("consentId","id"),col("snapshotId"),col("recipientLabel"),col("purpose"),col("fields"),time("expiresAt"),time("revokedAt"),created]},
  {file:"economic-profile-commands.csv",table:"EconomicProfileCommand",scope:"mine",description:"Your profile command receipts; payloads and request identifiers omitted",columns:[col("commandId","id"),col("kind"),col("snapshotId"),col("consentId"),created]},
  {file:"simulated-wallets.csv",table:"PaymentWallet",scope:"farm",description:"Synthetic seller wallets, no real funds",columns:[col("walletId","id"),col("currency"),created]},
  {file:"simulated-payments.csv",table:"PaymentOperation",scope:"wallet",description:"Synthetic financial intents and current workflow status",columns:[col("operationId","id"),col("kind"),col("paymentId"),col("orderId"),col("collectionId"),col("amount"),col("currency"),col("status"),created]},
  {file:"simulated-payment-attempts.csv",table:"PaymentAttempt",scope:"wallet",description:"Stable synthetic payment attempts",columns:[col("attemptId","id"),col("operationId"),col("sequence"),col("status"),created]},
  {file:"simulated-wallet-journals.csv",table:"WalletJournal",scope:"wallet",description:"Immutable balanced simulation journals",columns:[col("journalId","id"),col("operationId"),col("attemptId"),col("stage"),col("currency"),col("reversalOfId"),created]},
  {file:"simulated-wallet-entries.csv",table:"WalletEntry",scope:"wallet",description:"Immutable synthetic balance source entries",columns:[col("entryId","id"),col("journalId"),col("account"),col("delta"),col("currency"),created]},
  {file:"simulated-provider-events.csv",table:"PaymentProviderEvent",scope:"wallet-event",description:"Synthetic provider observation references, without raw evidence or actor identifiers",columns:[col("eventId","id"),col("attemptId"),created]},
  {file:"simulated-payment-receipts.csv",table:"PaymentCommand",scope:"wallet-command",description:"Synthetic command receipt references, without request payloads or other people's identifiers",columns:[col("commandId","id"),col("operationId"),col("attemptId"),col("applied"),created]},
  { file: "market-offers.csv",table:"MarketOffer",scope:"farm",description:"Commercial produce publications and withdrawals",columns:[col("offerId","id"),col("sellerName"),col("product"),col("grade"),col("district"),col("quantity"),col("unitPrice"),col("currency"),col("availableOn"),time("expiresAt"),col("closed"),created]},
  { file: "market-orders.csv",table:"MarketOrder",scope:"market-order",description:"Bilateral market orders; bookkeeping remains separate",columns:[col("orderId","id"),col("offerId"),col("buyerRequestId","requestId"),col("quantity"),col("unitPrice"),col("currency"),col("grade"),col("status"),col("reason"),time("holdUntil"),created]},
  { file: "market-collections.csv",table:"MarketCollection",scope:"market-collection",description:"All joint collection proposals, disputes and immutable receipt revisions",columns:[col("collectionId","id"),col("orderId"),col("sequence"),col("quantity"),col("unitPrice"),col("grade"),col("collectedOn"),col("reason"),col("cancel"),col("sellerApproved"),col("buyerApproved"),col("disputed"),col("receiptHash"),time("issuedAt"),created]},
  // Phase 20 (D-P20-002): simulated photo checks, with the versions that produced them; officer account IDs left out.
  { file: "photo-checks.csv", table: "ImageAssessment", scope: "farm", only: '"storedAt" IS NOT NULL', description: "Simulated photo checks: possible conditions, risk and the versions used; not a diagnosis", columns: [col("checkId", "id"), col("subject"), col("cropOrAnimal", "subjectLabel"), col("contentType"), col("byteSize"), col("width"), col("height"), col("sha256"), col("qualityHints"), col("adapter"), col("modelVersion"), col("knowledgeVersion"), col("rulesVersion"), col("outcome"), col("reason"), col("candidates"), col("riskClass"), col("reviewRecommended"), time("storedAt"), created] },
  { file: "photo-check-shares.csv", table: "ImageReviewShare", scope: "farm", description: "Photo checks shared with an assigned officer, and withdrawals", columns: [col("shareId", "id"), col("checkId", "assessmentId"), col("assignmentId"), time("withdrawnAt", "revokedAt"), created] },
  { file: "photo-check-reviews.csv", table: "ImageReview", scope: "farm", description: "Officer reviews of shared photo checks, never edited", columns: [col("reviewId", "id"), col("checkId", "assessmentId"), col("shareId"), col("outcome"), col("note"), created] },
  { file: "officer-registration-receipts.csv", table: "OfficerRegistrationDraft", scope: "farm", description: "Completed farmer-confirmed registration receipts, without copied profile data", columns: [col("draftId", "id"), time("acceptedAt"), created] },
  { file: "officer-visit-photos.csv", table: "OfficerVisitPhoto", scope: "farm", only: '"uploadedAt" IS NOT NULL', description: "Private photos attached to officer visits", columns: [col("photoId", "id"), col("visitId"), col("contentType"), col("byteSize"), col("sha256"), time("uploadedAt"), created] },
  // Owner-only farm export; officer account IDs and internal consent/request hashes stay out.
  { file: "officer-assignments.csv", table: "OfficerAssignment", scope: "farm", description: "Officer access grants and revocations", columns: [col("assignmentId", "id"), col("permissions"), time("validFrom"), time("expiresAt"), time("revokedAt"), created] },
  { file: "officer-visits.csv", table: "OfficerVisit", scope: "farm", description: "Officer visits", columns: [col("visitId", "id"), col("assignmentId"), col("scheduledOn"), col("status"), col("observations"), col("recommendation"), col("latitude"), col("longitude"), created] },
  { file: "officer-follow-ups.csv", table: "OfficerFollowUp", scope: "farm", description: "Officer follow-ups", columns: [col("followUpId", "id"), col("visitId"), col("dueOn"), col("status"), col("notes"), created] },
  { file: "officer-problems.csv", table: "OfficerProblem", scope: "farm", description: "Explicitly flagged visit issues", columns: [col("problemId", "id"), col("visitId"), col("explicitlyFlagged"), col("resolved"), col("description"), created] },
  { file: "farm.csv", table: "Farm", scope: "self", description: "The farm's details", columns: [col("farmId", "id"), col("name"), col("district"), col("subcounty"), col("village"), col("approximateAcreage"), col("ownershipType"), col("primaryActivity"), col("latitude"), col("longitude"), created] },
  { file: "plots.csv", table: "Plot", scope: "farm", description: "Plots", columns: [col("plotId", "id"), col("name"), col("area"), col("areaUnit"), created] },
  { file: "enterprises.csv", table: "Enterprise", scope: "farm", description: "Enterprises such as maize or poultry", columns: [col("enterpriseId", "id"), col("name"), col("type"), col("status"), created] },
  { file: "seasons.csv", table: "Season", scope: "farm", description: "Seasons", columns: [col("seasonId", "id"), col("label"), col("startDate"), col("endDate"), col("status"), created] },
  { file: "crop-cycles.csv", table: "CropCycle", scope: "farm", description: "Crops planted", columns: [col("cropCycleId", "id"), col("enterpriseId"), col("seasonId"), col("plotId"), col("cropName"), col("variety"), col("areaPlanted"), col("areaUnit"), col("plantingDate"), col("expectedHarvest"), col("areaExceptionReason"), col("status"), created] },
  { file: "poultry-batches.csv", table: "PoultryBatch", scope: "farm", description: "Poultry batches", columns: [col("batchId", "id"), col("enterpriseId"), col("batchLabel"), col("animalType", "animalTypeName"), col("breed"), col("startingQuantity"), col("acquisitionDate"), col("purpose"), col("status"), created] },
  { file: "money-records.csv", table: "AccountingRecord", scope: "farm", description: "Expenses, income, sales and purchases", columns: [col("recordId", "id"), col("kind"), col("occurredOn"), col("amount"), col("currency"), col("category", "categoryName"), col("counterparty"), col("paymentMethodId"), col("enterpriseId"), col("seasonId"), col("plotId"), col("batchId"), col("status"), created] },
  { file: "payments.csv", table: "PaymentRecord", scope: "farm", description: "Payments made and received", columns: [col("paymentId", "id"), col("direction"), col("paidOn"), col("amount"), col("currency"), col("paymentMethodId"), col("externalReference"), col("status"), created] },
  { file: "payment-links.csv", table: "PaymentAllocation", scope: "farm", description: "Which payment settled which record", columns: [col("paymentId"), col("recordId", "obligationId"), col("amount"), created] },
  { file: "reversals.csv", table: "AccountingReversal", scope: "farm", description: "Records and payments reversed, and why", columns: [col("reversalId", "id"), col("recordId"), col("paymentId"), col("reason"), created] },
  { file: "storage-locations.csv", table: "StorageLocation", scope: "farm", description: "Stores", columns: [col("locationId", "id"), col("name"), created] },
  { file: "stock-items.csv", table: "InventoryItem", scope: "farm", description: "Things kept in stock", columns: [col("itemId", "id"), col("name"), col("kind"), col("unit"), col("cropCycleId"), col("batchId"), created] },
  { file: "harvests.csv", table: "Harvest", scope: "farm", description: "Harvests", columns: [col("harvestId", "id"), col("harvestDate"), col("cropName"), col("cropCycleId"), col("plotId"), col("store", "storageLocationName"), col("itemId"), col("quantity"), col("unit"), col("grade"), col("lossQuantity"), created] },
  { file: "stock-movements.csv", table: "StockMovement", scope: "farm", description: "Every change in stock", columns: [col("movementId", "id"), col("occurredOn"), col("itemId"), col("locationId"), col("quantityChange", "quantityDelta"), col("reason"), col("harvestId"), col("poultryProductionId", "productionEventId"), col("stockOperationId"), col("marketOrderId"), col("openingBatchId"), col("reversalOfId"), created] },
  { file: "poultry-production.csv", table: "ProductionEvent", scope: "farm", description: "Eggs, birds and other poultry production", columns: [col("poultryProductionId", "id"), col("batchId"), col("occurredOn"), col("type"), col("quantity"), col("unit"), col("locationId"), col("note"), col("recordId", "accountingRecordId"), created] },
  { file: "stock-operations.csv", table: "StockOperation", scope: "farm", description: "Stock used, sold, moved or counted", columns: [col("stockOperationId", "id"), col("type"), col("occurredOn"), col("itemId"), col("locationId"), col("destinationLocationId"), col("quantity"), col("unit"), col("direction"), col("reason"), col("targetType"), col("targetId"), col("recordId", "accountingRecordId"), created] },
  { file: "stock-adjustments.csv", table: "StockAdjustment", scope: "farm", description: "Stock count corrections", columns: [col("adjustmentId", "id"), col("stockOperationId", "operationId"), col("reason"), created] },
  { file: "activities.csv", table: "ProductionActivity", scope: "farm", description: "Farm work planned and done", columns: [col("activityId", "id"), col("type"), col("dueOn"), col("status"), col("enterpriseId"), col("plotId"), col("workerName"), col("notes"), col("costRecordId"), col("seriesId", "recurrenceId"), time("completedAt"), time("cancelledAt"), col("cancelReason"), created] },
  { file: "activity-series.csv", table: "ActivityRecurrence", scope: "farm", description: "Repeating farm work", columns: [col("seriesId", "id"), col("type"), col("frequency"), col("interval"), col("startOn"), col("endOn"), col("stoppedFrom"), col("enterpriseId"), col("plotId"), col("workerName"), col("notes"), col("previousSeriesId", "previousId"), created] },
  { file: "photos.csv", table: "RecordPhoto", scope: "farm", description: "Photos, and the record each belongs to", columns: [col("photoId", "id"), col("activityId"), col("recordId", "accountingRecordId"), col("contentType"), col("byteSize"), col("sha256"), created] },
  { file: "organization-sharing.csv", table: "CooperativeShare", scope: "farm", description: "Organization sharing grants and withdrawals", columns: [col("sharingId", "id"), col("organizationId"), col("shareLocation"), col("shareProduction"), time("revokedAt"), col("version"), created] },
  // Phase 10 (D-P10-001 to D-P10-007): alerts and their evidence, and the feed item chosen for each batch. Who acknowledged or chose is left out.
  { file: "alerts.csv", table: "FarmInsight", scope: "farm", description: "Alerts the farm's records raised, with what each was worked out from", columns: [col("alertId", "id"), col("batchId"), col("cropCycleId"), col("rule", "ruleKey"), col("ruleVersion"), col("level", "severity"), col("status"), col("currency"), col("evaluatedOn"), col("evidence"), time("seenAt", "acknowledgedAt"), col("clearedOn"), created] },
  { file: "batch-feed-items.csv", table: "BatchFeedItem", scope: "farm", description: "The stock item each poultry batch is fed from", columns: [col("batchId"), col("itemId"), time("changedAt", "updatedAt"), created] },
  // Phase 11 (D-P11-003, D-P11-004): your own questions to the assistant still kept, and what explaining answers cost the farm.
  { file: "my-assistant-questions.csv", table: "AssistantQuestion", scope: "mine", only: `"retentionUntil" > now()`, description: "Your own questions to the farm assistant and the answers shown, kept 90 days", columns: [col("questionId", "id"), col("question"), col("intent"), col("answers"), col("provider"), col("model"), created, time("keptUntil", "retentionUntil")] },
  { file: "assistant-usage.csv", table: "AssistantUsage", scope: "farm", description: "What explaining assistant answers cost, with no question text", columns: [col("usageId", "id"), col("provider"), col("model"), col("calls"), col("inputTokens"), col("outputTokens"), col("costEstimateUsd"), created] },
  // Private drafts and confirmation receipts (D-P12-002); leave mutation IDs and hashes out.
  { file: "my-voice-expenses.csv", table: "VoiceExpenseDraft", scope: "mine", only: '("confirmedAt" IS NOT NULL OR "expiresAt" > now())', description: "Your own expense reviews and confirmed records, without audio or transcripts", columns: [col("draftId", "id"), { header: "review", sql: '("review" #- \'{command,requestId}\')' }, col("recordId", "accountingRecordId"), time("confirmedAt"), time("expiresAt"), created] },
]);

export const PROFILE_FILE = "my-profile.csv";

export function exportReadme(farmName: string, asOf: string, counts: readonly { file: string; rows: number }[]): string {
  const lines = [
    "MyFarm farm export",
    "Farm: " + farmName,
    "Made: " + asOf + " (UTC)",
    "",
    "Each file opens in a spreadsheet. Dates are year-month-day. Times are UTC. Amounts are exact, with their currency;",
    "amounts in different currencies are never added together. IDs let you match a row in one file to a row in another.",
    "Photos are listed in photos.csv; open each one from the farm's export page in MyFarm.",
    "",
    PROFILE_FILE + " - your own profile",
    ...EXPORT_FILES.map(file => file.file + " - " + file.description + " (" + (counts.find(count => count.file === file.file)?.rows ?? 0) + " rows)"),
  ];
  return lines.join("\r\n") + "\r\n";
}
