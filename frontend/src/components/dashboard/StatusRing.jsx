export default function StatusRing({ groups, unit }) {
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  let end = 0;
  const stops = groups.filter(({ count }) => count > 0).map(({ color, count }) => {
    const start = end;
    end += count;
    return `${color} ${start / total * 100}% ${end / total * 100}%`;
  });

  return (
    <div className="offering-status-breakdown">
      <div
        className="offering-status-ring"
        aria-hidden="true"
        style={total ? { background: `conic-gradient(${stops.join(', ')})` } : undefined}
      >
        <div><strong>{total}</strong><span>{unit}</span></div>
      </div>
      <div>
        {groups.map(({ label, color, count }) => (
          <div className="offering-status-row" key={label}>
            <span><i style={{ backgroundColor: color }} aria-hidden="true" />{label}</span>
            <strong>{count}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}
