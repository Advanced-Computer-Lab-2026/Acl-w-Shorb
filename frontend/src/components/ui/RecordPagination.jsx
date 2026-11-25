import { ArrowLeft, ArrowRight } from 'lucide-react';

const buttonClass = 'grid size-7 place-items-center rounded-sm text-[var(--record-navy,#121752)] enabled:hover:opacity-70 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#121752]';

export default function RecordPagination({ label, pageIndex, pageCount, onPageChange }) {
  return (
    <nav aria-label={label} className="ml-auto mt-3 flex w-fit flex-col items-center gap-0.5">
      <div className="flex gap-1">
        <button type="button" className={buttonClass} aria-label="Previous page" disabled={pageIndex === 0} onClick={() => onPageChange(pageIndex - 1)}>
          <ArrowLeft aria-hidden="true" className="size-3.5" />
        </button>
        <button type="button" className={buttonClass} aria-label="Next page" disabled={pageIndex === pageCount - 1} onClick={() => onPageChange(pageIndex + 1)}>
          <ArrowRight aria-hidden="true" className="size-3.5" />
        </button>
      </div>
      <p role="status" className="text-xs tabular-nums text-[var(--record-muted,#53606a)]">
        <span className="sr-only">Page </span>{pageIndex + 1} of {pageCount}
      </p>
    </nav>
  );
}
