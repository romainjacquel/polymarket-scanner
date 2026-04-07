import type { HistoricalSignalQuery, HistoricalSignalSort, OpportunityGrade, PublicConfig } from '@polymarket-scanner/types';

export type HistoryGradeFilter = 'A_B' | 'A' | 'B' | 'ALL';

export type HistoryFilterState = {
  theme: string | undefined;
  gradeFilter: HistoryGradeFilter;
  sort: HistoricalSignalSort;
  minScore: number | undefined;
  maxScore: number | undefined;
  minNetEdge: number | undefined;
  maxNetEdge: number | undefined;
  minDurationMs: number | undefined;
  maxDurationMs: number | undefined;
  profitableDurationMs: number | undefined;
  targetSize: number | undefined;
  startDate: string | undefined;
  endDate: string | undefined;
};

function toDateRangeBoundary(value: string | undefined, endOfDay: boolean): string | undefined {
  if (!value) {
    return undefined;
  }

  const suffix = endOfDay ? 'T23:59:59.999' : 'T00:00:00.000';
  return new Date(`${value}${suffix}`).toISOString();
}

export function mapHistoryGradeFilterToGrades(filter: HistoryGradeFilter): OpportunityGrade[] | undefined {
  if (filter === 'A') {
    return ['A'];
  }

  if (filter === 'B') {
    return ['B'];
  }

  if (filter === 'A_B') {
    return ['A', 'B'];
  }

  return undefined;
}

export function getInitialHistoryFilterState(config: PublicConfig | null): HistoryFilterState {
  return {
    theme: undefined,
    gradeFilter: 'A_B',
    sort: 'risk_adjusted_profitability_rank_desc',
    minScore: undefined,
    maxScore: undefined,
    minNetEdge: (config?.minDisplayNetEdgeBps ?? 10) / 100,
    maxNetEdge: undefined,
    minDurationMs: undefined,
    maxDurationMs: undefined,
    profitableDurationMs: 3000,
    targetSize: undefined,
    startDate: undefined,
    endDate: undefined,
  };
}

export function buildHistoryQuery(
  filters: HistoryFilterState,
  config: PublicConfig | null,
  page: number,
): HistoricalSignalQuery {
  const query: HistoricalSignalQuery = {
    sort: filters.sort,
    page,
    limit: config?.defaultPageSize ?? 25,
  };
  const grades = mapHistoryGradeFilterToGrades(filters.gradeFilter);

  if (grades) query.grades = grades;
  if (filters.theme) query.theme = filters.theme;
  if (filters.minScore !== undefined) query.minScore = filters.minScore;
  if (filters.maxScore !== undefined) query.maxScore = filters.maxScore;
  if (filters.minNetEdge !== undefined) query.minNetEdge = filters.minNetEdge;
  if (filters.maxNetEdge !== undefined) query.maxNetEdge = filters.maxNetEdge;
  if (filters.minDurationMs !== undefined) query.minDurationMs = filters.minDurationMs;
  if (filters.maxDurationMs !== undefined) query.maxDurationMs = filters.maxDurationMs;
  if (filters.profitableDurationMs !== undefined) query.profitableDurationMs = filters.profitableDurationMs;
  if (filters.targetSize !== undefined) query.targetSize = filters.targetSize;
  if (filters.startDate) {
    const startDate = toDateRangeBoundary(filters.startDate, false);
    if (startDate) query.startDate = startDate;
  }
  if (filters.endDate) {
    const endDate = toDateRangeBoundary(filters.endDate, true);
    if (endDate) query.endDate = endDate;
  }

  return query;
}
