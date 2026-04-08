import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import { Prisma, type PrismaClient, prisma } from '@polymarket-scanner/db';
import { createLogger } from '@polymarket-scanner/logger';
import type {
  AlertEventRecord,
  ArbitrageComputationResult,
  BookState,
  DiagnosticsCandidateSampleRecord,
  DiagnosticsDistributionRecord,
  DiagnosticsDistributionResponse,
  DiagnosticsFunnelResponse,
  DiagnosticsHistoryQuery,
  DiagnosticsHistoryResponse,
  DiagnosticsPaginationQuery,
  DiagnosticsProfileResponse,
  DiagnosticsProfileSummaryRecord,
  DiagnosticsRejectionResponse,
  DiagnosticsRejectionSummaryRecord,
  DiagnosticsRunRecord,
  DiagnosticsThemeResponse,
  DiagnosticsThemeSummaryRecord,
  GradeDistributionItem,
  HealthSnapshot,
  HistoricalSignalListResponse,
  HistoricalSignalProfile,
  HistoricalSignalQuery,
  HistoricalSignalRecord,
  HistoricalSignalSort,
  OpportunityCloseReason,
  OpportunityObservationListResponse,
  NormalizedMarket,
  OpportunityListResponse,
  OpportunityQuery,
  OpportunityRecord,
  OpportunityScoreResult,
  SignalAnalyticsBucketRecord,
  ThemeDistributionItem,
} from '@polymarket-scanner/types';
import { chunkArray } from '@polymarket-scanner/utils';
import { buildSignalAnalyticsBucket, createDefaultHistoricalSignalProfile, type SignalAnalyticsLookupInput } from './analytics';

type PrismaOpportunity = Prisma.OpportunityGetPayload<{
  include: {
    market: true;
    scoreBreakdown: true;
    observations: {
      orderBy: { observedAt: 'desc' };
      take: 25;
    };
  };
}>;

type PrismaSignalAnalyticsBucket = Prisma.SignalAnalyticsBucketGetPayload<Record<string, never>>;
type PrismaOpportunityObservation = Prisma.OpportunityObservationGetPayload<Record<string, never>>;
type PrismaDiagnosticsRun = Prisma.DiagnosticsRunGetPayload<Record<string, never>>;
type PrismaDiagnosticsProfileSummary = Prisma.DiagnosticsProfileSummaryGetPayload<Record<string, never>>;
type PrismaDiagnosticsRejectionSummary = Prisma.DiagnosticsRejectionSummaryGetPayload<Record<string, never>>;
type PrismaDiagnosticsThemeSummary = Prisma.DiagnosticsThemeSummaryGetPayload<Record<string, never>>;
type PrismaDiagnosticsDistribution = Prisma.DiagnosticsDistributionGetPayload<Record<string, never>>;
type PrismaDiagnosticsCandidateSample = Prisma.DiagnosticsCandidateSampleGetPayload<Record<string, never>>;
type PersistenceStatus = 'open' | 'closed';
const RECENT_OPERATIONAL_OBSERVATION_LIMIT = 8;
const SNAPSHOT_WRITE_CHUNK_SIZE = 100;
const ANALYTICS_BATCH_SIZE = 250;

type DiagnosticsSnapshotInput = {
  run: Omit<DiagnosticsRunRecord, 'id' | 'createdAt' | 'scannedAt'> & {
    scannedAt: Date;
  };
  profiles: (Omit<DiagnosticsProfileSummaryRecord, 'enabled'> & {
    enabled: boolean;
  })[];
  rejections: DiagnosticsRejectionSummaryRecord[];
  themes: DiagnosticsThemeSummaryRecord[];
  distributions: DiagnosticsDistributionRecord[];
  samples: Omit<DiagnosticsCandidateSampleRecord, 'id' | 'capturedAt'>[];
};

function toStringOrNull(value: { toString(): string } | string | number | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  return value.toString();
}

function toNumberOrZero(value: { toString(): string } | string | number | null | undefined): number {
  if (value === null || value === undefined) {
    return 0;
  }

  return Number(value.toString());
}

function maxDecimalString(...values: Array<string | null | undefined>): string | null {
  const present = values.filter((value): value is string => Boolean(value));

  if (present.length === 0) {
    return null;
  }

  return present.reduce((max, value) => (new Prisma.Decimal(value).gt(new Prisma.Decimal(max)) ? value : max));
}

function minDecimalString(...values: Array<string | null | undefined>): string | null {
  const present = values.filter((value): value is string => Boolean(value));

  if (present.length === 0) {
    return null;
  }

  return present.reduce((min, value) => (new Prisma.Decimal(value).lt(new Prisma.Decimal(min)) ? value : min));
}

function milestoneValue(
  existing: string | null | undefined,
  lifetimeMs: number,
  thresholdMs: number,
  currentValue: string | null | undefined,
): string | null {
  if (existing) {
    return existing;
  }

  return lifetimeMs >= thresholdMs ? currentValue ?? null : null;
}

function buildInitialSnapshot(opportunity: PrismaOpportunity) {
  const snapshot = {
    grade: (opportunity.initialGrade ?? opportunity.grade) as OpportunityRecord['grade'],
    score: opportunity.initialScore ?? opportunity.score,
    grossCost: toStringOrNull(opportunity.initialGrossCost),
    netCost: toStringOrNull(opportunity.initialNetCost),
    feeCost: toStringOrNull(opportunity.initialFeeCost),
    bufferCost: toStringOrNull(opportunity.initialBufferCost),
    netEdge: toStringOrNull(opportunity.initialNetEdge),
    expectedNetProfitUsd: toStringOrNull(opportunity.initialExpectedNetProfitUsd),
    bestAskYes: toStringOrNull(opportunity.initialBestAskYes),
    bestAskNo: toStringOrNull(opportunity.initialBestAskNo),
    askYesAvg: toStringOrNull(opportunity.initialAskYesAvg),
    askNoAvg: toStringOrNull(opportunity.initialAskNoAvg),
    executableLiquidityUsd: toStringOrNull(opportunity.initialExecutableLiquidityUsd),
    dataAgeMs: opportunity.initialDataAgeMs,
    profitabilityRank: toStringOrNull(opportunity.initialProfitabilityRank),
    executionConfidence: toStringOrNull(opportunity.initialExecutionConfidence),
    liquidityQuality: toStringOrNull(opportunity.initialLiquidityQuality),
    marketQuality: toStringOrNull(opportunity.initialMarketQuality),
  } satisfies NonNullable<OpportunityRecord['initialSnapshot']>;

  return Object.values(snapshot).some((value) => value !== null && value !== undefined) ? snapshot : null;
}

function buildLifecycle(opportunity: PrismaOpportunity) {
  return {
    firstSeenAt: opportunity.detectedAt.toISOString(),
    lastSeenAt: opportunity.lastSeenAt?.toISOString() ?? opportunity.updatedAt.toISOString(),
    totalLifetimeMs: opportunity.totalLifetimeMs,
    observationCount: opportunity.observationCount,
    closeReason: (opportunity.closeReason as OpportunityCloseReason | null | undefined) ?? null,
    maxNetEdge: toStringOrNull(opportunity.maxNetEdge),
    minNetEdge: toStringOrNull(opportunity.minNetEdge),
    maxScore: opportunity.maxScore,
    minScore: opportunity.minScore,
    edgeAt500ms: toStringOrNull(opportunity.edgeAt500msObserved),
    edgeAt1000ms: toStringOrNull(opportunity.edgeAt1000msObserved),
    edgeAt3000ms: toStringOrNull(opportunity.edgeAt3000msObserved),
    edgeAt5000ms: toStringOrNull(opportunity.edgeAt5000msObserved),
    edgeAt10000ms: toStringOrNull(opportunity.edgeAt10000msObserved),
  } satisfies NonNullable<OpportunityRecord['lifecycle']>;
}

function mapObservation(observation: PrismaOpportunityObservation): NonNullable<OpportunityRecord['observations']>[number] {
  return {
    observedAt: observation.observedAt.toISOString(),
    netEdge: toStringOrNull(observation.netEdge),
    score: observation.score,
    grade: (observation.grade as OpportunityRecord['grade'] | null | undefined) ?? null,
    bestAskYes: toStringOrNull(observation.bestAskYes),
    bestAskNo: toStringOrNull(observation.bestAskNo),
    askYesAvg: toStringOrNull(observation.askYesAvg),
    askNoAvg: toStringOrNull(observation.askNoAvg),
    liquidityUsd: toStringOrNull(observation.liquidityUsd),
    expectedNetProfitUsd: toStringOrNull(observation.expectedNetProfitUsd),
    executionConfidence: toStringOrNull(observation.executionConfidence),
    persistenceConfidence: toStringOrNull(observation.persistenceConfidence),
    profitabilityRank: toStringOrNull(observation.profitabilityRank),
    riskAdjustedProfitabilityRank: toStringOrNull(observation.riskAdjustedProfitabilityRank),
    edgeAfter500msEstimate: toStringOrNull(observation.edgeAfter500msEstimate),
    edgeAfter1000msEstimate: toStringOrNull(observation.edgeAfter1000msEstimate),
    slippageEstimateBps: observation.slippageEstimateBps,
    bookInstabilityScore: toStringOrNull(observation.bookInstabilityScore),
    fillConcentrationScore: toStringOrNull(observation.fillConcentrationScore),
    liquidityFillRatio: toStringOrNull(observation.liquidityFillRatio),
    priceDegradationBps: observation.priceDegradationBps,
    persistenceMs: observation.persistenceMs,
    dataAgeMs: observation.dataAgeMs,
    stale: observation.stale,
  };
}

function mapOpportunity(opportunity: PrismaOpportunity): OpportunityRecord {
  return {
    id: opportunity.id,
    signalKey: opportunity.signalKey,
    marketId: opportunity.marketId,
    question: opportunity.market.question,
    slug: opportunity.market.slug,
    theme: opportunity.market.theme,
    category: opportunity.market.category,
    active: opportunity.market.active,
    closed: opportunity.market.closed,
    strategy: opportunity.strategy,
    targetSizeUsd: opportunity.targetSizeUsd.toString(),
    askYesAvg: toStringOrNull(opportunity.askYesAvg),
    askNoAvg: toStringOrNull(opportunity.askNoAvg),
    grossCost: toStringOrNull(opportunity.grossCost),
    feeCost: toStringOrNull(opportunity.feeCost),
    bufferCost: toStringOrNull(opportunity.bufferCost),
    netCost: toStringOrNull(opportunity.netCost),
    netEdge: toStringOrNull(opportunity.netEdge),
    roi: toStringOrNull(opportunity.roi),
    executableLiquidityUsd: toStringOrNull(opportunity.executableLiquidityUsd),
    expectedNetProfitUsd: toStringOrNull(opportunity.expectedNetProfitUsd),
    executionConfidence: toStringOrNull(opportunity.executionConfidence),
    persistenceConfidence: toStringOrNull(opportunity.persistenceConfidence),
    liquidityQuality: toStringOrNull(opportunity.liquidityQuality),
    marketQuality: toStringOrNull(opportunity.marketQuality),
    historicalConversionScore: toStringOrNull(opportunity.historicalConversionScore),
    profitabilityRank: toStringOrNull(opportunity.profitabilityRank),
    riskAdjustedProfitabilityRank: toStringOrNull(opportunity.riskAdjustedProfitabilityRank),
    riskPenaltyFactor: toStringOrNull(opportunity.riskPenaltyFactor),
    edgeAfter500msEstimate: toStringOrNull(opportunity.edgeAfter500msEstimate),
    edgeAfter1000msEstimate: toStringOrNull(opportunity.edgeAfter1000msEstimate),
    slippageEstimateBps: opportunity.slippageEstimateBps,
    bookInstabilityScore: toStringOrNull(opportunity.bookInstabilityScore),
    fillConcentrationScore: toStringOrNull(opportunity.fillConcentrationScore),
    liquidityFillRatio: toStringOrNull(opportunity.liquidityFillRatio),
    priceDegradationBps: opportunity.priceDegradationBps,
    persistenceMs: opportunity.persistenceMs,
    consecutiveObservations: opportunity.consecutiveObservations,
    score: opportunity.score,
    grade: opportunity.grade as OpportunityRecord['grade'],
    status: opportunity.status as OpportunityRecord['status'],
    closeReason: (opportunity.closeReason as OpportunityCloseReason | null | undefined) ?? null,
    stale: opportunity.stale,
    reasons: Array.isArray(opportunity.reasons) ? opportunity.reasons.map(String) : [],
    detectedAt: opportunity.detectedAt.toISOString(),
    lastSeenAt: opportunity.lastSeenAt?.toISOString() ?? opportunity.updatedAt.toISOString(),
    updatedAt: opportunity.updatedAt.toISOString(),
    totalLifetimeMs: opportunity.totalLifetimeMs,
    observationCount: opportunity.observationCount,
    maxNetEdge: toStringOrNull(opportunity.maxNetEdge),
    minNetEdge: toStringOrNull(opportunity.minNetEdge),
    maxScore: opportunity.maxScore,
    minScore: opportunity.minScore,
    edgeAt500ms: toStringOrNull(opportunity.edgeAt500msObserved),
    edgeAt1000ms: toStringOrNull(opportunity.edgeAt1000msObserved),
    edgeAt3000ms: toStringOrNull(opportunity.edgeAt3000msObserved),
    edgeAt5000ms: toStringOrNull(opportunity.edgeAt5000msObserved),
    edgeAt10000ms: toStringOrNull(opportunity.edgeAt10000msObserved),
    initialSnapshot: buildInitialSnapshot(opportunity),
    lifecycle: buildLifecycle(opportunity),
    dataAgeMs: opportunity.dataAgeMs,
    bestAskYes: toStringOrNull(opportunity.bestAskYes),
    bestAskNo: toStringOrNull(opportunity.bestAskNo),
    scoreBreakdown: opportunity.scoreBreakdown
      ? {
          edgeScore: opportunity.scoreBreakdown.edgeScore,
          liquidityScore: opportunity.scoreBreakdown.liquidityScore,
          reliabilityScore: opportunity.scoreBreakdown.reliabilityScore,
          persistenceScore: opportunity.scoreBreakdown.persistenceScore,
          feeImpactScore: opportunity.scoreBreakdown.feeImpactScore,
          marketRiskScore: opportunity.scoreBreakdown.marketRiskScore,
        }
      : null,
    observations: opportunity.observations.map(mapObservation),
  };
}

function mapSignalAnalyticsBucket(bucket: PrismaSignalAnalyticsBucket): SignalAnalyticsBucketRecord {
  return {
    bucketKey: bucket.bucketKey,
    theme: bucket.theme,
    category: bucket.category,
    targetSizeBucket: bucket.targetSizeBucket,
    edgeBucket: bucket.edgeBucket,
    liquidityBucket: bucket.liquidityBucket,
    sampleCount: bucket.sampleCount,
    durableSampleCount: bucket.durableSampleCount,
    profitableAfter500msCount: bucket.profitableAfter500msCount,
    profitableAfter1000msCount: bucket.profitableAfter1000msCount,
    avgExpectedProfitUsd: toStringOrNull(bucket.avgExpectedProfitUsd),
    avgObservedLifetimeMs: toStringOrNull(bucket.avgObservedLifetimeMs),
    avgDecay500msBps: toStringOrNull(bucket.avgDecay500msBps),
    avgDecay1000msBps: toStringOrNull(bucket.avgDecay1000msBps),
    falsePositiveRate: toStringOrNull(bucket.falsePositiveRate),
    conversionScore: toStringOrNull(bucket.conversionScore),
    updatedAt: bucket.updatedAt.toISOString(),
  };
}

function mapDiagnosticsRun(run: PrismaDiagnosticsRun): DiagnosticsRunRecord {
  return {
    id: run.id,
    scannedAt: run.scannedAt.toISOString(),
    marketsScanned: run.marketsScanned,
    tradableMarkets: run.tradableMarkets,
    validYesNoMappings: run.validYesNoMappings,
    candidateCount: run.candidateCount,
    validOrderbooks: run.validOrderbooks,
    sufficientLiquidityCandidates: run.sufficientLiquidityCandidates,
    rawGrossEdgePositiveCandidates: run.rawGrossEdgePositiveCandidates,
    netEdgePositiveCandidates: run.netEdgePositiveCandidates,
    freshCandidates: run.freshCandidates,
    feeReadyCandidates: run.feeReadyCandidates,
    tickSizeReadyCandidates: run.tickSizeReadyCandidates,
    minOrderSizeReadyCandidates: run.minOrderSizeReadyCandidates,
    persistencePassingCandidates: run.persistencePassingCandidates,
    gradePassingCandidates: run.gradePassingCandidates,
    displayPassingCandidates: run.displayPassingCandidates,
    alertPassingCandidates: run.alertPassingCandidates,
    diagnosticsEnabled: run.diagnosticsEnabled,
    relaxedShadowEnabled: run.relaxedShadowEnabled,
    researchShadowEnabled: run.researchShadowEnabled,
    createdAt: run.createdAt.toISOString(),
  };
}

function mapDiagnosticsProfileSummary(summary: PrismaDiagnosticsProfileSummary): DiagnosticsProfileSummaryRecord {
  return {
    profile: summary.profile as DiagnosticsProfileSummaryRecord['profile'],
    label: summary.label,
    enabled: summary.enabled,
    evaluatedCount: summary.evaluatedCount,
    passedCount: summary.passedCount,
    alertPassingCount: summary.alertPassingCount,
    surfacedRatio: toStringOrNull(summary.surfacedRatio) ?? '0',
    avgNetEdge: toStringOrNull(summary.avgNetEdge),
    avgPersistenceMs: toStringOrNull(summary.avgPersistenceMs),
    avgExpectedProfitUsd: toStringOrNull(summary.avgExpectedProfitUsd),
    avgExecutionConfidence: toStringOrNull(summary.avgExecutionConfidence),
    avgMarketQuality: toStringOrNull(summary.avgMarketQuality),
    avgScore: toStringOrNull(summary.avgScore),
    avgRiskAdjustedProfitabilityRank: toStringOrNull(summary.avgRiskAdjustedProfitabilityRank),
  };
}

function mapDiagnosticsRejectionSummary(summary: PrismaDiagnosticsRejectionSummary): DiagnosticsRejectionSummaryRecord {
  return {
    profile: summary.profile as DiagnosticsRejectionSummaryRecord['profile'],
    reason: summary.reason as DiagnosticsRejectionSummaryRecord['reason'],
    count: summary.count,
    primaryCount: summary.primaryCount,
    percentage: toStringOrNull(summary.percentage) ?? '0',
  };
}

function mapDiagnosticsThemeSummary(summary: PrismaDiagnosticsThemeSummary): DiagnosticsThemeSummaryRecord {
  return {
    profile: summary.profile as DiagnosticsThemeSummaryRecord['profile'],
    theme: summary.theme,
    scannedMarkets: summary.scannedMarkets,
    candidateCount: summary.candidateCount,
    passedCount: summary.passedCount,
    rejectedCount: summary.rejectedCount,
    avgNetEdge: toStringOrNull(summary.avgNetEdge),
    avgPersistenceMs: toStringOrNull(summary.avgPersistenceMs),
    avgExpectedProfitUsd: toStringOrNull(summary.avgExpectedProfitUsd),
    avgScore: toStringOrNull(summary.avgScore),
  };
}

function mapDiagnosticsDistribution(distribution: PrismaDiagnosticsDistribution): DiagnosticsDistributionRecord {
  return {
    profile: distribution.profile as DiagnosticsDistributionRecord['profile'],
    metric: distribution.metric as DiagnosticsDistributionRecord['metric'],
    bucketKey: distribution.bucketKey,
    bucketLabel: distribution.bucketLabel,
    count: distribution.count,
  };
}

function mapDiagnosticsCandidateSample(sample: PrismaDiagnosticsCandidateSample): DiagnosticsCandidateSampleRecord {
  return {
    id: sample.id,
    profile: sample.profile as DiagnosticsCandidateSampleRecord['profile'],
    marketId: sample.marketId,
    question: sample.question,
    theme: sample.theme,
    targetSizeUsd: toStringOrNull(sample.targetSizeUsd),
    grossEdgeBps: sample.grossEdgeBps,
    netEdgeBps: sample.netEdgeBps,
    expectedProfitUsd: toStringOrNull(sample.expectedProfitUsd),
    persistenceMs: sample.persistenceMs,
    score: sample.score,
    grade: (sample.grade as DiagnosticsCandidateSampleRecord['grade']) ?? null,
    executionConfidence: toStringOrNull(sample.executionConfidence),
    marketQuality: toStringOrNull(sample.marketQuality),
    riskAdjustedProfitabilityRank: toStringOrNull(sample.riskAdjustedProfitabilityRank),
    primaryReason: sample.primaryReason as DiagnosticsCandidateSampleRecord['primaryReason'],
    reasons: Array.isArray(sample.reasons)
      ? sample.reasons.filter(
          (reason): reason is DiagnosticsCandidateSampleRecord['primaryReason'] => typeof reason === 'string',
        )
      : [],
    nearMissMetric: sample.nearMissMetric,
    thresholdGap: toStringOrNull(sample.thresholdGap),
    capturedAt: sample.capturedAt.toISOString(),
  };
}

function toHistoricalSignalProfile(bucket: PrismaSignalAnalyticsBucket | null, fallbackKey: string): HistoricalSignalProfile {
  if (!bucket) {
    return createDefaultHistoricalSignalProfile(fallbackKey);
  }

  return {
    bucketKey: bucket.bucketKey,
    sampleCount: bucket.sampleCount,
    conversionScore: toStringOrNull(bucket.conversionScore) ?? '0.5',
    falsePositiveRate: toStringOrNull(bucket.falsePositiveRate) ?? '0.5',
    avgObservedLifetimeMs: Number(bucket.avgObservedLifetimeMs?.toString() ?? 0),
    profitableAfter500msRate:
      bucket.sampleCount > 0 ? (bucket.profitableAfter500msCount / bucket.sampleCount).toString() : '0.5',
    profitableAfter1000msRate:
      bucket.sampleCount > 0 ? (bucket.profitableAfter1000msCount / bucket.sampleCount).toString() : '0.45',
    avgDecay500msBps: toStringOrNull(bucket.avgDecay500msBps),
    avgDecay1000msBps: toStringOrNull(bucket.avgDecay1000msBps),
  };
}

function buildOpportunityMutationData(input: {
  signalKey: string;
  market: NormalizedMarket;
  result: ArbitrageComputationResult;
  score: OpportunityScoreResult;
  totalLifetimeMs: number;
  status: PersistenceStatus;
  consecutiveObservations: number;
  observationCount: number;
  lastSeenAt: Date;
  closeReason?: OpportunityCloseReason | null;
  maxNetEdge?: string | null;
  minNetEdge?: string | null;
  maxScore?: number | null;
  minScore?: number | null;
  edgeAt500ms?: string | null;
  edgeAt1000ms?: string | null;
  edgeAt3000ms?: string | null;
  edgeAt5000ms?: string | null;
  edgeAt10000ms?: string | null;
}): Omit<Prisma.OpportunityUncheckedCreateInput, 'dedupeKey'> {
  const { market, result, score } = input;

  return {
    signalKey: input.signalKey,
    marketId: market.id,
    yesTokenId: result.yesTokenId,
    noTokenId: result.noTokenId,
    strategy: result.strategy,
    targetSizeUsd: new Prisma.Decimal(result.targetSizeUsd),
    askYesAvg: result.askYesAvg ? new Prisma.Decimal(result.askYesAvg) : null,
    askNoAvg: result.askNoAvg ? new Prisma.Decimal(result.askNoAvg) : null,
    bestAskYes: result.bestAskYes ? new Prisma.Decimal(result.bestAskYes) : null,
    bestAskNo: result.bestAskNo ? new Prisma.Decimal(result.bestAskNo) : null,
    grossCost: result.grossCost ? new Prisma.Decimal(result.grossCost) : null,
    feeCost: result.feeCost ? new Prisma.Decimal(result.feeCost) : null,
    bufferCost: result.bufferCost ? new Prisma.Decimal(result.bufferCost) : null,
    netCost: result.netCost ? new Prisma.Decimal(result.netCost) : null,
    netEdge: result.netEdge ? new Prisma.Decimal(result.netEdge) : null,
    roi: result.roi ? new Prisma.Decimal(result.roi) : null,
    executableLiquidityUsd: result.executableLiquidityUsd
      ? new Prisma.Decimal(result.executableLiquidityUsd)
      : null,
    expectedNetProfitUsd: result.expectedNetProfitUsd ? new Prisma.Decimal(result.expectedNetProfitUsd) : null,
    executionConfidence: score.executionConfidence ? new Prisma.Decimal(score.executionConfidence) : null,
    persistenceConfidence: score.persistenceConfidence ? new Prisma.Decimal(score.persistenceConfidence) : null,
    liquidityQuality: score.liquidityQuality ? new Prisma.Decimal(score.liquidityQuality) : null,
    marketQuality: score.marketQuality ? new Prisma.Decimal(score.marketQuality) : null,
    historicalConversionScore: score.historicalConversionScore
      ? new Prisma.Decimal(score.historicalConversionScore)
      : null,
    profitabilityRank: score.profitabilityRank ? new Prisma.Decimal(score.profitabilityRank) : null,
    riskAdjustedProfitabilityRank: score.riskAdjustedProfitabilityRank
      ? new Prisma.Decimal(score.riskAdjustedProfitabilityRank)
      : null,
    riskPenaltyFactor: score.riskPenaltyFactor ? new Prisma.Decimal(score.riskPenaltyFactor) : null,
    edgeAfter500msEstimate: result.edgeAfter500msEstimate ? new Prisma.Decimal(result.edgeAfter500msEstimate) : null,
    edgeAfter1000msEstimate: result.edgeAfter1000msEstimate ? new Prisma.Decimal(result.edgeAfter1000msEstimate) : null,
    slippageEstimateBps: result.slippageEstimateBps ?? null,
    bookInstabilityScore: result.bookInstabilityScore ? new Prisma.Decimal(result.bookInstabilityScore) : null,
    fillConcentrationScore: result.fillConcentrationScore ? new Prisma.Decimal(result.fillConcentrationScore) : null,
    liquidityFillRatio: result.liquidityFillRatio ? new Prisma.Decimal(result.liquidityFillRatio) : null,
    priceDegradationBps: result.priceDegradationBps ?? null,
    dataAgeMs: result.dataAgeMs,
    persistenceMs: input.totalLifetimeMs,
    consecutiveObservations: input.consecutiveObservations,
    totalLifetimeMs: input.totalLifetimeMs,
    observationCount: input.observationCount,
    score: score.score,
    grade: score.grade,
    status: input.status,
    closeReason: input.closeReason ?? null,
    stale: result.stale,
    reasons: score.reasons,
    rejectedReasons: result.rejectedReasons,
    reliabilityFlags: result.reliabilityFlags,
    maxNetEdge: input.maxNetEdge ? new Prisma.Decimal(input.maxNetEdge) : null,
    minNetEdge: input.minNetEdge ? new Prisma.Decimal(input.minNetEdge) : null,
    maxScore: input.maxScore ?? null,
    minScore: input.minScore ?? null,
    edgeAt500msObserved: input.edgeAt500ms ? new Prisma.Decimal(input.edgeAt500ms) : null,
    edgeAt1000msObserved: input.edgeAt1000ms ? new Prisma.Decimal(input.edgeAt1000ms) : null,
    edgeAt3000msObserved: input.edgeAt3000ms ? new Prisma.Decimal(input.edgeAt3000ms) : null,
    edgeAt5000msObserved: input.edgeAt5000ms ? new Prisma.Decimal(input.edgeAt5000ms) : null,
    edgeAt10000msObserved: input.edgeAt10000ms ? new Prisma.Decimal(input.edgeAt10000ms) : null,
    lastSeenAt: input.lastSeenAt,
  } satisfies Omit<Prisma.OpportunityUncheckedCreateInput, 'dedupeKey'>;
}

function buildObservationCreateData(opportunityId: string, result: ArbitrageComputationResult, score: OpportunityScoreResult) {
  return {
    opportunityId,
    netEdge: result.netEdge ? new Prisma.Decimal(result.netEdge) : null,
    score: score.score,
    grade: score.grade,
    bestAskYes: result.bestAskYes ? new Prisma.Decimal(result.bestAskYes) : null,
    bestAskNo: result.bestAskNo ? new Prisma.Decimal(result.bestAskNo) : null,
    askYesAvg: result.askYesAvg ? new Prisma.Decimal(result.askYesAvg) : null,
    askNoAvg: result.askNoAvg ? new Prisma.Decimal(result.askNoAvg) : null,
    liquidityUsd: result.executableLiquidityUsd ? new Prisma.Decimal(result.executableLiquidityUsd) : null,
    expectedNetProfitUsd: result.expectedNetProfitUsd ? new Prisma.Decimal(result.expectedNetProfitUsd) : null,
    executionConfidence: score.executionConfidence ? new Prisma.Decimal(score.executionConfidence) : null,
    persistenceConfidence: score.persistenceConfidence ? new Prisma.Decimal(score.persistenceConfidence) : null,
    profitabilityRank: score.profitabilityRank ? new Prisma.Decimal(score.profitabilityRank) : null,
    riskAdjustedProfitabilityRank: score.riskAdjustedProfitabilityRank
      ? new Prisma.Decimal(score.riskAdjustedProfitabilityRank)
      : null,
    edgeAfter500msEstimate: result.edgeAfter500msEstimate ? new Prisma.Decimal(result.edgeAfter500msEstimate) : null,
    edgeAfter1000msEstimate: result.edgeAfter1000msEstimate ? new Prisma.Decimal(result.edgeAfter1000msEstimate) : null,
    slippageEstimateBps: result.slippageEstimateBps ?? null,
    bookInstabilityScore: result.bookInstabilityScore ? new Prisma.Decimal(result.bookInstabilityScore) : null,
    fillConcentrationScore: result.fillConcentrationScore ? new Prisma.Decimal(result.fillConcentrationScore) : null,
    liquidityFillRatio: result.liquidityFillRatio ? new Prisma.Decimal(result.liquidityFillRatio) : null,
    priceDegradationBps: result.priceDegradationBps ?? null,
    persistenceMs: result.persistenceMs,
    dataAgeMs: result.dataAgeMs,
    stale: result.stale,
  } satisfies Prisma.OpportunityObservationUncheckedCreateInput;
}

function buildOpportunityOrderBy(
  sort: OpportunityQuery['sort'],
): Prisma.OpportunityOrderByWithRelationInput[] {
  if (sort === 'risk_adjusted_profitability_rank_desc') {
    return [{ riskAdjustedProfitabilityRank: 'desc' }, { score: 'desc' }, { updatedAt: 'desc' }];
  }

  if (sort === 'profitability_rank_desc') {
    return [{ profitabilityRank: 'desc' }, { score: 'desc' }, { updatedAt: 'desc' }];
  }

  if (sort === 'expected_profit_desc') {
    return [{ expectedNetProfitUsd: 'desc' }, { score: 'desc' }, { updatedAt: 'desc' }];
  }

  if (sort === 'execution_confidence_desc') {
    return [{ executionConfidence: 'desc' }, { score: 'desc' }, { updatedAt: 'desc' }];
  }

  if (sort === 'score_asc') {
    return [{ score: 'asc' }, { detectedAt: 'desc' }];
  }

  if (sort === 'detected_at_desc') {
    return [{ detectedAt: 'desc' }];
  }

  if (sort === 'detected_at_asc') {
    return [{ detectedAt: 'asc' }];
  }

  if (sort === 'net_edge_desc') {
    return [{ netEdge: 'desc' }, { detectedAt: 'desc' }];
  }

  if (sort === 'net_edge_asc') {
    return [{ netEdge: 'asc' }, { detectedAt: 'desc' }];
  }

  return [{ score: 'desc' }, { detectedAt: 'desc' }];
}

function buildHistoricalOrderBy(
  sort: HistoricalSignalSort | undefined,
): Prisma.OpportunityOrderByWithRelationInput[] {
  if (sort === 'duration_desc') {
    return [{ totalLifetimeMs: 'desc' }, { riskAdjustedProfitabilityRank: 'desc' }, { detectedAt: 'desc' }];
  }

  if (sort === 'max_edge_desc') {
    return [{ maxNetEdge: 'desc' }, { totalLifetimeMs: 'desc' }, { detectedAt: 'desc' }];
  }

  if (sort === 'expected_profit_desc') {
    return [{ expectedNetProfitUsd: 'desc' }, { riskAdjustedProfitabilityRank: 'desc' }, { detectedAt: 'desc' }];
  }

  if (sort === 'detected_at_desc') {
    return [{ detectedAt: 'desc' }];
  }

  return [{ riskAdjustedProfitabilityRank: 'desc' }, { totalLifetimeMs: 'desc' }, { detectedAt: 'desc' }];
}

function buildInitialSnapshotCreateData(
  result: ArbitrageComputationResult,
  score: OpportunityScoreResult,
): Pick<
  Prisma.OpportunityUncheckedCreateInput,
  | 'initialScore'
  | 'initialGrade'
  | 'initialGrossCost'
  | 'initialNetCost'
  | 'initialFeeCost'
  | 'initialBufferCost'
  | 'initialNetEdge'
  | 'initialExpectedNetProfitUsd'
  | 'initialBestAskYes'
  | 'initialBestAskNo'
  | 'initialAskYesAvg'
  | 'initialAskNoAvg'
  | 'initialExecutableLiquidityUsd'
  | 'initialDataAgeMs'
  | 'initialProfitabilityRank'
  | 'initialExecutionConfidence'
  | 'initialLiquidityQuality'
  | 'initialMarketQuality'
> {
  return {
    initialScore: score.score,
    initialGrade: score.grade,
    initialGrossCost: result.grossCost ? new Prisma.Decimal(result.grossCost) : null,
    initialNetCost: result.netCost ? new Prisma.Decimal(result.netCost) : null,
    initialFeeCost: result.feeCost ? new Prisma.Decimal(result.feeCost) : null,
    initialBufferCost: result.bufferCost ? new Prisma.Decimal(result.bufferCost) : null,
    initialNetEdge: result.netEdge ? new Prisma.Decimal(result.netEdge) : null,
    initialExpectedNetProfitUsd: result.expectedNetProfitUsd ? new Prisma.Decimal(result.expectedNetProfitUsd) : null,
    initialBestAskYes: result.bestAskYes ? new Prisma.Decimal(result.bestAskYes) : null,
    initialBestAskNo: result.bestAskNo ? new Prisma.Decimal(result.bestAskNo) : null,
    initialAskYesAvg: result.askYesAvg ? new Prisma.Decimal(result.askYesAvg) : null,
    initialAskNoAvg: result.askNoAvg ? new Prisma.Decimal(result.askNoAvg) : null,
    initialExecutableLiquidityUsd: result.executableLiquidityUsd
      ? new Prisma.Decimal(result.executableLiquidityUsd)
      : null,
    initialDataAgeMs: result.dataAgeMs,
    initialProfitabilityRank: score.profitabilityRank ? new Prisma.Decimal(score.profitabilityRank) : null,
    initialExecutionConfidence: score.executionConfidence ? new Prisma.Decimal(score.executionConfidence) : null,
    initialLiquidityQuality: score.liquidityQuality ? new Prisma.Decimal(score.liquidityQuality) : null,
    initialMarketQuality: score.marketQuality ? new Prisma.Decimal(score.marketQuality) : null,
  };
}

function buildMarketWhere(query: { theme?: string; activeOnly?: boolean }): Prisma.MarketWhereInput {
  const marketWhere: Prisma.MarketWhereInput = {};

  if (query.theme) {
    marketWhere.theme = query.theme;
  }

  if (query.activeOnly) {
    marketWhere.active = true;
    marketWhere.closed = false;
  }

  return marketWhere;
}

function buildLiveWhere(query: OpportunityQuery): Prisma.OpportunityWhereInput {
  const where: Prisma.OpportunityWhereInput = {
    status: 'open',
  };

  if (query.grades && query.grades.length > 0) {
    where.grade = { in: query.grades };
  } else if (query.grade) {
    where.grade = query.grade;
  }

  if (query.minScore !== undefined) {
    where.score = { gte: query.minScore };
  }

  if (query.minNetEdge !== undefined) {
    where.netEdge = { gte: new Prisma.Decimal(query.minNetEdge / 100) };
  }

  if (query.targetSize !== undefined) {
    where.targetSizeUsd = { equals: new Prisma.Decimal(query.targetSize) };
  }

  if (query.stale !== undefined) {
    where.stale = query.stale;
  }

  const marketWhere = buildMarketWhere(query);

  if (Object.keys(marketWhere).length > 0) {
    where.market = marketWhere;
  }

  if (query.freshOnly) {
    where.stale = false;
  }

  return where;
}

function buildHistoryWhere(query: HistoricalSignalQuery): Prisma.OpportunityWhereInput {
  const where: Prisma.OpportunityWhereInput = {
    status: query.status ?? {
      in: ['open', 'closed'],
    },
  };

  if (query.grades && query.grades.length > 0) {
    where.grade = { in: query.grades };
  } else if (query.grade) {
    where.grade = query.grade;
  }

  if (query.minScore !== undefined || query.maxScore !== undefined) {
    const scoreFilter: Prisma.IntNullableFilter<'Opportunity'> = {};

    if (query.minScore !== undefined) {
      scoreFilter.gte = query.minScore;
    }

    if (query.maxScore !== undefined) {
      scoreFilter.lte = query.maxScore;
    }

    where.initialScore = scoreFilter;
  }

  if (query.minNetEdge !== undefined || query.maxNetEdge !== undefined) {
    const edgeFilter: Prisma.DecimalNullableFilter<'Opportunity'> = {};

    if (query.minNetEdge !== undefined) {
      edgeFilter.gte = new Prisma.Decimal(query.minNetEdge / 100);
    }

    if (query.maxNetEdge !== undefined) {
      edgeFilter.lte = new Prisma.Decimal(query.maxNetEdge / 100);
    }

    where.initialNetEdge = edgeFilter;
  }

  if (query.minDurationMs !== undefined || query.maxDurationMs !== undefined) {
    const durationFilter: Prisma.IntFilter<'Opportunity'> = {};

    if (query.minDurationMs !== undefined) {
      durationFilter.gte = query.minDurationMs;
    }

    if (query.maxDurationMs !== undefined) {
      durationFilter.lte = query.maxDurationMs;
    }

    where.totalLifetimeMs = durationFilter;
  }

  if (query.profitableDurationMs !== undefined) {
    if (query.profitableDurationMs >= 10_000) {
      where.edgeAt10000msObserved = { gt: new Prisma.Decimal(0) };
    } else if (query.profitableDurationMs >= 5_000) {
      where.edgeAt5000msObserved = { gt: new Prisma.Decimal(0) };
    } else if (query.profitableDurationMs >= 3_000) {
      where.edgeAt3000msObserved = { gt: new Prisma.Decimal(0) };
    } else if (query.profitableDurationMs >= 1_000) {
      where.edgeAt1000msObserved = { gt: new Prisma.Decimal(0) };
    } else if (query.profitableDurationMs >= 500) {
      where.edgeAt500msObserved = { gt: new Prisma.Decimal(0) };
    }
  }

  if (query.targetSize !== undefined) {
    where.targetSizeUsd = { equals: new Prisma.Decimal(query.targetSize) };
  }

  if (query.startDate || query.endDate) {
    const detectedAtFilter: Prisma.DateTimeFilter<'Opportunity'> = {};

    if (query.startDate) {
      detectedAtFilter.gte = new Date(query.startDate);
    }

    if (query.endDate) {
      detectedAtFilter.lte = new Date(query.endDate);
    }

    where.detectedAt = detectedAtFilter;
  }

  const marketWhere = buildMarketWhere(query.theme ? { theme: query.theme } : {});

  if (Object.keys(marketWhere).length > 0) {
    where.market = marketWhere;
  }

  return where;
}

function resolveCloseReason(
  market: NormalizedMarket,
  result: ArbitrageComputationResult,
): OpportunityCloseReason {
  if (!market.active || market.closed) {
    return 'market_closed';
  }

  if (result.stale) {
    return 'stale_data';
  }

  if (
    result.rejectedReasons.some((reason) =>
      ['liquidity', 'depth', 'executable size', 'minimum order size'].some((needle) =>
        reason.toLowerCase().includes(needle),
      ),
    )
  ) {
    return 'liquidity_missing';
  }

  if (result.rejectedReasons.some((reason) => reason.toLowerCase().includes('edge'))) {
    return 'edge_dropped';
  }

  return 'expired';
}

export class PersistenceService {
  private readonly config: Pick<AppConfig, 'history' | 'ui' | 'diagnostics'>;

  private readonly logger = createLogger({ service: 'persistence-service' });

  public constructor(
    client: PrismaClient = prisma,
    config: Pick<AppConfig, 'history' | 'ui' | 'diagnostics'> = getConfig(),
  ) {
    this.client = client;
    this.config = config;
  }

  private readonly client: PrismaClient;

  public async upsertMarkets(markets: NormalizedMarket[]): Promise<void> {
    for (const market of markets) {
      await this.client.market.upsert({
        where: { id: market.id },
        update: {
          eventId: market.eventId ?? null,
          question: market.question,
          slug: market.slug ?? null,
          category: market.category ?? null,
          theme: market.theme ?? null,
          active: market.active,
          closed: market.closed,
          archived: market.archived,
          enableOrderBook: market.enableOrderBook,
          negRisk: market.negRisk,
          feesEnabled: market.feesEnabled,
          endDate: market.endDate ? new Date(market.endDate) : null,
          lastSyncedAt: new Date(),
        },
        create: {
          id: market.id,
          eventId: market.eventId ?? null,
          question: market.question,
          slug: market.slug ?? null,
          category: market.category ?? null,
          theme: market.theme ?? null,
          active: market.active,
          closed: market.closed,
          archived: market.archived,
          enableOrderBook: market.enableOrderBook,
          negRisk: market.negRisk,
          feesEnabled: market.feesEnabled,
          endDate: market.endDate ? new Date(market.endDate) : null,
          lastSyncedAt: new Date(),
        },
      });

      for (const token of market.tokens) {
        await this.client.marketToken.upsert({
          where: { tokenId: token.tokenId },
          update: {
            marketId: market.id,
            outcome: token.outcome,
            minOrderSize: token.minOrderSize ? new Prisma.Decimal(token.minOrderSize) : null,
            tickSize: token.tickSize ? new Prisma.Decimal(token.tickSize) : null,
            feeRateBps: token.feeRateBps ?? null,
            tradable: token.tradable,
          },
          create: {
            marketId: market.id,
            outcome: token.outcome,
            tokenId: token.tokenId,
            minOrderSize: token.minOrderSize ? new Prisma.Decimal(token.minOrderSize) : null,
            tickSize: token.tickSize ? new Prisma.Decimal(token.tickSize) : null,
            feeRateBps: token.feeRateBps ?? null,
            tradable: token.tradable,
          },
        });
      }
    }
  }

  public async saveBookSnapshots(
    books: BookState[],
    marketIdByTokenId: ReadonlyMap<string, string>,
  ): Promise<void> {
    if (books.length === 0) {
      return;
    }

    for (const chunk of chunkArray(books, SNAPSHOT_WRITE_CHUNK_SIZE)) {
      const snapshotRows = chunk.flatMap((book) => {
        const resolvedMarketId = marketIdByTokenId.get(book.assetId);

        if (!resolvedMarketId) {
          this.logger.warn(
            { tokenId: book.assetId, clobMarketId: book.market },
            'Skipping orderbook snapshot because token is not mapped to a known market',
          );
          return [];
        }

        return [{
          marketId: resolvedMarketId,
          tokenId: book.assetId,
          bestBid: book.bids[0] ? new Prisma.Decimal(book.bids[0].price) : null,
          bestAsk: book.asks[0] ? new Prisma.Decimal(book.asks[0].price) : null,
          bidDepthUsd: book.bids.reduce(
            (accumulator, level) =>
              accumulator.add(new Prisma.Decimal(level.price).mul(new Prisma.Decimal(level.size))),
            new Prisma.Decimal(0),
          ),
          askDepthUsd: book.asks.reduce(
            (accumulator, level) =>
              accumulator.add(new Prisma.Decimal(level.price).mul(new Prisma.Decimal(level.size))),
            new Prisma.Decimal(0),
          ),
          minOrderSize: book.minOrderSize ? new Prisma.Decimal(book.minOrderSize) : null,
          tickSize: book.tickSize ? new Prisma.Decimal(book.tickSize) : null,
          feeRateBps: book.feeRateBps ?? null,
          tradable: book.tradable,
          rawBook: {
            bids: book.bids.map((level) => ({ price: level.price, size: level.size })),
            asks: book.asks.map((level) => ({ price: level.price, size: level.size })),
          } as Prisma.InputJsonObject,
          dataAgeMs: book.dataAgeMs,
          snapshotAt: new Date(book.updatedAtMs),
        }];
      });

      if (snapshotRows.length === 0) {
        continue;
      }

      await this.client.orderbookSnapshot.createMany({
        data: snapshotRows,
      });
    }
  }

  public async findOpportunityByDedupeKey(dedupeKey: string): Promise<OpportunityRecord | null> {
    const opportunity = await this.client.opportunity.findUnique({
      where: { dedupeKey },
      include: {
        market: true,
        scoreBreakdown: true,
        observations: {
          orderBy: { observedAt: 'desc' },
          take: RECENT_OPERATIONAL_OBSERVATION_LIMIT,
        },
      },
    });

    return opportunity ? mapOpportunity(opportunity) : null;
  }

  public async findOpenOpportunityBySignalKey(signalKey: string): Promise<HistoricalSignalRecord | null> {
    const opportunity = await this.client.opportunity.findFirst({
      where: {
        signalKey,
        status: 'open',
      },
      include: {
        market: true,
        scoreBreakdown: true,
        observations: {
          orderBy: { observedAt: 'desc' },
          take: RECENT_OPERATIONAL_OBSERVATION_LIMIT,
        },
      },
      orderBy: {
        detectedAt: 'desc',
      },
    });

    return opportunity ? mapOpportunity(opportunity) : null;
  }

  public async getHistoricalSignalProfile(input: SignalAnalyticsLookupInput): Promise<HistoricalSignalProfile> {
    const exact = buildSignalAnalyticsBucket(input);
    const fallback = buildSignalAnalyticsBucket({
      ...input,
      marketId: null,
    });

    const buckets = await this.client.signalAnalyticsBucket.findMany({
      where: {
        bucketKey: {
          in: [exact.bucketKey, fallback.bucketKey],
        },
      },
    });

    const exactBucket = buckets.find((bucket) => bucket.bucketKey === exact.bucketKey) ?? null;
    const fallbackBucket = buckets.find((bucket) => bucket.bucketKey === fallback.bucketKey) ?? null;

    return toHistoricalSignalProfile(exactBucket ?? fallbackBucket, fallback.bucketKey);
  }

  public async refreshSignalAnalytics(input: { lookbackHours: number; durabilityMs: number }): Promise<number> {
    const lookbackSince = new Date(Date.now() - input.lookbackHours * 60 * 60 * 1000);
    type AnalyticsOpportunity = Prisma.OpportunityGetPayload<{
      select: {
        id: true;
        marketId: true;
        targetSizeUsd: true;
        initialNetEdge: true;
        netEdge: true;
        initialExpectedNetProfitUsd: true;
        expectedNetProfitUsd: true;
        slippageEstimateBps: true;
        liquidityFillRatio: true;
        totalLifetimeMs: true;
        edgeAt500msObserved: true;
        edgeAt1000msObserved: true;
        detectedAt: true;
      };
    }>;
    type AnalyticsMarket = {
      theme: string | null;
      category: string | null;
    };
    type AnalyticsObservation = {
      observedAt: Date;
      netEdge: Prisma.Decimal | null;
      stale: boolean;
    };

    type AggregateRow = {
      marketId: string | null;
      theme: string | null;
      category: string | null;
      targetSizeBucket: string;
      edgeBucket: string;
      liquidityBucket: string;
      sampleCount: number;
      durableSampleCount: number;
      profitableAfter500msCount: number;
      profitableAfter1000msCount: number;
      expectedProfitSum: Prisma.Decimal;
      observedLifetimeSum: Prisma.Decimal;
      decay500msSum: Prisma.Decimal;
      decay500msCount: number;
      decay1000msSum: Prisma.Decimal;
      decay1000msCount: number;
      falsePositiveCount: number;
    };

    const buckets = new Map<string, AggregateRow>();

    const updateBucket = (
      bucketInput: SignalAnalyticsLookupInput,
      opportunity: AnalyticsOpportunity,
      market: AnalyticsMarket,
      observations: AnalyticsObservation[],
    ) => {
      const bucket = buildSignalAnalyticsBucket(bucketInput);
      const current = buckets.get(bucket.bucketKey) ?? {
        marketId: bucketInput.marketId ?? null,
        theme: market.theme,
        category: market.category,
        targetSizeBucket: bucket.targetSizeBucket,
        edgeBucket: bucket.edgeBucket,
        liquidityBucket: bucket.liquidityBucket,
        sampleCount: 0,
        durableSampleCount: 0,
        profitableAfter500msCount: 0,
        profitableAfter1000msCount: 0,
        expectedProfitSum: new Prisma.Decimal(0),
        observedLifetimeSum: new Prisma.Decimal(0),
        decay500msSum: new Prisma.Decimal(0),
        decay500msCount: 0,
        decay1000msSum: new Prisma.Decimal(0),
        decay1000msCount: 0,
        falsePositiveCount: 0,
      };
      const initialEdge = Number(opportunity.initialNetEdge?.toString() ?? opportunity.netEdge?.toString() ?? 0);
      const expectedProfit = new Prisma.Decimal(
        opportunity.initialExpectedNetProfitUsd?.toString() ?? opportunity.expectedNetProfitUsd?.toString() ?? 0,
      );
      const lifetimeMs = opportunity.totalLifetimeMs;
      const profitableAfter500ms =
        Number(opportunity.edgeAt500msObserved?.toString() ?? 0) > 0 ||
        observations.some(
          (observation) =>
            observation.observedAt.getTime() - opportunity.detectedAt.getTime() >= 500 &&
            Number(observation.netEdge?.toString() ?? 0) > 0 &&
            !observation.stale,
        );
      const profitableAfter1000ms =
        Number(opportunity.edgeAt1000msObserved?.toString() ?? 0) > 0 ||
        observations.some(
          (observation) =>
            observation.observedAt.getTime() - opportunity.detectedAt.getTime() >= 1000 &&
            Number(observation.netEdge?.toString() ?? 0) > 0 &&
            !observation.stale,
        );
      const edgeAt500ms = opportunity.edgeAt500msObserved ?? observations.find(
        (observation) => observation.observedAt.getTime() - opportunity.detectedAt.getTime() >= 500,
      )?.netEdge;
      const edgeAt1000ms = opportunity.edgeAt1000msObserved ?? observations.find(
        (observation) => observation.observedAt.getTime() - opportunity.detectedAt.getTime() >= 1000,
      )?.netEdge;

      current.sampleCount += 1;
      if (lifetimeMs >= input.durabilityMs) current.durableSampleCount += 1;
      if (profitableAfter500ms) current.profitableAfter500msCount += 1;
      if (profitableAfter1000ms) current.profitableAfter1000msCount += 1;
      if (lifetimeMs < input.durabilityMs || initialEdge <= 0) current.falsePositiveCount += 1;
      current.expectedProfitSum = current.expectedProfitSum.add(expectedProfit);
      current.observedLifetimeSum = current.observedLifetimeSum.add(lifetimeMs);

      if (edgeAt500ms) {
        current.decay500msSum = current.decay500msSum.add(
          new Prisma.Decimal((initialEdge - Number(edgeAt500ms.toString())) * 10_000),
        );
        current.decay500msCount += 1;
      }

      if (edgeAt1000ms) {
        current.decay1000msSum = current.decay1000msSum.add(
          new Prisma.Decimal((initialEdge - Number(edgeAt1000ms.toString())) * 10_000),
        );
        current.decay1000msCount += 1;
      }

      buckets.set(bucket.bucketKey, current);
    };

    let cursorId: string | undefined;

    while (true) {
      const opportunities = await this.client.opportunity.findMany({
        where: {
          detectedAt: {
            gte: lookbackSince,
          },
        },
        select: {
          id: true,
          marketId: true,
          targetSizeUsd: true,
          initialNetEdge: true,
          netEdge: true,
          initialExpectedNetProfitUsd: true,
          expectedNetProfitUsd: true,
          slippageEstimateBps: true,
          liquidityFillRatio: true,
          totalLifetimeMs: true,
          edgeAt500msObserved: true,
          edgeAt1000msObserved: true,
          detectedAt: true,
        },
        orderBy: {
          id: 'asc',
        },
        take: ANALYTICS_BATCH_SIZE,
        ...(cursorId
          ? {
              cursor: {
                id: cursorId,
              },
              skip: 1,
            }
          : {}),
      });

      if (opportunities.length === 0) {
        break;
      }

      const opportunityIds = opportunities.map((opportunity) => opportunity.id);
      const marketIds = [...new Set(opportunities.map((opportunity) => opportunity.marketId))];
      const [markets, observations] = await Promise.all([
        this.client.market.findMany({
          where: {
            id: {
              in: marketIds,
            },
          },
          select: {
            id: true,
            theme: true,
            category: true,
          },
        }),
        this.client.opportunityObservation.findMany({
          where: {
            opportunityId: {
              in: opportunityIds,
            },
          },
          select: {
            opportunityId: true,
            observedAt: true,
            netEdge: true,
            stale: true,
          },
          orderBy: [{ opportunityId: 'asc' }, { observedAt: 'asc' }],
        }),
      ]);
      const marketById = new Map(
        markets.map((market) => [
          market.id,
          {
            theme: market.theme ?? null,
            category: market.category ?? null,
          } satisfies AnalyticsMarket,
        ]),
      );
      const observationsByOpportunityId = new Map<string, AnalyticsObservation[]>();

      for (const observation of observations) {
        const existing = observationsByOpportunityId.get(observation.opportunityId) ?? [];
        existing.push({
          observedAt: observation.observedAt,
          netEdge: observation.netEdge,
          stale: observation.stale,
        });
        observationsByOpportunityId.set(observation.opportunityId, existing);
      }

      for (const opportunity of opportunities) {
        const market = marketById.get(opportunity.marketId) ?? { theme: null, category: null };
        const opportunityObservations = observationsByOpportunityId.get(opportunity.id) ?? [];
        const inputRow: SignalAnalyticsLookupInput = {
          marketId: opportunity.marketId,
          theme: market.theme,
          category: market.category,
          targetSizeUsd: opportunity.targetSizeUsd.toString(),
          netEdge: opportunity.initialNetEdge?.toString() ?? opportunity.netEdge?.toString() ?? null,
          slippageEstimateBps: opportunity.slippageEstimateBps,
          liquidityFillRatio: opportunity.liquidityFillRatio?.toString() ?? null,
        };

        updateBucket(inputRow, opportunity, market, opportunityObservations);
        updateBucket({ ...inputRow, marketId: null }, opportunity, market, opportunityObservations);
      }

      cursorId = opportunities.at(-1)?.id;

      if (opportunities.length < ANALYTICS_BATCH_SIZE) {
        break;
      }
    }

    await this.client.$transaction(async (transaction) => {
      await transaction.signalAnalyticsBucket.deleteMany({});

      if (buckets.size === 0) {
        return;
      }

      await transaction.signalAnalyticsBucket.createMany({
        data: [...buckets.entries()].map(([bucketKey, row]) => ({
          bucketKey,
          marketId: row.marketId,
          theme: row.theme,
          category: row.category,
          targetSizeBucket: row.targetSizeBucket,
          edgeBucket: row.edgeBucket,
          liquidityBucket: row.liquidityBucket,
          sampleCount: row.sampleCount,
          durableSampleCount: row.durableSampleCount,
          profitableAfter500msCount: row.profitableAfter500msCount,
          profitableAfter1000msCount: row.profitableAfter1000msCount,
          avgExpectedProfitUsd: row.sampleCount > 0 ? row.expectedProfitSum.div(row.sampleCount) : null,
          avgObservedLifetimeMs: row.sampleCount > 0 ? row.observedLifetimeSum.div(row.sampleCount) : null,
          avgDecay500msBps: row.decay500msCount > 0 ? row.decay500msSum.div(row.decay500msCount) : null,
          avgDecay1000msBps: row.decay1000msCount > 0 ? row.decay1000msSum.div(row.decay1000msCount) : null,
          falsePositiveRate:
            row.sampleCount > 0 ? new Prisma.Decimal(row.falsePositiveCount).div(row.sampleCount) : null,
          conversionScore:
            row.sampleCount > 0
              ? new Prisma.Decimal(row.durableSampleCount)
                  .div(row.sampleCount)
                  .mul(0.5)
                  .add(new Prisma.Decimal(row.profitableAfter500msCount).div(row.sampleCount).mul(0.3))
                  .add(new Prisma.Decimal(row.profitableAfter1000msCount).div(row.sampleCount).mul(0.2))
              : null,
        })),
      });
    });

    return buckets.size;
  }

  public async listSignalAnalytics(limit = 25): Promise<SignalAnalyticsBucketRecord[]> {
    const buckets = await this.client.signalAnalyticsBucket.findMany({
      take: limit,
      orderBy: [
        {
          conversionScore: 'desc',
        },
        {
          sampleCount: 'desc',
        },
      ],
    });

    return buckets.map(mapSignalAnalyticsBucket);
  }

  private shouldCreateObservation(input: {
    previousOpportunity: HistoricalSignalRecord | null;
    result: ArbitrageComputationResult;
    score: OpportunityScoreResult;
    status: PersistenceStatus;
    observedAt: Date;
  }): boolean {
    if (!input.previousOpportunity) {
      return true;
    }

    if (input.previousOpportunity.status !== input.status) {
      return true;
    }

    const latestObservation = input.previousOpportunity.observations?.[0];

    if (!latestObservation) {
      return true;
    }

    const elapsedMs = input.observedAt.getTime() - new Date(latestObservation.observedAt).getTime();
    const edgeDeltaBps = Math.abs(
      (toNumberOrZero(input.result.netEdge) - toNumberOrZero(latestObservation.netEdge)) * 10_000,
    );
    const scoreDelta = Math.abs(input.score.score - (latestObservation.score ?? input.previousOpportunity.score));
    const gradeChanged = latestObservation.grade !== input.score.grade;
    const staleChanged = latestObservation.stale !== input.result.stale;

    if (gradeChanged || staleChanged) {
      return true;
    }

    if (elapsedMs < this.config.history.observationMinIntervalMs) {
      return false;
    }

    return (
      edgeDeltaBps >= this.config.history.observationMinEdgeDeltaBps ||
      scoreDelta >= this.config.history.observationMinScoreDelta
    );
  }

  public async upsertOpportunity(input: {
    signalKey: string;
    market: NormalizedMarket;
    result: ArbitrageComputationResult;
    score: OpportunityScoreResult;
    detectedAt: Date;
    observedAt: Date;
    status: PersistenceStatus;
    consecutiveObservations: number;
    previousOpportunity?: HistoricalSignalRecord | null;
    persistSignal: boolean;
  }): Promise<OpportunityRecord | null> {
    const previousOpportunity = input.previousOpportunity ?? null;

    if (!previousOpportunity && !input.persistSignal) {
      return null;
    }

    const totalLifetimeMs = Math.max(0, input.observedAt.getTime() - input.detectedAt.getTime());
    const closeReason = input.status === 'closed' ? resolveCloseReason(input.market, input.result) : null;
    const shouldWriteObservation = this.shouldCreateObservation({
      previousOpportunity,
      result: input.result,
      score: input.score,
      status: input.status,
      observedAt: input.observedAt,
    });
    const previousObservationCount =
      previousOpportunity?.observationCount ?? previousOpportunity?.observations?.length ?? 0;
    const currentNetEdge = input.result.netEdge ?? null;
    const maxNetEdge = maxDecimalString(previousOpportunity?.maxNetEdge ?? previousOpportunity?.netEdge, currentNetEdge);
    const minNetEdge = minDecimalString(previousOpportunity?.minNetEdge ?? previousOpportunity?.netEdge, currentNetEdge);
    const maxScore = Math.max(previousOpportunity?.maxScore ?? previousOpportunity?.score ?? input.score.score, input.score.score);
    const minScore = Math.min(previousOpportunity?.minScore ?? previousOpportunity?.score ?? input.score.score, input.score.score);
    const observationCount = previousObservationCount + (shouldWriteObservation ? 1 : 0);
    const opportunityData = buildOpportunityMutationData({
      signalKey: input.signalKey,
      market: input.market,
      result: input.result,
      score: input.score,
      totalLifetimeMs,
      status: input.status,
      consecutiveObservations: input.consecutiveObservations,
      observationCount,
      lastSeenAt: input.observedAt,
      closeReason,
      maxNetEdge,
      minNetEdge,
      maxScore,
      minScore,
      edgeAt500ms: milestoneValue(previousOpportunity?.edgeAt500ms, totalLifetimeMs, 500, currentNetEdge),
      edgeAt1000ms: milestoneValue(previousOpportunity?.edgeAt1000ms, totalLifetimeMs, 1_000, currentNetEdge),
      edgeAt3000ms: milestoneValue(previousOpportunity?.edgeAt3000ms, totalLifetimeMs, 3_000, currentNetEdge),
      edgeAt5000ms: milestoneValue(previousOpportunity?.edgeAt5000ms, totalLifetimeMs, 5_000, currentNetEdge),
      edgeAt10000ms: milestoneValue(previousOpportunity?.edgeAt10000ms, totalLifetimeMs, 10_000, currentNetEdge),
    });

    const opportunityId = await this.client.$transaction(async (transaction) => {
      let recordId = previousOpportunity?.id;

      if (recordId) {
        await transaction.opportunity.update({
          where: { id: recordId },
          data: opportunityData,
        });
      } else {
        const created = await transaction.opportunity.create({
          data: {
            dedupeKey: `${input.signalKey}:${input.detectedAt.toISOString()}`,
            ...opportunityData,
            detectedAt: input.detectedAt,
            ...buildInitialSnapshotCreateData(input.result, input.score),
          },
          select: {
            id: true,
          },
        });
        recordId = created.id;
      }

      await transaction.opportunityScoreBreakdown.upsert({
        where: { opportunityId: recordId },
        update: input.score.breakdown,
        create: {
          opportunityId: recordId,
          ...input.score.breakdown,
        },
      });

      if (shouldWriteObservation) {
        await transaction.opportunityObservation.create({
          data: {
            ...buildObservationCreateData(recordId, input.result, input.score),
            observedAt: input.observedAt,
          },
        });
      }

      return recordId;
    });

    const opportunity = await this.client.opportunity.findUniqueOrThrow({
      where: { id: opportunityId },
      include: {
        market: true,
        scoreBreakdown: true,
        observations: {
          orderBy: { observedAt: 'desc' },
          take: RECENT_OPERATIONAL_OBSERVATION_LIMIT,
        },
      },
    });

    return mapOpportunity(opportunity);
  }

  public async hasRecentSuccessfulAlert(opportunityId: string, cooldownSeconds: number): Promise<boolean> {
    const since = new Date(Date.now() - cooldownSeconds * 1000);
    const recentAlert = await this.client.alertEvent.findFirst({
      where: {
        opportunityId,
        success: true,
        sentAt: { gte: since },
      },
    });

    return Boolean(recentAlert);
  }

  public async recordAlertEvent(input: {
    opportunityId: string;
    recipient?: string | null;
    success: boolean;
    externalMessageId?: string | null;
    errorMessage?: string | null;
  }): Promise<void> {
    await this.client.alertEvent.create({
      data: {
        opportunityId: input.opportunityId,
        channel: 'email',
        recipient: input.recipient ?? null,
        success: input.success,
        externalMessageId: input.externalMessageId ?? null,
        errorMessage: input.errorMessage ?? null,
      },
    });
  }

  public async listOpportunities(query: OpportunityQuery): Promise<OpportunityListResponse> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? query.pageSize ?? 25, 100);
    const where = buildLiveWhere(query);

    const items = await this.client.opportunity.findMany({
      where,
      include: {
        market: true,
        scoreBreakdown: true,
        observations: {
          orderBy: { observedAt: 'desc' },
          take: 25,
        },
      },
      orderBy: buildOpportunityOrderBy(query.sort),
      skip: (page - 1) * limit,
      take: limit,
    });
    const total = await this.client.opportunity.count({ where });
    const aggregate = await this.client.opportunity.aggregate({
      where,
      _avg: {
        netEdge: true,
      },
      _max: {
        score: true,
      },
    });
    const gradeACount = await this.client.opportunity.count({
      where: {
        AND: [where, { grade: 'A' }],
      },
    });

    return {
      data: items.map(mapOpportunity),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        metrics: {
          detected: total,
          topScore: aggregate._max.score ?? 0,
          gradeA: gradeACount,
          avgNetEdge: toStringOrNull(aggregate._avg.netEdge),
        },
      },
    };
  }

  private async computeHistoryMetrics(where: Prisma.OpportunityWhereInput) {
    const [totalSignals, aggregate, profitableOver1sCount, profitableOver3sCount, themeRows] = await Promise.all([
      this.client.opportunity.count({ where }),
      this.client.opportunity.aggregate({
        where,
        _avg: {
          totalLifetimeMs: true,
          maxNetEdge: true,
        },
      }),
      this.client.opportunity.count({
        where: {
          AND: [where, { edgeAt1000msObserved: { gt: new Prisma.Decimal(0) } }],
        },
      }),
      this.client.opportunity.count({
        where: {
          AND: [where, { edgeAt3000msObserved: { gt: new Prisma.Decimal(0) } }],
        },
      }),
      this.client.opportunity.findMany({
        where,
        select: {
          riskAdjustedProfitabilityRank: true,
          market: {
            select: {
              theme: true,
            },
          },
        },
      }),
    ]);

    const byTheme = new Map<string, { total: Prisma.Decimal; count: number }>();

    for (const row of themeRows) {
      const theme = row.market.theme ?? 'Unknown';
      const current = byTheme.get(theme) ?? { total: new Prisma.Decimal(0), count: 0 };
      current.total = current.total.add(row.riskAdjustedProfitabilityRank ?? 0);
      current.count += 1;
      byTheme.set(theme, current);
    }

    let bestTheme: string | null = null;
    let bestThemeAvgProfitabilityRank: string | null = null;

    for (const [theme, value] of byTheme.entries()) {
      if (value.count === 0) {
        continue;
      }

      const average = value.total.div(value.count);

      if (!bestThemeAvgProfitabilityRank || average.gt(new Prisma.Decimal(bestThemeAvgProfitabilityRank))) {
        bestTheme = theme;
        bestThemeAvgProfitabilityRank = average.toString();
      }
    }

    return {
      totalSignals,
      avgLifetimeMs: Math.round(Number(aggregate._avg.totalLifetimeMs ?? 0)),
      profitableOver1sRate: totalSignals > 0 ? (profitableOver1sCount / totalSignals).toFixed(4) : '0.0000',
      profitableOver3sRate: totalSignals > 0 ? (profitableOver3sCount / totalSignals).toFixed(4) : '0.0000',
      avgMaxEdge: toStringOrNull(aggregate._avg.maxNetEdge),
      bestTheme,
      bestThemeAvgProfitabilityRank,
    };
  }

  public async listHistory(query: HistoricalSignalQuery): Promise<HistoricalSignalListResponse> {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? this.config.ui.defaultPageSize, this.config.ui.maxPageSize);
    const where = buildHistoryWhere(query);
    const [items, total, metrics] = await Promise.all([
      this.client.opportunity.findMany({
        where,
        include: {
          market: true,
          scoreBreakdown: true,
          observations: {
            orderBy: { observedAt: 'desc' },
            take: 10,
          },
        },
        orderBy: buildHistoricalOrderBy(query.sort),
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.client.opportunity.count({ where }),
      this.computeHistoryMetrics(where),
    ]);

    return {
      data: items.map(mapOpportunity),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        metrics,
      },
    };
  }

  public async getOpportunityById(id: string): Promise<OpportunityRecord | null> {
    const opportunity = await this.client.opportunity.findUnique({
      where: { id },
      include: {
        market: true,
        scoreBreakdown: true,
        observations: {
          orderBy: { observedAt: 'desc' },
          take: 50,
        },
      },
    });

    return opportunity ? mapOpportunity(opportunity) : null;
  }

  public async getHistoryById(id: string): Promise<HistoricalSignalRecord | null> {
    return this.getOpportunityById(id);
  }

  public async listHistoryObservations(
    opportunityId: string,
    input: { page?: number; limit?: number } = {},
  ): Promise<OpportunityObservationListResponse> {
    const page = input.page ?? 1;
    const limit = Math.min(input.limit ?? 100, this.config.ui.maxPageSize);
    const [items, total] = await Promise.all([
      this.client.opportunityObservation.findMany({
        where: { opportunityId },
        orderBy: { observedAt: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.client.opportunityObservation.count({
        where: { opportunityId },
      }),
    ]);

    return {
      data: items.map(mapObservation),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  public async getHistoryMetrics(query: HistoricalSignalQuery = {}) {
    return this.computeHistoryMetrics(buildHistoryWhere(query));
  }

  public async listThemes(): Promise<ThemeDistributionItem[]> {
    const groups = await this.client.market.groupBy({
      by: ['theme'],
      _count: { theme: true },
      where: {
        theme: { not: null },
      },
    });

    return groups.map((group) => ({
      theme: group.theme ?? 'Unknown',
      count: group._count.theme,
    }));
  }

  public async listGradeDistribution(): Promise<GradeDistributionItem[]> {
    const groups = await this.client.opportunity.groupBy({
      by: ['grade'],
      _count: { grade: true },
    });

    return groups.map((group) => ({
      grade: group.grade as GradeDistributionItem['grade'],
      count: group._count.grade,
    }));
  }

  public async listAlerts(limit = 100): Promise<AlertEventRecord[]> {
    const items = await this.client.alertEvent.findMany({
      take: limit,
      orderBy: { sentAt: 'desc' },
      include: {
        opportunity: {
          include: {
            market: true,
          },
        },
      },
    });

    return items.map((item) => ({
      id: item.id,
      opportunityId: item.opportunityId,
      marketId: item.opportunity.marketId,
      question: item.opportunity.market.question,
      theme: item.opportunity.market.theme,
      grade: item.opportunity.grade as AlertEventRecord['grade'],
      score: item.opportunity.score,
      netEdge: toStringOrNull(item.opportunity.netEdge),
      channel: item.channel,
      recipient: item.recipient,
      success: item.success,
      externalMessageId: item.externalMessageId,
      errorMessage: item.errorMessage,
      sentAt: item.sentAt.toISOString(),
    }));
  }

  public async saveDiagnosticsRun(input: DiagnosticsSnapshotInput): Promise<void> {
    await this.client.$transaction(async (transaction) => {
      const run = await transaction.diagnosticsRun.create({
        data: {
          scannedAt: input.run.scannedAt,
          marketsScanned: input.run.marketsScanned,
          tradableMarkets: input.run.tradableMarkets,
          validYesNoMappings: input.run.validYesNoMappings,
          candidateCount: input.run.candidateCount,
          validOrderbooks: input.run.validOrderbooks,
          sufficientLiquidityCandidates: input.run.sufficientLiquidityCandidates,
          rawGrossEdgePositiveCandidates: input.run.rawGrossEdgePositiveCandidates,
          netEdgePositiveCandidates: input.run.netEdgePositiveCandidates,
          freshCandidates: input.run.freshCandidates,
          feeReadyCandidates: input.run.feeReadyCandidates,
          tickSizeReadyCandidates: input.run.tickSizeReadyCandidates,
          minOrderSizeReadyCandidates: input.run.minOrderSizeReadyCandidates,
          persistencePassingCandidates: input.run.persistencePassingCandidates,
          gradePassingCandidates: input.run.gradePassingCandidates,
          displayPassingCandidates: input.run.displayPassingCandidates,
          alertPassingCandidates: input.run.alertPassingCandidates,
          diagnosticsEnabled: input.run.diagnosticsEnabled,
          relaxedShadowEnabled: input.run.relaxedShadowEnabled,
          researchShadowEnabled: input.run.researchShadowEnabled,
        },
        select: {
          id: true,
        },
      });

      if (input.profiles.length > 0) {
        await transaction.diagnosticsProfileSummary.createMany({
          data: input.profiles.map((profile) => ({
            runId: run.id,
            profile: profile.profile,
            label: profile.label,
            enabled: profile.enabled,
            evaluatedCount: profile.evaluatedCount,
            passedCount: profile.passedCount,
            alertPassingCount: profile.alertPassingCount,
            surfacedRatio: profile.surfacedRatio ? new Prisma.Decimal(profile.surfacedRatio) : null,
            avgNetEdge: profile.avgNetEdge ? new Prisma.Decimal(profile.avgNetEdge) : null,
            avgPersistenceMs: profile.avgPersistenceMs ? new Prisma.Decimal(profile.avgPersistenceMs) : null,
            avgExpectedProfitUsd: profile.avgExpectedProfitUsd ? new Prisma.Decimal(profile.avgExpectedProfitUsd) : null,
            avgExecutionConfidence: profile.avgExecutionConfidence ? new Prisma.Decimal(profile.avgExecutionConfidence) : null,
            avgMarketQuality: profile.avgMarketQuality ? new Prisma.Decimal(profile.avgMarketQuality) : null,
            avgScore: profile.avgScore ? new Prisma.Decimal(profile.avgScore) : null,
            avgRiskAdjustedProfitabilityRank: profile.avgRiskAdjustedProfitabilityRank
              ? new Prisma.Decimal(profile.avgRiskAdjustedProfitabilityRank)
              : null,
          })),
        });
      }

      if (input.rejections.length > 0) {
        await transaction.diagnosticsRejectionSummary.createMany({
          data: input.rejections.map((rejection) => ({
            runId: run.id,
            profile: rejection.profile,
            reason: rejection.reason,
            count: rejection.count,
            primaryCount: rejection.primaryCount,
            percentage: rejection.percentage ? new Prisma.Decimal(rejection.percentage) : null,
          })),
        });
      }

      if (input.themes.length > 0) {
        await transaction.diagnosticsThemeSummary.createMany({
          data: input.themes.map((theme) => ({
            runId: run.id,
            profile: theme.profile,
            theme: theme.theme,
            scannedMarkets: theme.scannedMarkets,
            candidateCount: theme.candidateCount,
            passedCount: theme.passedCount,
            rejectedCount: theme.rejectedCount,
            avgNetEdge: theme.avgNetEdge ? new Prisma.Decimal(theme.avgNetEdge) : null,
            avgPersistenceMs: theme.avgPersistenceMs ? new Prisma.Decimal(theme.avgPersistenceMs) : null,
            avgExpectedProfitUsd: theme.avgExpectedProfitUsd ? new Prisma.Decimal(theme.avgExpectedProfitUsd) : null,
            avgScore: theme.avgScore ? new Prisma.Decimal(theme.avgScore) : null,
          })),
        });
      }

      if (input.distributions.length > 0) {
        await transaction.diagnosticsDistribution.createMany({
          data: input.distributions.map((distribution) => ({
            runId: run.id,
            profile: distribution.profile,
            metric: distribution.metric,
            bucketKey: distribution.bucketKey,
            bucketLabel: distribution.bucketLabel,
            count: distribution.count,
          })),
        });
      }

      if (input.samples.length > 0) {
        await transaction.diagnosticsCandidateSample.createMany({
          data: input.samples.map((sample) => ({
            runId: run.id,
            profile: sample.profile,
            marketId: sample.marketId ?? null,
            question: sample.question,
            theme: sample.theme ?? null,
            targetSizeUsd: sample.targetSizeUsd ? new Prisma.Decimal(sample.targetSizeUsd) : null,
            grossEdgeBps: sample.grossEdgeBps ?? null,
            netEdgeBps: sample.netEdgeBps ?? null,
            expectedProfitUsd: sample.expectedProfitUsd ? new Prisma.Decimal(sample.expectedProfitUsd) : null,
            persistenceMs: sample.persistenceMs ?? null,
            score: sample.score ?? null,
            grade: sample.grade ?? null,
            executionConfidence: sample.executionConfidence ? new Prisma.Decimal(sample.executionConfidence) : null,
            marketQuality: sample.marketQuality ? new Prisma.Decimal(sample.marketQuality) : null,
            riskAdjustedProfitabilityRank: sample.riskAdjustedProfitabilityRank
              ? new Prisma.Decimal(sample.riskAdjustedProfitabilityRank)
              : null,
            primaryReason: sample.primaryReason,
            reasons: sample.reasons,
            nearMissMetric: sample.nearMissMetric ?? null,
            thresholdGap: sample.thresholdGap ? new Prisma.Decimal(sample.thresholdGap) : null,
          })),
        });
      }
    });
  }

  public async getDiagnosticsFunnel(): Promise<DiagnosticsFunnelResponse> {
    const run = await this.client.diagnosticsRun.findFirst({
      orderBy: {
        scannedAt: 'desc',
      },
    });

    return {
      enabled: this.config.diagnostics.enabled,
      run: run ? mapDiagnosticsRun(run) : null,
    };
  }

  public async getDiagnosticsProfiles(runId?: string): Promise<DiagnosticsProfileResponse> {
    const run = await this.findDiagnosticsRun(runId);

    if (!run) {
      return {
        enabled: this.config.diagnostics.enabled,
        runId: null,
        scannedAt: null,
        data: [],
      };
    }

    const items = await this.client.diagnosticsProfileSummary.findMany({
      where: { runId: run.id },
      orderBy: { profile: 'asc' },
    });

    return {
      enabled: this.config.diagnostics.enabled,
      runId: run.id,
      scannedAt: run.scannedAt.toISOString(),
      data: items.map(mapDiagnosticsProfileSummary),
    };
  }

  public async getDiagnosticsDistributions(query: DiagnosticsPaginationQuery): Promise<DiagnosticsDistributionResponse> {
    const run = await this.findDiagnosticsRun(query.runId);

    if (!run) {
      return {
        enabled: this.config.diagnostics.enabled,
        runId: null,
        scannedAt: null,
        data: [],
      };
    }

    const items = await this.client.diagnosticsDistribution.findMany({
      where: {
        runId: run.id,
        ...(query.profile ? { profile: query.profile } : {}),
      },
      orderBy: [{ metric: 'asc' }, { bucketKey: 'asc' }],
    });

    return {
      enabled: this.config.diagnostics.enabled,
      runId: run.id,
      scannedAt: run.scannedAt.toISOString(),
      data: items.map(mapDiagnosticsDistribution),
    };
  }

  public async listDiagnosticsRejections(query: DiagnosticsPaginationQuery): Promise<DiagnosticsRejectionResponse> {
    const run = await this.findDiagnosticsRun(query.runId);
    const limit = Math.min(query.limit ?? this.config.ui.defaultPageSize, this.config.ui.maxPageSize);
    const page = query.page ?? 1;

    if (!run) {
      return {
        enabled: this.config.diagnostics.enabled,
        runId: null,
        scannedAt: null,
        data: [],
        samples: [],
        meta: {
          page,
          limit,
          total: 0,
          totalPages: 1,
        },
      };
    }

    const where = {
      runId: run.id,
      ...(query.profile ? { profile: query.profile } : {}),
    };
    const [items, total, samples] = await Promise.all([
      this.client.diagnosticsRejectionSummary.findMany({
        where,
        orderBy: [{ primaryCount: 'desc' }, { count: 'desc' }, { reason: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.client.diagnosticsRejectionSummary.count({ where }),
      this.client.diagnosticsCandidateSample.findMany({
        where: {
          runId: run.id,
          ...(query.profile ? { profile: query.profile } : {}),
        },
        orderBy: [{ thresholdGap: 'asc' }, { capturedAt: 'desc' }],
        take: Math.min(10, limit),
      }),
    ]);

    return {
      enabled: this.config.diagnostics.enabled,
      runId: run.id,
      scannedAt: run.scannedAt.toISOString(),
      data: items.map(mapDiagnosticsRejectionSummary),
      samples: samples.map(mapDiagnosticsCandidateSample),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  public async listDiagnosticsThemes(query: DiagnosticsPaginationQuery): Promise<DiagnosticsThemeResponse> {
    const run = await this.findDiagnosticsRun(query.runId);
    const limit = Math.min(query.limit ?? this.config.ui.defaultPageSize, this.config.ui.maxPageSize);
    const page = query.page ?? 1;

    if (!run) {
      return {
        enabled: this.config.diagnostics.enabled,
        runId: null,
        scannedAt: null,
        data: [],
        meta: {
          page,
          limit,
          total: 0,
          totalPages: 1,
        },
      };
    }

    const where = {
      runId: run.id,
      ...(query.profile ? { profile: query.profile } : {}),
    };
    const [items, total] = await Promise.all([
      this.client.diagnosticsThemeSummary.findMany({
        where,
        orderBy: [{ passedCount: 'desc' }, { candidateCount: 'desc' }, { theme: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.client.diagnosticsThemeSummary.count({ where }),
    ]);

    return {
      enabled: this.config.diagnostics.enabled,
      runId: run.id,
      scannedAt: run.scannedAt.toISOString(),
      data: items.map(mapDiagnosticsThemeSummary),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  public async listDiagnosticsHistory(query: DiagnosticsHistoryQuery): Promise<DiagnosticsHistoryResponse> {
    const limit = Math.min(query.limit ?? this.config.ui.defaultPageSize, this.config.ui.maxPageSize);
    const page = query.page ?? 1;
    const where: Prisma.DiagnosticsRunWhereInput = {};

    if (query.startDate || query.endDate) {
      where.scannedAt = {};
      if (query.startDate) {
        where.scannedAt.gte = new Date(query.startDate);
      }
      if (query.endDate) {
        where.scannedAt.lte = new Date(query.endDate);
      }
    }

    const [items, total] = await Promise.all([
      this.client.diagnosticsRun.findMany({
        where,
        orderBy: { scannedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.client.diagnosticsRun.count({ where }),
    ]);

    return {
      enabled: this.config.diagnostics.enabled,
      data: items.map(mapDiagnosticsRun),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  public async recordHealthCheck(service: string, status: 'ok' | 'warn' | 'error', details: Record<string, unknown>) {
    await this.client.systemHealthCheck.create({
      data: {
        service,
        status,
        details: JSON.parse(JSON.stringify(details)) as Prisma.InputJsonObject,
      },
    });
  }

  public async listLatestHealthChecks(): Promise<HealthSnapshot[]> {
    const checks = await this.client.systemHealthCheck.findMany({
      orderBy: { checkedAt: 'desc' },
      take: 100,
    });

    const byService = new Map<string, HealthSnapshot>();

    for (const check of checks) {
      if (!byService.has(check.service)) {
        byService.set(check.service, {
          service: check.service,
          status: check.status as HealthSnapshot['status'],
          checkedAt: check.checkedAt.toISOString(),
          details: (check.details as Record<string, unknown> | null) ?? {},
        });
      }
    }

    return [...byService.values()];
  }

  private async findDiagnosticsRun(runId?: string): Promise<PrismaDiagnosticsRun | null> {
    if (runId) {
      return this.client.diagnosticsRun.findUnique({
        where: { id: runId },
      });
    }

    return this.client.diagnosticsRun.findFirst({
      orderBy: {
        scannedAt: 'desc',
      },
    });
  }

  public async pingDatabase(): Promise<number> {
    const startedAt = Date.now();
    await this.client.$queryRaw`SELECT 1`;
    return Date.now() - startedAt;
  }

  public async disconnect(): Promise<void> {
    this.logger.info('Disconnecting Prisma client');
    await this.client.$disconnect();
  }
}
