import { afterAll, describe, expect, it } from 'vitest';

import type {
  AlertEventRecord,
  GradeDistributionItem,
  HealthSnapshot,
  HistoricalSignalListResponse,
  HistoricalSignalMetrics,
  HistoricalSignalQuery,
  OpportunityListResponse,
  OpportunityObservationListResponse,
  OpportunityQuery,
  OpportunityRecord,
  PublicConfig,
  ThemeDistributionItem,
} from '@polymarket-scanner/types';

import { buildApp } from './app';

const publicConfig: PublicConfig = {
  defaultSort: 'risk_adjusted_profitability_rank_desc',
  defaultGradeRange: ['A', 'B'],
  defaultDisplayGrades: ['A', 'B'],
  targetSizes: ['50', '100'],
  emailAlertsEnabled: true,
  maxDataAgeMs: 2000,
  minPersistenceMs: 3000,
  minDisplayNetEdgeBps: 10,
  minRealEdgeBps: 15,
  minAlertExpectedProfitUsd: 2,
  minAlertExecutionConfidence: 0.65,
  minAlertPersistenceConfidence: 0.6,
  minAlertMarketQuality: 0.5,
  defaultPageSize: 25,
  maxPageSize: 100,
};

const mockOpportunity: OpportunityRecord = {
  id: 'opp-1',
  marketId: 'market-1',
  question: 'Will test pass?',
  theme: 'Engineering',
  category: 'Demo',
  slug: 'will-test-pass',
  active: true,
  closed: false,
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
  reasons: ['Net edge 260bps', 'Fresh data'],
  detectedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  dataAgeMs: 100,
  bestAskYes: '0.48',
  bestAskNo: '0.49',
  scoreBreakdown: {
    edgeScore: 100,
    liquidityScore: 90,
    reliabilityScore: 95,
    persistenceScore: 80,
    feeImpactScore: 82,
    marketRiskScore: 78,
  },
  observations: [],
};

let lastOpportunityQuery: OpportunityQuery | null = null;
let lastHistoryQuery: HistoricalSignalQuery | null = null;
let lastHistoryObservationQuery: { id: string; page?: number; limit?: number } | null = null;

const historyMetrics: HistoricalSignalMetrics = {
  totalSignals: 3,
  avgLifetimeMs: 4200,
  profitableOver1sRate: '0.6667',
  profitableOver3sRate: '0.3333',
  avgMaxEdge: '0.0310',
  bestTheme: 'Engineering',
  bestThemeAvgProfitabilityRank: '1.4200',
};

const historyResponse: HistoricalSignalListResponse = {
  data: [
    {
      ...mockOpportunity,
      status: 'closed',
      closeReason: 'edge_dropped',
      signalKey: 'market-1:binary_yes_no:100',
      lastSeenAt: new Date().toISOString(),
      totalLifetimeMs: 9000,
      observationCount: 4,
      maxNetEdge: '0.031',
      minNetEdge: '0.011',
      maxScore: 93,
      minScore: 74,
      edgeAt500ms: '0.025',
      edgeAt1000ms: '0.02',
      edgeAt3000ms: '0.016',
      edgeAt5000ms: '0.012',
      edgeAt10000ms: null,
      initialSnapshot: {
        grade: 'A',
        score: 91,
        grossCost: '0.97',
        netCost: '0.974',
        feeCost: '0.003',
        bufferCost: '0.001',
        netEdge: '0.026',
        expectedNetProfitUsd: '2.63',
        bestAskYes: '0.48',
        bestAskNo: '0.49',
        askYesAvg: '0.48',
        askNoAvg: '0.49',
        executableLiquidityUsd: '100',
        dataAgeMs: 100,
        profitabilityRank: '1.33',
        executionConfidence: '0.88',
        liquidityQuality: '0.86',
        marketQuality: '0.79',
      },
      lifecycle: {
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        totalLifetimeMs: 9000,
        observationCount: 4,
        closeReason: 'edge_dropped',
        maxNetEdge: '0.031',
        minNetEdge: '0.011',
        maxScore: 93,
        minScore: 74,
        edgeAt500ms: '0.025',
        edgeAt1000ms: '0.02',
        edgeAt3000ms: '0.016',
        edgeAt5000ms: '0.012',
        edgeAt10000ms: null,
      },
    },
  ],
  meta: {
    page: 1,
    limit: 25,
    total: 1,
    totalPages: 1,
    metrics: historyMetrics,
  },
};

const historyObservations: OpportunityObservationListResponse = {
  data: [
    {
      observedAt: new Date().toISOString(),
      netEdge: '0.026',
      score: 91,
      grade: 'A',
      bestAskYes: '0.48',
      bestAskNo: '0.49',
      askYesAvg: '0.48',
      askNoAvg: '0.49',
      liquidityUsd: '100',
      expectedNetProfitUsd: '2.63',
      executionConfidence: '0.88',
      persistenceConfidence: '0.84',
      profitabilityRank: '1.33',
      riskAdjustedProfitabilityRank: '0.94',
      edgeAfter500msEstimate: '0.0214',
      edgeAfter1000msEstimate: '0.0178',
      slippageEstimateBps: 14,
      bookInstabilityScore: '0.18',
      fillConcentrationScore: '0.42',
      liquidityFillRatio: '1',
      priceDegradationBps: 4,
      persistenceMs: 1200,
      dataAgeMs: 100,
      stale: false,
    },
  ],
  meta: {
    page: 1,
    limit: 100,
    total: 1,
    totalPages: 1,
  },
};

const repository = {
  listOpportunities: (query: OpportunityQuery): Promise<OpportunityListResponse> => {
    lastOpportunityQuery = query;

    return Promise.resolve({
      data: [mockOpportunity],
      meta: {
        page: query.page ?? 1,
        limit: query.limit ?? 25,
        total: 1,
        totalPages: 1,
        metrics: {
          detected: 1,
          topScore: 91,
          gradeA: 1,
          avgNetEdge: '0.026',
        },
      },
    });
  },
  getOpportunityById: (id: string): Promise<OpportunityRecord | null> =>
    Promise.resolve(id === 'opp-1' ? mockOpportunity : null),
  listHistory: (query: HistoricalSignalQuery): Promise<HistoricalSignalListResponse> => {
    lastHistoryQuery = query;
    return Promise.resolve(historyResponse);
  },
  getHistoryById: (id: string): Promise<OpportunityRecord | null> =>
    Promise.resolve(id === 'opp-1' ? (historyResponse.data[0] ?? null) : null),
  listHistoryObservations: (
    id: string,
    query: { page?: number; limit?: number },
  ): Promise<OpportunityObservationListResponse> => {
    lastHistoryObservationQuery = { id, ...query };
    return Promise.resolve({
      ...historyObservations,
      meta: {
        page: query.page ?? 1,
        limit: query.limit ?? 100,
        total: historyObservations.meta.total,
        totalPages: historyObservations.meta.totalPages,
      },
    });
  },
  getHistoryMetrics: (): Promise<HistoricalSignalMetrics> => Promise.resolve(historyMetrics),
  listThemes: (): Promise<ThemeDistributionItem[]> => Promise.resolve([{ theme: 'Engineering', count: 1 }]),
  listGradeDistribution: (): Promise<GradeDistributionItem[]> => Promise.resolve([{ grade: 'A', count: 1 }]),
  listAlerts: (): Promise<AlertEventRecord[]> => Promise.resolve([]),
  listLatestHealthChecks: (): Promise<HealthSnapshot[]> => Promise.resolve([]),
};

const appPromise = buildApp({ repository, publicConfig });

afterAll(async () => {
  const app = await appPromise;
  await app.close();
});

describe('API app', () => {
  it('returns filtered opportunities with pagination metadata', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/opportunities?grades=A,B&limit=25',
    });
    const body: OpportunityListResponse = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(body.meta.totalPages).toBe(1);
    expect(lastOpportunityQuery?.grades).toEqual(['A', 'B']);
    expect(lastOpportunityQuery?.limit).toBe(25);
  });

  it('applies live-dashboard defaults when filters are omitted', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/opportunities',
    });

    expect(response.statusCode).toBe(200);
    expect(lastOpportunityQuery).toMatchObject({
      grades: ['A', 'B'],
      minNetEdge: 0.1,
      activeOnly: true,
      freshOnly: true,
      sort: 'risk_adjusted_profitability_rank_desc',
      page: 1,
      limit: 25,
    });
  });

  it('returns 404 on unknown opportunity', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/opportunities/unknown',
    });

    expect(response.statusCode).toBe(404);
  });

  it('returns paginated signal history with filters', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/history?grades=A,B&minDurationMs=3000&sort=duration_desc',
    });
    const body: HistoricalSignalListResponse = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.data).toHaveLength(1);
    expect(lastHistoryQuery).toMatchObject({
      grades: ['A', 'B'],
      minDurationMs: 3000,
      sort: 'duration_desc',
      page: 1,
      limit: 25,
    });
  });

  it('returns historical metrics endpoint', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/history/metrics?grades=A&minNetEdge=0.1',
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(historyMetrics);
  });

  it('returns paginated historical observations', async () => {
    const app = await appPromise;
    const response = await app.inject({
      method: 'GET',
      url: '/api/history/opp-1/observations?page=1&limit=50',
    });
    const body: OpportunityObservationListResponse = response.json();

    expect(response.statusCode).toBe(200);
    expect(body.meta.limit).toBe(50);
    expect(lastHistoryObservationQuery).toEqual({ id: 'opp-1', page: 1, limit: 50 });
  });
});
