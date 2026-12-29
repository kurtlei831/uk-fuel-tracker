import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BarChart3,
  Camera,
  CarFront,
  Cloud,
  ExternalLink,
  Fuel,
  History,
  LogIn,
  LogOut,
  Plus,
  PlusCircle,
  ScanText,
  Sparkles,
} from 'lucide-react';
import {
  auth,
  getStandaloneBrowserUrl,
  signInWithGoogle,
  signOutUser,
} from './firebase';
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
  buildBackupPayload,
  buildCsvExport,
  deleteCarFromCloud,
  deleteRefuelFromCloud,
  importBackupToCloud,
  saveCarToCloud,
  saveRefuelToCloud,
  seedDemoDataToCloud,
  subscribeUserData,
} from './utils/cloudStore';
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

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [dataReady, setDataReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [needsExternalBrowser, setNeedsExternalBrowser] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [cars, setCars] = useState<CarProfile[]>([]);
  const [entries, setEntries] = useState<FuelEntry[]>([]);
  const [photosMap, setPhotosMap] = useState<Record<string, string>>({});
  const [activeCarId, setActiveCarId] = useState<string>(
    () => localStorage.getItem(STORAGE_KEY_ACTIVE_CAR) ?? ''
  );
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
    }, 3000);
  }, []);

  // Auth listener + real-time multi-device sync listeners (gated on signed-in user)
  useEffect(() => {
    let unsubData: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      unsubData?.();
      unsubData = null;

      setUser(firebaseUser);
      setAuthReady(true);
      setSyncError(null);

      if (!firebaseUser) {
        setCars([]);
        setEntries([]);
        setPhotosMap({});
        setDataReady(true);
        return;
      }

      setNeedsExternalBrowser(false);
      setDataReady(false);

      let carsLoaded = false;
      unsubData = subscribeUserData(firebaseUser.uid, {
        onCars: (loadedCars) => {
          setCars(loadedCars);
          if (!carsLoaded) {
            carsLoaded = true;
            setDataReady(true);
          }
          setActiveCarId((prev) => {
            if (loadedCars.some((c) => c.id === prev)) return prev;
            const next = loadedCars[0]?.id ?? '';
            if (next) localStorage.setItem(STORAGE_KEY_ACTIVE_CAR, next);
            return next;
          });
        },
        onEntries: (loadedEntries) => {
          setEntries(loadedEntries);
        },
        onPhotos: (loadedPhotos) => {
          setPhotosMap(loadedPhotos);
        },
        onError: (err) => {
          setSyncError(err.message);
          setDataReady(true);
        },
      });
    });

    return () => {
      unsubData?.();
      unsubAuth();
    };
  }, []);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    setAuthBusy(true);
    try {
      const res = await signInWithGoogle();
      if (res.needsExternalBrowser) {
        setNeedsExternalBrowser(true);
        return null;
      }
      if (res.user) {
        setNeedsExternalBrowser(false);
        showToast(
          lang === 'zh'
            ? `已登入 ${res.user.email ?? ''}，多裝置同步已開啟`
            : `Signed in as ${res.user.email ?? ''}`
        );
        return res.user;
      }
      return null;
    } catch {
      showToast(lang === 'zh' ? '登入失敗，請稍後再試' : 'Sign-in failed, please try again');
      return null;
    } finally {
      setAuthBusy(false);
    }
  }, [lang, showToast]);

  const handleSignOut = async () => {
    await signOutUser();
    setTab('overview');
    showToast(lang === 'zh' ? '已安全登出' : 'Signed out');
  };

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

  const previousOdometers = useMemo(() => {
    const list = activeComputed
      .filter((c) => c.entry.id !== editingEntry?.id && c.entry.odometerMiles !== undefined)
      .map((c) => c.entry);
    const prevAny = list[0]?.odometerMiles;
    const prevFull = list.find((e) => e.isFullTank)?.odometerMiles;
    return { prevAny, prevFull };
  }, [activeComputed, editingEntry]);

  const handleSaveCar = async (car: CarProfile) => {
    const signedInUser = await ensureSignedIn();
    if (!signedInUser) return;
    await saveCarToCloud(signedInUser.uid, car);
    handleSelectCar(car.id);
    setCarModalOpen(false);
    setEditingCar(undefined);
    showToast(
      lang === 'zh'
        ? `已同步車輛：${car.model} (${car.plate})`
        : `Synced vehicle: ${car.model} (${car.plate})`
    );
  };

  const handleDeleteCar = async (car: CarProfile) => {
    if (!window.confirm(strings.confirmDeleteCar)) return;
    const carEntries = entries.filter((e) => e.carId === car.id);
    await deleteCarFromCloud(car.id, carEntries, photosMap);
    showToast(lang === 'zh' ? `已刪除車輛 ${car.plate}` : `Removed ${car.plate}`);
  };

  const handleSaveRefuel = async (
    entry: FuelEntry,
    photos: { before?: string; after?: string; receipt?: string }
  ) => {
    const signedInUser = await ensureSignedIn();
    if (!signedInUser) return;

    const removedPhotoIds: string[] = [];
    if (editingEntry?.beforePhotoId && !entry.beforePhotoId) {
      removedPhotoIds.push(editingEntry.beforePhotoId);
    }
    if (editingEntry?.afterPhotoId && !entry.afterPhotoId) {
      removedPhotoIds.push(editingEntry.afterPhotoId);
    }
    if (editingEntry?.receiptPhotoId && !entry.receiptPhotoId) {
      removedPhotoIds.push(editingEntry.receiptPhotoId);
    }

    await saveRefuelToCloud(signedInUser.uid, entry, photos, removedPhotoIds, photosMap);
    setRefuelModalOpen(false);
    setEditingEntry(undefined);
    showToast(lang === 'zh' ? '已同步儲存入油記錄！' : 'Refuel record synced!');
  };

  const handleDeleteEntry = async (entry: FuelEntry) => {
    if (!window.confirm(strings.confirmDeleteEntry)) return;
    await deleteRefuelFromCloud(entry, photosMap);
    showToast(lang === 'zh' ? '已刪除入油記錄' : 'Refuel record deleted');
  };

  const handleLoadDemo = async () => {
    const signedInUser = await ensureSignedIn();
    if (!signedInUser) return;
    const firstId = await seedDemoDataToCloud(signedInUser.uid);
    handleSelectCar(firstId);
    showToast(
      lang === 'zh'
        ? '已同步載入 2 架英國示範車同入油相片'
        : 'Loaded 2 UK demo cars to your account'
    );
  };

  const handleExportJson = (includePhotos: boolean) => {
    const payload = buildBackupPayload(cars, entries, photosMap, includePhotos);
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
    const signedInUser = await ensureSignedIn();
    if (!signedInUser) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      const res = await importBackupToCloud(signedInUser.uid, parsed, cars, entries, photosMap);
      showToast(
        lang === 'zh'
          ? `已匯入並同步 ${res.cars} 架車、${res.entries} 條入油記錄`
          : `Synced ${res.cars} cars & ${res.entries} records`
      );
    } catch {
      showToast(lang === 'zh' ? '備份檔格式不正確' : 'Invalid backup file');
    }
  };

  const isLoading = !authReady || (Boolean(user) && !dataReady);

  return (
    <div className="app-shell">
      {/* Top Sticky Header */}
      <header className="top-header">
        <div className="top-header-inner">
          <div className="brand-mark">
            <img src="./icon-192.png" alt="" className="brand-logo" />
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

            {user ? (
              <>
                <div className="account-chip" title={user.email ?? strings.syncedBadge}>
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="" className="account-avatar" />
                  ) : (
                    <span className="account-avatar">
                      {(user.email ?? 'U').slice(0, 1).toUpperCase()}
                    </span>
                  )}
                  <span className="account-email">{user.email ?? strings.syncedBadge}</span>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void handleSignOut()}
                  title={strings.signOut}
                  aria-label={strings.signOut}
                >
                  <LogOut size={15} />
                </button>
              </>
            ) : (
              <button
                type="button"
                id="header-sign-in-btn"
                className="btn btn-secondary btn-sm"
                disabled={authBusy}
                onClick={() => void ensureSignedIn()}
              >
                <LogIn size={15} />
                {strings.signInGoogle}
              </button>
            )}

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
        {needsExternalBrowser && (
          <div className="auth-alert-banner" role="alert">
            <span>
              {lang === 'zh'
                ? '目前預覽視窗阻擋咗 Google 登入彈窗，請喺獨立瀏覽器分頁開啟並登入：'
                : 'Sign-in popup was blocked in this view. Open in a full browser tab to sign in:'}
            </span>
            <a
              href={getStandaloneBrowserUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
            >
              <ExternalLink size={14} />
              {strings.openInBrowserSignIn}
            </a>
          </div>
        )}

        {syncError && (
          <div className="ocr-status-box error" role="alert" style={{ marginBottom: 14 }}>
            {lang === 'zh' ? '雲端同步出現錯誤：' : 'Sync error: '}
            {syncError}
          </div>
        )}

        {isLoading ? (
          <div
            className="card"
            style={{ textAlign: 'center', padding: 40, color: 'var(--ink-secondary)' }}
          >
            {lang === 'zh' ? '正在同步你嘅車輛與入油記錄…' : 'Syncing your garage & fuel logs…'}
          </div>
        ) : cars.length === 0 ? (
          /* Onboarding: Multi-Device Sign-In + First Car Profile */
          <section className="onboarding-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <UkPlate plate="UK26 LOG" size="md" />
              {user && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--brand-soft)',
                    color: 'var(--brand-ink)',
                  }}
                >
                  <Cloud size={14} />
                  {strings.syncedBadge}
                </span>
              )}
            </div>

            <div>
              <h1 className="onboarding-heading">{strings.firstCarTitle}</h1>
              <p style={{ margin: '8px 0 0', fontSize: '0.9rem', color: 'var(--ink-secondary)' }}>
                {strings.firstCarDesc}
              </p>
            </div>

            {!user && (
              <div className="sync-status-banner">
                <div style={{ flex: '1 1 240px' }}>
                  <div style={{ fontWeight: 800, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Cloud size={16} />
                    {strings.signInToSyncTitle}
                  </div>
                  <div style={{ fontSize: '0.79rem', opacity: 0.9, marginTop: 3 }}>
                    {strings.signInToSyncDesc}
                  </div>
                </div>
                <button
                  type="button"
                  id="onboarding-sign-in-btn"
                  className="btn btn-primary btn-sm"
                  disabled={authBusy}
                  onClick={() => void ensureSignedIn()}
                >
                  <LogIn size={15} />
                  {strings.signInGoogle}
                </button>
              </div>
            )}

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
                      ? '左右並排或滑動拉桿對比入油前後油錶同續航里程變化，多部機同步查看'
                      : 'Side-by-side & swipe comparison synced across your phone and computer'}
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
                      ? '油單 OCR + 自動計 UK MPG & p/mile'
                      : 'Receipt OCR + UK MPG & p/mile'}
                  </div>
                  <div className="field-hint">
                    {lang === 'zh'
                      ? '自動識別英國油單油價 (p/L)、公升數同總額 (£)，即時算出每哩油費'
                      : 'Reads UK receipts automatically and computes Imperial MPG & pence/mile'}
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
                disabled={authBusy}
                onClick={() => void handleLoadDemo()}
              >
                <Sparkles size={16} />
                {strings.loadDemo}
              </button>
            </div>
          </section>
        ) : (
          <>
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
                onExportJson={handleExportJson}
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
