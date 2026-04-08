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
  OpportunityListResponse,
  OpportunityObservationListResponse,
  OpportunityQuery,
  OpportunityRecord,
  PublicConfig,
  ThemeDistributionItem,
} from '@polymarket-scanner/types';

const apiBaseUrl = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api';

function buildQuery(query: object): string {
  const searchParams = new URLSearchParams();

  Object.entries(query as Record<string, unknown>).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) {
        searchParams.set(key, value.join(','));
        return;
      }

      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        searchParams.set(key, String(value));
      }
    }
  });

  const serialized = searchParams.toString();
  return serialized ? `?${serialized}` : '';
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${apiBaseUrl}${path}`);

  if (!response.ok) {
    throw new Error(`API error ${response.status}`);
  }

  return (await response.json()) as T;
}

export const api = {
  getPublicConfig: () => getJson<PublicConfig>('/config/public'),
  getOpportunities: (query: OpportunityQuery) =>
    getJson<OpportunityListResponse>(`/opportunities${buildQuery(query)}`),
  getOpportunity: (id: string) => getJson<OpportunityRecord>(`/opportunities/${id}`),
  getHistory: (query: HistoricalSignalQuery) =>
    getJson<HistoricalSignalListResponse>(`/history${buildQuery(query)}`),
  getHistorySignal: (id: string) => getJson<OpportunityRecord>(`/history/${id}`),
  getHistoryObservations: (id: string, query: { page?: number; limit?: number } = {}) =>
    getJson<OpportunityObservationListResponse>(`/history/${id}/observations${buildQuery(query)}`),
  getHistoryMetrics: (query: HistoricalSignalQuery) =>
    getJson<HistoricalSignalMetrics>(`/history/metrics${buildQuery(query)}`),
  getThemes: () => getJson<ThemeDistributionItem[]>('/themes'),
  getGrades: () => getJson<GradeDistributionItem[]>('/grades'),
  getAlerts: () => getJson<AlertEventRecord[]>('/alerts'),
  getHealth: () => getJson<HealthSnapshot[]>('/health'),
  getDiagnosticsFunnel: () => getJson<DiagnosticsFunnelResponse>('/diagnostics/funnel'),
  getDiagnosticsRejections: (query: DiagnosticsPaginationQuery) =>
    getJson<DiagnosticsRejectionResponse>(`/diagnostics/rejections${buildQuery(query)}`),
  getDiagnosticsProfiles: (runId?: string) =>
    getJson<DiagnosticsProfileResponse>(`/diagnostics/profiles${buildQuery({ runId })}`),
  getDiagnosticsThemes: (query: DiagnosticsPaginationQuery) =>
    getJson<DiagnosticsThemeResponse>(`/diagnostics/themes${buildQuery(query)}`),
  getDiagnosticsHistory: (query: DiagnosticsHistoryQuery) =>
    getJson<DiagnosticsHistoryResponse>(`/diagnostics/history${buildQuery(query)}`),
  getDiagnosticsDistributions: (query: DiagnosticsPaginationQuery = {}) =>
    getJson<DiagnosticsDistributionResponse>(`/diagnostics/distributions${buildQuery(query)}`),
  getDiagnosticsConfig: () => getJson<DiagnosticsConfigResponse>('/diagnostics/config'),
};
