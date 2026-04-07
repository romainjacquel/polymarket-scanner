export function GradeBadge({ grade }: { grade: string }) {
  const className =
    grade === 'A'
      ? 'border-emerald-300/50 bg-emerald-500/20 text-emerald-100 shadow-[0_0_20px_rgba(16,185,129,0.12)]'
      : grade === 'B'
        ? 'border-sky-300/45 bg-sky-500/20 text-sky-100 shadow-[0_0_20px_rgba(56,189,248,0.12)]'
        : 'bg-white/10 text-slate-200 border-white/10';

  return (
    <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-semibold tracking-[0.2em] ${className}`}>
      {grade}
    </span>
  );
}
