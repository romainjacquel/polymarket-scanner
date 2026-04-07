import { useParams } from 'react-router-dom';
import { useEffect, useState } from 'react';

import { GradeBadge } from '../components/GradeBadge';
import { PaginationControls } from '../components/PaginationControls';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';

function formatPercent(value: string | null | undefined): string {
  if (!value) {
    return 'n/a';
  }

  return `${(Number(value) * 100).toFixed(2)}%`;
}

export function HistoricalSignalDetailPage() {
  const params = useParams<{ id: string }>();
  const [observationPage, setObservationPage] = useState(1);
  useEffect(() => {
    setObservationPage(1);
  }, [params.id]);
  const { data, loading, error } = usePolling(() => api.getHistorySignal(params.id ?? ''), [params.id], 20_000);
  const observations = usePolling(
    () => api.getHistoryObservations(params.id ?? '', { page: observationPage, limit: 100 }),
    [params.id, observationPage],
    20_000,
  );

  if (!params.id) {
    return <p className="text-sm text-rose-300">Missing signal id.</p>;
  }

  return (
    <section className="space-y-6">
      {loading && <p className="text-sm text-slate-400">Loading historical signal details…</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}

      {data && (
        <>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-3">
                <GradeBadge grade={data.initialSnapshot?.grade ?? data.grade} />
                <h2 className="text-3xl font-semibold text-paper">{data.question}</h2>
                <p className="text-sm text-slate-400">
                  Theme {data.theme ?? 'Unknown'} · Status {data.status} · First seen{' '}
                  {new Date(data.detectedAt).toLocaleString()} · Last seen{' '}
                  {new Date(data.lastSeenAt ?? data.updatedAt).toLocaleString()}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-[24px] border border-white/10 bg-black/20 p-4 font-mono text-sm text-paper lg:grid-cols-3">
                <div>
                  <div className="text-slate-500">Initial score</div>
                  <div className="mt-1 text-2xl">{data.initialSnapshot?.score ?? data.score}</div>
                </div>
                <div>
                  <div className="text-slate-500">Initial edge</div>
                  <div className="mt-1 text-2xl">{formatPercent(data.initialSnapshot?.netEdge)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Max edge</div>
                  <div className="mt-1 text-2xl">{formatPercent(data.maxNetEdge)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Lifetime</div>
                  <div className="mt-1 text-xl">{data.totalLifetimeMs ?? 0} ms</div>
                </div>
                <div>
                  <div className="text-slate-500">Expected profit</div>
                  <div className="mt-1 text-xl">
                    ${Number(data.initialSnapshot?.expectedNetProfitUsd ?? data.expectedNetProfitUsd ?? 0).toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Close reason</div>
                  <div className="mt-1 text-xl">{data.closeReason ?? 'active'}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[0.95fr_1.05fr]">
            <div className="space-y-6">
              <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold text-paper">Initial snapshot</h3>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[
                    ['Gross cost', data.initialSnapshot?.grossCost],
                    ['Net cost', data.initialSnapshot?.netCost],
                    ['Fee cost', data.initialSnapshot?.feeCost],
                    ['Buffer cost', data.initialSnapshot?.bufferCost],
                    ['YES best ask', data.initialSnapshot?.bestAskYes],
                    ['NO best ask', data.initialSnapshot?.bestAskNo],
                    ['YES avg ask', data.initialSnapshot?.askYesAvg],
                    ['NO avg ask', data.initialSnapshot?.askNoAvg],
                    ['Liquidity', data.initialSnapshot?.executableLiquidityUsd],
                    ['Data age', `${data.initialSnapshot?.dataAgeMs ?? 'n/a'} ms`],
                    ['Execution confidence', `${(Number(data.initialSnapshot?.executionConfidence ?? 0) * 100).toFixed(0)}%`],
                    ['Market quality', `${(Number(data.initialSnapshot?.marketQuality ?? 0) * 100).toFixed(0)}%`],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <dt className="text-xs uppercase tracking-[0.24em] text-slate-500">{label}</dt>
                      <dd className="mt-2 font-mono text-xl text-paper">{value ?? 'n/a'}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold text-paper">Lifecycle summary</h3>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[
                    ['Observation count', String(data.observationCount ?? 0)],
                    ['Min edge', formatPercent(data.minNetEdge)],
                    ['Max score', String(data.maxScore ?? 'n/a')],
                    ['Min score', String(data.minScore ?? 'n/a')],
                    ['Edge @ 500ms', formatPercent(data.edgeAt500ms)],
                    ['Edge @ 1000ms', formatPercent(data.edgeAt1000ms)],
                    ['Edge @ 3000ms', formatPercent(data.edgeAt3000ms)],
                    ['Edge @ 5000ms', formatPercent(data.edgeAt5000ms)],
                    ['Edge @ 10000ms', formatPercent(data.edgeAt10000ms)],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <dt className="text-xs uppercase tracking-[0.24em] text-slate-500">{label}</dt>
                      <dd className="mt-2 font-mono text-xl text-paper">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </div>

            <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
              <h3 className="text-lg font-semibold text-paper">Observations</h3>
              {observations.loading && <p className="mt-4 text-sm text-slate-400">Loading signal observations…</p>}
              {observations.error && <p className="mt-4 text-sm text-rose-300">{observations.error}</p>}

              {observations.data && (
                <>
                  <div className="mt-4 overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead className="text-left uppercase tracking-[0.2em] text-slate-500">
                        <tr>
                          <th className="pb-3">Observed</th>
                          <th className="pb-3">Grade</th>
                          <th className="pb-3">Score</th>
                          <th className="pb-3">Edge</th>
                          <th className="pb-3">Profit</th>
                          <th className="pb-3">YES avg</th>
                          <th className="pb-3">NO avg</th>
                          <th className="pb-3">Liquidity</th>
                          <th className="pb-3">Persistence</th>
                        </tr>
                      </thead>
                      <tbody>
                        {observations.data.data.map((observation) => (
                          <tr key={observation.observedAt} className="border-t border-white/5 text-slate-300">
                            <td className="py-3">{new Date(observation.observedAt).toLocaleString()}</td>
                            <td className="py-3">{observation.grade ?? 'n/a'}</td>
                            <td className="py-3 font-mono">{observation.score ?? 'n/a'}</td>
                            <td className="py-3 font-mono">{(Number(observation.netEdge ?? 0) * 100).toFixed(2)}%</td>
                            <td className="py-3 font-mono">${Number(observation.expectedNetProfitUsd ?? 0).toFixed(2)}</td>
                            <td className="py-3 font-mono">{observation.askYesAvg ?? 'n/a'}</td>
                            <td className="py-3 font-mono">{observation.askNoAvg ?? 'n/a'}</td>
                            <td className="py-3 font-mono">{observation.liquidityUsd ?? 'n/a'}</td>
                            <td className="py-3 font-mono">{observation.persistenceMs ?? 0} ms</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <PaginationControls
                    page={observations.data.meta.page}
                    totalPages={observations.data.meta.totalPages}
                    total={observations.data.meta.total}
                    limit={observations.data.meta.limit}
                    onPageChange={setObservationPage}
                  />
                </>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
