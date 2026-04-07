import type { ReactNode } from 'react';

export function StatCard(props: { label: string; value: string; detail: string; accent?: string; icon?: ReactNode }) {
  return (
    <div className="rounded-[24px] border border-white/10 bg-white/5 p-5 backdrop-blur">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.28em] text-slate-400">{props.label}</p>
          <p className={`mt-3 font-mono text-3xl font-semibold ${props.accent ?? 'text-paper'}`}>
            {props.value}
          </p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/20 p-3 text-tide">{props.icon}</div>
      </div>
      <p className="mt-3 text-sm text-slate-400">{props.detail}</p>
    </div>
  );
}
