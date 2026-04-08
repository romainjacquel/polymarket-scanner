import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import sensible from '@fastify/sensible';
import { z } from 'zod';

import { createLogger } from '@polymarket-scanner/logger';
import type {
  AlertEventRecord,
  DiagnosticsConfigResponse,
  DiagnosticsDistributionResponse,
  DiagnosticsFunnelResponse,
  DiagnosticsHistoryQuery,
  DiagnosticsHistoryResponse,
  DiagnosticsPaginationQuery,
  DiagnosticsProfileResponse,
  DiagnosticsRejectionResponse,
  DiagnosticsThemeResponse,
  GradeDistributionItem,
  HealthSnapshot,
  HistoricalSignalListResponse,
  HistoricalSignalMetrics,
  HistoricalSignalQuery,
  OpportunityGrade,
  OpportunityListResponse,
  OpportunityObservationListResponse,
  OpportunityQuery,
  OpportunityRecord,
  PublicConfig,
  ThemeDistributionItem,
} from '@polymarket-scanner/types';

const querySchema = z.object({
  theme: z.string().optional(),
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'Z']).optional(),
  grades: z.union([z.string(), z.array(z.string())]).optional(),
  minScore: z.coerce.number().int().optional(),
  minNetEdge: z.coerce.number().optional(),
  targetSize: z.coerce.number().optional(),
  activeOnly: z.coerce.boolean().optional(),
  stale: z.coerce.boolean().optional(),
  freshOnly: z.coerce.boolean().optional(),
  sort: z
    .enum([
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
    ])
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
});

const historyQuerySchema = z.object({
  theme: z.string().optional(),
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'Z']).optional(),
  grades: z.union([z.string(), z.array(z.string())]).optional(),
  minScore: z.coerce.number().int().optional(),
  maxScore: z.coerce.number().int().optional(),
  minNetEdge: z.coerce.number().optional(),
  maxNetEdge: z.coerce.number().optional(),
  minDurationMs: z.coerce.number().int().nonnegative().optional(),
  maxDurationMs: z.coerce.number().int().nonnegative().optional(),
  profitableDurationMs: z.coerce.number().int().nonnegative().optional(),
  targetSize: z.coerce.number().optional(),
  status: z.enum(['open', 'closed', 'cooldown', 'rejected']).optional(),
  sort: z
    .enum([
      'risk_adjusted_profitability_rank_desc',
      'duration_desc',
      'max_edge_desc',
      'expected_profit_desc',
      'detected_at_desc',
    ])
    .optional(),
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
});

const diagnosticsPaginationSchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  profile: z.enum(['all', 'production', 'relaxed', 'research']).optional(),
  runId: z.string().optional(),
});

const diagnosticsHistorySchema = diagnosticsPaginationSchema.extend({
  startDate: z.string().datetime().optional(),
  endDate: z.string().datetime().optional(),
});

const supportedGrades = new Set<OpportunityGrade>(['A', 'B', 'C', 'D', 'E', 'F', 'Z']);

function parseGradesInput(value: string | string[] | undefined): OpportunityGrade[] | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = (Array.isArray(value) ? value : value.split(','))
    .flatMap((entry) => entry.split(','))
    .map((entry) => entry.trim().toUpperCase())
    .filter((entry): entry is OpportunityGrade => supportedGrades.has(entry as OpportunityGrade));

  return normalized.length > 0 ? normalized : undefined;
}

function toDiagnosticsPaginationQuery(
  parsed: z.infer<typeof diagnosticsPaginationSchema>,
): DiagnosticsPaginationQuery {
  const query: DiagnosticsPaginationQuery = {};

  if (parsed.page !== undefined) query.page = parsed.page;
  if (parsed.limit !== undefined) query.limit = parsed.limit;
  if (parsed.profile !== undefined) query.profile = parsed.profile;
  if (parsed.runId !== undefined) query.runId = parsed.runId;

  return query;
}

function toDiagnosticsHistoryQuery(
  parsed: z.infer<typeof diagnosticsHistorySchema>,
): DiagnosticsHistoryQuery {
  const query: DiagnosticsHistoryQuery = toDiagnosticsPaginationQuery(parsed);

  if (parsed.startDate !== undefined) query.startDate = parsed.startDate;
  if (parsed.endDate !== undefined) query.endDate = parsed.endDate;

  return query;
}

export interface ApiRepository {
  listOpportunities(query: OpportunityQuery): Promise<OpportunityListResponse>;
  getOpportunityById(id: string): Promise<OpportunityRecord | null>;
  listHistory(query: HistoricalSignalQuery): Promise<HistoricalSignalListResponse>;
  getHistoryById(id: string): Promise<OpportunityRecord | null>;
  listHistoryObservations(
    id: string,
    query: { page?: number; limit?: number },
  ): Promise<OpportunityObservationListResponse>;
  getHistoryMetrics(query: HistoricalSignalQuery): Promise<HistoricalSignalMetrics>;
  listThemes(): Promise<ThemeDistributionItem[]>;
  listGradeDistribution(): Promise<GradeDistributionItem[]>;
  listAlerts(limit?: number): Promise<AlertEventRecord[]>;
  listLatestHealthChecks(): Promise<HealthSnapshot[]>;
  getDiagnosticsFunnel(): Promise<DiagnosticsFunnelResponse>;
  listDiagnosticsRejections(query: DiagnosticsPaginationQuery): Promise<DiagnosticsRejectionResponse>;
  getDiagnosticsProfiles(runId?: string): Promise<DiagnosticsProfileResponse>;
  listDiagnosticsThemes(query: DiagnosticsPaginationQuery): Promise<DiagnosticsThemeResponse>;
  listDiagnosticsHistory(query: DiagnosticsHistoryQuery): Promise<DiagnosticsHistoryResponse>;
  getDiagnosticsDistributions(query: DiagnosticsPaginationQuery): Promise<DiagnosticsDistributionResponse>;
}

export async function buildApp(input: {
  repository: ApiRepository;
  publicConfig: PublicConfig;
  diagnosticsConfig: DiagnosticsConfigResponse;
}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
  });
  const logger = createLogger({ service: 'api' });

  await app.register(cors, {
    origin: true,
  });
  await app.register(sensible);

  app.get('/healthz', () => ({ ok: true }));

  app.get('/api/opportunities', (request) => {
    const parsed = querySchema.parse(request.query);
    const query: OpportunityQuery = {
      grades: parsed.grade ? [parsed.grade] : parseGradesInput(parsed.grades) ?? input.publicConfig.defaultDisplayGrades,
      minNetEdge: parsed.minNetEdge ?? input.publicConfig.minDisplayNetEdgeBps / 100,
      activeOnly: parsed.activeOnly ?? true,
      sort: parsed.sort ?? input.publicConfig.defaultSort,
      page: parsed.page ?? 1,
      limit: Math.min(parsed.limit ?? parsed.pageSize ?? input.publicConfig.defaultPageSize, input.publicConfig.maxPageSize),
    };

    if (parsed.theme) query.theme = parsed.theme;
    if (parsed.minScore !== undefined) query.minScore = parsed.minScore;
    if (parsed.targetSize !== undefined) query.targetSize = parsed.targetSize;
    if (parsed.stale !== undefined) query.stale = parsed.stale;
    if (parsed.stale === undefined) {
      query.freshOnly = parsed.freshOnly ?? true;
    }
    if (parsed.activeOnly !== undefined) query.activeOnly = parsed.activeOnly;

    return input.repository.listOpportunities(query);
  });

  app.get('/api/opportunities/:id', async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const opportunity = await input.repository.getOpportunityById(params.id);

    if (!opportunity) {
      return reply.status(404).send({ message: 'Opportunity not found' });
    }

    return opportunity;
  });

  app.get('/api/history', (request) => {
    const parsed = historyQuerySchema.parse(request.query);
    const query: HistoricalSignalQuery = {
      page: parsed.page ?? 1,
      limit: Math.min(parsed.limit ?? input.publicConfig.defaultPageSize, input.publicConfig.maxPageSize),
      sort: parsed.sort ?? 'risk_adjusted_profitability_rank_desc',
    };
    const grades = parsed.grade ? [parsed.grade] : parseGradesInput(parsed.grades);

    if (grades) query.grades = grades;
    if (parsed.theme) query.theme = parsed.theme;
    if (parsed.minScore !== undefined) query.minScore = parsed.minScore;
    if (parsed.maxScore !== undefined) query.maxScore = parsed.maxScore;
    if (parsed.minNetEdge !== undefined) query.minNetEdge = parsed.minNetEdge;
    if (parsed.maxNetEdge !== undefined) query.maxNetEdge = parsed.maxNetEdge;
    if (parsed.minDurationMs !== undefined) query.minDurationMs = parsed.minDurationMs;
    if (parsed.maxDurationMs !== undefined) query.maxDurationMs = parsed.maxDurationMs;
    if (parsed.profitableDurationMs !== undefined) query.profitableDurationMs = parsed.profitableDurationMs;
    if (parsed.targetSize !== undefined) query.targetSize = parsed.targetSize;
    if (parsed.status !== undefined) query.status = parsed.status;
    if (parsed.startDate) query.startDate = parsed.startDate;
    if (parsed.endDate) query.endDate = parsed.endDate;

    return input.repository.listHistory(query);
  });

  app.get('/api/history/metrics', (request) => {
    const parsed = historyQuerySchema.parse(request.query);
    const query: HistoricalSignalQuery = {};
    const grades = parsed.grade ? [parsed.grade] : parseGradesInput(parsed.grades);

    if (grades) query.grades = grades;
    if (parsed.sort) query.sort = parsed.sort;
    if (parsed.theme) query.theme = parsed.theme;
    if (parsed.minScore !== undefined) query.minScore = parsed.minScore;
    if (parsed.maxScore !== undefined) query.maxScore = parsed.maxScore;
    if (parsed.minNetEdge !== undefined) query.minNetEdge = parsed.minNetEdge;
    if (parsed.maxNetEdge !== undefined) query.maxNetEdge = parsed.maxNetEdge;
    if (parsed.minDurationMs !== undefined) query.minDurationMs = parsed.minDurationMs;
    if (parsed.maxDurationMs !== undefined) query.maxDurationMs = parsed.maxDurationMs;
    if (parsed.profitableDurationMs !== undefined) query.profitableDurationMs = parsed.profitableDurationMs;
    if (parsed.targetSize !== undefined) query.targetSize = parsed.targetSize;
    if (parsed.status !== undefined) query.status = parsed.status;
    if (parsed.startDate) query.startDate = parsed.startDate;
    if (parsed.endDate) query.endDate = parsed.endDate;

    return input.repository.getHistoryMetrics(query);
  });

  app.get('/api/history/:id', async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const history = await input.repository.getHistoryById(params.id);

    if (!history) {
      return reply.status(404).send({ message: 'Signal history not found' });
    }

    return history;
  });

  app.get('/api/history/:id/observations', async (request, reply) => {
    const params = z.object({ id: z.string() }).parse(request.params);
    const query = paginationSchema.parse(request.query);
    const history = await input.repository.getHistoryById(params.id);

    if (!history) {
      return reply.status(404).send({ message: 'Signal history not found' });
    }

    const pagination: { page?: number; limit?: number } = {};

    if (query.page !== undefined) pagination.page = query.page;
    if (query.limit !== undefined) pagination.limit = query.limit;

    return input.repository.listHistoryObservations(params.id, pagination);
  });

  app.get('/api/themes', () => input.repository.listThemes());
  app.get('/api/grades', () => input.repository.listGradeDistribution());
  app.get('/api/alerts', () => input.repository.listAlerts(100));
  app.get('/api/health', () => input.repository.listLatestHealthChecks());
  app.get('/api/config/public', () => input.publicConfig);
  app.get('/api/diagnostics/funnel', () => input.repository.getDiagnosticsFunnel());
  app.get('/api/diagnostics/rejections', (request) => {
    const parsed = diagnosticsPaginationSchema.parse(request.query);
    return input.repository.listDiagnosticsRejections(toDiagnosticsPaginationQuery(parsed));
  });
  app.get('/api/diagnostics/profiles', (request) => {
    const parsed = z.object({ runId: z.string().optional() }).parse(request.query);
    return input.repository.getDiagnosticsProfiles(parsed.runId);
  });
  app.get('/api/diagnostics/themes', (request) => {
    const parsed = diagnosticsPaginationSchema.parse(request.query);
    return input.repository.listDiagnosticsThemes(toDiagnosticsPaginationQuery(parsed));
  });
  app.get('/api/diagnostics/history', (request) => {
    const parsed = diagnosticsHistorySchema.parse(request.query);
    return input.repository.listDiagnosticsHistory(toDiagnosticsHistoryQuery(parsed));
  });
  app.get('/api/diagnostics/distributions', (request) => {
    const parsed = diagnosticsPaginationSchema.parse(request.query);
    return input.repository.getDiagnosticsDistributions(toDiagnosticsPaginationQuery(parsed));
  });
  app.get('/api/diagnostics/config', () => input.diagnosticsConfig);

  app.setErrorHandler((error, _request, reply) => {
    logger.error({ error }, 'API request failed');
    if (error instanceof z.ZodError) {
      return reply.status(400).send(error.flatten());
    }

    return reply.internalServerError('Internal server error');
  });

  return app;
}
