type Month = { label: string; count: number };

export function MonthBars({ months }: { months: Month[] }) {
  const max = Math.max(1, ...months.map((m) => m.count));
  const slot = 600 / months.length;
  return (
    <svg className="month-bars" viewBox="0 0 600 220" aria-hidden="true">
      {months.map((m, i) => {
        const h = m.count / max ** 0.5 * 180;
        return (
          <g key={m.label}>
            <rect x={i * slot + slot / 4} y={190 - h} width={slot / 2} height={h} rx="4" />
            <text x={i * slot + slot / 2} y="212" textAnchor="middle">
              {m.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}