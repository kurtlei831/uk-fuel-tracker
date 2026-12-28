import { useState } from 'react';
import { CarFront, X } from 'lucide-react';
import type { CarProfile, FuelType, Language } from '../types/fuel';
import { FUEL_TYPE_LABELS, formatUkPlate, t } from '../utils/i18n';
import { UkPlate } from './UkPlate';

interface CarProfileModalProps {
  lang: Language;
  existing?: CarProfile;
  onSave: (car: CarProfile) => void;
  onClose: () => void;
}

export function CarProfileModal({ lang, existing, onSave, onClose }: CarProfileModalProps) {
  const strings = t(lang);
  const [model, setModel] = useState(existing?.model ?? '');
  const [plate, setPlate] = useState(existing?.plate ?? '');
  const [fuelType, setFuelType] = useState<FuelType>(existing?.fuelType ?? 'E10');
  const [tankCapacity, setTankCapacity] = useState(
    existing?.tankCapacityL !== undefined ? String(existing.tankCapacityL) : ''
  );
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedModel = model.trim();
    const formattedPlate = formatUkPlate(plate);
    if (!trimmedModel || !formattedPlate) {
      setError(
        lang === 'zh'
          ? '請輸入車輛型號同英國車牌'
          : 'Please enter both car model and UK registration plate'
      );
      return;
    }

    const parsedTank = tankCapacity.trim() ? parseFloat(tankCapacity) : undefined;
    const car: CarProfile = {
      id: existing?.id ?? `car-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      model: trimmedModel,
      plate: formattedPlate,
      fuelType,
      tankCapacityL: parsedTank && parsedTank > 0 ? parsedTank : undefined,
      notes: notes.trim() || undefined,
      createdAt: existing?.createdAt ?? new Date().toISOString(),
    };
    onSave(car);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-sheet" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <CarFront size={20} color="var(--brand)" />
            <h2 className="modal-title">{existing ? strings.editCar : strings.addCar}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {/* Live UK Plate Preview */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                padding: '14px 12px',
                background: 'var(--bg-page)',
                borderRadius: 14,
                border: '1px solid var(--border)',
              }}
            >
              <UkPlate plate={plate || 'AB24 CDE'} size="lg" />
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--ink-secondary)' }}>
                {model.trim() || (lang === 'zh' ? '例如：Toyota Yaris Hybrid' : 'e.g. Toyota Yaris Hybrid')}
              </div>
            </div>

            {error && (
              <div className="ocr-status-box error" role="alert">
                {error}
              </div>
            )}

            <div className="form-grid">
              <div className="field">
                <label htmlFor="car-model-input">{strings.carModel} *</label>
                <input
                  id="car-model-input"
                  className="input"
                  type="text"
                  placeholder={lang === 'zh' ? '例如：Honda Jazz / VW Golf 1.5 TSI' : 'e.g. Honda Jazz / VW Golf'}
                  value={model}
                  onChange={(e) => {
                    setModel(e.target.value);
                    setError('');
                  }}
                  autoFocus
                  required
                />
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="car-plate-input">{strings.carPlate} *</label>
                  <input
                    id="car-plate-input"
                    className="input mono"
                    type="text"
                    placeholder="AB21 CDE"
                    value={plate}
                    onChange={(e) => {
                      setPlate(e.target.value.toUpperCase());
                      setError('');
                    }}
                    maxLength={12}
                    required
                  />
                </div>

                <div className="field">
                  <label htmlFor="car-fuel-select">{strings.fuelType}</label>
                  <select
                    id="car-fuel-select"
                    className="select"
                    value={fuelType}
                    onChange={(e) => setFuelType(e.target.value as FuelType)}
                  >
                    {(Object.keys(FUEL_TYPE_LABELS) as FuelType[]).map((ft) => (
                      <option key={ft} value={ft}>
                        {FUEL_TYPE_LABELS[ft][lang]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label htmlFor="car-tank-input">{strings.tankCapacity}</label>
                <div className="input-with-unit">
                  <input
                    id="car-tank-input"
                    className="input mono"
                    type="number"
                    inputMode="decimal"
                    step="0.5"
                    min="10"
                    max="150"
                    placeholder="45"
                    value={tankCapacity}
                    onChange={(e) => setTankCapacity(e.target.value)}
                  />
                  <span className="input-unit-tag">L</span>
                </div>
              </div>

              <div className="field">
                <label htmlFor="car-notes-input">{strings.carNotes}</label>
                <input
                  id="car-notes-input"
                  className="input"
                  type="text"
                  placeholder={lang === 'zh' ? '例如：返工代步車 / 家庭車' : 'e.g. Daily commuter / Family car'}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {strings.cancel}
            </button>
            <button type="submit" id="save-car-profile-btn" className="btn btn-primary">
              {existing ? strings.saveChanges : strings.addCar}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
