-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Market" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "question" TEXT NOT NULL,
    "slug" TEXT,
    "category" TEXT,
    "theme" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "closed" BOOLEAN NOT NULL DEFAULT false,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "enableOrderBook" BOOLEAN NOT NULL DEFAULT false,
    "negRisk" BOOLEAN NOT NULL DEFAULT false,
    "feesEnabled" BOOLEAN NOT NULL DEFAULT false,
    "endDate" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Market_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketToken" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "minOrderSize" DECIMAL(20,8),
    "tickSize" DECIMAL(20,8),
    "feeRateBps" INTEGER,
    "tradable" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderbookSnapshot" (
    "id" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "tokenId" TEXT NOT NULL,
    "bestBid" DECIMAL(20,8),
    "bestAsk" DECIMAL(20,8),
    "bidDepthUsd" DECIMAL(20,8),
    "askDepthUsd" DECIMAL(20,8),
    "minOrderSize" DECIMAL(20,8),
    "tickSize" DECIMAL(20,8),
    "feeRateBps" INTEGER,
    "tradable" BOOLEAN NOT NULL DEFAULT true,
    "rawBook" JSONB,
    "dataAgeMs" INTEGER,
    "snapshotAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderbookSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Opportunity" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "marketId" TEXT NOT NULL,
    "yesTokenId" TEXT NOT NULL,
    "noTokenId" TEXT NOT NULL,
    "strategy" TEXT NOT NULL,
    "targetSizeUsd" DECIMAL(20,8) NOT NULL,
    "askYesAvg" DECIMAL(20,8),
    "askNoAvg" DECIMAL(20,8),
    "bestAskYes" DECIMAL(20,8),
    "bestAskNo" DECIMAL(20,8),
    "grossCost" DECIMAL(20,8),
    "feeCost" DECIMAL(20,8),
    "bufferCost" DECIMAL(20,8),
    "netCost" DECIMAL(20,8),
    "netEdge" DECIMAL(20,8),
    "roi" DECIMAL(20,8),
    "executableLiquidityUsd" DECIMAL(20,8),
    "dataAgeMs" INTEGER,
    "persistenceMs" INTEGER NOT NULL DEFAULT 0,
    "score" INTEGER NOT NULL,
    "grade" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "stale" BOOLEAN NOT NULL DEFAULT false,
    "reasons" JSONB,
    "rejectedReasons" JSONB,
    "reliabilityFlags" JSONB,
    "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Opportunity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityScoreBreakdown" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "edgeScore" INTEGER NOT NULL,
    "liquidityScore" INTEGER NOT NULL,
    "reliabilityScore" INTEGER NOT NULL,
    "persistenceScore" INTEGER NOT NULL,
    "feeImpactScore" INTEGER NOT NULL,
    "marketRiskScore" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OpportunityScoreBreakdown_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OpportunityObservation" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "netEdge" DECIMAL(20,8),
    "score" INTEGER,
    "bestAskYes" DECIMAL(20,8),
    "bestAskNo" DECIMAL(20,8),
    "liquidityUsd" DECIMAL(20,8),
    "dataAgeMs" INTEGER,
    "stale" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "OpportunityObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlertEvent" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "externalMessageId" TEXT,
    "errorMessage" TEXT,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AlertEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemHealthCheck" (
    "id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "details" JSONB,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SystemHealthCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExecutionPolicy" (
    "id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "dryRun" BOOLEAN NOT NULL DEFAULT true,
    "minGrade" TEXT NOT NULL DEFAULT 'A',
    "maxPositionUsd" DECIMAL(20,8) NOT NULL,
    "maxPositionPerMarketUsd" DECIMAL(20,8) NOT NULL,
    "allowedThemes" JSONB,
    "blockedThemes" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExecutionPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExecutionIntent" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "dryRun" BOOLEAN NOT NULL DEFAULT true,
    "payload" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExecutionIntent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Market_active_closed_idx" ON "Market"("active", "closed");

-- CreateIndex
CREATE INDEX "Market_category_idx" ON "Market"("category");

-- CreateIndex
CREATE INDEX "Market_theme_idx" ON "Market"("theme");

-- CreateIndex
CREATE UNIQUE INDEX "MarketToken_tokenId_key" ON "MarketToken"("tokenId");

-- CreateIndex
CREATE INDEX "MarketToken_marketId_idx" ON "MarketToken"("marketId");

-- CreateIndex
CREATE INDEX "MarketToken_outcome_idx" ON "MarketToken"("outcome");

-- CreateIndex
CREATE INDEX "OrderbookSnapshot_marketId_snapshotAt_idx" ON "OrderbookSnapshot"("marketId", "snapshotAt");

-- CreateIndex
CREATE INDEX "OrderbookSnapshot_tokenId_snapshotAt_idx" ON "OrderbookSnapshot"("tokenId", "snapshotAt");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_dedupeKey_key" ON "Opportunity"("dedupeKey");

-- CreateIndex
CREATE INDEX "Opportunity_score_idx" ON "Opportunity"("score");

-- CreateIndex
CREATE INDEX "Opportunity_grade_idx" ON "Opportunity"("grade");

-- CreateIndex
CREATE INDEX "Opportunity_detectedAt_idx" ON "Opportunity"("detectedAt");

-- CreateIndex
CREATE INDEX "Opportunity_marketId_detectedAt_idx" ON "Opportunity"("marketId", "detectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "OpportunityScoreBreakdown_opportunityId_key" ON "OpportunityScoreBreakdown"("opportunityId");

-- CreateIndex
CREATE INDEX "OpportunityObservation_opportunityId_observedAt_idx" ON "OpportunityObservation"("opportunityId", "observedAt");

-- CreateIndex
CREATE INDEX "AlertEvent_sentAt_idx" ON "AlertEvent"("sentAt");

-- CreateIndex
CREATE INDEX "AlertEvent_channel_success_idx" ON "AlertEvent"("channel", "success");

-- CreateIndex
CREATE INDEX "SystemHealthCheck_service_checkedAt_idx" ON "SystemHealthCheck"("service", "checkedAt");

-- CreateIndex
CREATE INDEX "ExecutionIntent_status_createdAt_idx" ON "ExecutionIntent"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "MarketToken" ADD CONSTRAINT "MarketToken_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderbookSnapshot" ADD CONSTRAINT "OrderbookSnapshot_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderbookSnapshot" ADD CONSTRAINT "OrderbookSnapshot_tokenId_fkey" FOREIGN KEY ("tokenId") REFERENCES "MarketToken"("tokenId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_marketId_fkey" FOREIGN KEY ("marketId") REFERENCES "Market"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityScoreBreakdown" ADD CONSTRAINT "OpportunityScoreBreakdown_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityObservation" ADD CONSTRAINT "OpportunityObservation_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlertEvent" ADD CONSTRAINT "AlertEvent_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExecutionIntent" ADD CONSTRAINT "ExecutionIntent_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
