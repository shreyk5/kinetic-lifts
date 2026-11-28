import React from 'react';

/**
 * Responsive Vanilla SVG Line + Area Trend Chart using CSS Theme Variables.
 */
export default function SparkChart({
  points = [],
  unit = 'kg',
  height = 165,
  emptyLabel = 'Log at least 2 entries to view trend curve.',
}) {
  if (!points || points.length === 0) {
    return (
      <div className="sub-panel" style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
        {emptyLabel}
      </div>
    );
  }

  if (points.length === 1) {
    return (
      <div className="sub-panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{points[0].label}</span>
        <strong className="mono" style={{ fontSize: '0.95rem', color: 'var(--accent-primary)' }}>
          {points[0].value} {unit}
        </strong>
      </div>
    );
  }

  const width = 520;
  const padLeft = 44;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const vals = points.map((p) => Number(p.value));
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const spread = Math.max(1, rawMax - rawMin);
  const minVal = rawMin - spread * 0.18;
  const maxVal = rawMax + spread * 0.18;

  const coords = points.map((p, idx) => {
    const x = padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + (1 - (Number(p.value) - minVal) / (maxVal - minVal)) * plotH;
    return { ...p, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', minWidth: '280px' }}
        role="img"
        aria-label={`Trend chart in ${unit}`}
      >
        <defs>
          <linearGradient id="kineticAreaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal Reference Lines */}
        {[0, 0.5, 1].map((t) => {
          const y = padTop + t * plotH;
          const v = (maxVal - t * (maxVal - minVal)).toFixed(1);
          return (
            <g key={t}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="var(--border-subtle)"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 4}
                textAnchor="end"
                fill="var(--text-muted)"
                fontSize="12"
                fontFamily="JetBrains Mono, monospace"
              >
                {v}
              </text>
            </g>
          );
        })}

        {/* Area & Line */}
        <path d={areaPath} fill="url(#kineticAreaFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points & First/Last Date Labels */}
        {coords.map((c, idx) => {
          const showLabel =
            points.length <= 6 || idx === 0 || idx === coords.length - 1 || idx === Math.floor(coords.length / 2);
          return (
            <g key={`${c.label}-${idx}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r="4"
                fill="var(--bg-surface)"
                stroke="var(--accent-primary)"
                strokeWidth="2.2"
              >
                <title>{`${c.label}: ${c.value} ${unit}`}</title>
              </circle>
              {showLabel && (
                <text
                  x={c.x}
                  y={height - 6}
                  textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                  fill="var(--text-muted)"
                  fontSize="12"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {c.label.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
