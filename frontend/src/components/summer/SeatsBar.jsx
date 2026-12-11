// Summer course registration: seats taken out of the maximum, as a thin bar and "2 of 3". Full = maroon.
export default function SeatsBar({ taken, max }) {
  const share = max ? Math.min(1, taken / max) : 0;
  const full = taken >= max;
  return (
    <span className="flex min-w-[8rem] items-center gap-3">
      <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-rule">
        <span className={`block h-full rounded-full ${full ? 'bg-maroon' : 'bg-indigo-600'}`} style={{ width: `${share * 100}%` }} />
      </span>
      <span className={`whitespace-nowrap tabular-nums ${full ? 'font-semibold text-maroon' : 'text-ink'}`}>
        {full ? 'Full' : `${taken} of ${max}`}
        <span className="sr-only">{full ? `, ${taken} of ${max} seats taken` : ' seats taken'}</span>
      </span>
    </span>
  );
}
