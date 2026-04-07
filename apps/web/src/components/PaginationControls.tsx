type PaginationControlsProps = {
  page: number;
  totalPages: number;
  total: number;
  limit: number;
  onPageChange: (page: number) => void;
};

export function PaginationControls(props: PaginationControlsProps) {
  const { page, totalPages, total, limit, onPageChange } = props;
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = total === 0 ? 0 : Math.min(page * limit, total);

  return (
    <div className="mt-5 flex flex-col gap-3 border-t border-white/10 pt-4 text-sm text-slate-400 md:flex-row md:items-center md:justify-between">
      <p>
        Showing <span className="font-medium text-paper">{from}</span>
        {' - '}
        <span className="font-medium text-paper">{to}</span> of{' '}
        <span className="font-medium text-paper">{total}</span>
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="rounded-2xl border border-white/10 bg-black/20 px-4 py-2 text-paper disabled:cursor-not-allowed disabled:opacity-40"
        >
          Previous
        </button>
        <span className="rounded-2xl border border-white/10 bg-white/5 px-4 py-2 text-paper">
          Page {page} / {Math.max(totalPages, 1)}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="rounded-2xl border border-white/10 bg-black/20 px-4 py-2 text-paper disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}
