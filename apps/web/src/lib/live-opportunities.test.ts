import { describe, expect, it } from 'vitest';

import type { PublicConfig } from '@polymarket-scanner/types';

import { buildLiveOpportunitiesQuery, getInitialLiveFilterState, mapLiveGradeFilterToGrades } from './live-opportunities';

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

describe('live opportunities helpers', () => {
  it('defaults to the A+B live grade filter', () => {
    expect(getInitialLiveFilterState(publicConfig).gradeFilter).toBe('A_B');
    expect(mapLiveGradeFilterToGrades('A_B')).toEqual(['A', 'B']);
  });

  it('keeps the minimum display edge floor even when the filter input is lower', () => {
    const query = buildLiveOpportunitiesQuery(
      {
        ...getInitialLiveFilterState(publicConfig),
        minNetEdge: 0.01,
      },
      publicConfig,
      2,
    );

    expect(query.minNetEdge).toBe(0.1);
    expect(query.limit).toBe(25);
    expect(query.page).toBe(2);
    expect(query.grades).toEqual(['A', 'B']);
    expect(query.sort).toBe('risk_adjusted_profitability_rank_desc');
  });
});
