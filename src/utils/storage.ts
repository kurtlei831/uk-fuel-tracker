import type { BackupPayload, CarProfile, FuelEntry } from '../types/fuel';
import { computeCarEntries } from './fuelMath';

const DB_NAME = 'uk_fuel_log_db';
const DB_VERSION = 1;

const STORE_CARS = 'cars';
const STORE_ENTRIES = 'entries';
const STORE_PHOTOS = 'photos';

interface PhotoRecord {
  id: string;
  dataUrl: string;
  createdAt: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_CARS)) {
        db.createObjectStore(STORE_CARS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ENTRIES)) {
        const store = db.createObjectStore(STORE_ENTRIES, { keyPath: 'id' });
        store.createIndex('carId', 'carId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
        db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB failed to open'));
  });
}

function txPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function getAllCars(): Promise<CarProfile[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_CARS, 'readonly');
  const rows = await txPromise<CarProfile[]>(tx.objectStore(STORE_CARS).getAll());
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveCar(car: CarProfile): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_CARS, 'readwrite');
  await txPromise(tx.objectStore(STORE_CARS).put(car));
}

export async function deleteCarAndData(carId: string): Promise<void> {
  const entries = await getAllEntries();
  const toDelete = entries.filter((e) => e.carId === carId);
  const photoIds: string[] = [];
  for (const e of toDelete) {
    if (e.beforePhotoId) photoIds.push(e.beforePhotoId);
    if (e.afterPhotoId) photoIds.push(e.afterPhotoId);
    if (e.receiptPhotoId) photoIds.push(e.receiptPhotoId);
  }

  const db = await openDb();
  const tx = db.transaction([STORE_CARS, STORE_ENTRIES, STORE_PHOTOS], 'readwrite');
  tx.objectStore(STORE_CARS).delete(carId);
  for (const e of toDelete) {
    tx.objectStore(STORE_ENTRIES).delete(e.id);
  }
  for (const pid of photoIds) {
    tx.objectStore(STORE_PHOTOS).delete(pid);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllEntries(): Promise<FuelEntry[]> {
  const db = await openDb();
  const tx = db.transaction(STORE_ENTRIES, 'readonly');
  return txPromise<FuelEntry[]>(tx.objectStore(STORE_ENTRIES).getAll());
}

export async function saveEntry(entry: FuelEntry): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_ENTRIES, 'readwrite');
  await txPromise(tx.objectStore(STORE_ENTRIES).put(entry));
}

export async function deleteEntry(entry: FuelEntry): Promise<void> {
  const db = await openDb();
  const tx = db.transaction([STORE_ENTRIES, STORE_PHOTOS], 'readwrite');
  tx.objectStore(STORE_ENTRIES).delete(entry.id);
  if (entry.beforePhotoId) tx.objectStore(STORE_PHOTOS).delete(entry.beforePhotoId);
  if (entry.afterPhotoId) tx.objectStore(STORE_PHOTOS).delete(entry.afterPhotoId);
  if (entry.receiptPhotoId) tx.objectStore(STORE_PHOTOS).delete(entry.receiptPhotoId);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function savePhoto(id: string, dataUrl: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PHOTOS, 'readwrite');
  const rec: PhotoRecord = { id, dataUrl, createdAt: new Date().toISOString() };
  await txPromise(tx.objectStore(STORE_PHOTOS).put(rec));
}

export async function deletePhoto(id: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(STORE_PHOTOS, 'readwrite');
  await txPromise(tx.objectStore(STORE_PHOTOS).delete(id));
}

export async function getPhoto(id: string): Promise<string | undefined> {
  const db = await openDb();
  const tx = db.transaction(STORE_PHOTOS, 'readonly');
  const rec = await txPromise<PhotoRecord | undefined>(tx.objectStore(STORE_PHOTOS).get(id));
  return rec?.dataUrl;
}

export async function getAllPhotosMap(): Promise<Record<string, string>> {
  const db = await openDb();
  const tx = db.transaction(STORE_PHOTOS, 'readonly');
  const all = await txPromise<PhotoRecord[]>(tx.objectStore(STORE_PHOTOS).getAll());
  const map: Record<string, string> = {};
  for (const p of all) {
    map[p.id] = p.dataUrl;
  }
  return map;
}

export async function exportBackup(includePhotos: boolean): Promise<BackupPayload> {
  const [cars, entries, photos] = await Promise.all([
    getAllCars(),
    getAllEntries(),
    includePhotos ? getAllPhotosMap() : Promise.resolve(undefined),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    cars,
    entries,
    photos,
  };
}

export async function importBackup(payload: BackupPayload): Promise<{ cars: number; entries: number }> {
  if (!payload || !Array.isArray(payload.cars) || !Array.isArray(payload.entries)) {
    throw new Error('Invalid backup format');
  }
  const db = await openDb();
  const tx = db.transaction([STORE_CARS, STORE_ENTRIES, STORE_PHOTOS], 'readwrite');

  for (const car of payload.cars) {
    tx.objectStore(STORE_CARS).put(car);
  }
  for (const entry of payload.entries) {
    tx.objectStore(STORE_ENTRIES).put(entry);
  }
  if (payload.photos) {
    for (const [id, dataUrl] of Object.entries(payload.photos)) {
      tx.objectStore(STORE_PHOTOS).put({
        id,
        dataUrl,
        createdAt: new Date().toISOString(),
      } satisfies PhotoRecord);
    }
  }

  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return { cars: payload.cars.length, entries: payload.entries.length };
}

export function buildCsvExport(cars: CarProfile[], entries: FuelEntry[]): string {
  const carMap = new Map(cars.map((c) => [c.id, c]));
  const headers = [
    'Date',
    'Car Model',
    'UK Reg Plate',
    'Station',
    'Fuel Type',
    'Full Tank',
    'Before Fuel %',
    'After Fuel %',
    'Before Range (mi)',
    'After Range (mi)',
    'Odometer (mi)',
    'Miles Driven',
    'Litres (L)',
    'Price (p/L)',
    'Total (£)',
    'UK MPG',
    'Cost (p/mile)',
    'Notes',
  ];

  const rows: string[][] = [];
  for (const car of cars) {
    const computed = computeCarEntries(entries.filter((e) => e.carId === car.id));
    for (const item of computed) {
      const e = item.entry;
      const c = carMap.get(e.carId);
      rows.push([
        e.dateTime,
        c?.model ?? '',
        c?.plate ?? '',
        e.station,
        e.fuelType,
        e.isFullTank ? 'Yes' : 'No',
        String(e.beforeFuelPct),
        String(e.afterFuelPct),
        e.beforeRangeMiles !== undefined ? String(e.beforeRangeMiles) : '',
        e.afterRangeMiles !== undefined ? String(e.afterRangeMiles) : '',
        e.odometerMiles !== undefined ? String(e.odometerMiles) : '',
        item.milesDriven !== undefined ? item.milesDriven.toFixed(1) : '',
        e.litres !== undefined ? e.litres.toFixed(2) : '',
        item.pencePerLitre !== undefined ? item.pencePerLitre.toFixed(1) : '',
        e.totalCostGbp !== undefined ? e.totalCostGbp.toFixed(2) : '',
        item.mpg !== undefined ? item.mpg.toFixed(1) : '',
        item.pencePerMile !== undefined ? item.pencePerMile.toFixed(1) : '',
        e.notes ?? '',
      ]);
    }
  }

  const escapeCell = (v: string) => `"${v.replace(/"/g, '""')}"`;
  return [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join(
    '\n'
  );
}

/**
 * Generates realistic synthetic dashboard & UK receipt sample images (canvas PNGs)
 * and 2 UK demo car profiles so users can immediately explore the app and test Before/After photo comparison.
 */
function makeSampleDashImage(title: string, fuelPct: number, odo: number, rangeMi: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = 720;
  canvas.height = 480;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Dark automotive instrument cluster background
  const bg = ctx.createLinearGradient(0, 0, 0, 480);
  bg.addColorStop(0, '#101518');
  bg.addColorStop(1, '#1d252a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 480);

  // Subtle gauge bezel
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(360, 250, 175, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();

  // Fuel arc
  const startAngle = Math.PI * 0.85;
  const endAngle = Math.PI * 2.15;
  const activeAngle = startAngle + ((endAngle - startAngle) * fuelPct) / 100;

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(360, 255, 138, startAngle, endAngle);
  ctx.stroke();

  ctx.strokeStyle = fuelPct <= 20 ? '#ef4444' : fuelPct <= 45 ? '#f59e0b' : '#22c55e';
  ctx.lineWidth = 22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(360, 255, 138, startAngle, activeAngle);
  ctx.stroke();

  // Labels E & F
  ctx.fillStyle = '#e5e7eb';
  ctx.font = 'bold 26px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('E', 216, 330);
  ctx.fillText('F', 504, 330);

  // Center digital readout
  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(title, 360, 185);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px monospace';
  ctx.fillText(`${rangeMi} mi`, 360, 248);

  ctx.fillStyle = '#d1d5db';
  ctx.font = '600 22px monospace';
  ctx.fillText(`FUEL ${fuelPct}%`, 360, 286);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(`ODO ${odo.toLocaleString()} mi`, 360, 385);

  return canvas.toDataURL('image/jpeg', 0.85);
}

function makeSampleReceiptImage(station: string, litres: number, ppl: number, total: number, dateStr: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = 520;
  canvas.height = 680;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, 520, 680);

  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 30px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(station.toUpperCase(), 260, 74);

  ctx.font = '20px monospace';
  ctx.fillText('VAT FUEL RECEIPT - UK', 260, 112);
  ctx.fillText(dateStr, 260, 146);

  ctx.textAlign = 'left';
  ctx.font = '22px monospace';
  ctx.fillText('--------------------------------', 36, 195);
  ctx.fillText('PUMP 04   UNLEADED E10', 44, 240);
  ctx.fillText(`VOLUME       ${litres.toFixed(2)} L`, 44, 290);
  ctx.fillText(`PRICE        ${ppl.toFixed(1)} p/L`, 44, 340);
  ctx.fillText('--------------------------------', 36, 390);

  ctx.font = 'bold 30px monospace';
  ctx.fillText(`TOTAL        £${total.toFixed(2)}`, 44, 445);

  ctx.font = '19px monospace';
  ctx.fillText('CARD CONTACTLESS APPROVED', 44, 515);
  ctx.fillText('VAT INCLUDED @ 20.0%', 44, 555);
  ctx.fillText('THANK YOU FOR VISITING', 44, 610);

  return canvas.toDataURL('image/jpeg', 0.88);
}

export async function seedDemoData(): Promise<string> {
  const car1Id = 'demo-car-yaris';
  const car2Id = 'demo-car-golf';

  const cars: CarProfile[] = [
    {
      id: car1Id,
      model: 'Toyota Yaris Hybrid',
      plate: 'LD22 KRT',
      fuelType: 'E10',
      tankCapacityL: 36,
      notes: 'Daily commute & London trips',
      createdAt: '2026-09-01T09:00:00.000Z',
    },
    {
      id: car2Id,
      model: 'VW Golf 1.5 TSI',
      plate: 'YH71 MVR',
      fuelType: 'E5',
      tankCapacityL: 50,
      notes: 'Motorway & weekend family car',
      createdAt: '2026-09-02T09:00:00.000Z',
    },
  ];

  const photoBeforeId = 'demo-photo-before-latest';
  const photoAfterId = 'demo-photo-after-latest';
  const photoReceiptId = 'demo-photo-receipt-latest';

  await savePhoto(photoBeforeId, makeSampleDashImage('BEFORE REFUEL', 15, 24512, 62));
  await savePhoto(photoAfterId, makeSampleDashImage('AFTER REFUEL', 100, 24512, 468));
  await savePhoto(photoReceiptId, makeSampleReceiptImage('Tesco Extra', 29.85, 136.9, 40.86, '20/12/2026 17:42'));

  const entries: FuelEntry[] = [
    {
      id: 'demo-e1',
      carId: car1Id,
      dateTime: '2026-10-18T11:20',
      station: 'Costco',
      fuelType: 'E10',
      beforeFuelPct: 20,
      beforeRangeMiles: 78,
      odometerMiles: 23310,
      tripMiles: 392,
      pricePerLitrePence: 132.9,
      litres: 28.4,
      totalCostGbp: 37.74,
      afterFuelPct: 100,
      afterRangeMiles: 472,
      isFullTank: true,
      notes: 'Costco Reading — cheap unleaded',
      createdAt: '2026-10-18T11:20:00.000Z',
      updatedAt: '2026-10-18T11:20:00.000Z',
    },
    {
      id: 'demo-e2',
      carId: car1Id,
      dateTime: '2026-11-08T16:05',
      station: "Sainsbury's",
      fuelType: 'E10',
      beforeFuelPct: 18,
      beforeRangeMiles: 70,
      odometerMiles: 23718,
      pricePerLitrePence: 137.9,
      litres: 29.1,
      totalCostGbp: 40.13,
      afterFuelPct: 100,
      afterRangeMiles: 464,
      isFullTank: true,
      notes: 'Mostly town driving',
      createdAt: '2026-11-08T16:05:00.000Z',
      updatedAt: '2026-11-08T16:05:00.000Z',
    },
    {
      id: 'demo-e3',
      carId: car1Id,
      dateTime: '2026-11-29T09:40',
      station: 'Shell',
      fuelType: 'E10',
      beforeFuelPct: 22,
      beforeRangeMiles: 84,
      odometerMiles: 24110,
      pricePerLitrePence: 141.9,
      litres: 28.65,
      totalCostGbp: 40.65,
      afterFuelPct: 100,
      afterRangeMiles: 470,
      isFullTank: true,
      notes: 'M4 motorway trip',
      createdAt: '2026-11-29T09:40:00.000Z',
      updatedAt: '2026-11-29T09:40:00.000Z',
    },
    {
      id: 'demo-e4',
      carId: car1Id,
      dateTime: '2026-12-20T17:42',
      station: 'Tesco',
      fuelType: 'E10',
      beforeFuelPct: 15,
      beforeRangeMiles: 62,
      odometerMiles: 24512,
      beforePhotoId: photoBeforeId,
      pricePerLitrePence: 136.9,
      litres: 29.85,
      totalCostGbp: 40.86,
      receiptPhotoId: photoReceiptId,
      afterFuelPct: 100,
      afterRangeMiles: 468,
      afterPhotoId: photoAfterId,
      isFullTank: true,
      notes: 'Cold weather week, still over 61 MPG',
      createdAt: '2026-12-20T17:42:00.000Z',
      updatedAt: '2026-12-20T17:42:00.000Z',
    },
    {
      id: 'demo-g1',
      carId: car2Id,
      dateTime: '2026-11-12T14:15',
      station: 'Costco',
      fuelType: 'E5',
      beforeFuelPct: 15,
      beforeRangeMiles: 58,
      odometerMiles: 38200,
      tripMiles: 410,
      pricePerLitrePence: 144.9,
      litres: 42.1,
      totalCostGbp: 61.0,
      afterFuelPct: 100,
      afterRangeMiles: 475,
      isFullTank: true,
      notes: 'Super unleaded E5',
      createdAt: '2026-11-12T14:15:00.000Z',
      updatedAt: '2026-11-12T14:15:00.000Z',
    },
    {
      id: 'demo-g2',
      carId: car2Id,
      dateTime: '2026-12-14T18:30',
      station: 'BP',
      fuelType: 'E5',
      beforeFuelPct: 20,
      beforeRangeMiles: 76,
      odometerMiles: 38625,
      pricePerLitrePence: 151.9,
      litres: 41.2,
      totalCostGbp: 62.58,
      afterFuelPct: 100,
      afterRangeMiles: 482,
      isFullTank: true,
      notes: 'M25 + Cotswolds weekend',
      createdAt: '2026-12-14T18:30:00.000Z',
      updatedAt: '2026-12-14T18:30:00.000Z',
    },
  ];

  for (const car of cars) {
    await saveCar(car);
  }
  for (const entry of entries) {
    await saveEntry(entry);
  }

  return car1Id;
}
