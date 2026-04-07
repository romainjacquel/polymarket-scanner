import type { OpportunityGrade, OpportunityQuery, OpportunitySort, PublicConfig } from '@polymarket-scanner/types';

export type LiveGradeFilter = 'A_B' | 'A' | 'B';

export type LiveFilterState = {
  theme: string | undefined;
  gradeFilter: LiveGradeFilter;
  sort: OpportunitySort;
  minScore: number | undefined;
  minNetEdge: number | undefined;
  targetSize: number | undefined;
  activeOnly: boolean;
  freshOnly: boolean;
};

export function getDefaultLiveGradeFilter(config: PublicConfig | null): LiveGradeFilter {
  if (config?.defaultDisplayGrades.length === 1 && config.defaultDisplayGrades[0] === 'A') {
    return 'A';
  }

  if (config?.defaultDisplayGrades.length === 1 && config.defaultDisplayGrades[0] === 'B') {
    return 'B';
  }

  return 'A_B';
}

export function mapLiveGradeFilterToGrades(filter: LiveGradeFilter): OpportunityGrade[] {
  if (filter === 'A') {
    return ['A'];
  }

  if (filter === 'B') {
    return ['B'];
  }

  return ['A', 'B'];
}

export function getInitialLiveFilterState(config: PublicConfig | null): LiveFilterState {
  return {
    theme: undefined,
    gradeFilter: getDefaultLiveGradeFilter(config),
    sort: config?.defaultSort ?? 'risk_adjusted_profitability_rank_desc',
    minScore: undefined,
    minNetEdge: undefined,
    targetSize: undefined,
    activeOnly: true,
    freshOnly: true,
  };
}

export function buildLiveOpportunitiesQuery(
  filters: LiveFilterState,
  config: PublicConfig | null,
  page: number,
): OpportunityQuery {
  const defaultMinEdgePercent = (config?.minDisplayNetEdgeBps ?? 10) / 100;
  const minNetEdge = Math.max(filters.minNetEdge ?? defaultMinEdgePercent, defaultMinEdgePercent);

  const query: OpportunityQuery = {
    grades: mapLiveGradeFilterToGrades(filters.gradeFilter),
    minNetEdge,
    sort: filters.sort,
    page,
    limit: config?.defaultPageSize ?? 25,
    activeOnly: filters.activeOnly,
    freshOnly: filters.freshOnly,
  };

  if (filters.theme) query.theme = filters.theme;
  if (filters.minScore !== undefined) query.minScore = filters.minScore;
  if (filters.targetSize !== undefined) query.targetSize = filters.targetSize;

  return query;
}
