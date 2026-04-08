import { describe, expect, it, vi } from 'vitest';

import type { AppConfig } from '@polymarket-scanner/config';
import type { BookState } from '@polymarket-scanner/types';

const mockConfig: Pick<AppConfig, 'history' | 'ui' | 'diagnostics'> = {
  history: {
    minPersistedNetEdgeBps: 5,
    observationMinIntervalMs: 1000,
    observationMinEdgeDeltaBps: 5,
    observationMinScoreDelta: 3,
  },
  ui: {
    defaultSort: 'risk_adjusted_profitability_rank_desc',
    defaultGradeRange: ['A', 'B'],
    defaultDisplayGrades: ['A', 'B'],
    defaultPageSize: 25,
    maxPageSize: 100,
  },
  diagnostics: {
    enabled: true,
    relaxedShadowEnabled: true,
    researchShadowEnabled: true,
    persistIntervalMs: 300000,
    sampleLimit: 50,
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
};

describe('PersistenceService.saveBookSnapshots', () => {
  it('uses the Gamma token-to-market mapping instead of the CLOB market identifier', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { PersistenceService } = await import('./index');
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const service = new PersistenceService({
      orderbookSnapshot: { createMany },
    } as never, mockConfig);

    const books: BookState[] = [
      {
        market: 'clob-market-id',
        assetId: 'token-1',
        timestamp: new Date('2026-04-07T18:00:00.000Z').toISOString(),
        bids: [{ price: '0.47', size: '100' }],
        asks: [{ price: '0.48', size: '100' }],
        updatedAtMs: Date.parse('2026-04-07T18:00:00.000Z'),
        dataAgeMs: 10,
        tradable: true,
      },
    ];

    await service.saveBookSnapshots(books, new Map([['token-1', 'gamma-market-id']]));

    expect(createMany).toHaveBeenCalledTimes(1);
    expect(createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [
          expect.objectContaining({
            marketId: 'gamma-market-id',
            tokenId: 'token-1',
          }),
        ],
      }),
    );
  });

  it('skips snapshots for unknown tokens instead of raising a foreign key violation', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { PersistenceService } = await import('./index');
    const createMany = vi.fn().mockResolvedValue({ count: 0 });
    const service = new PersistenceService({
      orderbookSnapshot: { createMany },
    } as never, mockConfig);

    const books: BookState[] = [
      {
        market: 'clob-market-id',
        assetId: 'unknown-token',
        timestamp: new Date('2026-04-07T18:00:00.000Z').toISOString(),
        bids: [{ price: '0.47', size: '100' }],
        asks: [{ price: '0.48', size: '100' }],
        updatedAtMs: Date.parse('2026-04-07T18:00:00.000Z'),
        dataAgeMs: 10,
        tradable: true,
      },
    ];

    await service.saveBookSnapshots(books, new Map());

    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('PersistenceService.listOpportunities', () => {
  it('returns paginated data with metrics aggregated from the filtered dataset', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { PersistenceService } = await import('./index');
    const findMany = vi.fn().mockResolvedValue([
      {
        id: 'opp-1',
        marketId: 'market-1',
        strategy: 'binary_yes_no',
        targetSizeUsd: '100',
        askYesAvg: '0.48',
        askNoAvg: '0.49',
        grossCost: '0.97',
        feeCost: '0.003',
        bufferCost: '0.001',
        netCost: '0.974',
        netEdge: '0.026',
        roi: '0.0266',
        executableLiquidityUsd: '100',
        expectedNetProfitUsd: '2.63',
        executionConfidence: '0.88',
        persistenceConfidence: '0.84',
        liquidityQuality: '0.86',
        marketQuality: '0.79',
        historicalConversionScore: '0.74',
        profitabilityRank: '1.33',
        riskAdjustedProfitabilityRank: '0.94',
        riskPenaltyFactor: '0.81',
        edgeAfter500msEstimate: '0.0214',
        edgeAfter1000msEstimate: '0.0178',
        slippageEstimateBps: 14,
        bookInstabilityScore: '0.18',
        fillConcentrationScore: '0.42',
        liquidityFillRatio: '1',
        priceDegradationBps: 4,
        persistenceMs: 9000,
        consecutiveObservations: 6,
        score: 91,
        grade: 'A',
        status: 'open',
        stale: false,
        reasons: ['Net edge 260bps'],
        detectedAt: new Date('2026-04-07T18:00:00.000Z'),
        updatedAt: new Date('2026-04-07T18:00:00.000Z'),
        dataAgeMs: 100,
        bestAskYes: '0.48',
        bestAskNo: '0.49',
        market: {
          question: 'Will test pass?',
          slug: 'will-test-pass',
          theme: 'Engineering',
          category: 'Demo',
          active: true,
          closed: false,
        },
        scoreBreakdown: null,
        observations: [],
      },
    ]);
    const count = vi.fn().mockResolvedValueOnce(42).mockResolvedValueOnce(7);
    const aggregate = vi.fn().mockResolvedValue({
      _avg: { netEdge: '0.0125' },
      _max: { score: 97 },
    });
    const service = new PersistenceService({
      opportunity: {
        findMany,
        count,
        aggregate,
      },
    } as never, mockConfig);

    const response = await service.listOpportunities({
      grades: ['A', 'B'],
      activeOnly: true,
      freshOnly: true,
      page: 2,
      limit: 25,
    });

    expect(response.data).toHaveLength(1);
    expect(response.meta).toEqual({
      page: 2,
      limit: 25,
      total: 42,
      totalPages: 2,
      metrics: {
        detected: 42,
        topScore: 97,
        gradeA: 7,
        avgNetEdge: '0.0125',
      },
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 25,
        take: 25,
      }),
    );
  });
});

describe('PersistenceService.listHistory', () => {
  it('returns paginated historical signals with aggregated metrics', async () => {
    process.env.DATABASE_URL ??= 'postgresql://postgres:postgres@localhost:5432/polymarket_arb?schema=public';
    const { PersistenceService } = await import('./index');
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([
        {
          id: 'opp-history-1',
          dedupeKey: 'market-1:binary_yes_no:100:2026-04-07T18:00:00.000Z',
          signalKey: 'market-1:binary_yes_no:100',
          marketId: 'market-1',
          yesTokenId: 'yes-1',
          noTokenId: 'no-1',
          strategy: 'binary_yes_no',
          targetSizeUsd: '100',
          askYesAvg: '0.48',
          askNoAvg: '0.49',
          bestAskYes: '0.48',
          bestAskNo: '0.49',
          grossCost: '0.97',
          feeCost: '0.003',
          bufferCost: '0.001',
          netCost: '0.974',
          netEdge: '0.026',
          roi: '0.0266',
          executableLiquidityUsd: '100',
          expectedNetProfitUsd: '2.63',
          executionConfidence: '0.88',
          persistenceConfidence: '0.84',
          liquidityQuality: '0.86',
          marketQuality: '0.79',
          historicalConversionScore: '0.74',
          profitabilityRank: '1.33',
          riskAdjustedProfitabilityRank: '0.94',
          riskPenaltyFactor: '0.81',
          edgeAfter500msEstimate: '0.0214',
          edgeAfter1000msEstimate: '0.0178',
          slippageEstimateBps: 14,
          bookInstabilityScore: '0.18',
          fillConcentrationScore: '0.42',
          liquidityFillRatio: '1',
          priceDegradationBps: 4,
          dataAgeMs: 100,
          persistenceMs: 9000,
          consecutiveObservations: 6,
          totalLifetimeMs: 9000,
          observationCount: 4,
          score: 91,
          grade: 'A',
          status: 'closed',
          closeReason: 'edge_dropped',
          stale: false,
          reasons: ['Net edge 260bps'],
          rejectedReasons: [],
          reliabilityFlags: ['fresh_data'],
          maxNetEdge: '0.031',
          minNetEdge: '0.011',
          maxScore: 93,
          minScore: 74,
          edgeAt500msObserved: '0.025',
          edgeAt1000msObserved: '0.02',
          edgeAt3000msObserved: '0.016',
          edgeAt5000msObserved: '0.012',
          edgeAt10000msObserved: null,
          initialScore: 91,
          initialGrade: 'A',
          initialGrossCost: '0.97',
          initialNetCost: '0.974',
          initialFeeCost: '0.003',
          initialBufferCost: '0.001',
          initialNetEdge: '0.026',
          initialExpectedNetProfitUsd: '2.63',
          initialBestAskYes: '0.48',
          initialBestAskNo: '0.49',
          initialAskYesAvg: '0.48',
          initialAskNoAvg: '0.49',
          initialExecutableLiquidityUsd: '100',
          initialDataAgeMs: 100,
          initialProfitabilityRank: '1.33',
          initialExecutionConfidence: '0.88',
          initialLiquidityQuality: '0.86',
          initialMarketQuality: '0.79',
          detectedAt: new Date('2026-04-07T18:00:00.000Z'),
          lastSeenAt: new Date('2026-04-07T18:00:09.000Z'),
          updatedAt: new Date('2026-04-07T18:00:09.000Z'),
          market: {
            question: 'Will test pass?',
            slug: 'will-test-pass',
            theme: 'Engineering',
            category: 'Demo',
            active: true,
            closed: false,
          },
          scoreBreakdown: null,
          observations: [],
        },
      ])
      .mockResolvedValueOnce([
        {
          riskAdjustedProfitabilityRank: '0.94',
          market: {
            theme: 'Engineering',
          },
        },
      ]);
    const count = vi
      .fn()
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1)
      .mockResolvedValueOnce(1);
    const aggregate = vi.fn().mockResolvedValue({
      _avg: { totalLifetimeMs: 9000, maxNetEdge: '0.031' },
    });
    const service = new PersistenceService({
      opportunity: {
        findMany,
        count,
        aggregate,
      },
    } as never, mockConfig);

    const response = await service.listHistory({
      grades: ['A', 'B'],
      minDurationMs: 3000,
      sort: 'duration_desc',
      page: 1,
      limit: 25,
    });

    expect(response.data).toHaveLength(1);
    expect(response.meta).toEqual({
      page: 1,
      limit: 25,
      total: 1,
      totalPages: 1,
      metrics: {
        totalSignals: 1,
        avgLifetimeMs: 9000,
        profitableOver1sRate: '1.0000',
        profitableOver3sRate: '1.0000',
        avgMaxEdge: '0.031',
        bestTheme: 'Engineering',
        bestThemeAvgProfitabilityRank: '0.94',
      },
    });
    expect(findMany).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        skip: 0,
        take: 25,
      }),
    );
  });
});
