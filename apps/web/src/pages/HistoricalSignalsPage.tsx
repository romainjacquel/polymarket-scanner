import { BarChart3, Clock3, LineChart, Search, TrendingUp, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';

import { GradeBadge } from '../components/GradeBadge';
import { PaginationControls } from '../components/PaginationControls';
import { StatCard } from '../components/StatCard';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { buildHistoryQuery, getInitialHistoryFilterState, type HistoryFilterState } from '../lib/history-signals';

type NumericHistoryFilterKey =
  | 'minScore'
  | 'maxScore'
  | 'minNetEdge'
  | 'maxNetEdge'
  | 'minDurationMs'
  | 'maxDurationMs'
  | 'profitableDurationMs';

export function HistoricalSignalsPage() {
  const { data: config } = usePolling(() => api.getPublicConfig(), [], 60_000);
  const { data: themesData } = usePolling(() => api.getThemes(), [], 60_000);
  const [filters, setFilters] = useState<HistoryFilterState>(() => getInitialHistoryFilterState(null));
  const [page, setPage] = useState(1);
  const [hasHydratedConfigDefaults, setHasHydratedConfigDefaults] = useState(false);

  useEffect(() => {
    if (!config || hasHydratedConfigDefaults) {
      return;
    }

    setFilters(getInitialHistoryFilterState(config));
    setHasHydratedConfigDefaults(true);
  }, [config, hasHydratedConfigDefaults]);

  const filtersKey = JSON.stringify(filters);

  useEffect(() => {
    setPage(1);
  }, [filtersKey]);

  const query = useMemo(() => buildHistoryQuery(filters, config ?? null, page), [config, filters, page]);
  const { data, loading, error } = usePolling(() => api.getHistory(query), [query], 20_000);
  const themes = themesData ?? [];
  const metrics = data?.meta.metrics;

  const updateNumericFilter = (key: NumericHistoryFilterKey, value: string) => {
    setFilters((current) => ({
      ...current,
      [key]: value ? Number(value) : undefined,
    }));
  };

  return (
    <section className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <StatCard
          label="Signals"
          value={String(metrics?.totalSignals ?? 0)}
          detail="Persisted profitable signals in the filtered history"
          icon={<Search />}
        />
        <StatCard
          label="Avg lifetime"
          value={`${metrics?.avgLifetimeMs ?? 0} ms`}
          detail="Average observed lifetime before closure"
          accent="text-signal"
          icon={<Clock3 />}
        />
        <StatCard
          label="Profitable > 1s"
          value={`${(Number(metrics?.profitableOver1sRate ?? 0) * 100).toFixed(0)}%`}
          detail="Signals still profitable after 1000ms"
          accent="text-tide"
          icon={<TrendingUp />}
        />
        <StatCard
          label="Profitable > 3s"
          value={`${(Number(metrics?.profitableOver3sRate ?? 0) * 100).toFixed(0)}%`}
          detail="Signals still profitable after 3000ms"
          accent="text-emerald-200"
          icon={<LineChart />}
        />
        <StatCard
          label="Avg max edge"
          value={`${(Number(metrics?.avgMaxEdge ?? 0) * 100).toFixed(2)}%`}
          detail="Peak edge reached during the signal lifecycle"
          accent="text-ember"
          icon={<BarChart3 />}
        />
        <StatCard
          label="Best theme"
          value={metrics?.bestTheme ?? 'n/a'}
          detail={`Avg rank ${Number(metrics?.bestThemeAvgProfitabilityRank ?? 0).toFixed(3)}`}
          accent="text-paper"
          icon={<Trophy />}
        />
      </div>

      <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
        <div className="mb-4">
          <h2 className="text-xl font-semibold text-paper">Historical Signals</h2>
          <p className="text-sm text-slate-400">
            Research view of persisted positive signals. Use it to inspect durability, decay, and false positives.
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <label className="space-y-2 text-sm text-slate-300">
            <span>Theme</span>
            <select
              value={filters.theme ?? ''}
              onChange={(event) => setFilters((current) => ({ ...current, theme: event.target.value || undefined }))}
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            >
              <option value="">All themes</option>
              {themes.map((theme) => (
                <option key={theme.theme} value={theme.theme}>
                  {theme.theme}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-2 text-sm text-slate-300">
            <span>Grade</span>
            <select
              value={filters.gradeFilter}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  gradeFilter: event.target.value as HistoryFilterState['gradeFilter'],
                }))
              }
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            >
              <option value="A_B">A + B</option>
              <option value="A">A only</option>
              <option value="B">B only</option>
              <option value="ALL">All grades</option>
            </select>
          </label>

          <label className="space-y-2 text-sm text-slate-300">
            <span>Sort</span>
            <select
              value={filters.sort}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  sort: event.target.value as HistoryFilterState['sort'],
                }))
              }
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            >
              <option value="risk_adjusted_profitability_rank_desc">Best opportunities first</option>
              <option value="duration_desc">Longest duration</option>
              <option value="max_edge_desc">Highest max edge</option>
              <option value="expected_profit_desc">Highest expected profit</option>
              <option value="detected_at_desc">Most recent first</option>
            </select>
          </label>

          <label className="space-y-2 text-sm text-slate-300">
            <span>Target size</span>
            <select
              value={filters.targetSize ?? ''}
              onChange={(event) =>
                setFilters((current) => ({
                  ...current,
                  targetSize: event.target.value ? Number(event.target.value) : undefined,
                }))
              }
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            >
              <option value="">All sizes</option>
              {config?.targetSizes.map((size) => (
                <option key={size} value={size}>
                  {size} USDC
                </option>
              ))}
            </select>
          </label>

          {[
            ['Min score', 'minScore'],
            ['Max score', 'maxScore'],
            ['Min edge %', 'minNetEdge'],
            ['Max edge %', 'maxNetEdge'],
            ['Min duration ms', 'minDurationMs'],
            ['Max duration ms', 'maxDurationMs'],
            ['Profitable > ms', 'profitableDurationMs'],
          ].map(([label, key]) => (
            <label key={key} className="space-y-2 text-sm text-slate-300">
              <span>{label}</span>
              <input
                type="number"
                value={filters[key as NumericHistoryFilterKey] ?? ''}
                onChange={(event) => updateNumericFilter(key as NumericHistoryFilterKey, event.target.value)}
                className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
              />
            </label>
          ))}

          <label className="space-y-2 text-sm text-slate-300">
            <span>Start date</span>
            <input
              type="date"
              value={filters.startDate ?? ''}
              onChange={(event) => setFilters((current) => ({ ...current, startDate: event.target.value || undefined }))}
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            />
          </label>

          <label className="space-y-2 text-sm text-slate-300">
            <span>End date</span>
            <input
              type="date"
              value={filters.endDate ?? ''}
              onChange={(event) => setFilters((current) => ({ ...current, endDate: event.target.value || undefined }))}
              className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
            />
          </label>
        </div>
      </div>

      <div className="rounded-[28px] border border-white/10 bg-white/5 p-4 backdrop-blur">
        {loading && <p className="text-sm text-slate-400">Loading historical signals…</p>}
        {error && <p className="text-sm text-rose-300">{error}</p>}

        {data && (
          <>
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-3">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                    <th className="px-4">Grade</th>
                    <th className="px-4">Market</th>
                    <th className="px-4">Theme</th>
                    <th className="px-4">Initial edge</th>
                    <th className="px-4">Max edge</th>
                    <th className="px-4">Duration</th>
                    <th className="px-4">Profit</th>
                    <th className="px-4">Status</th>
                    <th className="px-4">Detected</th>
                    <th className="px-4">Last seen</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((item) => (
                    <tr key={item.id} className="rounded-3xl bg-black/20 shadow-[0_12px_40px_rgba(0,0,0,0.18)]">
                      <td className="rounded-l-3xl px-4 py-4 align-top">
                        <div className="space-y-2">
                          <GradeBadge grade={item.initialSnapshot?.grade ?? item.grade} />
                          <div className="font-mono text-2xl font-semibold text-paper">
                            {item.initialSnapshot?.score ?? item.score}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <Link to={`/history/${item.id}`} className="font-semibold text-paper">
                          {item.question}
                        </Link>
                        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate-500">{item.strategy}</p>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-300">{item.theme ?? 'Unknown'}</td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-emerald-200">
                        {(Number(item.initialSnapshot?.netEdge ?? 0) * 100).toFixed(2)}%
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-paper">
                        {(Number(item.maxNetEdge ?? 0) * 100).toFixed(2)}%
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-paper">{item.totalLifetimeMs ?? 0} ms</td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-emerald-200">
                        ${Number(item.initialSnapshot?.expectedNetProfitUsd ?? item.expectedNetProfitUsd ?? 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-300">
                        <div>{item.status}</div>
                        <div className="mt-1 text-xs text-slate-500">{item.closeReason ?? 'active'}</div>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-300">
                        {new Date(item.detectedAt).toLocaleString()}
                      </td>
                      <td className="rounded-r-3xl px-4 py-4 align-top text-sm text-slate-300">
                        {new Date(item.lastSeenAt ?? item.updatedAt).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <PaginationControls
              page={data.meta.page}
              totalPages={data.meta.totalPages}
              total={data.meta.total}
              limit={data.meta.limit}
              onPageChange={setPage}
            />
          </>
        )}
      </div>
    </section>
  );
}
