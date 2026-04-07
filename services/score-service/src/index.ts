import Decimal from 'decimal.js';

import { getConfig, type AppConfig } from '@polymarket-scanner/config';
import type {
  ArbitrageComputationResult,
  HistoricalSignalProfile,
  NormalizedMarket,
  OpportunityGrade,
  OpportunityScoringContext,
  OpportunityScoreResult,
} from '@polymarket-scanner/types';
import { clampDecimal, ONE, toDecimal, ZERO } from '@polymarket-scanner/utils';

const fallbackHistoricalProfile: HistoricalSignalProfile = {
  bucketKey: 'fallback',
  sampleCount: 0,
  conversionScore: '0.5',
  falsePositiveRate: '0.5',
  avgObservedLifetimeMs: 0,
  profitableAfter500msRate: '0.5',
  profitableAfter1000msRate: '0.45',
  avgDecay500msBps: null,
  avgDecay1000msBps: null,
};

const gradeThresholds: Array<{ grade: OpportunityGrade; minimum: number }> = [
  { grade: 'A', minimum: 85 },
  { grade: 'B', minimum: 70 },
  { grade: 'C', minimum: 55 },
  { grade: 'D', minimum: 40 },
  { grade: 'E', minimum: 25 },
  { grade: 'F', minimum: 10 },
  { grade: 'Z', minimum: 0 },
];

function interpolateScore(value: number, thresholds: Array<[number, number]>): number {
  for (let index = 0; index < thresholds.length - 1; index += 1) {
    const [currentX, currentY] = thresholds[index]!;
    const [nextX, nextY] = thresholds[index + 1]!;

    if (value <= currentX) {
      return currentY;
    }

    if (value <= nextX) {
      const ratio = (value - currentX) / (nextX - currentX);
      return currentY + ratio * (nextY - currentY);
    }
  }

  return thresholds.at(-1)?.[1] ?? 0;
}

function normalizedDecimal(value: Decimal.Value, min: Decimal.Value, max: Decimal.Value): Decimal {
  const decimalValue = toDecimal(value);
  const minValue = toDecimal(min);
  const maxValue = toDecimal(max);

  if (maxValue.lte(minValue)) {
    return ZERO;
  }

  return clampDecimal(decimalValue.sub(minValue).div(maxValue.sub(minValue)), ZERO, ONE);
}

function scoreExpectedProfit(expectedProfitUsd: Decimal): number {
  return Math.round(
    interpolateScore(expectedProfitUsd.toNumber(), [
      [0, 0],
      [0.25, 10],
      [0.5, 20],
      [1, 40],
      [2, 70],
      [5, 100],
    ]),
  );
}

function scoreNetEdge(netEdge: Decimal): number {
  const bps = netEdge.mul(10_000).toNumber();

  return Math.round(
    interpolateScore(bps, [
      [0, 0],
      [15, 0],
      [30, 20],
      [50, 40],
      [100, 70],
      [200, 100],
    ]),
  );
}

function computeEdgeVarianceBps(
  currentNetEdge: Decimal,
  observations: Array<{ netEdge?: string | null }> | undefined,
): Decimal {
  const values = [currentNetEdge, ...(observations ?? []).map((observation) => toDecimal(observation.netEdge))]
    .filter((value) => value.abs().gt(0));

  if (values.length < 2) {
    return ZERO;
  }

  const average = values.reduce((sum, value) => sum.add(value), ZERO).div(values.length);
  return values
    .reduce((sum, value) => sum.add(value.sub(average).abs()), ZERO)
    .div(values.length)
    .mul(10_000);
}

function computeLatencyResilience(netEdge: Decimal, edgeAfter500ms: Decimal, edgeAfter1000ms: Decimal): Decimal {
  const denominator = Decimal.max(netEdge.abs(), new Decimal(0.0001));
  const shortDelay = clampDecimal(edgeAfter500ms.div(denominator), ZERO, ONE);
  const mediumDelay = clampDecimal(edgeAfter1000ms.div(denominator), ZERO, ONE);

  return clampDecimal(shortDelay.mul(0.55).add(mediumDelay.mul(0.45)), ZERO, ONE);
}

function computeMarketResolutionPenalty(market: NormalizedMarket): Decimal {
  if (!market.endDate) {
    return new Decimal(0.08);
  }

  const hoursToResolution = (Date.parse(market.endDate) - Date.now()) / (1000 * 60 * 60);

  if (hoursToResolution < 6) {
    return new Decimal(0.28);
  }

  if (hoursToResolution < 24) {
    return new Decimal(0.18);
  }

  if (hoursToResolution < 72) {
    return new Decimal(0.08);
  }

  return ZERO;
}

function toGrade(input: {
  score: number;
  expectedProfitUsd: Decimal;
  executionConfidence: Decimal;
  persistenceConfidence: Decimal;
  marketQuality: Decimal;
  edgeAfter500ms: Decimal;
}): OpportunityGrade {
  if (
    input.score >= 85 &&
    input.expectedProfitUsd.gte(2) &&
    input.executionConfidence.gte(0.75) &&
    input.persistenceConfidence.gte(0.7) &&
    input.marketQuality.gte(0.6) &&
    input.edgeAfter500ms.gt(0)
  ) {
    return 'A';
  }

  if (
    input.score >= 70 &&
    input.expectedProfitUsd.gt(0.5) &&
    input.executionConfidence.gte(0.6) &&
    input.persistenceConfidence.gte(0.5) &&
    input.marketQuality.gte(0.45)
  ) {
    return 'B';
  }

  return gradeThresholds.find((threshold) => input.score >= threshold.minimum)?.grade ?? 'Z';
}

export class ScoreService {
  private readonly config: AppConfig;

  public constructor(config = getConfig()) {
    this.config = config;
  }

  public score(
    result: ArbitrageComputationResult,
    market: NormalizedMarket,
    context: OpportunityScoringContext,
  ): OpportunityScoreResult {
    const profile = context.historicalProfile ?? fallbackHistoricalProfile;
    const netEdge = toDecimal(result.netEdge);
    const expectedProfitUsd = toDecimal(result.expectedNetProfitUsd);
    const feeCost = toDecimal(result.feeCost);
    const grossCost = toDecimal(result.grossCost);
    const edgeAfter500ms = toDecimal(result.edgeAfter500msEstimate);
    const edgeAfter1000ms = toDecimal(result.edgeAfter1000msEstimate);
    const slippageEstimateBps = toDecimal(result.slippageEstimateBps);
    const bookInstabilityScore = clampDecimal(toDecimal(result.bookInstabilityScore), ZERO, ONE);
    const fillConcentrationScore = clampDecimal(toDecimal(result.fillConcentrationScore), ZERO, ONE);
    const liquidityFillRatio = clampDecimal(toDecimal(result.liquidityFillRatio), ZERO, ONE);
    const priceDegradationBps = toDecimal(result.priceDegradationBps);
    const historicalConversionScore = clampDecimal(toDecimal(profile.conversionScore), ZERO, ONE);
    const falsePositiveRate = clampDecimal(toDecimal(profile.falsePositiveRate), ZERO, ONE);
    const profitableAfter500msRate = clampDecimal(toDecimal(profile.profitableAfter500msRate), ZERO, ONE);
    const profitableAfter1000msRate = clampDecimal(toDecimal(profile.profitableAfter1000msRate), ZERO, ONE);
    const edgeVarianceBps = computeEdgeVarianceBps(netEdge, context.previousOpportunity?.observations);
    const consecutiveObservations = Math.max(0, context.consecutiveObservations);
    const latencyResilience = computeLatencyResilience(netEdge, edgeAfter500ms, edgeAfter1000ms);
    const dataAgePenalty = normalizedDecimal(result.dataAgeMs, 0, this.config.scan.maxDataAgeMs);

    let executionConfidence = new Decimal(0.92)
      .sub(slippageEstimateBps.div(220).mul(0.25))
      .sub(bookInstabilityScore.mul(0.25))
      .sub(fillConcentrationScore.mul(0.12))
      .sub(dataAgePenalty.mul(0.15))
      .add(liquidityFillRatio.mul(0.1))
      .add(latencyResilience.mul(0.12));

    if (result.rejectedReasons.some((reason) => reason.includes('fee rate'))) {
      executionConfidence = executionConfidence.sub(0.25);
    }

    if (result.rejectedReasons.includes('Tick size is unknown')) {
      executionConfidence = executionConfidence.sub(0.15);
    }

    if (result.rejectedReasons.includes('Market is not tradable')) {
      executionConfidence = executionConfidence.sub(0.35);
    }

    if (result.stale) {
      executionConfidence = executionConfidence.sub(0.35);
    }

    executionConfidence = clampDecimal(executionConfidence, ZERO, ONE);

    const persistenceWindowScore = normalizedDecimal(result.persistenceMs, 500, 15_000);
    const streakScore = normalizedDecimal(consecutiveObservations, 1, 8);
    const variancePenalty = normalizedDecimal(edgeVarianceBps, 0, 80);
    let persistenceConfidence = persistenceWindowScore.mul(0.55)
      .add(streakScore.mul(0.25))
      .add(latencyResilience.mul(0.15))
      .add(normalizedDecimal(profile.avgObservedLifetimeMs, this.config.scan.minPersistenceMs, 20_000).mul(0.05))
      .sub(variancePenalty.mul(0.25));

    if (result.persistenceMs < this.config.scan.minPersistenceMs) {
      persistenceConfidence = persistenceConfidence.sub(0.2);
    }

    persistenceConfidence = clampDecimal(persistenceConfidence, ZERO, ONE);

    const liquidityQuality = clampDecimal(
      liquidityFillRatio.mul(0.4)
        .add(ONE.sub(normalizedDecimal(priceDegradationBps, 0, 120)).mul(0.25))
        .add(ONE.sub(fillConcentrationScore).mul(0.2))
        .add(ONE.sub(normalizedDecimal(slippageEstimateBps, 0, 180)).mul(0.15)),
      ZERO,
      ONE,
    );

    let marketQuality = new Decimal(0.58)
      .add(historicalConversionScore.mul(0.18))
      .add(profitableAfter500msRate.mul(0.1))
      .add(profitableAfter1000msRate.mul(0.05))
      .sub(falsePositiveRate.mul(0.15))
      .sub(computeMarketResolutionPenalty(market));

    if (market.negRisk) {
      marketQuality = marketQuality.sub(0.04);
    }

    if (!market.active || market.closed) {
      marketQuality = marketQuality.sub(0.35);
    }

    if (result.stale) {
      marketQuality = marketQuality.sub(0.12);
    }

    if (result.rejectedReasons.some((reason) => reason.includes('fee rate'))) {
      marketQuality = marketQuality.sub(0.08);
    }

    marketQuality = clampDecimal(marketQuality, ZERO, ONE);

    const profitabilityRank = expectedProfitUsd
      .mul(executionConfidence)
      .mul(persistenceConfidence)
      .mul(liquidityQuality)
      .mul(marketQuality);

    const riskPenaltyFactor = clampDecimal(
      ONE
        .sub(computeMarketResolutionPenalty(market))
        .sub(bookInstabilityScore.mul(0.15))
        .sub(ONE.sub(liquidityQuality).mul(0.18))
        .sub(ONE.sub(latencyResilience).mul(0.16))
        .sub(falsePositiveRate.mul(0.15))
        .sub(result.stale ? 0.15 : 0),
      new Decimal(0.05),
      ONE,
    );

    const riskAdjustedProfitabilityRank = profitabilityRank
      .mul(riskPenaltyFactor)
      .mul(Decimal.max(historicalConversionScore, new Decimal(0.35)));

    const profitScore = scoreExpectedProfit(expectedProfitUsd);
    const edgeScore = Math.round(profitScore * 0.6 + scoreNetEdge(netEdge) * 0.4);
    const liquidityScore = Math.round(liquidityQuality.mul(100).toNumber());
    const reliabilityScore = Math.round(executionConfidence.mul(100).toNumber());
    const persistenceScore = Math.round(persistenceConfidence.mul(100).toNumber());
    const grossEdge = ONE.sub(grossCost);
    const feeImpactScore = grossEdge.gt(0)
      ? Math.max(0, Math.round(ONE.sub(clampDecimal(feeCost.div(grossEdge), ZERO, ONE)).mul(100).toNumber()))
      : 0;
    const marketRiskScore = Math.round(marketQuality.mul(riskPenaltyFactor).mul(100).toNumber());

    const weightedScore = Math.round(
      profitScore * 0.32 +
        reliabilityScore * 0.18 +
        persistenceScore * 0.14 +
        liquidityScore * 0.14 +
        Math.round(marketQuality.mul(100).toNumber()) * 0.12 +
        Math.round(historicalConversionScore.mul(100).toNumber()) * 0.1 +
        Math.round(latencyResilience.mul(100).toNumber()) * 0.1,
    );

    const grade = toGrade({
      score: weightedScore,
      expectedProfitUsd,
      executionConfidence,
      persistenceConfidence,
      marketQuality,
      edgeAfter500ms,
    });

    const reasons = [
      `Expected profit $${expectedProfitUsd.toDecimalPlaces(2).toString()}`,
      `Execution confidence ${executionConfidence.mul(100).toDecimalPlaces(0).toString()}%`,
      `Persistence confidence ${persistenceConfidence.mul(100).toDecimalPlaces(0).toString()}%`,
      `Risk-adjusted profitability ${riskAdjustedProfitabilityRank.toDecimalPlaces(4).toString()}`,
      `Latency-adjusted edge after 500ms ${edgeAfter500ms.mul(10_000).toDecimalPlaces(0).toString()}bps`,
      ...(result.rejectedReasons.length > 0 ? result.rejectedReasons.slice(0, 2) : []),
    ].slice(0, 6);

    return {
      score: weightedScore,
      grade,
      executionConfidence: executionConfidence.toString(),
      persistenceConfidence: persistenceConfidence.toString(),
      liquidityQuality: liquidityQuality.toString(),
      marketQuality: marketQuality.toString(),
      historicalConversionScore: historicalConversionScore.toString(),
      profitabilityRank: profitabilityRank.toString(),
      riskAdjustedProfitabilityRank: riskAdjustedProfitabilityRank.toString(),
      riskPenaltyFactor: riskPenaltyFactor.toString(),
      breakdown: {
        edgeScore,
        liquidityScore,
        reliabilityScore,
        persistenceScore,
        feeImpactScore,
        marketRiskScore,
      },
      reasons,
    };
  }
}
