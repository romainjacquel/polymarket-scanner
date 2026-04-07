export const opportunityGrades = ['A', 'B', 'C', 'D', 'E', 'F', 'Z'] as const;

export type OpportunityGrade = (typeof opportunityGrades)[number];
export type OpportunityStatus = 'open' | 'cooldown' | 'closed' | 'rejected';
export type OpportunityCloseReason =
  | 'edge_dropped'
  | 'liquidity_missing'
  | 'stale_data'
  | 'market_closed'
  | 'expired';
export type SortDirection = 'asc' | 'desc';
export type OpportunitySort =
  | 'risk_adjusted_profitability_rank_desc'
  | 'profitability_rank_desc'
  | 'expected_profit_desc'
  | 'execution_confidence_desc'
  | 'score_desc'
  | 'score_asc'
  | 'detected_at_desc'
  | 'detected_at_asc'
  | 'net_edge_desc'
  | 'net_edge_asc';
export type HistoricalSignalSort =
  | 'risk_adjusted_profitability_rank_desc'
  | 'duration_desc'
  | 'max_edge_desc'
  | 'expected_profit_desc'
  | 'detected_at_desc';

export interface PriceLevel {
  price: string;
  size: string;
}

export interface GammaMarketResponse {
  id: string;
  eventId?: string | null;
  question: string;
  slug?: string | null;
  category?: string | null;
  active?: boolean;
  closed?: boolean;
  archived?: boolean;
  enableOrderBook?: boolean;
  negRisk?: boolean;
  feesEnabled?: boolean;
  endDate?: string | null;
  tags?: string[] | null;
  outcomes?: string[] | string | null;
  clobTokenIds?: string[] | string | null;
  minimumTickSize?: string | null;
  orderPriceMinTickSize?: string | null;
  tokens?: Array<{
    tokenId?: string;
    token_id?: string;
    outcome?: string;
    price?: string;
  }> | null;
  events?: Array<{
    slug?: string;
    title?: string;
    category?: string;
  }> | null;
}

export interface GammaEventResponse {
  id: string;
  slug?: string | null;
  title?: string | null;
  category?: string | null;
  tags?: string[] | null;
}

export interface OrderBookSummary {
  market: string;
  assetId: string;
  timestamp: string;
  hash?: string;
  bids: PriceLevel[];
  asks: PriceLevel[];
  minOrderSize?: string;
  tickSize?: string;
}

export interface FeeRateResponse {
  baseFee: number;
}

export interface MarketTokenDescriptor {
  tokenId: string;
  outcome: string;
  minOrderSize?: string | null;
  tickSize?: string | null;
  feeRateBps?: number | null;
  tradable: boolean;
}

export interface NormalizedMarket {
  id: string;
  eventId?: string | null;
  question: string;
  slug?: string | null;
  category?: string | null;
  theme?: string | null;
  active: boolean;
  closed: boolean;
  archived: boolean;
  enableOrderBook: boolean;
  negRisk: boolean;
  feesEnabled: boolean;
  endDate?: string | null;
  tokens: MarketTokenDescriptor[];
}

export interface BookState extends OrderBookSummary {
  feeRateBps?: number | null;
  updatedAtMs: number;
  dataAgeMs: number;
  tradable: boolean;
}

export interface BookSignalMetrics {
  sampleCount: number;
  updateFrequencyHz: number;
  bestAskVolatilityBps: number;
  bestBidVolatilityBps: number;
  spreadBps: number;
  churnScore: number;
  lastUpdateAgeMs: number;
}

export interface ArbitrageComputationInput {
  market: NormalizedMarket;
  yesBook?: BookState | null;
  noBook?: BookState | null;
  targetSizeUsd: string;
  observedAtMs?: number;
  yesSignal?: BookSignalMetrics | null;
  noSignal?: BookSignalMetrics | null;
}

export interface OpportunityExecutionMetrics {
  expectedNetProfitUsd?: string | null;
  edgeAfter500msEstimate?: string | null;
  edgeAfter1000msEstimate?: string | null;
  slippageEstimateBps?: number | null;
  bookInstabilityScore?: string | null;
  fillConcentrationScore?: string | null;
  liquidityFillRatio?: string | null;
  priceDegradationBps?: number | null;
}

export interface OpportunityProfitabilityAssessment {
  executionConfidence?: string | null;
  persistenceConfidence?: string | null;
  liquidityQuality?: string | null;
  marketQuality?: string | null;
  historicalConversionScore?: string | null;
  profitabilityRank?: string | null;
  riskAdjustedProfitabilityRank?: string | null;
  riskPenaltyFactor?: string | null;
}

export interface HistoricalSignalProfile {
  bucketKey: string;
  sampleCount: number;
  conversionScore: string;
  falsePositiveRate: string;
  avgObservedLifetimeMs: number;
  profitableAfter500msRate: string;
  profitableAfter1000msRate: string;
  avgDecay500msBps?: string | null;
  avgDecay1000msBps?: string | null;
}

export interface OpportunityScoringContext {
  consecutiveObservations: number;
  previousOpportunity?: OpportunityRecord | null;
  historicalProfile?: HistoricalSignalProfile | null;
}

export interface ArbitrageComputationResult extends OpportunityExecutionMetrics {
  marketId: string;
  yesTokenId: string;
  noTokenId: string;
  strategy: 'binary_yes_no';
  targetSizeUsd: string;
  executable: boolean;
  stale: boolean;
  dataAgeMs: number;
  bestAskYes?: string | null;
  bestAskNo?: string | null;
  askYesAvg?: string | null;
  askNoAvg?: string | null;
  grossCost?: string | null;
  feeCost?: string | null;
  bufferCost?: string | null;
  netCost?: string | null;
  netEdge?: string | null;
  roi?: string | null;
  executableLiquidityUsd?: string | null;
  persistenceMs: number;
  consecutiveObservations?: number;
  reasons: string[];
  rejectedReasons: string[];
  reliabilityFlags: string[];
}

export interface OpportunityScoreBreakdownRecord {
  edgeScore: number;
  liquidityScore: number;
  reliabilityScore: number;
  persistenceScore: number;
  feeImpactScore: number;
  marketRiskScore: number;
}

export interface OpportunityScoreResult extends OpportunityProfitabilityAssessment {
  score: number;
  grade: OpportunityGrade;
  breakdown: OpportunityScoreBreakdownRecord;
  reasons: string[];
}

export interface OpportunityInitialSnapshot {
  grade: OpportunityGrade;
  score: number;
  grossCost?: string | null;
  netCost?: string | null;
  feeCost?: string | null;
  bufferCost?: string | null;
  netEdge?: string | null;
  expectedNetProfitUsd?: string | null;
  bestAskYes?: string | null;
  bestAskNo?: string | null;
  askYesAvg?: string | null;
  askNoAvg?: string | null;
  executableLiquidityUsd?: string | null;
  dataAgeMs?: number | null;
  profitabilityRank?: string | null;
  executionConfidence?: string | null;
  liquidityQuality?: string | null;
  marketQuality?: string | null;
}

export interface OpportunityLifecycleSummary {
  firstSeenAt: string;
  lastSeenAt?: string | null;
  totalLifetimeMs: number;
  observationCount: number;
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
}

export interface OpportunityRecord extends OpportunityExecutionMetrics, OpportunityProfitabilityAssessment {
  id: string;
  signalKey?: string;
  marketId: string;
  question: string;
  slug?: string | null;
  theme?: string | null;
  category?: string | null;
  active: boolean;
  closed: boolean;
  strategy: string;
  targetSizeUsd: string;
  askYesAvg?: string | null;
  askNoAvg?: string | null;
  grossCost?: string | null;
  feeCost?: string | null;
  bufferCost?: string | null;
  netCost?: string | null;
  netEdge?: string | null;
  roi?: string | null;
  executableLiquidityUsd?: string | null;
  persistenceMs: number;
  consecutiveObservations?: number;
  score: number;
  grade: OpportunityGrade;
  status: OpportunityStatus;
  closeReason?: OpportunityCloseReason | null;
  stale: boolean;
  reasons: string[];
  detectedAt: string;
  updatedAt: string;
  lastSeenAt?: string | null;
  totalLifetimeMs?: number;
  observationCount?: number;
  maxNetEdge?: string | null;
  minNetEdge?: string | null;
  maxScore?: number | null;
  minScore?: number | null;
  edgeAt500ms?: string | null;
  edgeAt1000ms?: string | null;
  edgeAt3000ms?: string | null;
  edgeAt5000ms?: string | null;
  edgeAt10000ms?: string | null;
  initialSnapshot?: OpportunityInitialSnapshot | null;
  lifecycle?: OpportunityLifecycleSummary | null;
  dataAgeMs?: number | null;
  bestAskYes?: string | null;
  bestAskNo?: string | null;
  scoreBreakdown?: OpportunityScoreBreakdownRecord | null;
  observations?: OpportunityObservationRecord[];
}

export interface OpportunityObservationRecord
  extends OpportunityExecutionMetrics,
    Pick<OpportunityProfitabilityAssessment, 'executionConfidence' | 'persistenceConfidence' | 'profitabilityRank' | 'riskAdjustedProfitabilityRank'> {
  observedAt: string;
  netEdge?: string | null;
  score?: number | null;
  grade?: OpportunityGrade | null;
  bestAskYes?: string | null;
  bestAskNo?: string | null;
  askYesAvg?: string | null;
  askNoAvg?: string | null;
  liquidityUsd?: string | null;
  persistenceMs?: number | null;
  dataAgeMs?: number | null;
  stale: boolean;
}

export type HistoricalSignalRecord = OpportunityRecord;

export interface HistoricalSignalQuery {
  theme?: string;
  grade?: OpportunityGrade;
  grades?: OpportunityGrade[];
  minScore?: number;
  maxScore?: number;
  minNetEdge?: number;
  maxNetEdge?: number;
  minDurationMs?: number;
  maxDurationMs?: number;
  profitableDurationMs?: number;
  targetSize?: number;
  status?: OpportunityStatus;
  sort?: HistoricalSignalSort;
  page?: number;
  limit?: number;
  startDate?: string;
  endDate?: string;
}

export interface HistoricalSignalMetrics {
  totalSignals: number;
  avgLifetimeMs: number;
  profitableOver1sRate: string;
  profitableOver3sRate: string;
  avgMaxEdge: string | null;
  bestTheme?: string | null;
  bestThemeAvgProfitabilityRank?: string | null;
}

export interface HistoricalSignalListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  metrics: HistoricalSignalMetrics;
}

export interface HistoricalSignalListResponse {
  data: HistoricalSignalRecord[];
  meta: HistoricalSignalListMeta;
}

export interface OpportunityObservationListResponse {
  data: OpportunityObservationRecord[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface AlertEventRecord {
  id: string;
  opportunityId: string;
  marketId: string;
  question: string;
  theme?: string | null;
  grade: OpportunityGrade;
  score: number;
  netEdge?: string | null;
  channel: string;
  recipient?: string | null;
  success: boolean;
  externalMessageId?: string | null;
  errorMessage?: string | null;
  sentAt: string;
}

export interface HealthSnapshot {
  service: string;
  status: 'ok' | 'warn' | 'error';
  checkedAt: string;
  details: Record<string, unknown>;
}

export interface PublicConfig {
  defaultSort: OpportunitySort;
  defaultGradeRange: [OpportunityGrade, OpportunityGrade];
  defaultDisplayGrades: OpportunityGrade[];
  targetSizes: string[];
  emailAlertsEnabled: boolean;
  maxDataAgeMs: number;
  minPersistenceMs: number;
  minDisplayNetEdgeBps: number;
  minRealEdgeBps: number;
  minAlertExpectedProfitUsd: number;
  minAlertExecutionConfidence: number;
  minAlertPersistenceConfidence: number;
  minAlertMarketQuality: number;
  defaultPageSize: number;
  maxPageSize: number;
}

export interface OpportunityQuery {
  theme?: string;
  grade?: OpportunityGrade;
  grades?: OpportunityGrade[];
  minScore?: number;
  minNetEdge?: number;
  targetSize?: number;
  activeOnly?: boolean;
  stale?: boolean;
  freshOnly?: boolean;
  sort?: OpportunitySort;
  page?: number;
  limit?: number;
  pageSize?: number;
}

export interface OpportunityListMetrics {
  detected: number;
  topScore: number;
  gradeA: number;
  avgNetEdge: string | null;
}

export interface OpportunityListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  metrics: OpportunityListMetrics;
}

export interface OpportunityListResponse {
  data: OpportunityRecord[];
  meta: OpportunityListMeta;
}

export interface ThemeDistributionItem {
  theme: string;
  count: number;
}

export interface GradeDistributionItem {
  grade: OpportunityGrade;
  count: number;
}

export interface SignalAnalyticsBucketRecord {
  bucketKey: string;
  theme?: string | null;
  category?: string | null;
  targetSizeBucket: string;
  edgeBucket: string;
  liquidityBucket: string;
  sampleCount: number;
  durableSampleCount: number;
  profitableAfter500msCount: number;
  profitableAfter1000msCount: number;
  avgExpectedProfitUsd?: string | null;
  avgObservedLifetimeMs?: string | null;
  avgDecay500msBps?: string | null;
  avgDecay1000msBps?: string | null;
  falsePositiveRate?: string | null;
  conversionScore?: string | null;
  updatedAt: string;
}

export interface AlertEmailPayload {
  opportunityId: string;
  uiBaseUrl: string;
  market: string;
  theme?: string | null;
  grade: OpportunityGrade;
  score: number;
  targetSizeUsd: string;
  netEdge?: string | null;
  feeCost?: string | null;
  expectedNetProfitUsd?: string | null;
  persistenceMs: number;
  detectedAt: string;
  reasons: string[];
}
