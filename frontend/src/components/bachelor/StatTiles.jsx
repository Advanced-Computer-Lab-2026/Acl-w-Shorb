// B7: a row of counts (preview, results). Number first, then what it counts.
export default function StatTiles({ items, label }) {
  return (
    <dl className="grid grid-cols-2 gap-px border border-rule bg-rule sm:grid-cols-3 lg:grid-cols-6" aria-label={label}>
      {items.map(({ key, label: text, value, tone }) => (
        <div key={key} className="bg-white px-4 py-3">
          <dt className="text-sm text-muted">{text}</dt>
          <dd className={`font-serif text-3xl font-semibold tabular-nums ${tone || 'text-ink'}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

