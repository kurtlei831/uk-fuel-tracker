import { useRef } from 'react';
import {
  Check,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import type { CarProfile, CarSummaryStats, Language } from '../types/fuel';
import { FUEL_TYPE_LABELS, t } from '../utils/i18n';
import { UkPlate } from './UkPlate';

interface GarageViewProps {
  lang: Language;
  cars: CarProfile[];
  activeCarId: string;
  statsByCar: Record<string, CarSummaryStats>;
  onSelectCar: (id: string) => void;
  onAddCar: () => void;
  onEditCar: (car: CarProfile) => void;
  onDeleteCar: (car: CarProfile) => void;
  onExportJson: (includePhotos: boolean) => void;
  onExportCsv: () => void;
  onImportJson: (file: File) => void;
}

export function GarageView({
  lang,
  cars,
  activeCarId,
  statsByCar,
  onSelectCar,
  onAddCar,
  onEditCar,
  onDeleteCar,
  onExportJson,
  onExportCsv,
  onImportJson,
}: GarageViewProps) {
  const strings = t(lang);
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="stack-lg">
      <section className="card">
        <div className="card-header">
          <div>
            <h1 className="card-title" style={{ fontSize: '1.2rem' }}>
              {strings.garageTitle}
            </h1>
            <p className="card-subtitle">{strings.garageDesc}</p>
          </div>
          <button type="button" id="garage-add-car-btn" className="btn btn-primary" onClick={onAddCar}>
            <Plus size={16} />
            {strings.addCar}
          </button>
        </div>

        <div className="garage-grid">
          {cars.map((car) => {
            const st = statsByCar[car.id];
            const isActive = car.id === activeCarId;

            return (
              <div
                key={car.id}
                className={`garage-car-card ${isActive ? 'active' : ''}`}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <UkPlate plate={car.plate} size="md" />
                      {isActive && (
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 999,
                            background: 'var(--brand)',
                            color: '#ffffff',
                          }}
                        >
                          {strings.activeBadge}
                        </span>
                      )}
                    </div>
                    <h2 style={{ margin: '2px 0 0', fontSize: '1.05rem', fontWeight: 800 }}>
                      {car.model}
                    </h2>
                    <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)' }}>
                      {FUEL_TYPE_LABELS[car.fuelType][lang]}
                      {car.tankCapacityL ? ` · ${car.tankCapacityL}L tank` : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onEditCar(car)}
                      title={strings.editCar}
                      aria-label={`${strings.editCar} ${car.model}`}
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      onClick={() => onDeleteCar(car)}
                      title={strings.removeCar}
                      aria-label={`${strings.removeCar} ${car.model}`}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                {car.notes && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
                    {car.notes}
                  </div>
                )}

                <div className="compare-delta-strip">
                  <div className="delta-pill">
                    <div className="delta-pill-label">UK MPG</div>
                    <div className="delta-pill-value">
                      {st?.avgMpg !== undefined ? `${st.avgMpg.toFixed(1)}` : '—'}
                    </div>
                  </div>
                  <div className="delta-pill">
                    <div className="delta-pill-label">p / mile</div>
                    <div className="delta-pill-value">
                      {st?.avgPencePerMile !== undefined ? `${st.avgPencePerMile.toFixed(1)}p` : '—'}
                    </div>
                  </div>
                  <div className="delta-pill">
                    <div className="delta-pill-label">{strings.totalSpent}</div>
                    <div className="delta-pill-value">
                      £{(st?.totalSpentGbp ?? 0).toFixed(0)}
                    </div>
                  </div>
                </div>

                {!isActive && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onSelectCar(car.id)}
                  >
                    <Check size={14} />
                    {strings.selectCar}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Side-by-side comparison table when user has 2+ cars */}
      {cars.length >= 2 && (
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">{strings.compareCars}</h2>
          </div>
          <div className="comparison-table-wrap">
            <table className="comparison-table">
              <thead>
                <tr>
                  <th>{lang === 'zh' ? '車輛' : 'Vehicle'}</th>
                  <th>{lang === 'zh' ? '車牌' : 'Plate'}</th>
                  <th>{lang === 'zh' ? '次數' : 'Fills'}</th>
                  <th>Avg MPG</th>
                  <th>Avg p/mile</th>
                  <th>Avg p/L</th>
                  <th>{strings.totalSpent}</th>
                </tr>
              </thead>
              <tbody>
                {cars.map((car) => {
                  const st = statsByCar[car.id];
                  return (
                    <tr key={car.id}>
                      <td style={{ fontWeight: 700 }}>{car.model}</td>
                      <td>
                        <UkPlate plate={car.plate} size="sm" />
                      </td>
                      <td className="mono">{st?.fillCount ?? 0}</td>
                      <td className="mono" style={{ fontWeight: 700, color: 'var(--brand-ink)' }}>
                        {st?.avgMpg !== undefined ? `${st.avgMpg.toFixed(1)} MPG` : '—'}
                      </td>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {st?.avgPencePerMile !== undefined
                          ? `${st.avgPencePerMile.toFixed(1)} p/mi`
                          : '—'}
                      </td>
                      <td className="mono">
                        {st?.avgPencePerLitre !== undefined
                          ? `${st.avgPencePerLitre.toFixed(1)} p/L`
                          : '—'}
                      </td>
                      <td className="mono">£{(st?.totalSpentGbp ?? 0).toFixed(2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Local Data Backup & Export */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">{strings.backupTitle}</h2>
            <p className="card-subtitle">{strings.backupDesc}</p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportJson(f);
            if (fileInputRef.current) fileInputRef.current.value = '';
          }}
        />

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onExportJson(true)}
          >
            <Download size={15} />
            {strings.exportJson}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onExportJson(false)}
          >
            <Download size={15} />
            {strings.exportJsonLight}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onExportCsv}>
            <FileSpreadsheet size={15} />
            {strings.exportCsv}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={15} />
            {strings.importJson}
          </button>
        </div>
      </section>
    </div>
  );
}
