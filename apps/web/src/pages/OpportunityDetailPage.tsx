import { useParams } from 'react-router-dom';

import { GradeBadge } from '../components/GradeBadge';
import { ReasonPills } from '../components/ReasonPills';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';

export function OpportunityDetailPage() {
  const params = useParams<{ id: string }>();
  const { data, loading, error } = usePolling(
    () => api.getOpportunity(params.id ?? ''),
    [params.id],
    10_000,
  );

  if (!params.id) {
    return <p className="text-sm text-rose-300">Missing opportunity id.</p>;
  }

  return (
    <section className="space-y-6">
      {loading && <p className="text-sm text-slate-400">Loading opportunity details…</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}

      {data && (
        <>
          <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="space-y-3">
                <GradeBadge grade={data.grade} />
                <h2 className="text-3xl font-semibold text-paper">{data.question}</h2>
                <p className="text-sm text-slate-400">
                  Theme {data.theme ?? 'Unknown'} · Target {data.targetSizeUsd} USDC · Updated {new Date(data.updatedAt).toLocaleString()}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-[24px] border border-white/10 bg-black/20 p-4 font-mono text-sm text-paper lg:grid-cols-3">
                <div>
                  <div className="text-slate-500">Score</div>
                  <div className="mt-1 text-2xl">{data.score}</div>
                </div>
                <div>
                  <div className="text-slate-500">Expected profit</div>
                  <div className="mt-1 text-2xl">${Number(data.expectedNetProfitUsd ?? 0).toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-slate-500">Net edge</div>
                  <div className="mt-1 text-2xl">{(Number(data.netEdge ?? 0) * 100).toFixed(2)}%</div>
                </div>
                <div>
                  <div className="text-slate-500">Gross cost</div>
                  <div className="mt-1 text-xl">{data.grossCost ?? 'n/a'}</div>
                </div>
                <div>
                  <div className="text-slate-500">ROI</div>
                  <div className="mt-1 text-xl">{(Number(data.roi ?? 0) * 100).toFixed(2)}%</div>
                </div>
                <div>
                  <div className="text-slate-500">Profitability rank</div>
                  <div className="mt-1 text-xl">{Number(data.riskAdjustedProfitabilityRank ?? 0).toFixed(4)}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
            <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
              <h3 className="text-lg font-semibold text-paper">Execution inputs</h3>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                {[
                  ['YES avg ask', data.askYesAvg],
                  ['NO avg ask', data.askNoAvg],
                  ['Best YES ask', data.bestAskYes],
                  ['Best NO ask', data.bestAskNo],
                  ['Fee cost', data.feeCost],
                  ['Buffer cost', data.bufferCost],
                  ['Net cost', data.netCost],
                  ['Liquidity', data.executableLiquidityUsd],
                  ['Persistence', `${data.persistenceMs} ms`],
                  ['Data age', `${data.dataAgeMs ?? 'n/a'} ms`],
                  ['Edge after 500ms', `${(Number(data.edgeAfter500msEstimate ?? 0) * 100).toFixed(2)}%`],
                  ['Edge after 1000ms', `${(Number(data.edgeAfter1000msEstimate ?? 0) * 100).toFixed(2)}%`],
                  ['Slippage estimate', `${data.slippageEstimateBps ?? 'n/a'} bps`],
                  ['Price degradation', `${data.priceDegradationBps ?? 'n/a'} bps`],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                    <dt className="text-xs uppercase tracking-[0.24em] text-slate-500">{label}</dt>
                    <dd className="mt-2 font-mono text-xl text-paper">{value ?? 'n/a'}</dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="space-y-6">
              <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold text-paper">Reasons</h3>
                <div className="mt-4">
                  <ReasonPills reasons={data.reasons} />
                </div>
              </div>

              <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
                <h3 className="text-lg font-semibold text-paper">Profitability metrics</h3>
                <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                  {[
                    ['Execution confidence', `${(Number(data.executionConfidence ?? 0) * 100).toFixed(0)}%`],
                    ['Persistence confidence', `${(Number(data.persistenceConfidence ?? 0) * 100).toFixed(0)}%`],
                    ['Liquidity quality', `${(Number(data.liquidityQuality ?? 0) * 100).toFixed(0)}%`],
                    ['Market quality', `${(Number(data.marketQuality ?? 0) * 100).toFixed(0)}%`],
                    ['Historical conversion', `${(Number(data.historicalConversionScore ?? 0) * 100).toFixed(0)}%`],
                    ['Profitability rank', Number(data.profitabilityRank ?? 0).toFixed(4)],
                    ['Risk-adjusted rank', Number(data.riskAdjustedProfitabilityRank ?? 0).toFixed(4)],
                    ['Risk penalty factor', Number(data.riskPenaltyFactor ?? 0).toFixed(3)],
                    ['Book instability', `${(Number(data.bookInstabilityScore ?? 0) * 100).toFixed(0)}%`],
                    ['Fill concentration', `${(Number(data.fillConcentrationScore ?? 0) * 100).toFixed(0)}%`],
                  ].map(([label, value]) => (
                    <div key={label} className="rounded-2xl border border-white/10 bg-black/20 p-4">
                      <dt className="text-xs uppercase tracking-[0.24em] text-slate-500">{label}</dt>
                      <dd className="mt-2 font-mono text-xl text-paper">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>

              {data.scoreBreakdown && (
                <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
                  <h3 className="text-lg font-semibold text-paper">Score breakdown</h3>
                  <div className="mt-4 space-y-3">
                    {Object.entries(data.scoreBreakdown).map(([label, value]) => (
                      <div key={label}>
                        <div className="mb-2 flex items-center justify-between text-sm text-slate-300">
                          <span>{label}</span>
                          <span className="font-mono">{value}</span>
                        </div>
                        <div className="h-2 rounded-full bg-black/30">
                          <div className="h-2 rounded-full bg-gradient-to-r from-tide to-signal" style={{ width: `${value}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
            <h3 className="text-lg font-semibold text-paper">Recent observations</h3>
            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="text-left uppercase tracking-[0.2em] text-slate-500">
                  <tr>
                    <th className="pb-3">Observed</th>
                    <th className="pb-3">Score</th>
                    <th className="pb-3">Net edge</th>
                    <th className="pb-3">Profit</th>
                    <th className="pb-3">Exec.</th>
                    <th className="pb-3">YES ask</th>
                    <th className="pb-3">NO ask</th>
                    <th className="pb-3">Liquidity</th>
                  </tr>
                </thead>
                <tbody>
                  {data.observations?.map((observation) => (
                    <tr key={observation.observedAt} className="border-t border-white/5 text-slate-300">
                      <td className="py-3">{new Date(observation.observedAt).toLocaleString()}</td>
                      <td className="py-3 font-mono">{observation.score ?? 'n/a'}</td>
                      <td className="py-3 font-mono">{(Number(observation.netEdge ?? 0) * 100).toFixed(2)}%</td>
                      <td className="py-3 font-mono">${Number(observation.expectedNetProfitUsd ?? 0).toFixed(2)}</td>
                      <td className="py-3 font-mono">{(Number(observation.executionConfidence ?? 0) * 100).toFixed(0)}%</td>
                      <td className="py-3 font-mono">{observation.bestAskYes ?? 'n/a'}</td>
                      <td className="py-3 font-mono">{observation.bestAskNo ?? 'n/a'}</td>
                      <td className="py-3 font-mono">{observation.liquidityUsd ?? 'n/a'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
