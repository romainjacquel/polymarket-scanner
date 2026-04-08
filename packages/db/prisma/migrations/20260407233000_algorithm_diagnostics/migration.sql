-- CreateTable
CREATE TABLE "DiagnosticsRun" (
  "id" TEXT NOT NULL,
  "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "marketsScanned" INTEGER NOT NULL,
  "tradableMarkets" INTEGER NOT NULL,
  "validYesNoMappings" INTEGER NOT NULL,
  "candidateCount" INTEGER NOT NULL,
  "validOrderbooks" INTEGER NOT NULL,
  "sufficientLiquidityCandidates" INTEGER NOT NULL,
  "rawGrossEdgePositiveCandidates" INTEGER NOT NULL,
  "netEdgePositiveCandidates" INTEGER NOT NULL,
  "freshCandidates" INTEGER NOT NULL,
  "feeReadyCandidates" INTEGER NOT NULL,
  "tickSizeReadyCandidates" INTEGER NOT NULL,
  "minOrderSizeReadyCandidates" INTEGER NOT NULL,
  "persistencePassingCandidates" INTEGER NOT NULL,
  "gradePassingCandidates" INTEGER NOT NULL,
  "displayPassingCandidates" INTEGER NOT NULL,
  "alertPassingCandidates" INTEGER NOT NULL,
  "diagnosticsEnabled" BOOLEAN NOT NULL DEFAULT false,
  "relaxedShadowEnabled" BOOLEAN NOT NULL DEFAULT false,
  "researchShadowEnabled" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "DiagnosticsRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticsProfileSummary" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "profile" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "evaluatedCount" INTEGER NOT NULL DEFAULT 0,
  "passedCount" INTEGER NOT NULL DEFAULT 0,
  "alertPassingCount" INTEGER NOT NULL DEFAULT 0,
  "surfacedRatio" DECIMAL(8,6),
  "avgNetEdge" DECIMAL(20,8),
  "avgPersistenceMs" DECIMAL(20,8),
  "avgExpectedProfitUsd" DECIMAL(20,8),
  "avgExecutionConfidence" DECIMAL(8,6),
  "avgMarketQuality" DECIMAL(8,6),
  "avgScore" DECIMAL(20,8),
  "avgRiskAdjustedProfitabilityRank" DECIMAL(20,8),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiagnosticsProfileSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticsRejectionSummary" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "profile" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "primaryCount" INTEGER NOT NULL DEFAULT 0,
  "percentage" DECIMAL(8,6),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiagnosticsRejectionSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticsThemeSummary" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "profile" TEXT NOT NULL,
  "theme" TEXT NOT NULL,
  "scannedMarkets" INTEGER NOT NULL DEFAULT 0,
  "candidateCount" INTEGER NOT NULL DEFAULT 0,
  "passedCount" INTEGER NOT NULL DEFAULT 0,
  "rejectedCount" INTEGER NOT NULL DEFAULT 0,
  "avgNetEdge" DECIMAL(20,8),
  "avgPersistenceMs" DECIMAL(20,8),
  "avgExpectedProfitUsd" DECIMAL(20,8),
  "avgScore" DECIMAL(20,8),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiagnosticsThemeSummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticsDistribution" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "profile" TEXT NOT NULL,
  "metric" TEXT NOT NULL,
  "bucketKey" TEXT NOT NULL,
  "bucketLabel" TEXT NOT NULL,
  "count" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiagnosticsDistribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiagnosticsCandidateSample" (
  "id" TEXT NOT NULL,
  "runId" TEXT NOT NULL,
  "profile" TEXT NOT NULL,
  "marketId" TEXT,
  "question" TEXT NOT NULL,
  "theme" TEXT,
  "targetSizeUsd" DECIMAL(20,8),
  "grossEdgeBps" INTEGER,
  "netEdgeBps" INTEGER,
  "expectedProfitUsd" DECIMAL(20,8),
  "persistenceMs" INTEGER,
  "score" INTEGER,
  "grade" TEXT,
  "executionConfidence" DECIMAL(8,6),
  "marketQuality" DECIMAL(8,6),
  "riskAdjustedProfitabilityRank" DECIMAL(20,8),
  "primaryReason" TEXT NOT NULL,
  "reasons" JSONB,
  "nearMissMetric" TEXT,
  "thresholdGap" DECIMAL(20,8),
  "capturedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "DiagnosticsCandidateSample_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiagnosticsRun_scannedAt_idx" ON "DiagnosticsRun"("scannedAt");

-- CreateIndex
CREATE INDEX "DiagnosticsRun_createdAt_idx" ON "DiagnosticsRun"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticsProfileSummary_runId_profile_key" ON "DiagnosticsProfileSummary"("runId", "profile");

-- CreateIndex
CREATE INDEX "DiagnosticsProfileSummary_profile_idx" ON "DiagnosticsProfileSummary"("profile");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticsRejectionSummary_runId_profile_reason_key" ON "DiagnosticsRejectionSummary"("runId", "profile", "reason");

-- CreateIndex
CREATE INDEX "DiagnosticsRejectionSummary_profile_reason_idx" ON "DiagnosticsRejectionSummary"("profile", "reason");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticsThemeSummary_runId_profile_theme_key" ON "DiagnosticsThemeSummary"("runId", "profile", "theme");

-- CreateIndex
CREATE INDEX "DiagnosticsThemeSummary_profile_theme_idx" ON "DiagnosticsThemeSummary"("profile", "theme");

-- CreateIndex
CREATE UNIQUE INDEX "DiagnosticsDistribution_runId_profile_metric_bucketKey_key" ON "DiagnosticsDistribution"("runId", "profile", "metric", "bucketKey");

-- CreateIndex
CREATE INDEX "DiagnosticsDistribution_profile_metric_idx" ON "DiagnosticsDistribution"("profile", "metric");

-- CreateIndex
CREATE INDEX "DiagnosticsCandidateSample_runId_profile_primaryReason_idx" ON "DiagnosticsCandidateSample"("runId", "profile", "primaryReason");

-- CreateIndex
CREATE INDEX "DiagnosticsCandidateSample_capturedAt_idx" ON "DiagnosticsCandidateSample"("capturedAt");

-- AddForeignKey
ALTER TABLE "DiagnosticsProfileSummary"
ADD CONSTRAINT "DiagnosticsProfileSummary_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "DiagnosticsRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticsRejectionSummary"
ADD CONSTRAINT "DiagnosticsRejectionSummary_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "DiagnosticsRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticsThemeSummary"
ADD CONSTRAINT "DiagnosticsThemeSummary_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "DiagnosticsRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticsDistribution"
ADD CONSTRAINT "DiagnosticsDistribution_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "DiagnosticsRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiagnosticsCandidateSample"
ADD CONSTRAINT "DiagnosticsCandidateSample_runId_fkey"
FOREIGN KEY ("runId") REFERENCES "DiagnosticsRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
