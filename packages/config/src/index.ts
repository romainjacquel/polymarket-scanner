import { z } from 'zod';

import {
  opportunityGrades,
  type DiagnosticsConfigResponse,
  type DiagnosticsThresholdProfile,
  type OpportunityGrade,
  type OpportunitySort,
  type PublicConfig,
} from '@polymarket-scanner/types';

const booleanish = z
  .union([z.boolean(), z.string()])
  .transform((value) => {
    if (typeof value === 'boolean') {
      return value;
    }

    return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
  });

const numericStringArray = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  );

const gradeSchema = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'Z']);
const opportunitySortSchema = z.enum([
  'risk_adjusted_profitability_rank_desc',
  'profitability_rank_desc',
  'expected_profit_desc',
  'execution_confidence_desc',
  'score_desc',
  'score_asc',
  'detected_at_desc',
  'detected_at_asc',
  'net_edge_desc',
  'net_edge_asc',
]);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  WEB_PORT: z.coerce.number().int().positive().default(5173),
  API_BASE_URL: z.string().url().default('http://localhost:3000'),
  WEB_APP_URL: z.string().url().default('http://localhost:5173'),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  POLYMARKET_GAMMA_API_URL: z.string().url().default('https://gamma-api.polymarket.com'),
  POLYMARKET_CLOB_API_URL: z.string().url().default('https://clob.polymarket.com'),
  POLYMARKET_WS_URL: z
    .string()
    .url()
    .default('wss://ws-subscriptions-clob.polymarket.com/ws/market'),
  ENABLE_POLYMARKET_WS: booleanish.default(true),
  BOOK_WS_MAX_ASSETS: z.coerce.number().int().positive().default(400),

  SCANNER_MARKET_LIMIT: z.coerce.number().int().positive().default(1000),
  SCANNER_INTERVAL_MS: z.coerce.number().int().positive().default(10_000),
  SCAN_TARGET_SIZES: numericStringArray.default('50,100,250,500'),
  MIN_NET_EDGE_BPS: z.coerce.number().int().nonnegative().default(20),
  MIN_DISPLAY_NET_EDGE_BPS: z.coerce.number().int().nonnegative().default(10),
  MIN_REAL_EDGE_BPS: z.coerce.number().int().nonnegative().optional(),
  MIN_PERSISTED_NET_EDGE_BPS: z.coerce.number().int().nonnegative().default(5),
  MIN_PERSISTENCE_MS: z.coerce.number().int().nonnegative().default(3000),
  MAX_DATA_AGE_MS: z.coerce.number().int().positive().default(2000),
  ROUNDING_BUFFER_BPS: z.coerce.number().int().nonnegative().default(5),
  STALE_DATA_BUFFER_BPS: z.coerce.number().int().nonnegative().default(5),
  BOOK_DRIFT_BUFFER_BPS: z.coerce.number().int().nonnegative().default(10),
  OBSERVATION_MIN_INTERVAL_MS: z.coerce.number().int().positive().default(1000),
  OBSERVATION_MIN_EDGE_DELTA_BPS: z.coerce.number().int().nonnegative().default(5),
  OBSERVATION_MIN_SCORE_DELTA: z.coerce.number().int().nonnegative().default(3),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
  REQUEST_RETRIES: z.coerce.number().int().nonnegative().default(2),
  CIRCUIT_BREAKER_THRESHOLD: z.coerce.number().int().positive().default(5),
  CIRCUIT_BREAKER_COOLDOWN_MS: z.coerce.number().int().positive().default(15000),

  EMAIL_PROVIDER: z.enum(['smtp', 'resend']).default('smtp'),
  EMAIL_FROM: z.string().email(),
  EMAIL_TO: z.string().min(1),
  SMTP_HOST: z.string().optional().default('mailhog'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  RESEND_API_KEY: z.string().optional(),

  ENABLE_EMAIL_ALERTS: booleanish.default(true),
  ALERT_MIN_GRADE_EMAIL: gradeSchema.default('A'),
  ALERT_COOLDOWN_SECONDS: z.coerce.number().int().nonnegative().default(300),
  MIN_ALERT_NET_EDGE_BPS: z.coerce.number().int().nonnegative().default(15),
  MIN_ALERT_EXPECTED_PROFIT_USD: z.coerce.number().nonnegative().default(2),
  MIN_ALERT_EXECUTION_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.65),
  MIN_ALERT_PERSISTENCE_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.6),
  MIN_ALERT_MARKET_QUALITY: z.coerce.number().min(0).max(1).default(0.5),

  ENABLE_AUTOTRADING: booleanish.default(false),
  AUTOTRADE_DRY_RUN: booleanish.default(true),
  AUTOTRADE_MIN_GRADE: gradeSchema.default('A'),
  AUTOTRADE_MAX_POSITION_USDC: z.coerce.number().nonnegative().default(0),
  AUTOTRADE_MAX_POSITION_PER_MARKET_USDC: z.coerce.number().nonnegative().default(0),

  ANALYTICS_REFRESH_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
  ANALYTICS_LOOKBACK_HOURS: z.coerce.number().int().positive().default(168),
  ENABLE_DIAGNOSTICS: booleanish.default(false),
  ENABLE_RELAXED_SHADOW_EVALUATION: booleanish.default(true),
  ENABLE_RESEARCH_SHADOW_EVALUATION: booleanish.default(true),
  DIAGNOSTICS_PERSIST_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
  DIAGNOSTICS_SAMPLE_LIMIT: z.coerce.number().int().positive().default(50),

  UI_DEFAULT_SORT: opportunitySortSchema.default('risk_adjusted_profitability_rank_desc'),
  UI_DEFAULT_GRADE_RANGE: z.string().default('A,B'),
  DEFAULT_PAGE_SIZE: z.coerce.number().int().positive().default(25),
  MAX_PAGE_SIZE: z.coerce.number().int().positive().default(100),
});

export type AppConfig = ReturnType<typeof loadConfig>;

let cachedConfig: AppConfig | undefined;

export function loadConfig(environment: NodeJS.ProcessEnv = process.env) {
  const parsed = envSchema.parse(environment);
  const recipients = parsed.EMAIL_TO.split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  const [gradeStart = 'A', gradeEnd = 'Z'] = parsed.UI_DEFAULT_GRADE_RANGE.split(',').map((entry) =>
    entry.trim(),
  ) as OpportunityGrade[];
  const startIndex = opportunityGrades.indexOf(gradeStart);
  const endIndex = opportunityGrades.indexOf(gradeEnd);
  const defaultDisplayGrades: OpportunityGrade[] =
    startIndex >= 0 && endIndex >= startIndex
      ? opportunityGrades.slice(startIndex, endIndex + 1)
      : ['A', 'B'];
  const minRealEdgeBps = parsed.MIN_REAL_EDGE_BPS ?? parsed.MIN_NET_EDGE_BPS;
  const diagnosticsBaseRankThreshold =
    parsed.MIN_ALERT_EXPECTED_PROFIT_USD *
    parsed.MIN_ALERT_EXECUTION_CONFIDENCE *
    parsed.MIN_ALERT_PERSISTENCE_CONFIDENCE *
    parsed.MIN_ALERT_MARKET_QUALITY *
    0.5;

  return {
    nodeEnv: parsed.NODE_ENV,
    isDevelopment: parsed.NODE_ENV === 'development',
    isTest: parsed.NODE_ENV === 'test',
    ports: {
      api: parsed.PORT,
      web: parsed.WEB_PORT,
    },
    urls: {
      apiBaseUrl: parsed.API_BASE_URL,
      webAppUrl: parsed.WEB_APP_URL,
    },
    database: {
      url: parsed.DATABASE_URL,
    },
    redis: {
      url: parsed.REDIS_URL,
    },
    polymarket: {
      gammaApiUrl: parsed.POLYMARKET_GAMMA_API_URL,
      clobApiUrl: parsed.POLYMARKET_CLOB_API_URL,
      wsUrl: parsed.POLYMARKET_WS_URL,
      wsEnabled: parsed.ENABLE_POLYMARKET_WS,
      wsMaxAssets: parsed.BOOK_WS_MAX_ASSETS,
      requestTimeoutMs: parsed.REQUEST_TIMEOUT_MS,
      requestRetries: parsed.REQUEST_RETRIES,
      circuitBreakerThreshold: parsed.CIRCUIT_BREAKER_THRESHOLD,
      circuitBreakerCooldownMs: parsed.CIRCUIT_BREAKER_COOLDOWN_MS,
    },
    scan: {
      marketLimit: parsed.SCANNER_MARKET_LIMIT,
      intervalMs: parsed.SCANNER_INTERVAL_MS,
      targetSizesUsd: parsed.SCAN_TARGET_SIZES,
      minNetEdgeBps: minRealEdgeBps,
      minDisplayNetEdgeBps: parsed.MIN_DISPLAY_NET_EDGE_BPS,
      minRealEdgeBps,
      minPersistenceMs: parsed.MIN_PERSISTENCE_MS,
      maxDataAgeMs: parsed.MAX_DATA_AGE_MS,
      roundingBufferBps: parsed.ROUNDING_BUFFER_BPS,
      staleDataBufferBps: parsed.STALE_DATA_BUFFER_BPS,
      bookDriftBufferBps: parsed.BOOK_DRIFT_BUFFER_BPS,
    },
    history: {
      minPersistedNetEdgeBps: parsed.MIN_PERSISTED_NET_EDGE_BPS,
      observationMinIntervalMs: parsed.OBSERVATION_MIN_INTERVAL_MS,
      observationMinEdgeDeltaBps: parsed.OBSERVATION_MIN_EDGE_DELTA_BPS,
      observationMinScoreDelta: parsed.OBSERVATION_MIN_SCORE_DELTA,
    },
    alerting: {
      enabled: parsed.ENABLE_EMAIL_ALERTS,
      minGradeForEmail: parsed.ALERT_MIN_GRADE_EMAIL,
      cooldownSeconds: parsed.ALERT_COOLDOWN_SECONDS,
      minNetEdgeBps: parsed.MIN_ALERT_NET_EDGE_BPS,
      minExpectedProfitUsd: parsed.MIN_ALERT_EXPECTED_PROFIT_USD,
      minExecutionConfidence: parsed.MIN_ALERT_EXECUTION_CONFIDENCE,
      minPersistenceConfidence: parsed.MIN_ALERT_PERSISTENCE_CONFIDENCE,
      minMarketQuality: parsed.MIN_ALERT_MARKET_QUALITY,
    },
    email: {
      provider: parsed.EMAIL_PROVIDER,
      from: parsed.EMAIL_FROM,
      recipients,
      smtp: {
        host: parsed.SMTP_HOST,
        port: parsed.SMTP_PORT,
        user: parsed.SMTP_USER,
        pass: parsed.SMTP_PASS,
      },
      resendApiKey: parsed.RESEND_API_KEY,
    },
    execution: {
      enabled: parsed.ENABLE_AUTOTRADING,
      dryRun: parsed.AUTOTRADE_DRY_RUN,
      minGrade: parsed.AUTOTRADE_MIN_GRADE,
      maxPositionUsd: parsed.AUTOTRADE_MAX_POSITION_USDC,
      maxPositionPerMarketUsd: parsed.AUTOTRADE_MAX_POSITION_PER_MARKET_USDC,
    },
    analytics: {
      refreshIntervalMs: parsed.ANALYTICS_REFRESH_INTERVAL_MS,
      lookbackHours: parsed.ANALYTICS_LOOKBACK_HOURS,
    },
    diagnostics: {
      enabled: parsed.ENABLE_DIAGNOSTICS,
      relaxedShadowEnabled: parsed.ENABLE_RELAXED_SHADOW_EVALUATION,
      researchShadowEnabled: parsed.ENABLE_RESEARCH_SHADOW_EVALUATION,
      persistIntervalMs: parsed.DIAGNOSTICS_PERSIST_INTERVAL_MS,
      sampleLimit: parsed.DIAGNOSTICS_SAMPLE_LIMIT,
      profiles: {
        production: {
          profile: 'production',
          label: 'Production',
          enabled: true,
          minDisplayNetEdgeBps: parsed.MIN_DISPLAY_NET_EDGE_BPS,
          minExpectedProfitUsd: parsed.MIN_ALERT_EXPECTED_PROFIT_USD,
          minPersistenceMs: parsed.MIN_PERSISTENCE_MS,
          minGrade: 'B' as OpportunityGrade,
          minExecutionConfidence: parsed.MIN_ALERT_EXECUTION_CONFIDENCE,
          minPersistenceConfidence: parsed.MIN_ALERT_PERSISTENCE_CONFIDENCE,
          minMarketQuality: parsed.MIN_ALERT_MARKET_QUALITY,
          minRiskAdjustedProfitabilityRank: diagnosticsBaseRankThreshold,
        } satisfies DiagnosticsThresholdProfile,
        relaxed: {
          profile: 'relaxed',
          label: 'Relaxed',
          enabled: parsed.ENABLE_RELAXED_SHADOW_EVALUATION,
          minDisplayNetEdgeBps: Math.max(0, Math.floor(parsed.MIN_DISPLAY_NET_EDGE_BPS * 0.5)),
          minExpectedProfitUsd: Math.max(0.25, parsed.MIN_ALERT_EXPECTED_PROFIT_USD * 0.5),
          minPersistenceMs: Math.max(1000, Math.floor(parsed.MIN_PERSISTENCE_MS * 0.65)),
          minGrade: 'C' as OpportunityGrade,
          minExecutionConfidence: Math.max(0.2, parsed.MIN_ALERT_EXECUTION_CONFIDENCE - 0.15),
          minPersistenceConfidence: Math.max(0.2, parsed.MIN_ALERT_PERSISTENCE_CONFIDENCE - 0.15),
          minMarketQuality: Math.max(0.2, parsed.MIN_ALERT_MARKET_QUALITY - 0.15),
          minRiskAdjustedProfitabilityRank: Math.max(0.05, diagnosticsBaseRankThreshold * 0.5),
        } satisfies DiagnosticsThresholdProfile,
        research: {
          profile: 'research',
          label: 'Research',
          enabled: parsed.ENABLE_RESEARCH_SHADOW_EVALUATION,
          minDisplayNetEdgeBps: 0,
          minExpectedProfitUsd: 0,
          minPersistenceMs: 250,
          minGrade: 'C' as OpportunityGrade,
          minExecutionConfidence: 0.15,
          minPersistenceConfidence: 0.15,
          minMarketQuality: 0.15,
          minRiskAdjustedProfitabilityRank: 0.01,
        } satisfies DiagnosticsThresholdProfile,
      },
    },
    ui: {
      defaultSort: parsed.UI_DEFAULT_SORT as OpportunitySort,
      defaultGradeRange: [gradeStart, gradeEnd] as PublicConfig['defaultGradeRange'],
      defaultDisplayGrades,
      defaultPageSize: Math.min(parsed.DEFAULT_PAGE_SIZE, parsed.MAX_PAGE_SIZE),
      maxPageSize: parsed.MAX_PAGE_SIZE,
    },
  };
}

export function getConfig(): AppConfig {
  cachedConfig ??= loadConfig();
  return cachedConfig;
}

export function getPublicConfig(config = getConfig()): PublicConfig {
  return {
    defaultSort: config.ui.defaultSort,
    defaultGradeRange: config.ui.defaultGradeRange,
    defaultDisplayGrades: config.ui.defaultDisplayGrades,
    targetSizes: config.scan.targetSizesUsd,
    emailAlertsEnabled: config.alerting.enabled,
    maxDataAgeMs: config.scan.maxDataAgeMs,
    minPersistenceMs: config.scan.minPersistenceMs,
    minDisplayNetEdgeBps: config.scan.minDisplayNetEdgeBps,
    minRealEdgeBps: config.scan.minRealEdgeBps,
    minAlertExpectedProfitUsd: config.alerting.minExpectedProfitUsd,
    minAlertExecutionConfidence: config.alerting.minExecutionConfidence,
    minAlertPersistenceConfidence: config.alerting.minPersistenceConfidence,
    minAlertMarketQuality: config.alerting.minMarketQuality,
    defaultPageSize: config.ui.defaultPageSize,
    maxPageSize: config.ui.maxPageSize,
  };
}

export function getDiagnosticsConfig(config = getConfig()): DiagnosticsConfigResponse {
  return {
    enabled: config.diagnostics.enabled,
    relaxedShadowEnabled: config.diagnostics.relaxedShadowEnabled,
    researchShadowEnabled: config.diagnostics.researchShadowEnabled,
    persistIntervalMs: config.diagnostics.persistIntervalMs,
    sampleLimit: config.diagnostics.sampleLimit,
    maxDataAgeMs: config.scan.maxDataAgeMs,
    liveThresholds: {
      minDisplayNetEdgeBps: config.scan.minDisplayNetEdgeBps,
      minPersistedNetEdgeBps: config.history.minPersistedNetEdgeBps,
      minAlertNetEdgeBps: config.alerting.minNetEdgeBps,
      minAlertExpectedProfitUsd: config.alerting.minExpectedProfitUsd,
      minAlertExecutionConfidence: config.alerting.minExecutionConfidence,
      minAlertPersistenceConfidence: config.alerting.minPersistenceConfidence,
      minAlertMarketQuality: config.alerting.minMarketQuality,
      minPersistenceMs: config.scan.minPersistenceMs,
      maxDataAgeMs: config.scan.maxDataAgeMs,
      displayGrades: config.ui.defaultDisplayGrades,
      alertMinGrade: config.alerting.minGradeForEmail,
    },
    profiles: [
      config.diagnostics.profiles.production,
      config.diagnostics.profiles.relaxed,
      config.diagnostics.profiles.research,
    ],
  };
}
