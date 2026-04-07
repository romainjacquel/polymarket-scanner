import type { ThemeDistributionItem } from '@polymarket-scanner/types';

import type { LiveFilterState } from '../lib/live-opportunities';

export function FiltersPanel(props: {
  filters: LiveFilterState;
  themes: ThemeDistributionItem[];
  defaultMinEdgePercent: number;
  onChange: (next: LiveFilterState) => void;
}) {
  const { filters, themes, defaultMinEdgePercent, onChange } = props;

  return (
    <div className="grid gap-4 rounded-[28px] border border-white/10 bg-white/5 p-5 backdrop-blur lg:grid-cols-7">
      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Theme</span>
        <select
          value={filters.theme ?? ''}
          onChange={(event) => onChange({ ...filters, theme: event.target.value || undefined })}
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        >
          <option value="">All themes</option>
          {themes.map((theme) => (
            <option key={theme.theme} value={theme.theme}>
              {theme.theme}
            </option>
          ))}
        </select>
      </label>

      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Grade</span>
        <select
          value={filters.gradeFilter}
          onChange={(event) =>
            onChange({
              ...filters,
              gradeFilter: event.target.value as LiveFilterState['gradeFilter'],
            })
          }
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        >
          <option value="A_B">A + B</option>
          <option value="A">A only</option>
          <option value="B">B only</option>
        </select>
      </label>

      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Min score</span>
        <input
          type="number"
          value={filters.minScore ?? ''}
          onChange={(event) =>
            onChange({
              ...filters,
              minScore: event.target.value ? Number(event.target.value) : undefined,
            })
          }
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        />
      </label>

      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Sort</span>
        <select
          value={filters.sort}
          onChange={(event) =>
            onChange({
              ...filters,
              sort: event.target.value as LiveFilterState['sort'],
            })
          }
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        >
          <option value="risk_adjusted_profitability_rank_desc">Risk-adjusted profitability</option>
          <option value="profitability_rank_desc">Raw profitability</option>
          <option value="expected_profit_desc">Expected profit</option>
          <option value="execution_confidence_desc">Execution confidence</option>
          <option value="score_desc">Score</option>
          <option value="net_edge_desc">Net edge</option>
        </select>
      </label>

      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Min edge (%)</span>
        <input
          type="number"
          step="0.01"
          value={filters.minNetEdge ?? ''}
          onChange={(event) =>
            onChange({
              ...filters,
              minNetEdge: event.target.value ? Number(event.target.value) : undefined,
            })
          }
          placeholder={`>= ${defaultMinEdgePercent.toFixed(2)}`}
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        />
        <p className="text-xs text-slate-500">Floor enforced at {defaultMinEdgePercent.toFixed(2)}%.</p>
      </label>

      <label className="space-y-2">
        <span className="text-xs uppercase tracking-[0.24em] text-slate-400">Target size</span>
        <input
          type="number"
          value={filters.targetSize ?? ''}
          onChange={(event) =>
            onChange({
              ...filters,
              targetSize: event.target.value ? Number(event.target.value) : undefined,
            })
          }
          className="w-full rounded-2xl border border-white/10 bg-ink/70 px-4 py-3 text-sm text-paper"
        />
      </label>

      <div className="flex flex-col justify-end gap-3 rounded-2xl border border-white/10 bg-black/20 p-4">
        <label className="flex items-center gap-3 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={filters.activeOnly}
            onChange={(event) => onChange({ ...filters, activeOnly: event.target.checked })}
            className="h-4 w-4 rounded border-white/10 bg-transparent"
          />
          Active markets only
        </label>
        <label className="flex items-center gap-3 text-sm text-slate-300">
          <input
            type="checkbox"
            checked={filters.freshOnly}
            onChange={(event) => onChange({ ...filters, freshOnly: event.target.checked })}
            className="h-4 w-4 rounded border-white/10 bg-transparent"
          />
          Fresh data only
        </label>
      </div>
    </div>
  );
}
