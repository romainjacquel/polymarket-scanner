import type { AppConfig } from '@polymarket-scanner/config';
import type {
  ArbitrageComputationResult,
  DiagnosticsDistributionMetric,
  DiagnosticsProfileName,
  DiagnosticsRejectionReason,
  DiagnosticsThemeSummaryRecord,
  NormalizedMarket,
  OpportunityGrade,
  OpportunityScoreResult,
} from '@polymarket-scanner/types';

type DiagnosticsProfileThreshold = AppConfig['diagnostics']['profiles'][DiagnosticsProfileName];

type ProfileEvaluation = {
  profile: DiagnosticsProfileName;
  label: string;
  enabled: boolean;
  passed: boolean;
  reasons: DiagnosticsRejectionReason[];
  primaryReason: DiagnosticsRejectionReason | null;
  nearMissMetric: string | null;
  thresholdGap: number | null;
};

type CandidateEvaluationInput = {
  market: NormalizedMarket;
  targetSizeUsd: string;
  result: ArbitrageComputationResult;
  score: OpportunityScoreResult;
  displayEligible: boolean;
  alertEligible: boolean;
  profileEvaluations: ProfileEvaluation[];
};

type ProfileAccumulator = {
  profile: DiagnosticsProfileName;
  label: string;
  enabled: boolean;
  evaluatedCount: number;
  passedCount: number;
  alertPassingCount: number;
  sumNetEdge: number;
  sumPersistenceMs: number;
  sumExpectedProfitUsd: number;
  sumExecutionConfidence: number;
  sumMarketQuality: number;
  sumScore: number;
  sumRiskAdjustedProfitabilityRank: number;
};

type ThemeAccumulator = {
  theme: string;
  scannedMarkets: number;
  candidateCount: number;
  passedCount: number;
  rejectedCount: number;
  sumNetEdge: number;
  sumPersistenceMs: number;
  sumExpectedProfitUsd: number;
  sumScore: number;
};

type RejectionAccumulator = {
  count: number;
  primaryCount: number;
};

type DistributionAccumulator = {
  profile: DiagnosticsProfileName | 'all';
  metric: DiagnosticsDistributionMetric;
  bucketKey: string;
  bucketLabel: string;
  count: number;
};

type SampleRecord = {
  profile: DiagnosticsProfileName | 'all';
  marketId: string | null;
  question: string;
  theme: string | null;
  targetSizeUsd: string | null;
  grossEdgeBps: number | null;
  netEdgeBps: number | null;
  expectedProfitUsd: string | null;
  persistenceMs: number | null;
  score: number | null;
  grade: OpportunityGrade | null;
  executionConfidence: string | null;
  marketQuality: string | null;
  riskAdjustedProfitabilityRank: string | null;
  primaryReason: DiagnosticsRejectionReason;
  reasons: DiagnosticsRejectionReason[];
  nearMissMetric: string | null;
  thresholdGap: string | null;
};

type DistributionBucket = {
  key: string;
  label: string;
};

const rejectionPriority: DiagnosticsRejectionReason[] = [
  'internal_calculation_error',
  'missing_orderbook',
  'invalid_yes_no_mapping',
  'insufficient_liquidity',
  'missing_fee_rate',
  'missing_tick_size',
  'min_order_size_not_met',
  'market_inactive',
  'stale_data',
  'gross_edge_negative',
  'net_edge_below_zero',
  'net_edge_below_display_threshold',
  'persistence_too_low',
  'grade_too_low',
  'execution_confidence_too_low',
  'market_quality_too_low',
  'profitability_rank_too_low',
];

const gradeRank = new Map<OpportunityGrade, number>([
  ['A', 0],
  ['B', 1],
  ['C', 2],
  ['D', 3],
  ['E', 4],
  ['F', 5],
  ['Z', 6],
]);

function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') {
    return 0;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toMaybeNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function reasonIncludes(result: ArbitrageComputationResult, snippet: string): boolean {
  return result.rejectedReasons.some((reason) => reason.toLowerCase().includes(snippet));
}

function gradePasses(actual: OpportunityGrade, minimum: OpportunityGrade): boolean {
  return (gradeRank.get(actual) ?? Number.MAX_SAFE_INTEGER) <= (gradeRank.get(minimum) ?? Number.MAX_SAFE_INTEGER);
}

function primaryReason(reasons: DiagnosticsRejectionReason[]): DiagnosticsRejectionReason | null {
  for (const candidate of rejectionPriority) {
    if (reasons.includes(candidate)) {
      return candidate;
    }
  }

  return reasons[0] ?? null;
}

function normalizeReasonList(reasons: DiagnosticsRejectionReason[]): DiagnosticsRejectionReason[] {
  return [...new Set(reasons)];
}

function baseRejectionReasons(market: NormalizedMarket, result: ArbitrageComputationResult): DiagnosticsRejectionReason[] {
  const reasons: DiagnosticsRejectionReason[] = [];

  if (!result.bestAskYes || !result.bestAskNo || reasonIncludes(result, 'missing orderbook') || reasonIncludes(result, 'missing executable asks')) {
    reasons.push('missing_orderbook');
  }

  if (reasonIncludes(result, 'no executable size') || reasonIncludes(result, 'insufficient book depth')) {
    reasons.push('insufficient_liquidity');
  }

  if (result.grossCost !== null && result.grossCost !== undefined && toNumber(result.grossCost) >= 1) {
    reasons.push('gross_edge_negative');
  }

  if (result.netEdge === null || result.netEdge === undefined || toNumber(result.netEdge) <= 0) {
    reasons.push('net_edge_below_zero');
  }

  if (result.stale || reasonIncludes(result, 'stale')) {
    reasons.push('stale_data');
  }

  if (reasonIncludes(result, 'fee rate')) {
    reasons.push('missing_fee_rate');
  }

  if (reasonIncludes(result, 'tick size')) {
    reasons.push('missing_tick_size');
  }

  if (reasonIncludes(result, 'minimum order size')) {
    reasons.push('min_order_size_not_met');
  }

  if (!market.active || market.closed || reasonIncludes(result, 'not tradable')) {
    reasons.push('market_inactive');
  }

  return normalizeReasonList(reasons);
}

function evaluateAlertEligibility(
  result: ArbitrageComputationResult,
  score: OpportunityScoreResult,
  config: AppConfig,
): { eligible: boolean; reasons: DiagnosticsRejectionReason[] } {
  const reasons: DiagnosticsRejectionReason[] = [];

  if (!gradePasses(score.grade, config.alerting.minGradeForEmail)) {
    reasons.push('grade_too_low');
  }

  if (toNumber(result.netEdge) * 10_000 < config.alerting.minNetEdgeBps) {
    reasons.push('net_edge_below_display_threshold');
  }

  if (toNumber(result.expectedNetProfitUsd) < config.alerting.minExpectedProfitUsd) {
    reasons.push('profitability_rank_too_low');
  }

  if (toNumber(score.executionConfidence) < config.alerting.minExecutionConfidence) {
    reasons.push('execution_confidence_too_low');
  }

  if (
    result.persistenceMs < config.scan.minPersistenceMs ||
    toNumber(score.persistenceConfidence) < config.alerting.minPersistenceConfidence
  ) {
    reasons.push('persistence_too_low');
  }

  if (toNumber(score.marketQuality) < config.alerting.minMarketQuality) {
    reasons.push('market_quality_too_low');
  }

  return {
    eligible: reasons.length === 0,
    reasons: normalizeReasonList(reasons),
  };
}

function evaluateProfile(
  market: NormalizedMarket,
  result: ArbitrageComputationResult,
  score: OpportunityScoreResult,
  profile: DiagnosticsProfileThreshold,
): ProfileEvaluation {
  const reasons = baseRejectionReasons(market, result);
  const nearMisses: Array<{ metric: string; gap: number }> = [];
  const netEdgeBps = toNumber(result.netEdge) * 10_000;
  const expectedProfitUsd = toNumber(result.expectedNetProfitUsd);
  const executionConfidence = toNumber(score.executionConfidence);
  const persistenceConfidence = toNumber(score.persistenceConfidence);
  const marketQuality = toNumber(score.marketQuality);
  const rank = toNumber(score.riskAdjustedProfitabilityRank);

  if (netEdgeBps < profile.minDisplayNetEdgeBps) {
    reasons.push(netEdgeBps <= 0 ? 'net_edge_below_zero' : 'net_edge_below_display_threshold');
    nearMisses.push({ metric: 'net_edge_bps', gap: profile.minDisplayNetEdgeBps - netEdgeBps });
  }

  if (result.persistenceMs < profile.minPersistenceMs || persistenceConfidence < profile.minPersistenceConfidence) {
    reasons.push('persistence_too_low');
    nearMisses.push({
      metric: result.persistenceMs < profile.minPersistenceMs ? 'persistence_ms' : 'persistence_confidence',
      gap:
        result.persistenceMs < profile.minPersistenceMs
          ? profile.minPersistenceMs - result.persistenceMs
          : profile.minPersistenceConfidence - persistenceConfidence,
    });
  }

  if (expectedProfitUsd < profile.minExpectedProfitUsd) {
    reasons.push('profitability_rank_too_low');
    nearMisses.push({ metric: 'expected_profit_usd', gap: profile.minExpectedProfitUsd - expectedProfitUsd });
  }

  if (!gradePasses(score.grade, profile.minGrade)) {
    reasons.push('grade_too_low');
  }

  if (executionConfidence < profile.minExecutionConfidence) {
    reasons.push('execution_confidence_too_low');
    nearMisses.push({ metric: 'execution_confidence', gap: profile.minExecutionConfidence - executionConfidence });
  }

  if (marketQuality < profile.minMarketQuality) {
    reasons.push('market_quality_too_low');
    nearMisses.push({ metric: 'market_quality', gap: profile.minMarketQuality - marketQuality });
  }

  if (rank < profile.minRiskAdjustedProfitabilityRank) {
    reasons.push('profitability_rank_too_low');
    nearMisses.push({
      metric: 'risk_adjusted_profitability_rank',
      gap: profile.minRiskAdjustedProfitabilityRank - rank,
    });
  }

  const normalizedReasons = normalizeReasonList(reasons);
  const primary = primaryReason(normalizedReasons);
  const nearest = nearMisses
    .filter((item) => item.gap >= 0)
    .sort((left, right) => left.gap - right.gap)[0];

  return {
    profile: profile.profile,
    label: profile.label,
    enabled: profile.enabled,
    passed: normalizedReasons.length === 0,
    reasons: normalizedReasons,
    primaryReason: primary,
    nearMissMetric: nearest?.metric ?? null,
    thresholdGap: nearest ? Number(nearest.gap.toFixed(6)) : null,
  };
}

function bucketFromNumeric(
  value: number | null,
  ranges: Array<{ upper: number; key: string; label: string }>,
  fallback: DistributionBucket,
): DistributionBucket {
  if (value === null || !Number.isFinite(value)) {
    return fallback;
  }

  for (const range of ranges) {
    if (value <= range.upper) {
      return { key: range.key, label: range.label };
    }
  }

  return fallback;
}

function bucketForMetric(metric: DiagnosticsDistributionMetric, value: number | null, grade?: OpportunityGrade | null): DistributionBucket | null {
  switch (metric) {
    case 'raw_gross_edge_bps':
      return bucketFromNumeric(
        value,
        [
          { upper: 0, key: '<=0', label: '<= 0 bps' },
          { upper: 5, key: '0_5', label: '0-5 bps' },
          { upper: 10, key: '5_10', label: '5-10 bps' },
          { upper: 20, key: '10_20', label: '10-20 bps' },
          { upper: 50, key: '20_50', label: '20-50 bps' },
          { upper: 100, key: '50_100', label: '50-100 bps' },
        ],
        { key: '100_plus', label: '100+ bps' },
      );
    case 'net_edge_bps':
      return bucketFromNumeric(
        value,
        [
          { upper: 0, key: '<=0', label: '<= 0 bps' },
          { upper: 5, key: '0_5', label: '0-5 bps' },
          { upper: 10, key: '5_10', label: '5-10 bps' },
          { upper: 20, key: '10_20', label: '10-20 bps' },
          { upper: 50, key: '20_50', label: '20-50 bps' },
          { upper: 100, key: '50_100', label: '50-100 bps' },
        ],
        { key: '100_plus', label: '100+ bps' },
      );
    case 'expected_profit_usd':
      return bucketFromNumeric(
        value,
        [
          { upper: 0, key: '<=0', label: '<= $0' },
          { upper: 0.5, key: '0_0_5', label: '$0-$0.5' },
          { upper: 1, key: '0_5_1', label: '$0.5-$1' },
          { upper: 2, key: '1_2', label: '$1-$2' },
          { upper: 5, key: '2_5', label: '$2-$5' },
        ],
        { key: '5_plus', label: '$5+' },
      );
    case 'persistence_ms':
      return bucketFromNumeric(
        value,
        [
          { upper: 1000, key: '0_1s', label: '0-1s' },
          { upper: 3000, key: '1_3s', label: '1-3s' },
          { upper: 5000, key: '3_5s', label: '3-5s' },
          { upper: 10000, key: '5_10s', label: '5-10s' },
        ],
        { key: '10s_plus', label: '10s+' },
      );
    case 'liquidity_fill_ratio':
    case 'execution_confidence':
    case 'market_quality':
      return bucketFromNumeric(
        value,
        [
          { upper: 0.25, key: '0_25', label: '0.00-0.25' },
          { upper: 0.5, key: '25_50', label: '0.25-0.50' },
          { upper: 0.75, key: '50_75', label: '0.50-0.75' },
          { upper: 1, key: '75_100', label: '0.75-1.00' },
        ],
        { key: 'unknown', label: 'Unknown' },
      );
    case 'score':
      return bucketFromNumeric(
        value,
        [
          { upper: 9, key: '0_9', label: '0-9' },
          { upper: 24, key: '10_24', label: '10-24' },
          { upper: 39, key: '25_39', label: '25-39' },
          { upper: 54, key: '40_54', label: '40-54' },
          { upper: 69, key: '55_69', label: '55-69' },
          { upper: 84, key: '70_84', label: '70-84' },
        ],
        { key: '85_100', label: '85-100' },
      );
    case 'grade':
      return grade ? { key: grade, label: grade } : { key: 'unknown', label: 'Unknown' };
    default:
      return null;
  }
}

function averageOrNull(total: number, count: number): string | null {
  if (count <= 0) {
    return null;
  }

  return (total / count).toFixed(6);
}

function themeKey(theme: string | null | undefined): string {
  return theme?.trim() || 'Unknown';
}

export function getEnabledDiagnosticsProfiles(config: AppConfig): DiagnosticsProfileThreshold[] {
  const profiles: DiagnosticsProfileThreshold[] = [config.diagnostics.profiles.production];

  if (config.diagnostics.relaxedShadowEnabled) {
    profiles.push(config.diagnostics.profiles.relaxed);
  }

  if (config.diagnostics.researchShadowEnabled) {
    profiles.push(config.diagnostics.profiles.research);
  }

  return profiles;
}

export function evaluateCandidateDiagnostics(
  market: NormalizedMarket,
  result: ArbitrageComputationResult,
  score: OpportunityScoreResult,
  config: AppConfig,
): {
  displayEligible: boolean;
  alertEligible: boolean;
  displayReasons: DiagnosticsRejectionReason[];
  alertReasons: DiagnosticsRejectionReason[];
  profileEvaluations: ProfileEvaluation[];
} {
  const baseReasons = baseRejectionReasons(market, result);
  const displayReasons = [...baseReasons];

  if (!gradePasses(score.grade, 'B')) {
    displayReasons.push('grade_too_low');
  }

  if (toNumber(result.netEdge) * 10_000 < config.scan.minDisplayNetEdgeBps) {
    displayReasons.push(
      toNumber(result.netEdge) <= 0 ? 'net_edge_below_zero' : 'net_edge_below_display_threshold',
    );
  }

  const normalizedDisplayReasons = normalizeReasonList(displayReasons);
  const alertEvaluation = evaluateAlertEligibility(result, score, config);

  return {
    displayEligible: normalizedDisplayReasons.length === 0,
    alertEligible: alertEvaluation.eligible,
    displayReasons: normalizedDisplayReasons,
    alertReasons: alertEvaluation.reasons,
    profileEvaluations: getEnabledDiagnosticsProfiles(config).map((profile) =>
      evaluateProfile(market, result, score, profile),
    ),
  };
}

export class ScanDiagnosticsCollector {
  private readonly profileAccumulators = new Map<DiagnosticsProfileName, ProfileAccumulator>();

  private readonly rejectionAccumulators = new Map<string, RejectionAccumulator>();

  private readonly themeAccumulators = new Map<string, ThemeAccumulator>();

  private readonly distributionAccumulators = new Map<string, DistributionAccumulator>();

  private readonly samples: Array<SampleRecord & { thresholdGapValue: number }> = [];

  private readonly enabledProfiles: DiagnosticsProfileThreshold[];

  private marketsScanned = 0;

  private tradableMarkets = 0;

  private validYesNoMappings = 0;

  private candidateCount = 0;

  private validOrderbooks = 0;

  private sufficientLiquidityCandidates = 0;

  private rawGrossEdgePositiveCandidates = 0;

  private netEdgePositiveCandidates = 0;

  private freshCandidates = 0;

  private feeReadyCandidates = 0;

  private tickSizeReadyCandidates = 0;

  private minOrderSizeReadyCandidates = 0;

  private persistencePassingCandidates = 0;

  private gradePassingCandidates = 0;

  private displayPassingCandidates = 0;

  private alertPassingCandidates = 0;

  public constructor(
    private readonly config: AppConfig,
    private readonly scannedAt = new Date(),
  ) {
    this.enabledProfiles = getEnabledDiagnosticsProfiles(config);

    for (const profile of this.enabledProfiles) {
      this.profileAccumulators.set(profile.profile, {
        profile: profile.profile,
        label: profile.label,
        enabled: profile.enabled,
        evaluatedCount: 0,
        passedCount: 0,
        alertPassingCount: 0,
        sumNetEdge: 0,
        sumPersistenceMs: 0,
        sumExpectedProfitUsd: 0,
        sumExecutionConfidence: 0,
        sumMarketQuality: 0,
        sumScore: 0,
        sumRiskAdjustedProfitabilityRank: 0,
      });
    }
  }

  public recordRawMarkets(
    rawMarkets: Array<{ active?: boolean | null; closed?: boolean | null; enableOrderBook?: boolean | null }>,
    validYesNoMappings: number,
  ): void {
    this.marketsScanned = rawMarkets.length;
    this.tradableMarkets = rawMarkets.filter((market) => {
      const active = typeof market.active === 'boolean' ? market.active : true;
      const closed = typeof market.closed === 'boolean' ? market.closed : false;
      const enableOrderBook =
        typeof market.enableOrderBook === 'boolean' ? market.enableOrderBook : true;

      return active && !closed && enableOrderBook;
    }).length;
    this.validYesNoMappings = validYesNoMappings;

    const invalidCount = Math.max(0, rawMarkets.length - validYesNoMappings);
    if (invalidCount > 0) {
      this.incrementRejection('all', 'invalid_yes_no_mapping', invalidCount, invalidCount);
    }
  }

  public recordThemeMarkets(markets: NormalizedMarket[]): void {
    const counted = new Set<string>();

    for (const market of markets) {
      const key = `${themeKey(market.theme)}:${market.id}`;
      if (counted.has(key)) {
        continue;
      }

      counted.add(key);
      this.incrementTheme('all', themeKey(market.theme), { scannedMarkets: 1 });

      for (const profile of this.enabledProfiles) {
        this.incrementTheme(profile.profile, themeKey(market.theme), { scannedMarkets: 1 });
      }
    }
  }

  public recordCandidate(input: CandidateEvaluationInput): void {
    const { market, result, score, displayEligible, alertEligible, profileEvaluations } = input;
    const allTheme = themeKey(market.theme);
    const grossEdgeBps = result.grossCost ? Math.round((1 - toNumber(result.grossCost)) * 10_000) : null;
    const netEdgeBps = result.netEdge ? Math.round(toNumber(result.netEdge) * 10_000) : null;
    const expectedProfit = toNumber(result.expectedNetProfitUsd);
    const executionConfidence = toNumber(score.executionConfidence);
    const marketQuality = toNumber(score.marketQuality);
    const rank = toNumber(score.riskAdjustedProfitabilityRank);
    const allReasons = baseRejectionReasons(market, result);

    this.candidateCount += 1;

    if (!allReasons.includes('missing_orderbook')) {
      this.validOrderbooks += 1;
    }

    if (!allReasons.includes('insufficient_liquidity') && !allReasons.includes('missing_orderbook')) {
      this.sufficientLiquidityCandidates += 1;
    }

    if (grossEdgeBps !== null && grossEdgeBps > 0) {
      this.rawGrossEdgePositiveCandidates += 1;
    }

    if (netEdgeBps !== null && netEdgeBps > 0) {
      this.netEdgePositiveCandidates += 1;
    }

    if (!allReasons.includes('stale_data')) {
      this.freshCandidates += 1;
    }

    if (!allReasons.includes('missing_fee_rate')) {
      this.feeReadyCandidates += 1;
    }

    if (!allReasons.includes('missing_tick_size')) {
      this.tickSizeReadyCandidates += 1;
    }

    if (!allReasons.includes('min_order_size_not_met')) {
      this.minOrderSizeReadyCandidates += 1;
    }

    if (result.persistenceMs >= this.config.scan.minPersistenceMs) {
      this.persistencePassingCandidates += 1;
    }

    if (gradePasses(score.grade, 'B')) {
      this.gradePassingCandidates += 1;
    }

    if (displayEligible) {
      this.displayPassingCandidates += 1;
    }

    if (alertEligible) {
      this.alertPassingCandidates += 1;
    }

    this.incrementTheme('all', allTheme, {
      candidateCount: 1,
      passedCount: displayEligible ? 1 : 0,
      rejectedCount: displayEligible ? 0 : 1,
      sumNetEdge: toNumber(result.netEdge),
      sumPersistenceMs: result.persistenceMs,
      sumExpectedProfitUsd: expectedProfit,
      sumScore: score.score,
    });

    for (const evaluation of profileEvaluations) {
      const accumulator = this.profileAccumulators.get(evaluation.profile);

      if (accumulator) {
        accumulator.evaluatedCount += 1;

        if (evaluation.passed) {
          accumulator.passedCount += 1;
          accumulator.sumNetEdge += toNumber(result.netEdge);
          accumulator.sumPersistenceMs += result.persistenceMs;
          accumulator.sumExpectedProfitUsd += expectedProfit;
          accumulator.sumExecutionConfidence += executionConfidence;
          accumulator.sumMarketQuality += marketQuality;
          accumulator.sumScore += score.score;
          accumulator.sumRiskAdjustedProfitabilityRank += rank;

          if (alertEligible) {
            accumulator.alertPassingCount += 1;
          }
        }
      }

      this.incrementTheme(evaluation.profile, allTheme, {
        candidateCount: 1,
        passedCount: evaluation.passed ? 1 : 0,
        rejectedCount: evaluation.passed ? 0 : 1,
        sumNetEdge: toNumber(result.netEdge),
        sumPersistenceMs: result.persistenceMs,
        sumExpectedProfitUsd: expectedProfit,
        sumScore: score.score,
      });

      if (!evaluation.passed && evaluation.primaryReason) {
        this.incrementRejection(evaluation.profile, evaluation.primaryReason, 1, 1);
      }
    }

    const primaryAllReason = primaryReason(allReasons);
    if (primaryAllReason) {
      this.incrementRejection('all', primaryAllReason, 1, 1);
    }

    this.recordDistribution('all', 'raw_gross_edge_bps', grossEdgeBps, score.grade);
    this.recordDistribution('all', 'net_edge_bps', netEdgeBps, score.grade);
    this.recordDistribution('all', 'expected_profit_usd', expectedProfit, score.grade);
    this.recordDistribution('all', 'persistence_ms', result.persistenceMs, score.grade);
    this.recordDistribution('all', 'liquidity_fill_ratio', toMaybeNumber(result.liquidityFillRatio), score.grade);
    this.recordDistribution('all', 'score', score.score, score.grade);
    this.recordDistribution('all', 'grade', null, score.grade);
    this.recordDistribution('all', 'execution_confidence', executionConfidence, score.grade);
    this.recordDistribution('all', 'market_quality', marketQuality, score.grade);

    for (const evaluation of profileEvaluations) {
      if (!evaluation.passed && evaluation.primaryReason) {
        this.maybeRecordSample({
          profile: evaluation.profile,
          marketId: market.id,
          question: market.question,
          theme: market.theme ?? null,
          targetSizeUsd: input.targetSizeUsd,
          grossEdgeBps,
          netEdgeBps,
          expectedProfitUsd: result.expectedNetProfitUsd ?? null,
          persistenceMs: result.persistenceMs,
          score: score.score,
          grade: score.grade,
          executionConfidence: score.executionConfidence ?? null,
          marketQuality: score.marketQuality ?? null,
          riskAdjustedProfitabilityRank: score.riskAdjustedProfitabilityRank ?? null,
          primaryReason: evaluation.primaryReason,
          reasons: evaluation.reasons,
          nearMissMetric: evaluation.nearMissMetric,
          thresholdGap: evaluation.thresholdGap !== null ? evaluation.thresholdGap.toFixed(6) : null,
        });
      }
    }
  }

  public recordInternalError(market: NormalizedMarket, targetSizeUsd: string): void {
    this.candidateCount += 1;
    this.incrementRejection('all', 'internal_calculation_error', 1, 1);
    this.maybeRecordSample({
      profile: 'all',
      marketId: market.id,
      question: market.question,
      theme: market.theme ?? null,
      targetSizeUsd,
      grossEdgeBps: null,
      netEdgeBps: null,
      expectedProfitUsd: null,
      persistenceMs: null,
      score: null,
      grade: null,
      executionConfidence: null,
      marketQuality: null,
      riskAdjustedProfitabilityRank: null,
      primaryReason: 'internal_calculation_error',
      reasons: ['internal_calculation_error'],
      nearMissMetric: null,
      thresholdGap: null,
    });
  }

  public snapshot() {
    return {
      run: {
        scannedAt: this.scannedAt,
        marketsScanned: this.marketsScanned,
        tradableMarkets: this.tradableMarkets,
        validYesNoMappings: this.validYesNoMappings,
        candidateCount: this.candidateCount,
        validOrderbooks: this.validOrderbooks,
        sufficientLiquidityCandidates: this.sufficientLiquidityCandidates,
        rawGrossEdgePositiveCandidates: this.rawGrossEdgePositiveCandidates,
        netEdgePositiveCandidates: this.netEdgePositiveCandidates,
        freshCandidates: this.freshCandidates,
        feeReadyCandidates: this.feeReadyCandidates,
        tickSizeReadyCandidates: this.tickSizeReadyCandidates,
        minOrderSizeReadyCandidates: this.minOrderSizeReadyCandidates,
        persistencePassingCandidates: this.persistencePassingCandidates,
        gradePassingCandidates: this.gradePassingCandidates,
        displayPassingCandidates: this.displayPassingCandidates,
        alertPassingCandidates: this.alertPassingCandidates,
        diagnosticsEnabled: this.config.diagnostics.enabled,
        relaxedShadowEnabled: this.config.diagnostics.relaxedShadowEnabled,
        researchShadowEnabled: this.config.diagnostics.researchShadowEnabled,
      },
      profiles: [...this.profileAccumulators.values()].map((profile) => ({
        profile: profile.profile,
        label: profile.label,
        enabled: profile.enabled,
        evaluatedCount: profile.evaluatedCount,
        passedCount: profile.passedCount,
        alertPassingCount: profile.alertPassingCount,
        surfacedRatio:
          profile.evaluatedCount > 0 ? (profile.passedCount / profile.evaluatedCount).toFixed(6) : '0.000000',
        avgNetEdge: averageOrNull(profile.sumNetEdge, profile.passedCount),
        avgPersistenceMs: averageOrNull(profile.sumPersistenceMs, profile.passedCount),
        avgExpectedProfitUsd: averageOrNull(profile.sumExpectedProfitUsd, profile.passedCount),
        avgExecutionConfidence: averageOrNull(profile.sumExecutionConfidence, profile.passedCount),
        avgMarketQuality: averageOrNull(profile.sumMarketQuality, profile.passedCount),
        avgScore: averageOrNull(profile.sumScore, profile.passedCount),
        avgRiskAdjustedProfitabilityRank: averageOrNull(
          profile.sumRiskAdjustedProfitabilityRank,
          profile.passedCount,
        ),
      })),
      rejections: [...this.rejectionAccumulators.entries()].map(([key, value]) => {
        const [profile, reason] = key.split('|') as [DiagnosticsProfileName | 'all', DiagnosticsRejectionReason];
        const denominator =
          profile === 'all'
            ? Math.max(this.candidateCount, this.marketsScanned, 1)
            : Math.max(this.profileAccumulators.get(profile)?.evaluatedCount ?? 0, 1);

        return {
          profile,
          reason,
          count: value.count,
          primaryCount: value.primaryCount,
          percentage: (value.count / denominator).toFixed(6),
        };
      }),
      themes: [...this.themeAccumulators.entries()].map(([key, value]) => {
        const [profile] = key.split('|') as [DiagnosticsProfileName | 'all'];

        return {
          profile,
          theme: value.theme,
          scannedMarkets: value.scannedMarkets,
          candidateCount: value.candidateCount,
          passedCount: value.passedCount,
          rejectedCount: value.rejectedCount,
          avgNetEdge: averageOrNull(value.sumNetEdge, value.candidateCount),
          avgPersistenceMs: averageOrNull(value.sumPersistenceMs, value.candidateCount),
          avgExpectedProfitUsd: averageOrNull(value.sumExpectedProfitUsd, value.candidateCount),
          avgScore: averageOrNull(value.sumScore, value.candidateCount),
        } satisfies DiagnosticsThemeSummaryRecord;
      }),
      distributions: [...this.distributionAccumulators.values()],
      samples: this.samples.map((sample) => ({
        profile: sample.profile,
        marketId: sample.marketId,
        question: sample.question,
        theme: sample.theme,
        targetSizeUsd: sample.targetSizeUsd,
        grossEdgeBps: sample.grossEdgeBps,
        netEdgeBps: sample.netEdgeBps,
        expectedProfitUsd: sample.expectedProfitUsd,
        persistenceMs: sample.persistenceMs,
        score: sample.score,
        grade: sample.grade,
        executionConfidence: sample.executionConfidence,
        marketQuality: sample.marketQuality,
        riskAdjustedProfitabilityRank: sample.riskAdjustedProfitabilityRank,
        primaryReason: sample.primaryReason,
        reasons: sample.reasons,
        nearMissMetric: sample.nearMissMetric,
        thresholdGap: sample.thresholdGap,
      })),
    };
  }

  private incrementRejection(
    profile: DiagnosticsProfileName | 'all',
    reason: DiagnosticsRejectionReason,
    count: number,
    primaryCount: number,
  ): void {
    const key = `${profile}|${reason}`;
    const current = this.rejectionAccumulators.get(key) ?? { count: 0, primaryCount: 0 };
    current.count += count;
    current.primaryCount += primaryCount;
    this.rejectionAccumulators.set(key, current);
  }

  private incrementTheme(
    profile: DiagnosticsProfileName | 'all',
    theme: string,
    delta: Partial<Omit<ThemeAccumulator, 'theme'>>,
  ): void {
    const key = `${profile}|${theme}`;
    const current = this.themeAccumulators.get(key) ?? {
      theme,
      scannedMarkets: 0,
      candidateCount: 0,
      passedCount: 0,
      rejectedCount: 0,
      sumNetEdge: 0,
      sumPersistenceMs: 0,
      sumExpectedProfitUsd: 0,
      sumScore: 0,
    };
    current.scannedMarkets += delta.scannedMarkets ?? 0;
    current.candidateCount += delta.candidateCount ?? 0;
    current.passedCount += delta.passedCount ?? 0;
    current.rejectedCount += delta.rejectedCount ?? 0;
    current.sumNetEdge += delta.sumNetEdge ?? 0;
    current.sumPersistenceMs += delta.sumPersistenceMs ?? 0;
    current.sumExpectedProfitUsd += delta.sumExpectedProfitUsd ?? 0;
    current.sumScore += delta.sumScore ?? 0;
    this.themeAccumulators.set(key, current);
  }

  private recordDistribution(
    profile: DiagnosticsProfileName | 'all',
    metric: DiagnosticsDistributionMetric,
    value: number | null,
    grade?: OpportunityGrade | null,
  ): void {
    const bucket = bucketForMetric(metric, value, grade);
    if (!bucket) {
      return;
    }

    const key = `${profile}|${metric}|${bucket.key}`;
    const current = this.distributionAccumulators.get(key) ?? {
      profile,
      metric,
      bucketKey: bucket.key,
      bucketLabel: bucket.label,
      count: 0,
    };
    current.count += 1;
    this.distributionAccumulators.set(key, current);
  }

  private maybeRecordSample(sample: SampleRecord): void {
    const gapValue = sample.thresholdGap !== null ? toNumber(sample.thresholdGap) : Number.MAX_SAFE_INTEGER;
    this.samples.push({
      ...sample,
      thresholdGapValue: gapValue,
    });
    this.samples.sort((left, right) => left.thresholdGapValue - right.thresholdGapValue);

    if (this.samples.length > this.config.diagnostics.sampleLimit) {
      this.samples.length = this.config.diagnostics.sampleLimit;
    }
  }
}
