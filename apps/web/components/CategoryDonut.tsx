type Slice = { name: string; color: string; count: number };

export function CategoryDonut({ slices }: { slices: Slice[] }) {
  const total = Math.max(1, slices.reduce((sum, s) => sum + s.count, 0));
  let start = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {slices.map((s) => {
          const pct = (s.count / total) * 100;
          const ring = (
            <circle
              key={s.name}
              cx="100"
              cy="100"
              r="80"
              fill="none"
              stroke={s.color}
              strokeWidth="28"
              pathLength="100"
              strokeDasharray={`${pct} ${100 - pct}`}
              strokeDashoffset={-start}
              transform="rotate(-90 100 100)"
            />
          );
          start += pct;
          return ring;
        })}
      </svg>
      <ul className="donut-legend">
        {slices.map((s) => (
          <li key={s.name}>
            <span className="dot" style={{ background: s.color }} aria-hidden="true" />
            {s.name} <strong>{s.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
