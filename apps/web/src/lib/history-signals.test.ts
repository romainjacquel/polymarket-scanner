import { describe, expect, it } from 'vitest';

import type { PublicConfig } from '@polymarket-scanner/types';

import { buildHistoryQuery, getInitialHistoryFilterState, mapHistoryGradeFilterToGrades } from './history-signals';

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

describe('history signal helpers', () => {
  it('defaults to the A+B historical grade filter', () => {
    expect(getInitialHistoryFilterState(publicConfig).gradeFilter).toBe('A_B');
    expect(mapHistoryGradeFilterToGrades('A_B')).toEqual(['A', 'B']);
    expect(mapHistoryGradeFilterToGrades('ALL')).toBeUndefined();
  });

  it('builds a paginated history query with ISO date boundaries', () => {
    const query = buildHistoryQuery(
      {
        ...getInitialHistoryFilterState(publicConfig),
        minDurationMs: 3000,
        profitableDurationMs: 5000,
        startDate: '2026-04-01',
        endDate: '2026-04-07',
      },
      publicConfig,
      2,
    );

    expect(query.grades).toEqual(['A', 'B']);
    expect(query.limit).toBe(25);
    expect(query.page).toBe(2);
    expect(query.minNetEdge).toBe(0.1);
    expect(query.minDurationMs).toBe(3000);
    expect(query.profitableDurationMs).toBe(5000);
    expect(query.startDate).toContain('2026-04-01T00:00:00.000');
    expect(query.endDate).toContain('2026-04-07T23:59:59.999');
  });
});
