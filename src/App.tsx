import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Camera,
  CarFront,
  Fuel,
  History,
  Plus,
  PlusCircle,
  ScanText,
  Sparkles,
} from 'lucide-react';
import type {
  BackupPayload,
  CarProfile,
  CarSummaryStats,
  FuelEntry,
  Language,
} from './types/fuel';
import { computeCarEntries, computeCarSummary } from './utils/fuelMath';
import { FUEL_TYPE_LABELS, t } from './utils/i18n';
import {
  buildCsvExport,
  deleteCarAndData,
  deleteEntry,
  deletePhoto,
  exportBackup,
  getAllCars,
  getAllEntries,
  getAllPhotosMap,
  importBackup,
  saveCar,
  saveEntry,
  savePhoto,
  seedDemoData,
} from './utils/storage';
import { CarProfileModal } from './components/CarProfileModal';
import { GarageView } from './components/GarageView';
import { HistoryView } from './components/HistoryView';
import { OverviewView } from './components/OverviewView';
import { PhotoLightbox } from './components/PhotoLightbox';
import { RefuelFormModal } from './components/RefuelFormModal';
import { UkPlate } from './components/UkPlate';

type Tab = 'overview' | 'history' | 'garage';

const STORAGE_KEY_ACTIVE_CAR = 'uk_fuel_log_active_car';
const STORAGE_KEY_LANG = 'uk_fuel_log_lang';

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_KEY_LANG);
    return saved === 'en' ? 'en' : 'zh';
  });
  const strings = t(lang);

  const [loading, setLoading] = useState(true);
  const [cars, setCars] = useState<CarProfile[]>([]);
  const [entries, setEntries] = useState<FuelEntry[]>([]);
  const [photosMap, setPhotosMap] = useState<Record<string, string>>({});
  const [activeCarId, setActiveCarId] = useState<string>('');
  const [tab, setTab] = useState<Tab>('overview');

  // Modals
  const [carModalOpen, setCarModalOpen] = useState(false);
  const [editingCar, setEditingCar] = useState<CarProfile | undefined>(undefined);
  const [refuelModalOpen, setRefuelModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<FuelEntry | undefined>(undefined);
  const [lightbox, setLightbox] = useState<{ src: string; title: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  }, []);

  const refreshData = useCallback(async (preferredCarId?: string) => {
    const [loadedCars, loadedEntries, loadedPhotos] = await Promise.all([
      getAllCars(),
      getAllEntries(),
      getAllPhotosMap(),
    ]);
    setCars(loadedCars);
    setEntries(loadedEntries);
    setPhotosMap(loadedPhotos);

    const savedId = preferredCarId ?? localStorage.getItem(STORAGE_KEY_ACTIVE_CAR) ?? '';
    if (loadedCars.some((c) => c.id === savedId)) {
      setActiveCarId(savedId);
    } else if (loadedCars.length > 0) {
      setActiveCarId(loadedCars[0].id);
      localStorage.setItem(STORAGE_KEY_ACTIVE_CAR, loadedCars[0].id);
    } else {
      setActiveCarId('');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [loadedCars, loadedEntries, loadedPhotos] = await Promise.all([
        getAllCars(),
        getAllEntries(),
        getAllPhotosMap(),
      ]);
      if (!active) return;
      setCars(loadedCars);
      setEntries(loadedEntries);
      setPhotosMap(loadedPhotos);

      const savedId = localStorage.getItem(STORAGE_KEY_ACTIVE_CAR) ?? '';
      if (loadedCars.some((c) => c.id === savedId)) {
        setActiveCarId(savedId);
      } else if (loadedCars.length > 0) {
        setActiveCarId(loadedCars[0].id);
        localStorage.setItem(STORAGE_KEY_ACTIVE_CAR, loadedCars[0].id);
      } else {
        setActiveCarId('');
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleToggleLang = () => {
    const next: Language = lang === 'zh' ? 'en' : 'zh';
    setLang(next);
    localStorage.setItem(STORAGE_KEY_LANG, next);
  };

  const handleSelectCar = (id: string) => {
    setActiveCarId(id);
    localStorage.setItem(STORAGE_KEY_ACTIVE_CAR, id);
  };

  const activeCar = useMemo(
    () => cars.find((c) => c.id === activeCarId) ?? cars[0],
    [cars, activeCarId]
  );

  // Compute entries and summary stats per car
  const computedByCar = useMemo(() => {
    const map: Record<string, ReturnType<typeof computeCarEntries>> = {};
    for (const car of cars) {
      map[car.id] = computeCarEntries(entries.filter((e) => e.carId === car.id));
    }
    return map;
  }, [cars, entries]);

  const statsByCar = useMemo(() => {
    const map: Record<string, CarSummaryStats> = {};
    for (const car of cars) {
      map[car.id] = computeCarSummary(car.id, computedByCar[car.id] ?? []);
    }
    return map;
  }, [cars, computedByCar]);

  const activeComputed = useMemo(
    () => (activeCar ? computedByCar[activeCar.id] ?? [] : []),
    [activeCar, computedByCar]
  );
  const activeStats: CarSummaryStats = activeCar
    ? statsByCar[activeCar.id]
    : {
        carId: '',
        fillCount: 0,
        totalSpentGbp: 0,
        totalLitres: 0,
        totalMilesTracked: 0,
      };

  // Previous odometer hints for active car (excluding entry currently being edited)
  const previousOdometers = useMemo(() => {
    const list = activeComputed
      .filter((c) => c.entry.id !== editingEntry?.id && c.entry.odometerMiles !== undefined)
      .map((c) => c.entry);
    const prevAny = list[0]?.odometerMiles;
    const prevFull = list.find((e) => e.isFullTank)?.odometerMiles;
    return { prevAny, prevFull };
  }, [activeComputed, editingEntry]);

  const handleSaveCar = async (car: CarProfile) => {
    await saveCar(car);
    setCarModalOpen(false);
    setEditingCar(undefined);
    await refreshData(car.id);
    showToast(
      lang === 'zh'
        ? `已儲存車輛：${car.model} (${car.plate})`
        : `Saved vehicle: ${car.model} (${car.plate})`
    );
  };

  const handleDeleteCar = async (car: CarProfile) => {
    if (!window.confirm(strings.confirmDeleteCar)) return;
    await deleteCarAndData(car.id);
    await refreshData();
    showToast(
      lang === 'zh' ? `已刪除車輛 ${car.plate}` : `Removed ${car.plate}`
    );
  };

  const handleSaveRefuel = async (
    entry: FuelEntry,
    photos: { before?: string; after?: string; receipt?: string }
  ) => {
    // Save or delete updated photo blobs in IndexedDB
    const ops: Promise<void>[] = [];

    if (entry.beforePhotoId && photos.before) {
      ops.push(savePhoto(entry.beforePhotoId, photos.before));
    } else if (editingEntry?.beforePhotoId && !entry.beforePhotoId) {
      ops.push(deletePhoto(editingEntry.beforePhotoId));
    }

    if (entry.afterPhotoId && photos.after) {
      ops.push(savePhoto(entry.afterPhotoId, photos.after));
    } else if (editingEntry?.afterPhotoId && !entry.afterPhotoId) {
      ops.push(deletePhoto(editingEntry.afterPhotoId));
    }

    if (entry.receiptPhotoId && photos.receipt) {
      ops.push(savePhoto(entry.receiptPhotoId, photos.receipt));
    } else if (editingEntry?.receiptPhotoId && !entry.receiptPhotoId) {
      ops.push(deletePhoto(editingEntry.receiptPhotoId));
    }

    await Promise.all(ops);
    await saveEntry(entry);

    setRefuelModalOpen(false);
    setEditingEntry(undefined);
    await refreshData(entry.carId);
    showToast(lang === 'zh' ? '已儲存入油記錄！' : 'Refuel record saved!');
  };

  const handleDeleteEntry = async (entry: FuelEntry) => {
    if (!window.confirm(strings.confirmDeleteEntry)) return;
    await deleteEntry(entry);
    await refreshData(entry.carId);
    showToast(lang === 'zh' ? '已刪除入油記錄' : 'Refuel record deleted');
  };

  const handleLoadDemo = async () => {
    const firstId = await seedDemoData();
    await refreshData(firstId);
    showToast(
      lang === 'zh'
        ? '已載入 2 架英國示範車同入油相片記錄'
        : 'Loaded 2 UK demo cars with sample photos'
    );
  };

  const handleExportJson = async (includePhotos: boolean) => {
    const payload = await exportBackup(includePhotos);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `uk-fuel-log-${includePhotos ? 'full' : 'light'}-${stamp}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    showToast(lang === 'zh' ? '已下載 JSON 備份檔' : 'Backup JSON downloaded');
  };

  const handleExportCsv = () => {
    const csv = buildCsvExport(cars, entries);
    const stamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(`uk-fuel-log-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
    showToast(lang === 'zh' ? '已下載 CSV 表格' : 'CSV spreadsheet downloaded');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      const res = await importBackup(parsed);
      await refreshData();
      showToast(
        lang === 'zh'
          ? `已匯入 ${res.cars} 架車、${res.entries} 條入油記錄`
          : `Imported ${res.cars} cars & ${res.entries} records`
      );
    } catch {
      showToast(lang === 'zh' ? '備份檔格式不正確' : 'Invalid backup file');
    }
  };

  return (
    <div className="app-shell">
      {/* Top Sticky Header */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-mark">
            <img src="./favicon.svg" alt="" className="brand-logo" />
            <div>
              <p className="brand-title">{strings.appName}</p>
              <p className="brand-subtitle">{strings.appSubtitle}</p>
            </div>
          </div>

          {cars.length > 0 && (
            <nav className="desktop-nav" aria-label="Main navigation">
              <button
                type="button"
                className={`desktop-nav-btn ${tab === 'overview' ? 'active' : ''}`}
                onClick={() => setTab('overview')}
              >
                <BarChart3 size={15} />
                {strings.navOverview}
              </button>
              <button
                type="button"
                className={`desktop-nav-btn ${tab === 'history' ? 'active' : ''}`}
                onClick={() => setTab('history')}
              >
                <History size={15} />
                {strings.navHistory}
              </button>
              <button
                type="button"
                className={`desktop-nav-btn ${tab === 'garage' ? 'active' : ''}`}
                onClick={() => setTab('garage')}
              >
                <CarFront size={15} />
                {strings.navGarage} ({cars.length})
              </button>
            </nav>
          )}

          <div className="header-actions">
            <button type="button" className="lang-toggle" onClick={handleToggleLang}>
              {lang === 'zh' ? 'EN' : '中文'}
            </button>
            {activeCar && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setEditingEntry(undefined);
                  setRefuelModalOpen(true);
                }}
              >
                <PlusCircle size={15} />
                {strings.navLog}
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="main-content">
        {loading ? (
          <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--ink-secondary)' }}>
            Loading…
          </div>
        ) : cars.length === 0 ? (
          /* First-Time Onboarding: Create Car Profile */
          <section className="onboarding-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <UkPlate plate="UK26 LOG" size="md" />
            </div>
            <div>
              <h1 className="onboarding-heading">{strings.firstCarTitle}</h1>
              <p style={{ margin: '8px 0 0', fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                {strings.firstCarDesc}
              </p>
            </div>

            <div className="onboarding-steps">
              <div className="onboarding-step-item">
                <div className="onboarding-step-icon">
                  <CarFront size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {lang === 'zh' ? '支援 2 架或以上車輛 Profile' : 'Multi-Car UK Profiles'}
                  </div>
                  <div className="field-hint">
                    {lang === 'zh'
                      ? '每架車獨立記錄型號、車牌、油耗及歷史記錄，隨時新增或刪除'
                      : 'Separate profiles per reg plate with side-by-side cost comparison'}
                  </div>
                </div>
              </div>

              <div className="onboarding-step-item">
                <div className="onboarding-step-icon">
                  <Camera size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {lang === 'zh' ? '入油前後 Dashboard 拍照對比' : 'Before & After Dashboard Photos'}
                  </div>
                  <div className="field-hint">
                    {lang === 'zh'
                      ? '左右並排或滑動拉桿對比入油前後油錶同續航里程變化'
                      : 'Side-by-side & swipe comparison of fuel gauge and range gained'}
                  </div>
                </div>
              </div>

              <div className="onboarding-step-item">
                <div className="onboarding-step-icon">
                  <ScanText size={18} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                    {lang === 'zh'
                      ? '油單本地 OCR + 自動計 MPG & p/mile'
                      : 'On-Device Receipt OCR + UK MPG & p/mile'}
                  </div>
                  <div className="field-hint">
                    {lang === 'zh'
                      ? '自動識別英國油單油價 (p/L)、公升數同總額 (£)，即時算出每哩油費'
                      : 'Reads UK receipts offline and computes Imperial MPG & pence/mile'}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                id="onboarding-create-car-btn"
                className="btn btn-primary btn-lg"
                style={{ flex: '1 1 200px' }}
                onClick={() => {
                  setEditingCar(undefined);
                  setCarModalOpen(true);
                }}
              >
                <Plus size={18} />
                {strings.createFirstCar}
              </button>
              <button
                type="button"
                id="onboarding-load-demo-btn"
                className="btn btn-secondary btn-lg"
                onClick={() => void handleLoadDemo()}
              >
                <Sparkles size={16} />
                {strings.loadDemo}
              </button>
            </div>
          </section>
        ) : (
          <>
            {/* Quick Car Switcher Bar (ideal for switching between your 2 cars) */}
            {tab !== 'garage' && (
              <div className="car-switcher-strip" role="region" aria-label="Car selector">
                {cars.map((car) => {
                  const isActive = car.id === activeCar?.id;
                  return (
                    <button
                      key={car.id}
                      type="button"
                      className={`car-pill ${isActive ? 'active' : ''}`}
                      onClick={() => handleSelectCar(car.id)}
                    >
                      <UkPlate plate={car.plate} size="sm" />
                      <span className="car-pill-meta">
                        <span className="car-pill-name">{car.model}</span>
                        <span className="car-pill-fuel">
                          {FUEL_TYPE_LABELS[car.fuelType].short}
                          {statsByCar[car.id]?.avgMpg !== undefined
                            ? ` · ${statsByCar[car.id].avgMpg!.toFixed(1)} MPG`
                            : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="car-pill-add"
                  onClick={() => {
                    setEditingCar(undefined);
                    setCarModalOpen(true);
                  }}
                >
                  <Plus size={15} />
                  {strings.addCar}
                </button>
              </div>
            )}

            {tab === 'overview' && activeCar && (
              <OverviewView
                lang={lang}
                car={activeCar}
                stats={activeStats}
                computedEntries={activeComputed}
                photosMap={photosMap}
                onOpenRefuel={() => {
                  setEditingEntry(undefined);
                  setRefuelModalOpen(true);
                }}
                onZoomPhoto={(src, title) => setLightbox({ src, title })}
              />
            )}

            {tab === 'history' && activeCar && (
              <HistoryView
                lang={lang}
                computedEntries={activeComputed}
                photosMap={photosMap}
                onEdit={(entry) => {
                  setEditingEntry(entry);
                  setRefuelModalOpen(true);
                }}
                onDelete={(entry) => void handleDeleteEntry(entry)}
                onOpenRefuel={() => {
                  setEditingEntry(undefined);
                  setRefuelModalOpen(true);
                }}
                onZoomPhoto={(src, title) => setLightbox({ src, title })}
              />
            )}

            {tab === 'garage' && (
              <GarageView
                lang={lang}
                cars={cars}
                activeCarId={activeCar?.id ?? ''}
                statsByCar={statsByCar}
                onSelectCar={(id) => {
                  handleSelectCar(id);
                  setTab('overview');
                }}
                onAddCar={() => {
                  setEditingCar(undefined);
                  setCarModalOpen(true);
                }}
                onEditCar={(car) => {
                  setEditingCar(car);
                  setCarModalOpen(true);
                }}
                onDeleteCar={(car) => void handleDeleteCar(car)}
                onExportJson={(withPhotos) => void handleExportJson(withPhotos)}
                onExportCsv={handleExportCsv}
                onImportJson={(f) => void handleImportJson(f)}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Navigation */}
      {cars.length > 0 && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          <button
            type="button"
            className={`bottom-nav-btn ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <BarChart3 size={19} />
            <span>{strings.navOverview}</span>
          </button>

          <button
            type="button"
            className="bottom-nav-btn primary-action"
            onClick={() => {
              setEditingEntry(undefined);
              setRefuelModalOpen(true);
            }}
          >
            <Fuel size={19} />
            <span>{strings.navLog}</span>
          </button>

          <button
            type="button"
            className={`bottom-nav-btn ${tab === 'history' ? 'active' : ''}`}
            onClick={() => setTab('history')}
          >
            <History size={19} />
            <span>{strings.navHistory}</span>
          </button>

          <button
            type="button"
            className={`bottom-nav-btn ${tab === 'garage' ? 'active' : ''}`}
            onClick={() => setTab('garage')}
          >
            <CarFront size={19} />
            <span>{strings.navGarage}</span>
          </button>
        </nav>
      )}

      {/* Add / Edit Car Profile Modal */}
      {carModalOpen && (
        <CarProfileModal
          lang={lang}
          existing={editingCar}
          onSave={(car) => void handleSaveCar(car)}
          onClose={() => {
            setCarModalOpen(false);
            setEditingCar(undefined);
          }}
        />
      )}

      {/* Add / Edit Refuel Modal */}
      {refuelModalOpen && activeCar && (
        <RefuelFormModal
          lang={lang}
          car={activeCar}
          existing={editingEntry}
          existingPhotos={
            editingEntry
              ? {
                  before: editingEntry.beforePhotoId
                    ? photosMap[editingEntry.beforePhotoId]
                    : undefined,
                  after: editingEntry.afterPhotoId
                    ? photosMap[editingEntry.afterPhotoId]
                    : undefined,
                  receipt: editingEntry.receiptPhotoId
                    ? photosMap[editingEntry.receiptPhotoId]
                    : undefined,
                }
              : undefined
          }
          previousFullOdometer={previousOdometers.prevFull}
          previousAnyOdometer={previousOdometers.prevAny}
          onSave={handleSaveRefuel}
          onClose={() => {
            setRefuelModalOpen(false);
            setEditingEntry(undefined);
          }}
          onZoomPhoto={(src, title) => setLightbox({ src, title })}
        />
      )}

      {/* Photo Zoom Lightbox */}
      {lightbox && (
        <PhotoLightbox
          src={lightbox.src}
          title={lightbox.title}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* Toast Feedback */}
      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
