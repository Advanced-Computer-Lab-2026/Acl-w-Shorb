// Seats of a slot or offering: assigned / maximum capacity, with the system-calculated remaining count (Req 22).
export default function CapacityBar({ assigned, capacity, remaining }) {
  const ratio = capacity > 0 ? Math.min(1, assigned / capacity) : 0;
  const full = capacity > 0 && remaining === 0;
  const bar = full ? 'bg-red-500' : ratio >= 0.9 ? 'bg-amber-500' : 'bg-indigo-600';

  return (
    <div className="min-w-[9rem]">
      <div className="flex items-baseline justify-between gap-3 text-sm tabular-nums">
        <span className="font-semibold text-gray-900">
          {assigned}
          <span className="font-normal text-gray-500"> / {capacity}</span>
        </span>
        <span className={`text-xs font-medium ${full ? 'text-red-700' : 'text-gray-500'}`}>
          {full ? 'Full' : `${remaining} left`}
        </span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-100"
        role="progressbar"
        aria-label="Seats assigned"
        aria-valuemin={0}
        aria-valuemax={capacity}
        aria-valuenow={assigned}
      >
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${ratio * 100}%` }} />
      </div>
    </div>
  );
}
