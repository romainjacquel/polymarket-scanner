import { describe, expect, it } from 'vitest';

import type { AppConfig } from '@polymarket-scanner/config';
import type { ArbitrageComputationResult, NormalizedMarket, OpportunityScoreResult } from '@polymarket-scanner/types';

import { evaluateCandidateDiagnostics, ScanDiagnosticsCollector } from './diagnostics';

const config = {
  scan: {
    minDisplayNetEdgeBps: 10,
    minPersistenceMs: 3000,
    maxDataAgeMs: 2000,
  },
  history: {
    minPersistedNetEdgeBps: 5,
    observationMinIntervalMs: 1000,
    observationMinEdgeDeltaBps: 5,
    observationMinScoreDelta: 3,
  },
  alerting: {
    enabled: true,
    minGradeForEmail: 'A',
    cooldownSeconds: 300,
    minNetEdgeBps: 15,
    minExpectedProfitUsd: 2,
    minExecutionConfidence: 0.65,
    minPersistenceConfidence: 0.6,
    minMarketQuality: 0.5,
  },
  diagnostics: {
    enabled: true,
    relaxedShadowEnabled: true,
    researchShadowEnabled: true,
    persistIntervalMs: 300000,
    sampleLimit: 10,
    profiles: {
      production: {
        profile: 'production',
        label: 'Production',
        enabled: true,
        minDisplayNetEdgeBps: 10,
        minExpectedProfitUsd: 2,
        minPersistenceMs: 3000,
        minGrade: 'B',
        minExecutionConfidence: 0.65,
        minPersistenceConfidence: 0.6,
        minMarketQuality: 0.5,
        minRiskAdjustedProfitabilityRank: 0.25,
      },
      relaxed: {
        profile: 'relaxed',
        label: 'Relaxed',
        enabled: true,
        minDisplayNetEdgeBps: 5,
        minExpectedProfitUsd: 1,
        minPersistenceMs: 1500,
        minGrade: 'C',
        minExecutionConfidence: 0.5,
        minPersistenceConfidence: 0.45,
        minMarketQuality: 0.35,
        minRiskAdjustedProfitabilityRank: 0.1,
      },
      research: {
        profile: 'research',
        label: 'Research',
        enabled: true,
        minDisplayNetEdgeBps: 0,
        minExpectedProfitUsd: 0,
        minPersistenceMs: 250,
        minGrade: 'C',
        minExecutionConfidence: 0.15,
        minPersistenceConfidence: 0.15,
        minMarketQuality: 0.15,
        minRiskAdjustedProfitabilityRank: 0.01,
      },
    },
  },
} as AppConfig;

const market: NormalizedMarket = {
  id: 'market-1',
  eventId: 'event-1',
  question: 'Will the test pass?',
  slug: 'will-test-pass',
  category: 'Engineering',
  theme: 'Engineering',
  active: true,
  closed: false,
  archived: false,
  enableOrderBook: true,
  negRisk: false,
  feesEnabled: true,
  endDate: null,
  tokens: [
    { tokenId: 'yes', outcome: 'YES', tradable: true },
    { tokenId: 'no', outcome: 'NO', tradable: true },
  ],
};

const result: ArbitrageComputationResult = {
  marketId: 'market-1',
  yesTokenId: 'yes',
  noTokenId: 'no',
  strategy: 'binary_yes_no',
  targetSizeUsd: '100',
  executable: false,
  stale: false,
  dataAgeMs: 200,
  bestAskYes: '0.48',
  bestAskNo: '0.49',
  askYesAvg: '0.48',
  askNoAvg: '0.49',
  grossCost: '0.97',
  feeCost: '0.004',
  bufferCost: '0.003',
  netCost: '0.977',
  netEdge: '0.008',
  roi: '0.0082',
  executableLiquidityUsd: '100',
  expectedNetProfitUsd: '1.2',
  edgeAfter500msEstimate: '0.004',
  edgeAfter1000msEstimate: '0.001',
  slippageEstimateBps: 12,
  bookInstabilityScore: '0.15',
  fillConcentrationScore: '0.2',
  liquidityFillRatio: '0.95',
  priceDegradationBps: 6,
  persistenceMs: 2200,
  consecutiveObservations: 3,
  reasons: [],
  rejectedReasons: ['Net edge is below the configured minimum'],
  reliabilityFlags: ['book_based', 'fresh_data', 'fees_known'],
};

const score: OpportunityScoreResult = {
  score: 66,
  grade: 'C',
  executionConfidence: '0.61',
  persistenceConfidence: '0.54',
  liquidityQuality: '0.8',
  marketQuality: '0.46',
  historicalConversionScore: '0.52',
  profitabilityRank: '0.21',
  riskAdjustedProfitabilityRank: '0.14',
  riskPenaltyFactor: '0.72',
  breakdown: {
    edgeScore: 40,
    liquidityScore: 80,
    reliabilityScore: 61,
    persistenceScore: 54,
    feeImpactScore: 72,
    marketRiskScore: 46,
  },
  reasons: ['Near-miss signal'],
};

describe('evaluateCandidateDiagnostics', () => {
  it('shows a near miss in production but a pass in relaxed diagnostics', () => {
    const evaluation = evaluateCandidateDiagnostics(market, result, score, config);
    const production = evaluation.profileEvaluations.find((item) => item.profile === 'production');
    const relaxed = evaluation.profileEvaluations.find((item) => item.profile === 'relaxed');

    expect(evaluation.displayEligible).toBe(false);
    expect(production?.passed).toBe(false);
    expect(production?.reasons).toContain('persistence_too_low');
    expect(production?.reasons).toContain('grade_too_low');
    expect(relaxed?.passed).toBe(true);
  });
});

describe('ScanDiagnosticsCollector', () => {
  it('records funnel counts, profile summaries and rejection samples', () => {
    const collector = new ScanDiagnosticsCollector(config, new Date('2026-04-07T21:00:00.000Z'));

    collector.recordRawMarkets(
      [
        { active: true, closed: false, enableOrderBook: true },
        { active: true, closed: false, enableOrderBook: true },
        { active: true, closed: false, enableOrderBook: true },
      ],
      2,
    );
    collector.recordThemeMarkets([market]);

    const evaluation = evaluateCandidateDiagnostics(market, result, score, config);
    collector.recordCandidate({
      market,
      targetSizeUsd: '100',
      result,
      score,
      displayEligible: evaluation.displayEligible,
      alertEligible: evaluation.alertEligible,
      profileEvaluations: evaluation.profileEvaluations,
    });

    const snapshot = collector.snapshot();

    expect(snapshot.run.marketsScanned).toBe(3);
    expect(snapshot.run.validYesNoMappings).toBe(2);
    expect(snapshot.run.candidateCount).toBe(1);
    expect(snapshot.rejections.some((item) => item.reason === 'invalid_yes_no_mapping')).toBe(true);
    expect(snapshot.profiles.find((item) => item.profile === 'production')?.passedCount).toBe(0);
    expect(snapshot.profiles.find((item) => item.profile === 'relaxed')?.passedCount).toBe(1);
    expect(snapshot.samples.length).toBeGreaterThan(0);
  });
});
