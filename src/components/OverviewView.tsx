import { PlusCircle, Receipt } from 'lucide-react';
import type {
  CarProfile,
  CarSummaryStats,
  ComputedEntryMetrics,
  Language,
} from '../types/fuel';
import { FUEL_TYPE_LABELS, t } from '../utils/i18n';
import { BeforeAfterCompare } from './BeforeAfterCompare';
import { TrendChart } from './TrendChart';
import { UkPlate } from './UkPlate';

interface OverviewViewProps {
  lang: Language;
  car: CarProfile;
  stats: CarSummaryStats;
  computedEntries: ComputedEntryMetrics[];
  photosMap: Record<string, string>;
  onOpenRefuel: () => void;
  onZoomPhoto: (src: string, title: string) => void;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(5, 10);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export function OverviewView({
  lang,
  car,
  stats,
  computedEntries,
  photosMap,
  onOpenRefuel,
  onZoomPhoto,
}: OverviewViewProps) {
  const strings = t(lang);
  const chronological = [...computedEntries].reverse();

  const mpgSeries = chronological
    .filter((c) => c.mpg !== undefined)
    .map((c) => ({ label: shortDate(c.entry.dateTime), value: c.mpg! }));

  const ppmSeries = chronological
    .filter((c) => c.pencePerMile !== undefined)
    .map((c) => ({ label: shortDate(c.entry.dateTime), value: c.pencePerMile! }));

  const pplSeries = chronological
    .filter((c) => c.pencePerLitre !== undefined)
    .map((c) => ({ label: shortDate(c.entry.dateTime), value: c.pencePerLitre! }));

  const latest = computedEntries[0];

  return (
    <div className="stack-lg">
      {/* Hero Telemetry Banner */}
      <section className="hero-banner" aria-label={car.model}>
        <div className="hero-top">
          <div className="hero-car-heading">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <UkPlate plate={car.plate} size="md" />
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '3px 9px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.14)',
                }}
              >
                {FUEL_TYPE_LABELS[car.fuelType].short}
              </span>
            </div>
            <h1 className="hero-car-name">{car.model}</h1>
            <div className="hero-car-sub mono">
              <span>
                {stats.fillCount} {strings.fillUps}
              </span>
              {stats.totalMilesTracked > 0 && (
                <span>
                  · {Math.round(stats.totalMilesTracked).toLocaleString()} {strings.milesTracked}
                </span>
              )}
              {stats.totalLitres > 0 && <span>· {stats.totalLitres.toFixed(1)} L</span>}
            </div>
          </div>

          <button
            type="button"
            id="hero-log-refuel-btn"
            className="hero-cta-btn"
            onClick={onOpenRefuel}
          >
            <PlusCircle size={18} />
            {strings.logRefuel}
          </button>
        </div>

        <div className="kpi-grid">
          <div className="kpi-tile">
            <span className="kpi-label">{strings.avgMpg}</span>
            <div className="kpi-value">
              {stats.avgMpg !== undefined ? stats.avgMpg.toFixed(1) : '—'}
              <span className="kpi-unit">MPG</span>
            </div>
            <span className="kpi-hint">
              {stats.bestMpg !== undefined
                ? lang === 'zh'
                  ? `最佳 ${stats.bestMpg.toFixed(1)} MPG`
                  : `Best ${stats.bestMpg.toFixed(1)} MPG`
                : 'UK Imperial (4.55L/gal)'}
            </span>
          </div>

          <div className="kpi-tile">
            <span className="kpi-label">{strings.avgPencePerMile}</span>
            <div className="kpi-value">
              {stats.avgPencePerMile !== undefined ? stats.avgPencePerMile.toFixed(1) : '—'}
              <span className="kpi-unit">p/mi</span>
            </div>
            <span className="kpi-hint">
              {stats.lowestPencePerMile !== undefined
                ? lang === 'zh'
                  ? `最低 ${stats.lowestPencePerMile.toFixed(1)} p/mi`
                  : `Lowest ${stats.lowestPencePerMile.toFixed(1)} p/mi`
                : lang === 'zh'
                  ? '每哩實際油費'
                  : 'Running fuel cost'}
            </span>
          </div>

          <div className="kpi-tile">
            <span className="kpi-label">{strings.avgPencePerLitre}</span>
            <div className="kpi-value">
              {stats.avgPencePerLitre !== undefined ? stats.avgPencePerLitre.toFixed(1) : '—'}
              <span className="kpi-unit">p/L</span>
            </div>
            <span className="kpi-hint">
              {stats.latestPencePerLitre !== undefined
                ? `${strings.latestPrice}: ${stats.latestPencePerLitre.toFixed(1)}p`
                : '£/L pump average'}
            </span>
          </div>

          <div className="kpi-tile">
            <span className="kpi-label">{strings.totalSpent}</span>
            <div className="kpi-value">
              £{stats.totalSpentGbp.toFixed(2)}
            </div>
            <span className="kpi-hint">
              {stats.fillCount > 0
                ? lang === 'zh'
                  ? `平均每次 £${(stats.totalSpentGbp / stats.fillCount).toFixed(2)}`
                  : `Avg £${(stats.totalSpentGbp / stats.fillCount).toFixed(2)} / fill`
                : 'GBP (£)'}
            </span>
          </div>
        </div>
      </section>

      {computedEntries.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <h2 className="card-title" style={{ fontSize: '1.12rem' }}>
            {strings.noEntriesTitle}
          </h2>
          <p className="card-subtitle" style={{ maxWidth: 460, margin: '8px auto 18px' }}>
            {strings.noEntriesDesc}
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={onOpenRefuel}>
            <PlusCircle size={18} />
            {strings.logRefuel}
          </button>
        </div>
      ) : (
        <>
          {/* Latest Before vs After Dashboard Comparison */}
          {latest && (
            <section className="card">
              <div className="card-header">
                <div>
                  <h2 className="card-title">{strings.latestComparison}</h2>
                  <p className="card-subtitle">
                    {shortDate(latest.entry.dateTime)} · {latest.entry.station}
                    {latest.entry.totalCostGbp !== undefined
                      ? ` · £${latest.entry.totalCostGbp.toFixed(2)}`
                      : ''}
                    {latest.pencePerLitre !== undefined
                      ? ` (${latest.pencePerLitre.toFixed(1)} p/L)`
                      : ''}
                  </p>
                </div>

                {latest.entry.receiptPhotoId && photosMap[latest.entry.receiptPhotoId] && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      onZoomPhoto(
                        photosMap[latest.entry.receiptPhotoId!],
                        `${latest.entry.station} — ${strings.receiptPhoto}`
                      )
                    }
                  >
                    <Receipt size={14} />
                    {lang === 'zh' ? '睇油單' : 'Receipt'}
                  </button>
                )}
              </div>

              <BeforeAfterCompare
                lang={lang}
                beforePhoto={
                  latest.entry.beforePhotoId ? photosMap[latest.entry.beforePhotoId] : undefined
                }
                afterPhoto={
                  latest.entry.afterPhotoId ? photosMap[latest.entry.afterPhotoId] : undefined
                }
                beforeFuelPct={latest.entry.beforeFuelPct}
                afterFuelPct={latest.entry.afterFuelPct}
                beforeRangeMiles={latest.entry.beforeRangeMiles}
                afterRangeMiles={latest.entry.afterRangeMiles}
                litres={latest.entry.litres}
                onZoom={onZoomPhoto}
              />
            </section>
          )}

          {/* Trend Charts */}
          <section className="charts-grid">
            <TrendChart
              title={strings.mpgTrend}
              unit="MPG"
              color="#0f4c3a"
              data={mpgSeries}
              emptyMessage={
                lang === 'zh'
                  ? '累積 2 次含里數嘅入油記錄後就會自動繪製 UK MPG 走勢圖'
                  : 'Log at least 2 fill-ups with miles to see your UK MPG trend'
              }
            />
            <TrendChart
              title={strings.ppmTrend}
              unit="p/mi"
              color="#c9710c"
              data={ppmSeries}
              emptyMessage={
                lang === 'zh'
                  ? '累積 2 次含里數嘅入油記錄後就會自動繪製每哩油費走勢圖'
                  : 'Log at least 2 fill-ups with miles to see your pence/mile trend'
              }
            />
          </section>

          {pplSeries.length >= 2 && (
            <TrendChart
              title={strings.pplTrend}
              unit="p/L"
              color="#2563eb"
              data={pplSeries}
              emptyMessage=""
            />
          )}
        </>
      )}
    </div>
  );
}
