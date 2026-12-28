import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  PlusCircle,
  Receipt,
  Search,
  Trash2,
} from 'lucide-react';
import type { ComputedEntryMetrics, FuelEntry, Language } from '../types/fuel';
import { FUEL_TYPE_LABELS, t } from '../utils/i18n';
import { BeforeAfterCompare } from './BeforeAfterCompare';

interface HistoryViewProps {
  lang: Language;
  computedEntries: ComputedEntryMetrics[];
  photosMap: Record<string, string>;
  onEdit: (entry: FuelEntry) => void;
  onDelete: (entry: FuelEntry) => void;
  onOpenRefuel: () => void;
  onZoomPhoto: (src: string, title: string) => void;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function HistoryView({
  lang,
  computedEntries,
  photosMap,
  onEdit,
  onDelete,
  onOpenRefuel,
  onZoomPhoto,
}: HistoryViewProps) {
  const strings = t(lang);
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(computedEntries[0]?.entry.id ?? null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return computedEntries;
    return computedEntries.filter((c) => {
      const e = c.entry;
      return (
        e.station.toLowerCase().includes(q) ||
        e.dateTime.toLowerCase().includes(q) ||
        (e.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [computedEntries, query]);

  return (
    <div className="stack-md">
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--ink-tertiary)',
            }}
          />
          <input
            type="search"
            className="input"
            style={{ paddingLeft: 36 }}
            placeholder={strings.searchHistoryPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="button" className="btn btn-primary" onClick={onOpenRefuel}>
          <PlusCircle size={16} />
          {strings.logRefuel}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '36px 20px' }}>
          <h2 className="card-title">{strings.noEntriesTitle}</h2>
          <p className="card-subtitle" style={{ marginTop: 6 }}>
            {strings.noEntriesDesc}
          </p>
        </div>
      ) : (
        <div className="stack-md">
          {filtered.map((item) => {
            const { entry } = item;
            const isExpanded = expandedId === entry.id;
            const beforeSrc = entry.beforePhotoId ? photosMap[entry.beforePhotoId] : undefined;
            const afterSrc = entry.afterPhotoId ? photosMap[entry.afterPhotoId] : undefined;
            const receiptSrc = entry.receiptPhotoId ? photosMap[entry.receiptPhotoId] : undefined;

            return (
              <article key={entry.id} className="entry-card">
                <div
                  className="entry-summary-row"
                  onClick={() => setExpandedId(isExpanded ? null : entry.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedId(isExpanded ? null : entry.id);
                    }
                  }}
                >
                  <div className="entry-top-meta">
                    <div className="entry-date-station">
                      <span className="entry-date">{formatDateTime(entry.dateTime)}</span>
                      <span className="entry-station-pill">{entry.station}</span>
                      <span className="entry-station-pill">
                        {FUEL_TYPE_LABELS[entry.fuelType].short}
                      </span>
                      {entry.isFullTank && (
                        <span
                          className="entry-station-pill"
                          style={{ background: 'var(--brand-soft)', color: 'var(--brand-ink)' }}
                        >
                          Full Tank
                        </span>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </div>

                  <div className="entry-metrics-strip">
                    <div className="entry-metric highlight">
                      <div className="entry-metric-label">
                        UK MPG{' '}
                        {item.mpg !== undefined && (
                          <span>({item.isEstimatedMpg ? strings.estimatedTag : strings.exactTag})</span>
                        )}
                      </div>
                      <div className="entry-metric-value">
                        {item.mpg !== undefined ? `${item.mpg.toFixed(1)} MPG` : '—'}
                      </div>
                    </div>

                    <div className="entry-metric highlight">
                      <div className="entry-metric-label">
                        {lang === 'zh' ? '每哩油費' : 'Cost / Mile'}
                      </div>
                      <div className="entry-metric-value">
                        {item.pencePerMile !== undefined
                          ? `${item.pencePerMile.toFixed(1)} p/mi`
                          : '—'}
                      </div>
                    </div>

                    <div className="entry-metric">
                      <div className="entry-metric-label">
                        {lang === 'zh' ? '油價' : 'Pump Price'}
                      </div>
                      <div className="entry-metric-value">
                        {item.pencePerLitre !== undefined
                          ? `${item.pencePerLitre.toFixed(1)} p/L`
                          : '—'}
                      </div>
                    </div>

                    <div className="entry-metric">
                      <div className="entry-metric-label">
                        {lang === 'zh' ? '金額 / 公升' : 'Total / Volume'}
                      </div>
                      <div className="entry-metric-value">
                        {entry.totalCostGbp !== undefined ? `£${entry.totalCostGbp.toFixed(2)}` : '—'}
                        {entry.litres !== undefined && (
                          <span style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', marginLeft: 5 }}>
                            ({entry.litres.toFixed(1)}L)
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {(beforeSrc || afterSrc || receiptSrc) && !isExpanded && (
                    <div className="entry-thumb-strip" onClick={(e) => e.stopPropagation()}>
                      {beforeSrc && (
                        <button
                          type="button"
                          className="entry-thumb-chip"
                          onClick={() => onZoomPhoto(beforeSrc, strings.beforeDashPhoto)}
                        >
                          <img src={beforeSrc} alt={strings.beforeTag} />
                          {strings.beforeTag}
                        </button>
                      )}
                      {afterSrc && (
                        <button
                          type="button"
                          className="entry-thumb-chip"
                          onClick={() => onZoomPhoto(afterSrc, strings.afterTag)}
                        >
                          <img src={afterSrc} alt={strings.afterTag} />
                          {strings.afterTag}
                        </button>
                      )}
                      {receiptSrc && (
                        <button
                          type="button"
                          className="entry-thumb-chip"
                          onClick={() => onZoomPhoto(receiptSrc, strings.receiptPhoto)}
                        >
                          <img src={receiptSrc} alt={strings.receiptPhoto} />
                          {lang === 'zh' ? '油單' : 'Receipt'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {isExpanded && (
                  <div className="entry-expanded-body">
                    {/* Distance & Odometer Details */}
                    <div className="compare-delta-strip">
                      <div className="delta-pill">
                        <div className="delta-pill-label">{strings.odometerMiles}</div>
                        <div className="delta-pill-value">
                          {entry.odometerMiles !== undefined
                            ? `${entry.odometerMiles.toLocaleString()} mi`
                            : '—'}
                        </div>
                      </div>
                      <div className="delta-pill">
                        <div className="delta-pill-label">{strings.distanceDriven}</div>
                        <div className="delta-pill-value">
                          {item.milesDriven !== undefined ? `${item.milesDriven.toFixed(0)} mi` : '—'}
                        </div>
                      </div>
                      <div className="delta-pill">
                        <div className="delta-pill-label">{strings.litresFilled}</div>
                        <div className="delta-pill-value">
                          {entry.litres !== undefined ? `${entry.litres.toFixed(2)} L` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Full Before vs After Comparison */}
                    <BeforeAfterCompare
                      lang={lang}
                      beforePhoto={beforeSrc}
                      afterPhoto={afterSrc}
                      beforeFuelPct={entry.beforeFuelPct}
                      afterFuelPct={entry.afterFuelPct}
                      beforeRangeMiles={entry.beforeRangeMiles}
                      afterRangeMiles={entry.afterRangeMiles}
                      litres={entry.litres}
                      onZoom={onZoomPhoto}
                    />

                    {entry.notes && (
                      <div
                        style={{
                          padding: '10px 12px',
                          background: 'var(--bg-surface)',
                          border: '1px solid var(--border)',
                          borderRadius: 10,
                          fontSize: '0.84rem',
                          color: 'var(--ink-secondary)',
                        }}
                      >
                        {entry.notes}
                      </div>
                    )}

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {receiptSrc && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() =>
                              onZoomPhoto(receiptSrc, `${entry.station} — ${strings.receiptPhoto}`)
                            }
                          >
                            <Receipt size={14} />
                            {lang === 'zh' ? '放大睇油單' : 'View Receipt'}
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onEdit(entry)}
                        >
                          <Edit3 size={14} />
                          {lang === 'zh' ? '編輯' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onDelete(entry)}
                        >
                          <Trash2 size={14} />
                          {lang === 'zh' ? '刪除' : 'Delete'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
