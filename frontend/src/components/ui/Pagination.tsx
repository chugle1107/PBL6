import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/**
 * The current page of a list, back to the first page whenever resetKey changes (a new filter,
 * search or sort), in the same render, so the list never asks for page 3 of a new filter.
 */
export const usePage = (resetKey: string) => {
  const [state, setState] = useState({ key: resetKey, page: 0 });
  const page = state.key === resetKey ? state.page : 0;
  const setPage = (next: number) => setState({ key: resetKey, page: next });
  return [page, setPage] as const;
};

/** Page buttons in the look of "Trận của tôi": first, last, and the pages around the current one. */
export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
  className?: string;
}> = ({ page, totalPages, onChange, className = '' }) => {
  // A list that shrank (the last row of the last page deleted) moves back to its new last page.
  useEffect(() => {
    if (totalPages > 0 && page > totalPages - 1) onChange(totalPages - 1);
  }, [page, totalPages]); // eslint-disable-line react-hooks/exhaustive-deps

  if (totalPages <= 1) return null;
  return (
    <nav className={`flex items-center justify-center gap-2 ${className}`} aria-label="Phân trang">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, page - 1))}
        disabled={page === 0}
        className="p-2 rounded-md border border-ink/15 text-ink disabled:opacity-30 disabled:cursor-not-allowed hover:border-pitch/50"
        aria-label="Trang trước"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      {Array.from({ length: totalPages }, (_, i) => i)
        .filter((i) => i === 0 || i === totalPages - 1 || Math.abs(i - page) <= 1)
        .map((i, idx, arr) => (
          <React.Fragment key={i}>
            {idx > 0 && i - arr[idx - 1] > 1 && <span className="text-ink/40 px-1">…</span>}
            <button
              type="button"
              onClick={() => onChange(i)}
              aria-current={i === page ? 'page' : undefined}
              className={`min-w-[2.25rem] h-9 rounded-md text-sm tabular-nums ${
                i === page ? 'bg-pitch text-white font-semibold' : 'border border-ink/15 text-ink hover:border-pitch/50'
              }`}
            >
              {i + 1}
            </button>
          </React.Fragment>
        ))}
      <button
        type="button"
        onClick={() => onChange(Math.min(totalPages - 1, page + 1))}
        disabled={page >= totalPages - 1}
        className="p-2 rounded-md border border-ink/15 text-ink disabled:opacity-30 disabled:cursor-not-allowed hover:border-pitch/50"
        aria-label="Trang sau"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </nav>
  );
};
