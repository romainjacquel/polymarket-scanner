import { ActivitySquare, Beaker, Filter, Gauge, Layers3, Radar, TableProperties } from 'lucide-react';
import { useMemo, useState } from 'react';

import { PaginationControls } from '../components/PaginationControls';
import { StatCard } from '../components/StatCard';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';

type DiagnosticsProfileFilter = 'all' | 'production' | 'relaxed' | 'research';

function formatPercent(value: string | number | null | undefined): string {
  const numeric = Number(value ?? 0);
  return `${(numeric * 100).toFixed(1)}%`;
}

function formatDecimal(value: string | number | null | undefined, digits = 2): string {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric.toFixed(digits) : '0.00';
}

export function AlgorithmDiagnosticsPage() {
  const [profileFilter, setProfileFilter] = useState<DiagnosticsProfileFilter>('all');
  const [rejectionPage, setRejectionPage] = useState(1);
  const [themePage, setThemePage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);

  const { data: diagnosticsConfig } = usePolling(() => api.getDiagnosticsConfig(), [], 60_000);
  const { data: funnel, loading: funnelLoading, error: funnelError } = usePolling(
    () => api.getDiagnosticsFunnel(),
    [],
    20_000,
  );
  const { data: profiles } = usePolling(() => api.getDiagnosticsProfiles(), [], 20_000);
  const { data: rejections } = usePolling(
    () => api.getDiagnosticsRejections({ profile: profileFilter, page: rejectionPage, limit: 12 }),
    [profileFilter, rejectionPage],
    20_000,
  );
  const { data: themes } = usePolling(
    () => api.getDiagnosticsThemes({ profile: profileFilter, page: themePage, limit: 10 }),
    [profileFilter, themePage],
    20_000,
  );
  const { data: history } = usePolling(
    () => api.getDiagnosticsHistory({ page: historyPage, limit: 8 }),
    [historyPage],
    20_000,
  );
  const { data: distributions } = usePolling(
    () => api.getDiagnosticsDistributions({ profile: 'all' }),
    [],
    20_000,
  );

  const stages = useMemo(() => {
    if (!funnel?.run) {
      return [];
    }

    const run = funnel.run;
    const ordered = [
      ['marketsScanned', 'Markets scanned'],
      ['tradableMarkets', 'Tradable markets'],
      ['validYesNoMappings', 'Valid YES/NO mapping'],
      ['candidateCount', 'Candidates evaluated'],
      ['validOrderbooks', 'Valid orderbook data'],
      ['sufficientLiquidityCandidates', 'Liquidity sufficient'],
      ['rawGrossEdgePositiveCandidates', 'Raw gross edge > 0'],
      ['netEdgePositiveCandidates', 'Net edge > 0'],
      ['freshCandidates', 'Fresh data'],
      ['feeReadyCandidates', 'Fee metadata present'],
      ['tickSizeReadyCandidates', 'Tick size ready'],
      ['minOrderSizeReadyCandidates', 'Min order size ready'],
      ['persistencePassingCandidates', 'Persistence pass'],
      ['gradePassingCandidates', 'Grade pass'],
      ['displayPassingCandidates', 'Display pass'],
      ['alertPassingCandidates', 'Alert pass'],
    ] as const;

    return ordered.map(([key, label], index) => {
      const count = run[key];
      const previousCount = index === 0 ? count : run[ordered[index - 1]![0]];
      const passRate = previousCount > 0 ? count / previousCount : 1;

      return {
        key,
        label,
        count,
        passRate,
      };
    });
  }, [funnel]);

  const groupedDistributions = useMemo(() => {
    const source = distributions?.data ?? [];
    const groups = new Map<string, typeof source>();

    for (const item of source) {
      const current = groups.get(item.metric) ?? [];
      current.push(item);
      groups.set(item.metric, current);
    }

    return [...groups.entries()].map(([metric, items]) => ({
      metric,
      items: items.sort((left, right) => left.bucketKey.localeCompare(right.bucketKey)),
    }));
  }, [distributions]);

  return (
    <section className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Markets scanned"
          value={String(funnel?.run?.marketsScanned ?? 0)}
          detail="Latest persisted diagnostics snapshot"
          icon={<Radar />}
        />
        <StatCard
          label="Display pass"
          value={String(funnel?.run?.displayPassingCandidates ?? 0)}
          detail="Production opportunities that survive the current display rules"
          accent="text-tide"
          icon={<Gauge />}
        />
        <StatCard
          label="Alert pass"
          value={String(funnel?.run?.alertPassingCandidates ?? 0)}
          detail="Signals meeting the current alert policy"
          accent="text-emerald-200"
          icon={<Filter />}
        />
        <StatCard
          label="Profiles"
          value={String(profiles?.data.length ?? 0)}
          detail="Production, relaxed and research shadow evaluations"
          accent="text-ember"
          icon={<Beaker />}
        />
      </div>

      <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h2 className="text-2xl font-semibold text-paper">Algorithm Diagnostics</h2>
            <p className="text-sm text-slate-400">
              Evidence-first calibration. See where candidates drop out, why they are rejected, and how stricter or
              looser profiles behave without changing production surfacing.
            </p>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            <label className="space-y-2 text-sm text-slate-300">
              <span>Profile focus</span>
              <select
                value={profileFilter}
                onChange={(event) => {
                  const next = event.target.value as DiagnosticsProfileFilter;
                  setProfileFilter(next);
                  setRejectionPage(1);
                  setThemePage(1);
                }}
                className="w-full rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-paper"
              >
                <option value="all">All</option>
                <option value="production">Production</option>
                <option value="relaxed">Relaxed</option>
                <option value="research">Research</option>
              </select>
            </label>
            <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-slate-300">
              <div className="text-xs uppercase tracking-[0.24em] text-slate-500">Diagnostics mode</div>
              <div className="mt-2 font-semibold text-paper">
                {diagnosticsConfig?.enabled ? 'Enabled' : 'Disabled'}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-slate-300">
              <div className="text-xs uppercase tracking-[0.24em] text-slate-500">Persist interval</div>
              <div className="mt-2 font-semibold text-paper">
                {Math.round((diagnosticsConfig?.persistIntervalMs ?? 0) / 1000)}s
              </div>
            </div>
          </div>
        </div>

        {funnelLoading && <p className="mt-4 text-sm text-slate-400">Loading diagnostics…</p>}
        {funnelError && <p className="mt-4 text-sm text-rose-300">{funnelError}</p>}
        {!funnelLoading && !funnel?.run && (
          <p className="mt-4 text-sm text-slate-400">
            No diagnostics snapshot stored yet. Enable diagnostics mode and let the scanner persist a run.
          </p>
        )}
      </div>

      {funnel?.run && (
        <>
          <div className="grid gap-6 xl:grid-cols-[1.15fr,0.85fr]">
            <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <div className="mb-4 flex items-center gap-2">
                <Layers3 className="h-5 w-5 text-tide" />
                <h3 className="text-xl font-semibold text-paper">Funnel Overview</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full border-separate border-spacing-y-2">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                      <th className="px-3">Stage</th>
                      <th className="px-3">Count</th>
                      <th className="px-3">Pass rate</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stages.map((stage) => (
                      <tr key={stage.key} className="bg-black/20">
                        <td className="rounded-l-2xl px-3 py-3 text-sm text-paper">{stage.label}</td>
                        <td className="px-3 py-3 font-mono text-sm text-paper">{stage.count}</td>
                        <td className="rounded-r-2xl px-3 py-3 text-sm text-slate-300">
                          {formatPercent(stage.passRate)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <div className="mb-4 flex items-center gap-2">
                <ActivitySquare className="h-5 w-5 text-ember" />
                <h3 className="text-xl font-semibold text-paper">Active Thresholds</h3>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  ['Display edge', `${diagnosticsConfig?.liveThresholds.minDisplayNetEdgeBps ?? 0} bps`],
                  ['Persisted edge', `${diagnosticsConfig?.liveThresholds.minPersistedNetEdgeBps ?? 0} bps`],
                  ['Alert edge', `${diagnosticsConfig?.liveThresholds.minAlertNetEdgeBps ?? 0} bps`],
                  ['Min persistence', `${diagnosticsConfig?.liveThresholds.minPersistenceMs ?? 0} ms`],
                  ['Max data age', `${diagnosticsConfig?.liveThresholds.maxDataAgeMs ?? 0} ms`],
                  ['Alert exec conf', formatDecimal(diagnosticsConfig?.liveThresholds.minAlertExecutionConfidence ?? 0, 2)],
                  ['Alert persistence conf', formatDecimal(diagnosticsConfig?.liveThresholds.minAlertPersistenceConfidence ?? 0, 2)],
                  ['Alert market quality', formatDecimal(diagnosticsConfig?.liveThresholds.minAlertMarketQuality ?? 0, 2)],
                  ['Display grades', diagnosticsConfig?.liveThresholds.displayGrades.join(', ') ?? 'A, B'],
                  ['Alert min grade', diagnosticsConfig?.liveThresholds.alertMinGrade ?? 'A'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
                    <div className="text-xs uppercase tracking-[0.24em] text-slate-500">{label}</div>
                    <div className="mt-2 text-sm font-semibold text-paper">{value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
            <div className="mb-4 flex items-center gap-2">
              <Beaker className="h-5 w-5 text-signal" />
              <h3 className="text-xl font-semibold text-paper">Profile Comparison</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-2">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                    <th className="px-3">Profile</th>
                    <th className="px-3">Passed</th>
                    <th className="px-3">Surface ratio</th>
                    <th className="px-3">Avg edge</th>
                    <th className="px-3">Avg profit</th>
                    <th className="px-3">Avg persistence</th>
                    <th className="px-3">Avg exec conf</th>
                    <th className="px-3">Avg market quality</th>
                  </tr>
                </thead>
                <tbody>
                  {profiles?.data.map((profile) => (
                    <tr key={profile.profile} className="bg-black/20">
                      <td className="rounded-l-2xl px-3 py-3 text-sm text-paper">{profile.label}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{profile.passedCount}</td>
                      <td className="px-3 py-3 text-sm text-slate-300">{formatPercent(profile.surfacedRatio)}</td>
                      <td className="px-3 py-3 text-sm text-slate-300">
                        {`${formatDecimal(Number(profile.avgNetEdge ?? 0) * 10_000, 1)} bps`}
                      </td>
                      <td className="px-3 py-3 text-sm text-slate-300">${formatDecimal(profile.avgExpectedProfitUsd)}</td>
                      <td className="px-3 py-3 text-sm text-slate-300">{formatDecimal(profile.avgPersistenceMs, 0)} ms</td>
                      <td className="px-3 py-3 text-sm text-slate-300">{formatDecimal(profile.avgExecutionConfidence, 2)}</td>
                      <td className="rounded-r-2xl px-3 py-3 text-sm text-slate-300">{formatDecimal(profile.avgMarketQuality, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 xl:grid-cols-[0.95fr,1.05fr]">
            <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <div className="mb-4 flex items-center gap-2">
                <Filter className="h-5 w-5 text-rose-300" />
                <h3 className="text-xl font-semibold text-paper">Rejection Breakdown</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="min-w-full border-separate border-spacing-y-2">
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                      <th className="px-3">Reason</th>
                      <th className="px-3">Count</th>
                      <th className="px-3">Primary</th>
                      <th className="px-3">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rejections?.data.map((item) => (
                      <tr key={`${item.profile}-${item.reason}`} className="bg-black/20">
                        <td className="rounded-l-2xl px-3 py-3 text-sm text-paper">{item.reason}</td>
                        <td className="px-3 py-3 font-mono text-sm text-paper">{item.count}</td>
                        <td className="px-3 py-3 font-mono text-sm text-paper">{item.primaryCount}</td>
                        <td className="rounded-r-2xl px-3 py-3 text-sm text-slate-300">
                          {formatPercent(item.percentage)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rejections && (
                <PaginationControls
                  page={rejections.meta.page}
                  total={rejections.meta.total}
                  limit={rejections.meta.limit}
                  totalPages={rejections.meta.totalPages}
                  onPageChange={setRejectionPage}
                />
              )}
            </div>

            <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
              <div className="mb-4 flex items-center gap-2">
                <TableProperties className="h-5 w-5 text-amber-200" />
                <h3 className="text-xl font-semibold text-paper">Near Miss Samples</h3>
              </div>
              <div className="space-y-3">
                {rejections?.samples.map((sample) => (
                  <div key={sample.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="font-semibold text-paper">{sample.question}</h4>
                        <p className="text-sm text-slate-400">
                          {sample.theme ?? 'Unknown theme'} · {sample.profile}
                        </p>
                      </div>
                      <div className="rounded-full bg-amber-400/15 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-amber-200">
                        {sample.primaryReason}
                      </div>
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3">
                      <div className="text-sm text-slate-300">
                        <div className="text-xs uppercase tracking-[0.24em] text-slate-500">Net edge</div>
                        <div className="mt-1 font-mono text-paper">{sample.netEdgeBps ?? 'n/a'} bps</div>
                      </div>
                      <div className="text-sm text-slate-300">
                        <div className="text-xs uppercase tracking-[0.24em] text-slate-500">Expected profit</div>
                        <div className="mt-1 font-mono text-paper">${formatDecimal(sample.expectedProfitUsd)}</div>
                      </div>
                      <div className="text-sm text-slate-300">
                        <div className="text-xs uppercase tracking-[0.24em] text-slate-500">Gap to pass</div>
                        <div className="mt-1 font-mono text-paper">
                          {sample.nearMissMetric ? `${sample.nearMissMetric}: ${sample.thresholdGap ?? '0'}` : 'n/a'}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
                {rejections && rejections.samples.length === 0 && (
                  <p className="text-sm text-slate-400">No near-miss samples stored for the current snapshot.</p>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
            <div className="mb-4 flex items-center gap-2">
              <Gauge className="h-5 w-5 text-signal" />
              <h3 className="text-xl font-semibold text-paper">Threshold Sensitivity</h3>
            </div>
            <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
              {groupedDistributions.map((group) => (
                <div key={group.metric} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                  <h4 className="text-sm font-semibold uppercase tracking-[0.24em] text-paper">{group.metric}</h4>
                  <div className="mt-3 space-y-2">
                    {group.items.map((item) => (
                      <div key={`${item.metric}-${item.bucketKey}`} className="flex items-center justify-between gap-4 text-sm">
                        <span className="text-slate-300">{item.bucketLabel}</span>
                        <span className="font-mono text-paper">{item.count}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
            <div className="mb-4 flex items-center gap-2">
              <Radar className="h-5 w-5 text-tide" />
              <h3 className="text-xl font-semibold text-paper">Theme Breakdown</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-2">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                    <th className="px-3">Theme</th>
                    <th className="px-3">Scanned</th>
                    <th className="px-3">Candidates</th>
                    <th className="px-3">Passed</th>
                    <th className="px-3">Rejected</th>
                    <th className="px-3">Avg edge</th>
                    <th className="px-3">Avg persistence</th>
                    <th className="px-3">Avg profit</th>
                  </tr>
                </thead>
                <tbody>
                  {themes?.data.map((theme) => (
                    <tr key={`${theme.profile}-${theme.theme}`} className="bg-black/20">
                      <td className="rounded-l-2xl px-3 py-3 text-sm text-paper">{theme.theme}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{theme.scannedMarkets}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{theme.candidateCount}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{theme.passedCount}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{theme.rejectedCount}</td>
                      <td className="px-3 py-3 text-sm text-slate-300">
                        {`${formatDecimal(Number(theme.avgNetEdge ?? 0) * 10_000, 1)} bps`}
                      </td>
                      <td className="px-3 py-3 text-sm text-slate-300">{formatDecimal(theme.avgPersistenceMs, 0)} ms</td>
                      <td className="rounded-r-2xl px-3 py-3 text-sm text-slate-300">${formatDecimal(theme.avgExpectedProfitUsd)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {themes && (
              <PaginationControls
                page={themes.meta.page}
                total={themes.meta.total}
                limit={themes.meta.limit}
                totalPages={themes.meta.totalPages}
                onPageChange={setThemePage}
              />
            )}
          </div>

          <div className="rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur">
            <div className="mb-4 flex items-center gap-2">
              <Layers3 className="h-5 w-5 text-paper" />
              <h3 className="text-xl font-semibold text-paper">Diagnostics History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full border-separate border-spacing-y-2">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-[0.24em] text-slate-500">
                    <th className="px-3">Scanned at</th>
                    <th className="px-3">Markets</th>
                    <th className="px-3">Candidates</th>
                    <th className="px-3">Net edge &gt; 0</th>
                    <th className="px-3">Display pass</th>
                    <th className="px-3">Alert pass</th>
                  </tr>
                </thead>
                <tbody>
                  {history?.data.map((item) => (
                    <tr key={item.id} className="bg-black/20">
                      <td className="rounded-l-2xl px-3 py-3 text-sm text-paper">
                        {new Date(item.scannedAt).toLocaleString()}
                      </td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{item.marketsScanned}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{item.candidateCount}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{item.netEdgePositiveCandidates}</td>
                      <td className="px-3 py-3 font-mono text-sm text-paper">{item.displayPassingCandidates}</td>
                      <td className="rounded-r-2xl px-3 py-3 font-mono text-sm text-paper">{item.alertPassingCandidates}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {history && (
              <PaginationControls
                page={history.meta.page}
                total={history.meta.total}
                limit={history.meta.limit}
                totalPages={history.meta.totalPages}
                onPageChange={setHistoryPage}
              />
            )}
          </div>
        </>
      )}
    </section>
  );
}
