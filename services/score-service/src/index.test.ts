import { describe, expect, it } from 'vitest';

import { loadConfig } from '@polymarket-scanner/config';
import type { ArbitrageComputationResult, HistoricalSignalProfile, NormalizedMarket } from '@polymarket-scanner/types';

import { ScoreService } from './index';

const scorer = new ScoreService(
  loadConfig({
    NODE_ENV: 'test',
    PORT: '3000',
    WEB_PORT: '5173',
    API_BASE_URL: 'http://localhost:3000',
    WEB_APP_URL: 'http://localhost:5173',
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public',
    REDIS_URL: 'redis://localhost:6379',
    EMAIL_FROM: 'alerts@example.com',
    EMAIL_TO: 'alerts@example.com',
  }),
);

const market: NormalizedMarket = {
  id: 'market-1',
  question: 'Test market',
  active: true,
  closed: false,
  archived: false,
  enableOrderBook: true,
  negRisk: false,
  feesEnabled: true,
  endDate: new Date(Date.now() + 86_400_000).toISOString(),
  tokens: [],
};

const historicalProfile: HistoricalSignalProfile = {
  bucketKey: 'market-1:Engineering:Demo:small:elite:deep',
  sampleCount: 20,
  conversionScore: '0.78',
  falsePositiveRate: '0.12',
  avgObservedLifetimeMs: 9000,
  profitableAfter500msRate: '0.85',
  profitableAfter1000msRate: '0.72',
  avgDecay500msBps: '18',
  avgDecay1000msBps: '41',
};

describe('ScoreService', () => {
  it('assigns grade A to durable profitable opportunities with strong confidence', () => {
    const result: ArbitrageComputationResult = {
      marketId: 'market-1',
      yesTokenId: 'yes',
      noTokenId: 'no',
      strategy: 'binary_yes_no',
      targetSizeUsd: '100',
      executable: true,
      stale: false,
      dataAgeMs: 100,
      bestAskYes: '0.48',
      bestAskNo: '0.49',
      askYesAvg: '0.481',
      askNoAvg: '0.49',
      grossCost: '0.971',
      feeCost: '0.003',
      bufferCost: '0.004',
      netCost: '0.978',
      netEdge: '0.022',
      roi: '0.0224',
      executableLiquidityUsd: '100',
      expectedNetProfitUsd: '2.25',
      edgeAfter500msEstimate: '0.018',
      edgeAfter1000msEstimate: '0.013',
      slippageEstimateBps: 16,
      bookInstabilityScore: '0.18',
      fillConcentrationScore: '0.25',
      liquidityFillRatio: '1',
      priceDegradationBps: 6,
      persistenceMs: 12_000,
      consecutiveObservations: 6,
      reasons: [],
      rejectedReasons: [],
      reliabilityFlags: ['book_based', 'fees_known', 'tick_size_known'],
    };

    const score = scorer.score(result, market, {
      consecutiveObservations: 6,
      historicalProfile,
    });

    expect(score.grade).toBe('A');
    expect(score.score).toBeGreaterThanOrEqual(85);
    expect(Number(score.riskAdjustedProfitabilityRank ?? 0)).toBeGreaterThan(0.5);
    expect(Number(score.executionConfidence ?? 0)).toBeGreaterThan(0.7);
  });

  it('penalizes signals that collapse under latency and weak persistence', () => {
    const result: ArbitrageComputationResult = {
      marketId: 'market-1',
      yesTokenId: 'yes',
      noTokenId: 'no',
      strategy: 'binary_yes_no',
      targetSizeUsd: '100',
      executable: false,
      stale: false,
      dataAgeMs: 1200,
      bestAskYes: '0.5',
      bestAskNo: '0.49',
      askYesAvg: '0.505',
      askNoAvg: '0.497',
      grossCost: '1.002',
      feeCost: '0.004',
      bufferCost: '0.006',
      netCost: '1.012',
      netEdge: '-0.012',
      roi: '-0.0118',
      executableLiquidityUsd: '100',
      expectedNetProfitUsd: '-1.2',
      edgeAfter500msEstimate: '-0.017',
      edgeAfter1000msEstimate: '-0.025',
      slippageEstimateBps: 88,
      bookInstabilityScore: '0.84',
      fillConcentrationScore: '0.9',
      liquidityFillRatio: '0.94',
      priceDegradationBps: 71,
      persistenceMs: 600,
      consecutiveObservations: 1,
      reasons: [],
      rejectedReasons: ['Latency simulation turns the edge negative within 500ms'],
      reliabilityFlags: ['book_based'],
    };

    const score = scorer.score(result, market, {
      consecutiveObservations: 1,
      historicalProfile: {
        ...historicalProfile,
        conversionScore: '0.28',
        falsePositiveRate: '0.64',
      },
    });

    expect(score.grade === 'A' || score.grade === 'B').toBe(false);
    expect(score.breakdown.reliabilityScore).toBeLessThan(60);
    expect(Number(score.riskAdjustedProfitabilityRank ?? 0)).toBeLessThanOrEqual(0);
  });
});
