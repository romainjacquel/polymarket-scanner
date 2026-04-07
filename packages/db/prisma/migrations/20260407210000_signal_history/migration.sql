-- AlterTable
ALTER TABLE "Opportunity"
ADD COLUMN "signalKey" TEXT,
ADD COLUMN "totalLifetimeMs" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "observationCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "closeReason" TEXT,
ADD COLUMN "maxNetEdge" DECIMAL(20,8),
ADD COLUMN "minNetEdge" DECIMAL(20,8),
ADD COLUMN "maxScore" INTEGER,
ADD COLUMN "minScore" INTEGER,
ADD COLUMN "edgeAt500msObserved" DECIMAL(20,8),
ADD COLUMN "edgeAt1000msObserved" DECIMAL(20,8),
ADD COLUMN "edgeAt3000msObserved" DECIMAL(20,8),
ADD COLUMN "edgeAt5000msObserved" DECIMAL(20,8),
ADD COLUMN "edgeAt10000msObserved" DECIMAL(20,8),
ADD COLUMN "initialScore" INTEGER,
ADD COLUMN "initialGrade" TEXT,
ADD COLUMN "initialGrossCost" DECIMAL(20,8),
ADD COLUMN "initialNetCost" DECIMAL(20,8),
ADD COLUMN "initialFeeCost" DECIMAL(20,8),
ADD COLUMN "initialBufferCost" DECIMAL(20,8),
ADD COLUMN "initialNetEdge" DECIMAL(20,8),
ADD COLUMN "initialExpectedNetProfitUsd" DECIMAL(20,8),
ADD COLUMN "initialBestAskYes" DECIMAL(20,8),
ADD COLUMN "initialBestAskNo" DECIMAL(20,8),
ADD COLUMN "initialAskYesAvg" DECIMAL(20,8),
ADD COLUMN "initialAskNoAvg" DECIMAL(20,8),
ADD COLUMN "initialExecutableLiquidityUsd" DECIMAL(20,8),
ADD COLUMN "initialDataAgeMs" INTEGER,
ADD COLUMN "initialProfitabilityRank" DECIMAL(20,8),
ADD COLUMN "initialExecutionConfidence" DECIMAL(8,6),
ADD COLUMN "initialLiquidityQuality" DECIMAL(8,6),
ADD COLUMN "initialMarketQuality" DECIMAL(8,6),
ADD COLUMN "lastSeenAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "OpportunityObservation"
ADD COLUMN "grade" TEXT,
ADD COLUMN "askYesAvg" DECIMAL(20,8),
ADD COLUMN "askNoAvg" DECIMAL(20,8),
ADD COLUMN "persistenceMs" INTEGER;

-- Backfill current live rows into the new historical shape
UPDATE "Opportunity"
SET
  "signalKey" = "dedupeKey",
  "totalLifetimeMs" = COALESCE("persistenceMs", 0),
  "closeReason" = NULL,
  "maxNetEdge" = "netEdge",
  "minNetEdge" = "netEdge",
  "maxScore" = "score",
  "minScore" = "score",
  "initialScore" = "score",
  "initialGrade" = "grade",
  "initialGrossCost" = "grossCost",
  "initialNetCost" = "netCost",
  "initialFeeCost" = "feeCost",
  "initialBufferCost" = "bufferCost",
  "initialNetEdge" = "netEdge",
  "initialExpectedNetProfitUsd" = "expectedNetProfitUsd",
  "initialBestAskYes" = "bestAskYes",
  "initialBestAskNo" = "bestAskNo",
  "initialAskYesAvg" = "askYesAvg",
  "initialAskNoAvg" = "askNoAvg",
  "initialExecutableLiquidityUsd" = "executableLiquidityUsd",
  "initialDataAgeMs" = "dataAgeMs",
  "initialProfitabilityRank" = "profitabilityRank",
  "initialExecutionConfidence" = "executionConfidence",
  "initialLiquidityQuality" = "liquidityQuality",
  "initialMarketQuality" = "marketQuality",
  "lastSeenAt" = COALESCE("updatedAt", "detectedAt");

UPDATE "Opportunity" AS "opportunity"
SET "observationCount" = COALESCE("observation_counts"."count", 0)
FROM (
  SELECT "opportunityId", COUNT(*)::INTEGER AS "count"
  FROM "OpportunityObservation"
  GROUP BY "opportunityId"
) AS "observation_counts"
WHERE "observation_counts"."opportunityId" = "opportunity"."id";

ALTER TABLE "Opportunity"
ALTER COLUMN "signalKey" SET NOT NULL;

-- CreateIndex
CREATE INDEX "Opportunity_signalKey_status_detectedAt_idx" ON "Opportunity"("signalKey", "status", "detectedAt");

-- CreateIndex
CREATE INDEX "Opportunity_status_detectedAt_idx" ON "Opportunity"("status", "detectedAt");

-- CreateIndex
CREATE INDEX "Opportunity_closeReason_idx" ON "Opportunity"("closeReason");

-- CreateIndex
CREATE INDEX "Opportunity_initialNetEdge_idx" ON "Opportunity"("initialNetEdge");
