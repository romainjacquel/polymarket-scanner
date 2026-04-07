import { HeartPulse, Radio, ServerCog } from 'lucide-react';

import { StatCard } from '../components/StatCard';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';

export function SystemHealthPage() {
  const { data, loading, error } = usePolling(() => api.getHealth(), [], 10_000);

  const okCount = data?.filter((item) => item.status === 'ok').length ?? 0;
  const warnCount = data?.filter((item) => item.status === 'warn').length ?? 0;

  return (
    <section className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Healthy" value={String(okCount)} detail="Services currently reporting OK" accent="text-tide" icon={<HeartPulse />} />
        <StatCard label="Warnings" value={String(warnCount)} detail="Services needing attention" accent="text-ember" icon={<Radio />} />
        <StatCard label="Tracked" value={String(data?.length ?? 0)} detail="Latest health records by service" icon={<ServerCog />} />
      </div>

      <div className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
        <h2 className="text-2xl font-semibold text-paper">System Health</h2>
        <p className="text-sm text-slate-400">WebSocket, scanner cadence, database latency and related diagnostics.</p>

        {loading && <p className="mt-4 text-sm text-slate-400">Loading health checks…</p>}
        {error && <p className="mt-4 text-sm text-rose-300">{error}</p>}

        {data && (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {data.map((item) => (
              <div key={item.service} className="rounded-[24px] border border-white/10 bg-black/20 p-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-semibold text-paper">{item.service}</h3>
                    <p className="text-sm text-slate-400">{new Date(item.checkedAt).toLocaleString()}</p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] ${
                      item.status === 'ok'
                        ? 'bg-emerald-400/15 text-emerald-200'
                        : item.status === 'warn'
                          ? 'bg-amber-400/15 text-amber-200'
                          : 'bg-rose-400/15 text-rose-200'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <pre className="mt-4 overflow-auto rounded-2xl bg-ink/80 p-4 text-xs text-slate-300">
                  {JSON.stringify(item.details, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
