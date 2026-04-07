export function ReasonPills({ reasons }: { reasons: string[] }) {
  return (
    <div className="flex flex-wrap gap-2">
      {reasons.map((reason) => (
        <span
          key={reason}
          className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300"
        >
          {reason}
        </span>
      ))}
    </div>
  );
}
