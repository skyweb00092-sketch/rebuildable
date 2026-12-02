import { DIMENSIONS, type DimensionKey, type Teardown } from "@/lib/schema";

const SHORT_LABELS: Record<DimensionKey, string> = {
  data: "Data",
  integrations: "Integrations",
  realtime: "Real-time",
  compliance: "Compliance",
  domain: "Domain",
  frontend: "Frontend",
  infra: "Infra",
};

type Series = { name: string; dimensions: Teardown["dimensions"]; color: string };

export function RadarChart({ series, size = 320 }: { series: Series[]; size?: number }) {
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.34;
  const n = DIMENSIONS.length;

  const pt = (idx: number, val: number) => {
    const angle = (Math.PI * 2 * idx) / n - Math.PI / 2;
    const rad = (val / 5) * r;
    return [cx + Math.cos(angle) * rad, cy + Math.sin(angle) * rad] as const;
  };

  return (
    <figure style={{ margin: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`Dimension radar chart for ${series.map((s) => s.name).join(" vs ")}`} style={{ overflow: "visible", maxWidth: "100%", height: "auto" }}>
        {[1, 2, 3, 4, 5].map((ring) => {
          const pts = DIMENSIONS.map((_, i) => pt(i, ring).join(",")).join(" ");
          return (
            <polygon
              key={ring}
              points={pts}
              fill={ring === 5 ? "color-mix(in hsl, var(--paper-2) 60%, transparent)" : "none"}
              stroke="var(--rule)"
              strokeDasharray={ring < 5 ? "2 3" : undefined}
              strokeWidth={1}
            />
          );
        })}

        {DIMENSIONS.map((d, i) => {
          const [x, y] = pt(i, 5);
          const [lx, ly] = pt(i, 6.15);
          return (
            <g key={d.key}>
              <line x1={cx} y1={cy} x2={x} y2={y} stroke="var(--rule)" strokeWidth={1} />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fill="var(--ink-2)"
                fontSize={11}
                fontFamily="var(--font-mono)"
              >
                {SHORT_LABELS[d.key]}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = DIMENSIONS.map((d, i) => pt(i, s.dimensions[d.key].score).join(",")).join(" ");
          return (
            <g key={s.name}>
              <polygon points={pts} fill={s.color} fillOpacity={0.18} stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" />
              {DIMENSIONS.map((d, i) => {
                const [x, y] = pt(i, s.dimensions[d.key].score);
                return (
                  <circle key={d.key} cx={x} cy={y} r={3.6} fill={s.color} stroke="var(--card)" strokeWidth={1.5}>
                    <title>{`${s.name} · ${d.label}: ${s.dimensions[d.key].score}/5`}</title>
                  </circle>
                );
              })}
            </g>
          );
        })}
      </svg>

      {series.length > 1 && (
        <figcaption className="row" style={{ gap: 16 }}>
          {series.map((s) => (
            <span key={s.name} className="row small" style={{ gap: 6 }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color, display: "inline-block" }} />
              <strong style={{ color: "var(--ink)" }}>{s.name}</strong>
            </span>
          ))}
        </figcaption>
      )}
    </figure>
  );
}
