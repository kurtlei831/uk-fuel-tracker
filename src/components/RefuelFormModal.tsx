import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Fuel,
  Receipt,
  Sparkles,
  X,
} from 'lucide-react';
import type { CarProfile, FuelEntry, FuelType, Language } from '../types/fuel';
import { FUEL_TYPE_LABELS, t, UK_STATIONS } from '../utils/i18n';
import { previewLiveMetrics } from '../utils/fuelMath';
import { runDashboardOcr, runReceiptOcr } from '../utils/receiptOcr';
import { BeforeAfterCompare } from './BeforeAfterCompare';
import { FuelGauge } from './FuelGauge';
import { PhotoCaptureCard } from './PhotoCaptureCard';
import { UkPlate } from './UkPlate';

interface RefuelFormModalProps {
  lang: Language;
  car: CarProfile;
  existing?: FuelEntry;
  existingPhotos?: {
    before?: string;
    after?: string;
    receipt?: string;
  };
  previousFullOdometer?: number;
  previousAnyOdometer?: number;
  onSave: (
    entry: FuelEntry,
    photos: { before?: string; after?: string; receipt?: string }
  ) => Promise<void>;
  onClose: () => void;
  onZoomPhoto: (src: string, title: string) => void;
}

function defaultDateTimeLocal(): string {
  const now = new Date();
  const offsetMs = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function RefuelFormModal({
  lang,
  car,
  existing,
  existingPhotos,
  previousFullOdometer,
  previousAnyOdometer,
  onSave,
  onClose,
  onZoomPhoto,
}: RefuelFormModalProps) {
  const strings = t(lang);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState(false);

  // Step 1: Before Refuel
  const [beforePhoto, setBeforePhoto] = useState<string | undefined>(existingPhotos?.before);
  const [beforeFuelPct, setBeforeFuelPct] = useState<number>(existing?.beforeFuelPct ?? 20);
  const [odometerStr, setOdometerStr] = useState<string>(
    existing?.odometerMiles !== undefined ? String(existing.odometerMiles) : ''
  );
  const [tripStr, setTripStr] = useState<string>(
    existing?.tripMiles !== undefined ? String(existing.tripMiles) : ''
  );
  const [beforeRangeStr, setBeforeRangeStr] = useState<string>(
    existing?.beforeRangeMiles !== undefined ? String(existing.beforeRangeMiles) : ''
  );

  // Step 2: Receipt & OCR
  const [receiptPhoto, setReceiptPhoto] = useState<string | undefined>(existingPhotos?.receipt);
  const [station, setStation] = useState<string>(existing?.station ?? '');
  const [fuelType, setFuelType] = useState<FuelType>(existing?.fuelType ?? car.fuelType);
  const [dateTime, setDateTime] = useState<string>(existing?.dateTime ?? defaultDateTimeLocal());
  const [priceStr, setPriceStr] = useState<string>(
    existing?.pricePerLitrePence !== undefined ? String(existing.pricePerLitrePence) : ''
  );
  const [litresStr, setLitresStr] = useState<string>(
    existing?.litres !== undefined ? String(existing.litres) : ''
  );
  const [totalStr, setTotalStr] = useState<string>(
    existing?.totalCostGbp !== undefined ? String(existing.totalCostGbp) : ''
  );

  // OCR status
  const [ocrState, setOcrState] = useState<'idle' | 'running' | 'done' | 'empty' | 'error'>('idle');
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrRawText, setOcrRawText] = useState<string>(existing?.ocrRawText ?? '');
  const [dashOcrBusy, setDashOcrBusy] = useState<'before' | 'after' | null>(null);

  // Step 3: After Refuel
  const [afterPhoto, setAfterPhoto] = useState<string | undefined>(existingPhotos?.after);
  const [afterFuelPct, setAfterFuelPct] = useState<number>(existing?.afterFuelPct ?? 100);
  const [afterRangeStr, setAfterRangeStr] = useState<string>(
    existing?.afterRangeMiles !== undefined ? String(existing.afterRangeMiles) : ''
  );
  const [isFullTank, setIsFullTank] = useState<boolean>(existing?.isFullTank ?? true);
  const [notes, setNotes] = useState<string>(existing?.notes ?? '');

  const numOrUndef = (v: string) => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n >= 0 ? n : undefined;
  };

  // Auto-sync 3rd field among price (p/L), litres (L), and total (£)
  const handlePriceChange = (val: string) => {
    setPriceStr(val);
    const p = parseFloat(val);
    const l = parseFloat(litresStr);
    const tot = parseFloat(totalStr);
    if (p > 0 && l > 0) {
      setTotalStr(((l * p) / 100).toFixed(2));
    } else if (p > 0 && tot > 0 && !litresStr) {
      setLitresStr(((tot * 100) / p).toFixed(2));
    }
  };

  const handleLitresChange = (val: string) => {
    setLitresStr(val);
    const l = parseFloat(val);
    const p = parseFloat(priceStr);
    const tot = parseFloat(totalStr);
    if (l > 0 && p > 0) {
      setTotalStr(((l * p) / 100).toFixed(2));
    } else if (l > 0 && tot > 0) {
      setPriceStr(((tot * 100) / l).toFixed(1));
    }
  };

  const handleTotalChange = (val: string) => {
    setTotalStr(val);
    const tot = parseFloat(val);
    const l = parseFloat(litresStr);
    const p = parseFloat(priceStr);
    if (tot > 0 && l > 0) {
      setPriceStr(((tot * 100) / l).toFixed(1));
    } else if (tot > 0 && p > 0) {
      setLitresStr(((tot * 100) / p).toFixed(2));
    }
  };

  const triggerReceiptOcr = async (photoUrl?: string) => {
    const target = photoUrl ?? receiptPhoto;
    if (!target) return;
    setOcrState('running');
    setOcrProgress(8);
    try {
      const result = await runReceiptOcr(target, (pct) => setOcrProgress(Math.max(10, pct)));
      setOcrRawText(result.rawText);

      let foundAny = false;
      if (result.station) {
        setStation(result.station);
        foundAny = true;
      }
      if (result.fuelType) {
        setFuelType(result.fuelType);
      }
      if (result.pricePerLitrePence !== undefined) {
        setPriceStr(result.pricePerLitrePence.toFixed(1));
        foundAny = true;
      }
      if (result.litres !== undefined) {
        setLitresStr(result.litres.toFixed(2));
        foundAny = true;
      }
      if (result.totalCostGbp !== undefined) {
        setTotalStr(result.totalCostGbp.toFixed(2));
        foundAny = true;
      }
      setOcrState(foundAny ? 'done' : 'empty');
    } catch {
      setOcrState('error');
    }
  };

  const handleReceiptPhotoChange = (dataUrl: string | undefined) => {
    setReceiptPhoto(dataUrl);
    if (dataUrl) {
      // Automatically run OCR as soon as a receipt photo is snapped or uploaded!
      void triggerReceiptOcr(dataUrl);
    } else {
      setOcrState('idle');
    }
  };

  const triggerDashOcr = async (which: 'before' | 'after') => {
    const src = which === 'before' ? beforePhoto : afterPhoto;
    if (!src) return;
    setDashOcrBusy(which);
    try {
      const res = await runDashboardOcr(src);
      if (which === 'before') {
        if (res.odometerMiles && !odometerStr) setOdometerStr(String(res.odometerMiles));
        if (res.rangeMiles !== undefined && !beforeRangeStr) setBeforeRangeStr(String(res.rangeMiles));
      } else {
        if (res.rangeMiles !== undefined) setAfterRangeStr(String(res.rangeMiles));
        if (res.odometerMiles && !odometerStr) setOdometerStr(String(res.odometerMiles));
      }
    } finally {
      setDashOcrBusy(null);
    }
  };

  const liveMetrics = useMemo(
    () =>
      previewLiveMetrics({
        litres: numOrUndef(litresStr),
        totalCostGbp: numOrUndef(totalStr),
        pricePerLitrePence: numOrUndef(priceStr),
        odometerMiles: numOrUndef(odometerStr),
        tripMiles: numOrUndef(tripStr),
        previousFullOdometer,
        previousAnyOdometer,
        beforeRangeMiles: numOrUndef(beforeRangeStr),
        afterRangeMiles: numOrUndef(afterRangeStr),
        isFullTank,
      }),
    [
      litresStr,
      totalStr,
      priceStr,
      odometerStr,
      tripStr,
      previousFullOdometer,
      previousAnyOdometer,
      beforeRangeStr,
      afterRangeStr,
      isFullTank,
    ]
  );

  const handleSave = async () => {
    setSaving(true);
    try {
      const id = existing?.id ?? `refuel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      const entry: FuelEntry = {
        id,
        carId: car.id,
        dateTime,
        station: station.trim() || (lang === 'zh' ? '英國油站' : 'UK Petrol Station'),
        fuelType,
        beforeFuelPct,
        beforeRangeMiles: numOrUndef(beforeRangeStr),
        odometerMiles: numOrUndef(odometerStr),
        tripMiles: numOrUndef(tripStr),
        beforePhotoId: beforePhoto ? existing?.beforePhotoId ?? `${id}-before` : undefined,
        pricePerLitrePence: numOrUndef(priceStr),
        litres: numOrUndef(litresStr),
        totalCostGbp: numOrUndef(totalStr),
        receiptPhotoId: receiptPhoto ? existing?.receiptPhotoId ?? `${id}-receipt` : undefined,
        ocrRawText: ocrRawText || undefined,
        afterFuelPct,
        afterRangeMiles: numOrUndef(afterRangeStr),
        isFullTank,
        afterPhotoId: afterPhoto ? existing?.afterPhotoId ?? `${id}-after` : undefined,
        notes: notes.trim() || undefined,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      };

      await onSave(entry, {
        before: beforePhoto,
        after: afterPhoto,
        receipt: receiptPhoto,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <h2 className="modal-title">{existing ? strings.editRefuel : strings.logRefuel}</h2>
            <UkPlate plate={car.plate} size="sm" />
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={17} />
          </button>
        </div>

        {/* 3-Step Switcher */}
        <div className="step-pills" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={step === 1}
            className={`step-pill ${step === 1 ? 'active' : beforePhoto || odometerStr ? 'completed' : ''}`}
            onClick={() => setStep(1)}
          >
            <Camera size={14} />
            {strings.stepBefore}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 2}
            className={`step-pill ${step === 2 ? 'active' : litresStr || totalStr ? 'completed' : ''}`}
            onClick={() => setStep(2)}
          >
            <Receipt size={14} />
            {strings.stepReceipt}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={step === 3}
            className={`step-pill ${step === 3 ? 'active' : afterPhoto ? 'completed' : ''}`}
            onClick={() => setStep(3)}
          >
            <Fuel size={14} />
            {strings.stepAfter}
          </button>
        </div>

        <div className="modal-body">
          {/* STEP 1: BEFORE REFUEL */}
          {step === 1 && (
            <div className="stack-md">
              <PhotoCaptureCard
                id="before-dash-photo"
                label={strings.beforeDashPhoto}
                hint={
                  lang === 'zh'
                    ? '入油前影低油錶剩餘油量、總里數 (ODO) 或續航距離'
                    : 'Capture fuel gauge, odometer, and remaining range before filling'
                }
                photoDataUrl={beforePhoto}
                onChange={setBeforePhoto}
                onPreview={onZoomPhoto}
                captureLabel={strings.takePhoto}
                replaceLabel={strings.retakePhoto}
                ocrButtonLabel={
                  dashOcrBusy === 'before'
                    ? lang === 'zh'
                      ? '分析中...'
                      : 'Scanning...'
                    : strings.scanDashOcr
                }
                onRunOcr={() => void triggerDashOcr('before')}
                ocrBusy={dashOcrBusy === 'before'}
              />

              <FuelGauge
                id="before-fuel-gauge"
                label={strings.beforeFuelLevel}
                value={beforeFuelPct}
                onChange={setBeforeFuelPct}
              />

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="odometer-input">
                    <span>{strings.odometerMiles}</span>
                  </label>
                  <div className="input-with-unit">
                    <input
                      id="odometer-input"
                      className="input mono"
                      type="number"
                      inputMode="numeric"
                      placeholder={
                        previousAnyOdometer ? String(previousAnyOdometer + 350) : '24512'
                      }
                      value={odometerStr}
                      onChange={(e) => setOdometerStr(e.target.value)}
                    />
                    <span className="input-unit-tag">mi</span>
                  </div>
                  {previousAnyOdometer !== undefined && (
                    <span className="field-hint">
                      {lang === 'zh'
                        ? `上次記錄：${previousAnyOdometer.toLocaleString()} mi`
                        : `Previous: ${previousAnyOdometer.toLocaleString()} mi`}
                    </span>
                  )}
                </div>

                <div className="field">
                  <label htmlFor="before-range-input">{strings.beforeRange}</label>
                  <div className="input-with-unit">
                    <input
                      id="before-range-input"
                      className="input mono"
                      type="number"
                      inputMode="numeric"
                      placeholder="60"
                      value={beforeRangeStr}
                      onChange={(e) => setBeforeRangeStr(e.target.value)}
                    />
                    <span className="input-unit-tag">mi</span>
                  </div>
                </div>
              </div>

              <div className="field">
                <label htmlFor="trip-miles-input">
                  <span>{strings.tripMiles}</span>
                  <span style={{ fontWeight: 500, color: 'var(--ink-tertiary)', fontSize: '0.72rem' }}>
                    {lang === 'zh' ? '第一次入油可用' : 'Optional / 1st fill'}
                  </span>
                </label>
                <div className="input-with-unit">
                  <input
                    id="trip-miles-input"
                    className="input mono"
                    type="number"
                    inputMode="decimal"
                    placeholder={
                      lang === 'zh' ? '如未有上次 Odometer，可直接入 Trip A 里數' : 'e.g. 385'
                    }
                    value={tripStr}
                    onChange={(e) => setTripStr(e.target.value)}
                  />
                  <span className="input-unit-tag">mi</span>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: RECEIPT PHOTO & OCR */}
          {step === 2 && (
            <div className="stack-md">
              <PhotoCaptureCard
                id="receipt-photo"
                label={strings.receiptPhoto}
                hint={
                  lang === 'zh'
                    ? '影完油單會自動用本地 OCR 讀取油價 (p/L)、公升數 (L) 同總金額 (£)'
                    : 'Snapping a UK petrol receipt automatically runs local OCR for p/L, litres & total £'
                }
                photoDataUrl={receiptPhoto}
                onChange={handleReceiptPhotoChange}
                onPreview={onZoomPhoto}
                captureLabel={strings.takePhoto}
                replaceLabel={strings.retakePhoto}
                ocrButtonLabel={strings.runOcr}
                onRunOcr={() => void triggerReceiptOcr()}
                ocrBusy={ocrState === 'running'}
              />

              {ocrState === 'running' && (
                <div className="ocr-status-box running">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                    <span>{strings.ocrScanning}</span>
                    <span className="mono">{ocrProgress}%</span>
                  </div>
                  <div className="progress-bar-track">
                    <div className="progress-bar-fill" style={{ width: `${ocrProgress}%` }} />
                  </div>
                </div>
              )}

              {ocrState === 'done' && (
                <div className="ocr-status-box done">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                    <Sparkles size={15} />
                    <span>{strings.ocrDone}</span>
                  </div>
                  {ocrRawText && (
                    <details className="ocr-raw-details">
                      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                        {strings.viewRawOcr}
                      </summary>
                      <pre>{ocrRawText}</pre>
                    </details>
                  )}
                </div>
              )}

              {(ocrState === 'empty' || ocrState === 'error') && (
                <div className="ocr-status-box error">
                  <div>{strings.ocrEmpty}</div>
                  {ocrRawText && (
                    <details className="ocr-raw-details">
                      <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                        {strings.viewRawOcr}
                      </summary>
                      <pre>{ocrRawText}</pre>
                    </details>
                  )}
                </div>
              )}

              <div className="form-grid-3">
                <div className="field">
                  <label htmlFor="price-ppl-input">{strings.pricePerLitre}</label>
                  <div className="input-with-unit">
                    <input
                      id="price-ppl-input"
                      className="input mono"
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      placeholder="138.9"
                      value={priceStr}
                      onChange={(e) => handlePriceChange(e.target.value)}
                    />
                    <span className="input-unit-tag">p/L</span>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="litres-input">{strings.litresFilled}</label>
                  <div className="input-with-unit">
                    <input
                      id="litres-input"
                      className="input mono"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      placeholder="35.40"
                      value={litresStr}
                      onChange={(e) => handleLitresChange(e.target.value)}
                    />
                    <span className="input-unit-tag">L</span>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="total-gbp-input">{strings.totalPaid}</label>
                  <div className="input-with-unit">
                    <input
                      id="total-gbp-input"
                      className="input mono"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      placeholder="49.17"
                      value={totalStr}
                      onChange={(e) => handleTotalChange(e.target.value)}
                    />
                    <span className="input-unit-tag">£</span>
                  </div>
                </div>
              </div>

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="station-input">{strings.stationLabel}</label>
                  <input
                    id="station-input"
                    className="input"
                    type="text"
                    list="uk-stations-datalist"
                    placeholder="Tesco / Costco / Shell"
                    value={station}
                    onChange={(e) => setStation(e.target.value)}
                  />
                  <datalist id="uk-stations-datalist">
                    {UK_STATIONS.map((st) => (
                      <option key={st} value={st} />
                    ))}
                  </datalist>
                </div>

                <div className="field">
                  <label htmlFor="fuel-type-select">{strings.fuelType}</label>
                  <select
                    id="fuel-type-select"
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
                <label htmlFor="datetime-input">{strings.dateTimeLabel}</label>
                <input
                  id="datetime-input"
                  className="input mono"
                  type="datetime-local"
                  value={dateTime}
                  onChange={(e) => setDateTime(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* STEP 3: AFTER REFUEL & COMPARISON */}
          {step === 3 && (
            <div className="stack-md">
              <PhotoCaptureCard
                id="after-dash-photo"
                label={strings.afterDashPhoto}
                hint={
                  lang === 'zh'
                    ? '入完油再影低 Dashboard，即時對比入油前後油量同續航變化'
                    : 'Capture dashboard after refuelling to compare fuel level and range gain'
                }
                photoDataUrl={afterPhoto}
                onChange={setAfterPhoto}
                onPreview={onZoomPhoto}
                captureLabel={strings.takePhoto}
                replaceLabel={strings.retakePhoto}
                ocrButtonLabel={
                  dashOcrBusy === 'after'
                    ? lang === 'zh'
                      ? '分析中...'
                      : 'Scanning...'
                    : strings.scanDashOcr
                }
                onRunOcr={() => void triggerDashOcr('after')}
                ocrBusy={dashOcrBusy === 'after'}
              />

              <label className="toggle-row">
                <div>
                  <div style={{ fontSize: '0.86rem', fontWeight: 700 }}>{strings.fullTankLabel}</div>
                  <div className="field-hint">{strings.fullTankHint}</div>
                </div>
                <input
                  type="checkbox"
                  checked={isFullTank}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsFullTank(checked);
                    if (checked) setAfterFuelPct(100);
                  }}
                />
              </label>

              <FuelGauge
                id="after-fuel-gauge"
                label={strings.afterFuelLevel}
                value={afterFuelPct}
                onChange={setAfterFuelPct}
              />

              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="after-range-input">{strings.afterRange}</label>
                  <div className="input-with-unit">
                    <input
                      id="after-range-input"
                      className="input mono"
                      type="number"
                      inputMode="numeric"
                      placeholder="465"
                      value={afterRangeStr}
                      onChange={(e) => setAfterRangeStr(e.target.value)}
                    />
                    <span className="input-unit-tag">mi</span>
                  </div>
                </div>

                <div className="field">
                  <label htmlFor="notes-input">{strings.notesLabel}</label>
                  <input
                    id="notes-input"
                    className="input"
                    type="text"
                    placeholder={lang === 'zh' ? '例如：主要行高速公路 M25' : 'e.g. Mostly motorway'}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>

              {/* Live Before vs After Comparison */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 16,
                  padding: 14,
                  background: 'var(--bg-surface)',
                }}
              >
                <BeforeAfterCompare
                  lang={lang}
                  beforePhoto={beforePhoto}
                  afterPhoto={afterPhoto}
                  beforeFuelPct={beforeFuelPct}
                  afterFuelPct={afterFuelPct}
                  beforeRangeMiles={numOrUndef(beforeRangeStr)}
                  afterRangeMiles={numOrUndef(afterRangeStr)}
                  litres={numOrUndef(litresStr)}
                  onZoom={onZoomPhoto}
                />
              </div>
            </div>
          )}

          {/* Live Telemetry Preview (visible on all steps once numbers exist) */}
          <div className="live-calc-strip" aria-live="polite">
            <div className="live-calc-item">
              <span className="live-calc-label">
                UK MPG {liveMetrics.isEstimated ? `(${strings.estimatedTag})` : ''}
              </span>
              <span className="live-calc-val">
                {liveMetrics.mpg !== undefined ? `${liveMetrics.mpg.toFixed(1)} MPG` : '—'}
              </span>
            </div>
            <div className="live-calc-item">
              <span className="live-calc-label">
                {lang === 'zh' ? '每哩油費' : 'Cost / Mile'}
              </span>
              <span className="live-calc-val">
                {liveMetrics.pencePerMile !== undefined
                  ? `${liveMetrics.pencePerMile.toFixed(1)} p/mi`
                  : '—'}
              </span>
            </div>
            <div className="live-calc-item">
              <span className="live-calc-label">
                {lang === 'zh' ? '每公升油價' : 'Pump Price'}
              </span>
              <span className="live-calc-val">
                {liveMetrics.pencePerLitre !== undefined
                  ? `${liveMetrics.pencePerLitre.toFixed(1)} p/L`
                  : '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <div>
            {step > 1 ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
              >
                <ChevronLeft size={16} />
                {strings.back}
              </button>
            ) : (
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                {strings.cancel}
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            {step < 3 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setStep((s) => (s === 1 ? 2 : 3))}
              >
                {strings.next}
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                id="save-refuel-btn"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                <CheckCircle2 size={16} />
                {existing ? strings.saveChanges : strings.saveRecord}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
