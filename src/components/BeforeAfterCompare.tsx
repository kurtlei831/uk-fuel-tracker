import { useState } from 'react';
import { Camera, MoveHorizontal } from 'lucide-react';
import type { Language } from '../types/fuel';
import { formatFuelFraction, getFuelColor, t } from '../utils/i18n';

interface BeforeAfterCompareProps {
  lang: Language;
  beforePhoto?: string;
  afterPhoto?: string;
  beforeFuelPct: number;
  afterFuelPct: number;
  beforeRangeMiles?: number;
  afterRangeMiles?: number;
  litres?: number;
  onZoom?: (src: string, title: string) => void;
}

export function BeforeAfterCompare({
  lang,
  beforePhoto,
  afterPhoto,
  beforeFuelPct,
  afterFuelPct,
  beforeRangeMiles,
  afterRangeMiles,
  litres,
  onZoom,
}: BeforeAfterCompareProps) {
  const strings = t(lang);
  const bothPhotos = Boolean(beforePhoto && afterPhoto);
  const [mode, setMode] = useState<'side' | 'slider'>('side');
  const [splitPct, setSplitPct] = useState(50);

  const fuelDelta = Math.round((afterFuelPct - beforeFuelPct) * 10) / 10;
  const rangeDelta =
    beforeRangeMiles !== undefined && afterRangeMiles !== undefined
      ? Math.round(afterRangeMiles - beforeRangeMiles)
      : undefined;

  return (
    <div className="compare-card">
      <div className="compare-header">
        <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--ink-primary)' }}>
          {strings.beforeTag} ↔ {strings.afterTag}
        </div>
        {bothPhotos && (
          <div className="compare-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'side'}
              className={`compare-mode-btn ${mode === 'side' ? 'active' : ''}`}
              onClick={() => setMode('side')}
            >
              {strings.sideBySide}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'slider'}
              className={`compare-mode-btn ${mode === 'slider' ? 'active' : ''}`}
              onClick={() => setMode('slider')}
            >
              {strings.sliderMode}
            </button>
          </div>
        )}
      </div>

      {mode === 'slider' && bothPhotos ? (
        <div className="compare-slider-stage">
          <img src={afterPhoto} alt={strings.afterTag} />
          <div
            className="compare-slider-clip"
            style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
          >
            <img src={beforePhoto} alt={strings.beforeTag} />
          </div>
          <span className="compare-badge before">{strings.beforeTag}</span>
          <span className="compare-badge after" style={{ left: 'auto', right: 8 }}>
            {strings.afterTag}
          </span>
          <div className="compare-divider" style={{ left: `${splitPct}%` }}>
            <div className="compare-divider-knob">
              <MoveHorizontal size={16} />
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={splitPct}
            onChange={(e) => setSplitPct(Number(e.target.value))}
            aria-label="Compare before and after dashboard photo"
            className="compare-range-input"
          />
        </div>
      ) : (
        <div className="compare-side-by-side">
          <div
            className="compare-photo-slot"
            onClick={() => beforePhoto && onZoom?.(beforePhoto, strings.beforeDashPhoto)}
          >
            <span className="compare-badge before">{strings.beforeTag}</span>
            {beforePhoto ? (
              <img src={beforePhoto} alt={strings.beforeDashPhoto} />
            ) : (
              <div className="compare-photo-placeholder">
                <Camera size={20} />
                <span>{strings.noBeforePhoto}</span>
              </div>
            )}
          </div>

          <div
            className="compare-photo-slot"
            onClick={() => afterPhoto && onZoom?.(afterPhoto, strings.afterDashPhoto)}
          >
            <span className="compare-badge after">{strings.afterTag}</span>
            {afterPhoto ? (
              <img src={afterPhoto} alt={strings.afterDashPhoto} />
            ) : (
              <div className="compare-photo-placeholder">
                <Camera size={20} />
                <span>{strings.noAfterPhoto}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Visual Fuel Level & Range Delta Summary */}
      <div className="compare-delta-strip">
        <div className="delta-pill">
          <div className="delta-pill-label">{strings.fuelGain}</div>
          <div className="delta-pill-value">
            {formatFuelFraction(beforeFuelPct).split(' ')[0]} →{' '}
            {formatFuelFraction(afterFuelPct).split(' ')[0]}{' '}
            <span className={fuelDelta > 0 ? 'delta-positive' : ''}>
              ({fuelDelta >= 0 ? '+' : ''}
              {fuelDelta}%)
            </span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 7 }}>
            <div className="mini-gauge-bar">
              <div
                className="mini-gauge-fill"
                style={{ width: `${beforeFuelPct}%`, background: getFuelColor(beforeFuelPct) }}
              />
            </div>
            <div className="mini-gauge-bar">
              <div
                className="mini-gauge-fill"
                style={{ width: `${afterFuelPct}%`, background: getFuelColor(afterFuelPct) }}
              />
            </div>
          </div>
        </div>

        <div className="delta-pill">
          <div className="delta-pill-label">{strings.rangeGain}</div>
          <div className="delta-pill-value">
            {beforeRangeMiles !== undefined || afterRangeMiles !== undefined ? (
              <>
                {beforeRangeMiles ?? '—'} → {afterRangeMiles ?? '—'} mi
                {rangeDelta !== undefined && (
                  <div className={rangeDelta >= 0 ? 'delta-positive' : ''} style={{ fontSize: '0.8rem' }}>
                    {rangeDelta >= 0 ? '+' : ''}
                    {rangeDelta} mi
                  </div>
                )}
              </>
            ) : (
              <span style={{ color: 'var(--ink-tertiary)', fontWeight: 500 }}>—</span>
            )}
          </div>
        </div>

        {litres !== undefined && litres > 0 && (
          <div className="delta-pill">
            <div className="delta-pill-label">{strings.litresFilled}</div>
            <div className="delta-pill-value">
              +{litres.toFixed(2)} L
              {fuelDelta > 5 && (
                <div style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)', fontWeight: 500 }}>
                  ~{Math.round((litres / (fuelDelta / 100)) * 10) / 10} L est. tank
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
