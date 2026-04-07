-- AlterTable
ALTER TABLE "Opportunity"
ADD COLUMN "expectedNetProfitUsd" DECIMAL(20,8),
ADD COLUMN "executionConfidence" DECIMAL(8,6),
ADD COLUMN "persistenceConfidence" DECIMAL(8,6),
ADD COLUMN "liquidityQuality" DECIMAL(8,6),
ADD COLUMN "marketQuality" DECIMAL(8,6),
ADD COLUMN "historicalConversionScore" DECIMAL(8,6),
ADD COLUMN "profitabilityRank" DECIMAL(20,8),
ADD COLUMN "riskAdjustedProfitabilityRank" DECIMAL(20,8),
ADD COLUMN "riskPenaltyFactor" DECIMAL(8,6),
ADD COLUMN "edgeAfter500msEstimate" DECIMAL(20,8),
ADD COLUMN "edgeAfter1000msEstimate" DECIMAL(20,8),
ADD COLUMN "slippageEstimateBps" INTEGER,
ADD COLUMN "bookInstabilityScore" DECIMAL(8,6),
ADD COLUMN "fillConcentrationScore" DECIMAL(8,6),
ADD COLUMN "liquidityFillRatio" DECIMAL(8,6),
ADD COLUMN "priceDegradationBps" INTEGER,
ADD COLUMN "consecutiveObservations" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "OpportunityObservation"
ADD COLUMN "expectedNetProfitUsd" DECIMAL(20,8),
ADD COLUMN "executionConfidence" DECIMAL(8,6),
ADD COLUMN "persistenceConfidence" DECIMAL(8,6),
ADD COLUMN "profitabilityRank" DECIMAL(20,8),
ADD COLUMN "riskAdjustedProfitabilityRank" DECIMAL(20,8),
ADD COLUMN "edgeAfter500msEstimate" DECIMAL(20,8),
ADD COLUMN "edgeAfter1000msEstimate" DECIMAL(20,8),
ADD COLUMN "slippageEstimateBps" INTEGER,
ADD COLUMN "bookInstabilityScore" DECIMAL(8,6),
ADD COLUMN "fillConcentrationScore" DECIMAL(8,6),
ADD COLUMN "liquidityFillRatio" DECIMAL(8,6),
ADD COLUMN "priceDegradationBps" INTEGER;

-- CreateTable
CREATE TABLE "SignalAnalyticsBucket" (
    "id" TEXT NOT NULL,
    "bucketKey" TEXT NOT NULL,
    "marketId" TEXT,
    "theme" TEXT,
    "category" TEXT,
    "targetSizeBucket" TEXT NOT NULL,
    "edgeBucket" TEXT NOT NULL,
    "liquidityBucket" TEXT NOT NULL,
    "sampleCount" INTEGER NOT NULL DEFAULT 0,
    "durableSampleCount" INTEGER NOT NULL DEFAULT 0,
    "profitableAfter500msCount" INTEGER NOT NULL DEFAULT 0,
    "profitableAfter1000msCount" INTEGER NOT NULL DEFAULT 0,
    "avgExpectedProfitUsd" DECIMAL(20,8),
    "avgObservedLifetimeMs" DECIMAL(20,8),
    "avgDecay500msBps" DECIMAL(20,8),
    "avgDecay1000msBps" DECIMAL(20,8),
    "falsePositiveRate" DECIMAL(8,6),
    "conversionScore" DECIMAL(8,6),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SignalAnalyticsBucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SignalAnalyticsBucket_bucketKey_key" ON "SignalAnalyticsBucket"("bucketKey");

-- CreateIndex
CREATE INDEX "Opportunity_profitabilityRank_idx" ON "Opportunity"("profitabilityRank");

-- CreateIndex
CREATE INDEX "Opportunity_riskAdjustedProfitabilityRank_idx" ON "Opportunity"("riskAdjustedProfitabilityRank");

-- CreateIndex
CREATE INDEX "Opportunity_expectedNetProfitUsd_idx" ON "Opportunity"("expectedNetProfitUsd");

-- CreateIndex
CREATE INDEX "SignalAnalyticsBucket_theme_category_idx" ON "SignalAnalyticsBucket"("theme", "category");

-- CreateIndex
CREATE INDEX "SignalAnalyticsBucket_targetSizeBucket_edgeBucket_liquidityBucket_idx" ON "SignalAnalyticsBucket"("targetSizeBucket", "edgeBucket", "liquidityBucket");

-- CreateIndex
CREATE INDEX "SignalAnalyticsBucket_conversionScore_idx" ON "SignalAnalyticsBucket"("conversionScore");

-- AddForeignKey
ALTER TABLE "SignalAnalyticsBucket" ADD CONSTRAINT "SignalAnalyticsBucket_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE SET NULL ON UPDATE CASCADE;
