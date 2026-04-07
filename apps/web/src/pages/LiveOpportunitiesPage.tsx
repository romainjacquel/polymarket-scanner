import { BarChart3, Gauge, Layers3, Zap } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';

import { FiltersPanel } from '../components/FiltersPanel';
import { GradeBadge } from '../components/GradeBadge';
import { PaginationControls } from '../components/PaginationControls';
import { ReasonPills } from '../components/ReasonPills';
import { StatCard } from '../components/StatCard';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';
import { buildLiveOpportunitiesQuery, getInitialLiveFilterState, type LiveFilterState } from '../lib/live-opportunities';

export function LiveOpportunitiesPage() {
  const { data: config } = usePolling(() => api.getPublicConfig(), [], 60_000);
  const { data: themesData } = usePolling(() => api.getThemes(), [], 60_000);
  const [filters, setFilters] = useState<LiveFilterState>(() => getInitialLiveFilterState(null));
  const [page, setPage] = useState(1);
  const [hasHydratedConfigDefaults, setHasHydratedConfigDefaults] = useState(false);

  useEffect(() => {
    if (!config || hasHydratedConfigDefaults) {
      return;
    }

    setFilters((current) => ({
      ...current,
      gradeFilter: getInitialLiveFilterState(config).gradeFilter,
    }));
    setHasHydratedConfigDefaults(true);
  }, [config, hasHydratedConfigDefaults]);

  const filtersKey = JSON.stringify(filters);

  useEffect(() => {
    setPage(1);
  }, [filtersKey]);

  const query = useMemo(
    () => buildLiveOpportunitiesQuery(filters, config ?? null, page),
    [config, filters, page],
  );

  const { data, loading, error } = usePolling(() => api.getOpportunities(query), [query], 10_000);
  const themes = themesData ?? [];
  const defaultMinEdgePercent = (config?.minDisplayNetEdgeBps ?? 10) / 100;

  const metrics = {
    total: data?.meta.metrics.detected ?? 0,
    bestScore: data?.meta.metrics.topScore ?? 0,
    liveA: data?.meta.metrics.gradeA ?? 0,
    avgEdge: ((Number(data?.meta.metrics.avgNetEdge ?? 0) || 0) * 100).toFixed(2),
  };

  return (
    <section className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Detected" value={String(metrics.total)} detail="Current filtered opportunities" icon={<Layers3 />} />
        <StatCard
          label="Top score"
          value={String(metrics.bestScore)}
          detail="Highest score across the filtered dataset"
          accent="text-signal"
          icon={<Gauge />}
        />
        <StatCard
          label="Grade A"
          value={String(metrics.liveA)}
          detail="Grade A opportunities across the filtered dataset"
          accent="text-tide"
          icon={<Zap />}
        />
        <StatCard
          label="Avg edge"
          value={`${metrics.avgEdge}%`}
          detail={`After fees, slippage, and safety buffers. Max data age ${config?.maxDataAgeMs ?? 0}ms`}
          accent="text-ember"
          icon={<BarChart3 />}
        />
      </div>

      <FiltersPanel
        filters={filters}
        themes={themes}
        defaultMinEdgePercent={defaultMinEdgePercent}
        onChange={setFilters}
      />

      <div className="rounded-[28px] border border-white/10 bg-white/5 p-4 backdrop-blur">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-paper">Live Opportunities</h2>
            <p className="text-sm text-slate-400">
              Ranked by risk-adjusted profitability, then score, then recency. Only fresh, actionable opportunities are surfaced here.
            </p>
          </div>
        </div>

        {loading && <p className="text-sm text-slate-400">Loading live opportunities…</p>}
        {error && <p className="text-sm text-rose-300">{error}</p>}

        {data && (
          <div>
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-3">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                    <th className="px-4">Grade</th>
                    <th className="px-4">Market</th>
                    <th className="px-4">Theme</th>
                    <th className="px-4">Target</th>
                    <th className="px-4">Profit</th>
                    <th className="px-4">Exec.</th>
                    <th
                      className="px-4"
                      title="Edge = expected profit after fees, slippage, and execution costs"
                    >
                      Edge
                    </th>
                    <th className="px-4">Persistence</th>
                    <th className="px-4">Freshness</th>
                    <th className="px-4">Reasons</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((item) => (
                    <tr
                      key={item.id}
                      className="rounded-3xl bg-black/20 shadow-[0_12px_40px_rgba(0,0,0,0.18)]"
                    >
                      <td className="rounded-l-3xl px-4 py-4 align-top">
                        <div className="space-y-2">
                          <GradeBadge grade={item.grade} />
                          <div className="font-mono text-2xl font-semibold text-paper">{item.score}</div>
                        </div>
                      </td>
                      <td className="px-4 py-4 align-top">
                        <Link to={`/opportunities/${item.id}`} className="font-semibold text-paper">
                          {item.question}
                        </Link>
                        <p className="mt-2 text-xs uppercase tracking-[0.2em] text-slate-500">{item.strategy}</p>
                        <p className="mt-2 font-mono text-xs text-slate-400">
                          Rank {Number(item.riskAdjustedProfitabilityRank ?? 0).toFixed(4)}
                        </p>
                      </td>
                      <td className="px-4 py-4 align-top text-sm text-slate-300">{item.theme ?? 'Unknown'}</td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-paper">{item.targetSizeUsd} USDC</td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-emerald-200">
                        ${Number(item.expectedNetProfitUsd ?? 0).toFixed(2)}
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-paper">
                        {(Number(item.executionConfidence ?? 0) * 100).toFixed(0)}%
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-emerald-200">
                        {(Number(item.netEdge ?? 0) * 100).toFixed(2)}%
                      </td>
                      <td className="px-4 py-4 align-top font-mono text-sm text-paper">{item.persistenceMs} ms</td>
                      <td className="px-4 py-4 align-top text-sm text-slate-300">{item.dataAgeMs ?? 'n/a'} ms</td>
                      <td className="rounded-r-3xl px-4 py-4 align-top">
                        <ReasonPills reasons={item.reasons.slice(0, 3)} />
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
          </div>
        )}
      </div>
    </section>
  );
}
