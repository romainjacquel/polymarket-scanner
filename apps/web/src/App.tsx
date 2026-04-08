import { Activity, Bell, Beaker, HeartPulse, Radar, ScrollText } from 'lucide-react';
import { NavLink, Route, Routes } from 'react-router-dom';

import { AlgorithmDiagnosticsPage } from './pages/AlgorithmDiagnosticsPage';
import { AlertsHistoryPage } from './pages/AlertsHistoryPage';
import { HistoricalSignalDetailPage } from './pages/HistoricalSignalDetailPage';
import { HistoricalSignalsPage } from './pages/HistoricalSignalsPage';
import { LiveOpportunitiesPage } from './pages/LiveOpportunitiesPage';
import { OpportunityDetailPage } from './pages/OpportunityDetailPage';
import { SystemHealthPage } from './pages/SystemHealthPage';

const navigation = [
  { to: '/', label: 'Live', icon: Radar },
  { to: '/history', label: 'History', icon: ScrollText },
  { to: '/diagnostics', label: 'Diagnostics', icon: Beaker },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/health', label: 'Health', icon: HeartPulse },
];

export default function App() {
  return (
    <div className="min-h-screen px-4 py-6 sm:px-6 lg:px-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <header className="rounded-[28px] border border-white/10 bg-white/5 p-6 shadow-glow backdrop-blur">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-tide/40 bg-tide/10 px-3 py-1 text-xs uppercase tracking-[0.32em] text-tide">
                <Activity className="h-3.5 w-3.5" />
                Polymarket Arb Scanner
              </div>
              <div>
                <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-paper sm:text-5xl">
                  High-confidence arbitrage only.
                </h1>
                <p className="mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
                  Books first, false positives last. The dashboard surfaces executable YES/NO opportunities,
                  persistence, score drivers, alerts, and runtime health.
                </p>
              </div>
            </div>
            <nav className="flex flex-wrap gap-2">
              {navigation.map((item) => {
                const Icon = item.icon;

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={({ isActive }) =>
                      [
                        'inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all',
                        isActive
                          ? 'bg-paper text-ink shadow-lg'
                          : 'border border-white/10 bg-white/5 text-paper hover:bg-white/10',
                      ].join(' ')
                    }
                  >
                    <Icon className="h-4 w-4" />
                    {item.label}
                  </NavLink>
                );
              })}
            </nav>
          </div>
        </header>

        <Routes>
          <Route path="/" element={<LiveOpportunitiesPage />} />
          <Route path="/history" element={<HistoricalSignalsPage />} />
          <Route path="/history/:id" element={<HistoricalSignalDetailPage />} />
          <Route path="/diagnostics" element={<AlgorithmDiagnosticsPage />} />
          <Route path="/opportunities/:id" element={<OpportunityDetailPage />} />
          <Route path="/alerts" element={<AlertsHistoryPage />} />
          <Route path="/health" element={<SystemHealthPage />} />
        </Routes>
      </div>
    </div>
  );
}
