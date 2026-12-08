type Slice = { name: string; color: string; count: number };

// Every category starts with the same default color, so a repeat takes the next free one
const SPARE_COLORS = ['#1D4ED8', '#B45309', '#0E7490', '#047857', '#7C3AED', '#BE185D', '#C2410C', '#4D7C0F', '#475569', '#0F766E'];

function distinctColors(slices: Slice[]): string[] {
  const used = new Set(slices.map((s) => s.color.toUpperCase()));
  const seen = new Set<string>();
  return slices.map((s) => {
    const own = s.color.toUpperCase();
    if (!seen.has(own)) {
      seen.add(own);
      return own;
    }
    // shortcut: past ten repeats the spares run out and colors repeat again; add spares if an organization has more categories
    const spare = SPARE_COLORS.find((c) => !used.has(c)) ?? own;
    used.add(spare);
    return spare;
  });
}

// Empty space between arcs, in pathLength units; it shows the card behind, so it works in both themes
const GAP = 0.8;

export function CategoryDonut({ slices }: { slices: Slice[] }) {
  const total = Math.max(1, slices.reduce((sum, s) => sum + s.count, 0));
  const colors = distinctColors(slices);
  const gap = slices.filter((s) => s.count > 0).length > 1 ? GAP : 0;
  let start = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 200 200" aria-hidden="true">
        {slices.map((s, i) => {
          if (s.count === 0) return null;
          const pct = (s.count / total) * 100;
          const arc = Math.round(Math.max(pct - gap, 0) * 100) / 100;
          const ring = (
            <circle
              key={s.name}
              cx="100"
              cy="100"
              r="86"
              fill="none"
              stroke={colors[i]}
              strokeWidth="18"
              pathLength="100"
              strokeDasharray={`${arc} ${Math.round((100 - arc) * 100) / 100}`}
              strokeDashoffset={-start}
              transform="rotate(-90 100 100)"
            />
          );
          start += pct;
          return ring;
        })}
      </svg>
      <ul className="donut-legend">
        {slices.map((s, i) => (
          <li key={s.name}>
            <span className="dot" style={{ background: colors[i] }} aria-hidden="true" />
            <span className="donut-name">{s.name}</span> <strong>{s.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
