interface DataPoint {
  label: string;
  value: number;
}

interface TrendChartProps {
  title: string;
  unit: string;
  color: string;
  data: DataPoint[];
  emptyMessage: string;
}

export function TrendChart({ title, unit, color, data, emptyMessage }: TrendChartProps) {
  if (data.length < 2) {
    return (
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">{title}</h3>
        </div>
        <div className="chart-empty">{emptyMessage}</div>
      </div>
    );
  }

  const width = 460;
  const height = 185;
  const padLeft = 42;
  const padRight = 18;
  const padTop = 20;
  const padBottom = 30;

  const values = data.map((d) => d.value);
  const minVal = Math.min(...values);
  const maxVal = Math.max(...values);
  const spread = maxVal - minVal || Math.max(1, maxVal * 0.15);
  const yMin = Math.max(0, minVal - spread * 0.18);
  const yMax = maxVal + spread * 0.18;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = data.map((d, idx) => {
    const x = padLeft + (idx / Math.max(1, data.length - 1)) * plotW;
    const y = padTop + ((yMax - d.value) / (yMax - yMin)) * plotH;
    return { ...d, x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');

  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`;

  const latest = coords[coords.length - 1];
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  const avgY = padTop + ((yMax - avg) / (yMax - yMin)) * plotH;
  const gradId = `grad-${title.replace(/[^a-zA-Z0-9]/g, '')}`;

  return (
    <div className="card">
      <div className="card-header" style={{ marginBottom: 8 }}>
        <div>
          <h3 className="card-title">{title}</h3>
          <p className="card-subtitle mono">
            Avg {avg.toFixed(1)} {unit} · Latest {latest.value.toFixed(1)} {unit}
          </p>
        </div>
      </div>

      <div className="chart-wrap">
        <svg
          className="chart-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={title}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.22" />
              <stop offset="100%" stopColor={color} stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal guidelines */}
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + frac * plotH;
            const v = yMax - frac * (yMax - yMin);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#e4e1d9"
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10.5"
                  fill="#7c858c"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {v.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Average dashed line */}
          <line
            x1={padLeft}
            y1={avgY}
            x2={width - padRight}
            y2={avgY}
            stroke={color}
            strokeWidth="1"
            strokeDasharray="4 4"
            opacity="0.55"
          />

          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {coords.map((pt, idx) => (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={idx === coords.length - 1 ? 5 : 3.5}
                fill="#ffffff"
                stroke={color}
                strokeWidth="2.4"
              >
                <title>
                  {pt.label}: {pt.value.toFixed(1)} {unit}
                </title>
              </circle>
              {/* Show first, middle, and last date labels to keep axis crisp */}
              {(idx === 0 || idx === coords.length - 1 || idx === Math.floor(coords.length / 2)) && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor={idx === 0 ? 'start' : idx === coords.length - 1 ? 'end' : 'middle'}
                  fontSize="10.5"
                  fill="#7c858c"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {pt.label}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}
