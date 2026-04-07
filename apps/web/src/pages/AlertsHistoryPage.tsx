import { GradeBadge } from '../components/GradeBadge';
import { usePolling } from '../hooks/usePolling';
import { api } from '../lib/api';

export function AlertsHistoryPage() {
  const { data, loading, error } = usePolling(() => api.getAlerts(), [], 15_000);

  return (
    <section className="rounded-[28px] border border-white/10 bg-white/5 p-6 backdrop-blur">
      <div className="mb-6">
        <h2 className="text-2xl font-semibold text-paper">Alerts History</h2>
        <p className="text-sm text-slate-400">Email deliveries and failures for Grade A opportunities.</p>
      </div>

      {loading && <p className="text-sm text-slate-400">Loading alert history…</p>}
      {error && <p className="text-sm text-rose-300">{error}</p>}

      {data && (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left uppercase tracking-[0.2em] text-slate-500">
              <tr>
                <th className="pb-3">Sent</th>
                <th className="pb-3">Market</th>
                <th className="pb-3">Theme</th>
                <th className="pb-3">Grade</th>
                <th className="pb-3">Score</th>
                <th className="pb-3">Recipient</th>
                <th className="pb-3">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.map((alert) => (
                <tr key={alert.id} className="border-t border-white/5 text-slate-300">
                  <td className="py-4">{new Date(alert.sentAt).toLocaleString()}</td>
                  <td className="py-4">{alert.question}</td>
                  <td className="py-4">{alert.theme ?? 'Unknown'}</td>
                  <td className="py-4">
                    <GradeBadge grade={alert.grade} />
                  </td>
                  <td className="py-4 font-mono">{alert.score}</td>
                  <td className="py-4">{alert.recipient ?? 'n/a'}</td>
                  <td className="py-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        alert.success ? 'bg-emerald-400/15 text-emerald-200' : 'bg-rose-400/15 text-rose-200'
                      }`}
                    >
                      {alert.success ? 'Delivered' : 'Failed'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
