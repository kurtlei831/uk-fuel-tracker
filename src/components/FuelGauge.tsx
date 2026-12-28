import { formatFuelFraction, getFuelColor } from '../utils/i18n';

interface FuelGaugeProps {
  label: string;
  value: number;
  onChange: (pct: number) => void;
  id?: string;
}

const PRESETS = [
  { label: 'E', value: 0 },
  { label: '1/8', value: 12.5 },
  { label: '1/4', value: 25 },
  { label: '1/2', value: 50 },
  { label: '3/4', value: 75 },
  { label: 'F', value: 100 },
];

export function FuelGauge({ label, value, onChange, id }: FuelGaugeProps) {
  const fillColor = getFuelColor(value);

  return (
    <div className="gauge-box">
      <div className="gauge-top-row">
        <label htmlFor={id} className="gauge-label">
          {label}
        </label>
        <span className="gauge-readout">{formatFuelFraction(value)}</span>
      </div>

      <div className="gauge-track-visual" aria-hidden="true">
        <div
          className="gauge-track-fill"
          style={{ width: `${Math.max(2, Math.min(100, value))}%`, background: fillColor }}
        />
      </div>

      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={2.5}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="gauge-slider"
      />

      <div className="gauge-ticks">
        {PRESETS.map((p) => {
          const isActive = Math.abs(value - p.value) < 3;
          return (
            <button
              key={p.label}
              type="button"
              className={`gauge-tick-btn ${isActive ? 'active' : ''}`}
              onClick={() => onChange(p.value)}
            >
              {p.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
