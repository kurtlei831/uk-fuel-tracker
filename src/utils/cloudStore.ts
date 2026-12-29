import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import type { BackupPayload, CarProfile, FuelEntry } from '../types/fuel';
import { computeCarEntries } from './fuelMath';

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function subscribeUserData(
  uid: string,
  callbacks: {
    onCars: (cars: CarProfile[]) => void;
    onEntries: (entries: FuelEntry[]) => void;
    onPhotos: (photos: Record<string, string>) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const unsubs: Unsubscribe[] = [];

  const carsQuery = query(collection(db, 'cars'), where('ownerId', '==', uid));
  unsubs.push(
    onSnapshot(
      carsQuery,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ ...(d.data() as Omit<CarProfile, 'id'>), id: d.id }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        callbacks.onCars(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'cars');
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    )
  );

  const entriesQuery = query(collection(db, 'fuelEntries'), where('ownerId', '==', uid));
  unsubs.push(
    onSnapshot(
      entriesQuery,
      (snap) => {
        const rows = snap.docs.map((d) => ({
          ...(d.data() as Omit<FuelEntry, 'id'>),
          id: d.id,
        }));
        callbacks.onEntries(rows);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'fuelEntries');
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    )
  );

  const photosQuery = query(collection(db, 'photos'), where('ownerId', '==', uid));
  unsubs.push(
    onSnapshot(
      photosQuery,
      (snap) => {
        const map: Record<string, string> = {};
        for (const d of snap.docs) {
          const data = d.data() as { dataUrl?: string };
          if (typeof data.dataUrl === 'string') {
            map[d.id] = data.dataUrl;
          }
        }
        callbacks.onPhotos(map);
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, 'photos');
        } catch (wrapped) {
          callbacks.onError(wrapped as Error);
        }
      }
    )
  );

  return () => {
    for (const u of unsubs) u();
  };
}

export async function saveCarToCloud(uid: string, car: CarProfile): Promise<void> {
  const path = `cars/${car.id}`;
  try {
    const payload = stripUndefined({
      ownerId: uid,
      model: car.model.slice(0, 100),
      plate: car.plate.slice(0, 20),
      fuelType: car.fuelType,
      tankCapacityL: car.tankCapacityL,
      notes: car.notes ? car.notes.slice(0, 300) : undefined,
      createdAt: car.createdAt,
    });
    await setDoc(doc(db, 'cars', car.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCarFromCloud(
  carId: string,
  carEntries: FuelEntry[],
  existingPhotosMap: Record<string, string>
): Promise<void> {
  const path = `cars/${carId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'cars', carId));
    for (const e of carEntries) {
      batch.delete(doc(db, 'fuelEntries', e.id));
      if (e.beforePhotoId && e.beforePhotoId in existingPhotosMap) {
        batch.delete(doc(db, 'photos', e.beforePhotoId));
      }
      if (e.afterPhotoId && e.afterPhotoId in existingPhotosMap) {
        batch.delete(doc(db, 'photos', e.afterPhotoId));
      }
      if (e.receiptPhotoId && e.receiptPhotoId in existingPhotosMap) {
        batch.delete(doc(db, 'photos', e.receiptPhotoId));
      }
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

async function upsertPhotoDoc(
  uid: string,
  photoId: string,
  entryId: string,
  kind: 'before' | 'after' | 'receipt',
  dataUrl: string,
  existingPhotosMap: Record<string, string>,
  nowIso: string
): Promise<void> {
  const existingDataUrl = existingPhotosMap[photoId];
  if (existingDataUrl === dataUrl) {
    // Photo unchanged — skip write and preserve immutable createdAt
    return;
  }
  const ref = doc(db, 'photos', photoId);
  if (existingDataUrl !== undefined) {
    // Existing photo replaced — update only mutable dataUrl field
    await updateDoc(ref, { dataUrl });
  } else {
    await setDoc(ref, {
      ownerId: uid,
      entryId,
      kind,
      dataUrl,
      createdAt: nowIso,
    });
  }
}

export async function saveRefuelToCloud(
  uid: string,
  entry: FuelEntry,
  photos: { before?: string; after?: string; receipt?: string },
  removedPhotoIds: string[],
  existingPhotosMap: Record<string, string>
): Promise<void> {
  const path = `fuelEntries/${entry.id}`;
  try {
    const nowIso = new Date().toISOString();
    const entryPayload = stripUndefined({
      ownerId: uid,
      carId: entry.carId,
      dateTime: entry.dateTime,
      station: entry.station.slice(0, 100),
      fuelType: entry.fuelType,
      beforeFuelPct: entry.beforeFuelPct,
      beforeRangeMiles: entry.beforeRangeMiles,
      odometerMiles: entry.odometerMiles,
      tripMiles: entry.tripMiles,
      beforePhotoId: entry.beforePhotoId,
      pricePerLitrePence: entry.pricePerLitrePence,
      litres: entry.litres,
      totalCostGbp: entry.totalCostGbp,
      receiptPhotoId: entry.receiptPhotoId,
      ocrRawText: entry.ocrRawText ? entry.ocrRawText.slice(0, 4000) : undefined,
      afterFuelPct: entry.afterFuelPct,
      afterRangeMiles: entry.afterRangeMiles,
      isFullTank: entry.isFullTank,
      afterPhotoId: entry.afterPhotoId,
      notes: entry.notes ? entry.notes.slice(0, 500) : undefined,
      createdAt: entry.createdAt,
      updatedAt: entry.updatedAt,
    });

    await setDoc(doc(db, 'fuelEntries', entry.id), entryPayload);

    const photoOps: Promise<void>[] = [];
    if (entry.beforePhotoId && photos.before) {
      photoOps.push(
        upsertPhotoDoc(
          uid,
          entry.beforePhotoId,
          entry.id,
          'before',
          photos.before,
          existingPhotosMap,
          nowIso
        )
      );
    }
    if (entry.afterPhotoId && photos.after) {
      photoOps.push(
        upsertPhotoDoc(
          uid,
          entry.afterPhotoId,
          entry.id,
          'after',
          photos.after,
          existingPhotosMap,
          nowIso
        )
      );
    }
    if (entry.receiptPhotoId && photos.receipt) {
      photoOps.push(
        upsertPhotoDoc(
          uid,
          entry.receiptPhotoId,
          entry.id,
          'receipt',
          photos.receipt,
          existingPhotosMap,
          nowIso
        )
      );
    }
    for (const rid of removedPhotoIds) {
      if (rid in existingPhotosMap) {
        photoOps.push(deleteDoc(doc(db, 'photos', rid)));
      }
    }
    await Promise.all(photoOps);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteRefuelFromCloud(
  entry: FuelEntry,
  existingPhotosMap: Record<string, string>
): Promise<void> {
  const path = `fuelEntries/${entry.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'fuelEntries', entry.id));
    if (entry.beforePhotoId && entry.beforePhotoId in existingPhotosMap) {
      batch.delete(doc(db, 'photos', entry.beforePhotoId));
    }
    if (entry.afterPhotoId && entry.afterPhotoId in existingPhotosMap) {
      batch.delete(doc(db, 'photos', entry.afterPhotoId));
    }
    if (entry.receiptPhotoId && entry.receiptPhotoId in existingPhotosMap) {
      batch.delete(doc(db, 'photos', entry.receiptPhotoId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function importBackupToCloud(
  uid: string,
  payload: BackupPayload,
  existingCars: CarProfile[],
  existingEntries: FuelEntry[],
  existingPhotosMap: Record<string, string>
): Promise<{ cars: number; entries: number }> {
  if (!payload || !Array.isArray(payload.cars) || !Array.isArray(payload.entries)) {
    throw new Error('Invalid backup format');
  }
  const nowIso = new Date().toISOString();
  const existingCarMap = new Map(existingCars.map((c) => [c.id, c]));
  const existingEntryMap = new Map(existingEntries.map((e) => [e.id, e]));

  for (const car of payload.cars) {
    const prev = existingCarMap.get(car.id);
    await saveCarToCloud(uid, {
      ...car,
      createdAt: prev?.createdAt ?? car.createdAt ?? nowIso,
    });
  }

  for (const entry of payload.entries) {
    const prev = existingEntryMap.get(entry.id);
    const photos: { before?: string; after?: string; receipt?: string } = {};

    const hasBeforePhoto = Boolean(
      entry.beforePhotoId &&
        (payload.photos?.[entry.beforePhotoId] || entry.beforePhotoId in existingPhotosMap)
    );
    const hasAfterPhoto = Boolean(
      entry.afterPhotoId &&
        (payload.photos?.[entry.afterPhotoId] || entry.afterPhotoId in existingPhotosMap)
    );
    const hasReceiptPhoto = Boolean(
      entry.receiptPhotoId &&
        (payload.photos?.[entry.receiptPhotoId] || entry.receiptPhotoId in existingPhotosMap)
    );

    if (entry.beforePhotoId && payload.photos?.[entry.beforePhotoId]) {
      photos.before = payload.photos[entry.beforePhotoId];
    }
    if (entry.afterPhotoId && payload.photos?.[entry.afterPhotoId]) {
      photos.after = payload.photos[entry.afterPhotoId];
    }
    if (entry.receiptPhotoId && payload.photos?.[entry.receiptPhotoId]) {
      photos.receipt = payload.photos[entry.receiptPhotoId];
    }

    await saveRefuelToCloud(
      uid,
      {
        ...entry,
        carId: prev?.carId ?? entry.carId,
        beforePhotoId: hasBeforePhoto ? entry.beforePhotoId : undefined,
        afterPhotoId: hasAfterPhoto ? entry.afterPhotoId : undefined,
        receiptPhotoId: hasReceiptPhoto ? entry.receiptPhotoId : undefined,
        createdAt: prev?.createdAt ?? entry.createdAt ?? nowIso,
        updatedAt: nowIso,
      },
      photos,
      [],
      existingPhotosMap
    );
  }

  return { cars: payload.cars.length, entries: payload.entries.length };
}

export function buildBackupPayload(
  cars: CarProfile[],
  entries: FuelEntry[],
  photosMap: Record<string, string>,
  includePhotos: boolean
): BackupPayload {
  const sanitizedEntries = includePhotos
    ? entries
    : entries.map((e) => ({
        ...e,
        beforePhotoId: undefined,
        afterPhotoId: undefined,
        receiptPhotoId: undefined,
      }));

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    cars,
    entries: sanitizedEntries,
    photos: includePhotos ? photosMap : undefined,
  };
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

function makeSampleDashImage(title: string, fuelPct: number, odo: number, rangeMi: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const bg = ctx.createLinearGradient(0, 0, 0, 420);
  bg.addColorStop(0, '#101518');
  bg.addColorStop(1, '#1d252a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 640, 420);

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(320, 220, 155, Math.PI * 0.8, Math.PI * 2.2);
  ctx.stroke();

  const startAngle = Math.PI * 0.85;
  const endAngle = Math.PI * 2.15;
  const activeAngle = startAngle + ((endAngle - startAngle) * fuelPct) / 100;

  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(320, 225, 122, startAngle, endAngle);
  ctx.stroke();

  ctx.strokeStyle = fuelPct <= 20 ? '#ef4444' : fuelPct <= 45 ? '#f59e0b' : '#22c55e';
  ctx.lineWidth = 20;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(320, 225, 122, startAngle, activeAngle);
  ctx.stroke();

  ctx.fillStyle = '#e5e7eb';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('E', 192, 290);
  ctx.fillText('F', 448, 290);

  ctx.fillStyle = '#9ca3af';
  ctx.font = '600 16px sans-serif';
  ctx.fillText(title, 320, 162);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 46px monospace';
  ctx.fillText(`${rangeMi} mi`, 320, 218);

  ctx.fillStyle = '#d1d5db';
  ctx.font = '600 20px monospace';
  ctx.fillText(`FUEL ${fuelPct}%`, 320, 254);

  ctx.fillStyle = '#94a3b8';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(`ODO ${odo.toLocaleString()} mi`, 320, 342);

  return canvas.toDataURL('image/jpeg', 0.82);
}

function makeSampleReceiptImage(
  station: string,
  litres: number,
  ppl: number,
  total: number,
  dateStr: string
): string {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 620;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#faf8f2';
  ctx.fillRect(0, 0, 480, 620);

  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(station.toUpperCase(), 240, 66);

  ctx.font = '18px monospace';
  ctx.fillText('VAT FUEL RECEIPT - UK', 240, 102);
  ctx.fillText(dateStr, 240, 134);

  ctx.textAlign = 'left';
  ctx.font = '20px monospace';
  ctx.fillText('------------------------------', 34, 178);
  ctx.fillText('PUMP 04   UNLEADED E10', 42, 220);
  ctx.fillText(`VOLUME       ${litres.toFixed(2)} L`, 42, 266);
  ctx.fillText(`PRICE        ${ppl.toFixed(1)} p/L`, 42, 312);
  ctx.fillText('------------------------------', 34, 358);

  ctx.font = 'bold 28px monospace';
  ctx.fillText(`TOTAL        £${total.toFixed(2)}`, 42, 410);

  ctx.font = '18px monospace';
  ctx.fillText('CARD CONTACTLESS APPROVED', 42, 476);
  ctx.fillText('VAT INCLUDED @ 20.0%', 42, 512);
  ctx.fillText('THANK YOU FOR VISITING', 42, 562);

  return canvas.toDataURL('image/jpeg', 0.82);
}

export async function seedDemoDataToCloud(uid: string): Promise<string> {
  const suffix = `${uid.slice(0, 6)}-${Date.now().toString(36)}`;
  const car1Id = `car-yaris-${suffix}`;
  const car2Id = `car-golf-${suffix}`;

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

  for (const car of cars) {
    await saveCarToCloud(uid, car);
  }

  const latestId = `e4-${suffix}`;
  const entries: Array<{
    entry: FuelEntry;
    photos: { before?: string; after?: string; receipt?: string };
  }> = [
    {
      entry: {
        id: `e1-${suffix}`,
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
      photos: {},
    },
    {
      entry: {
        id: `e2-${suffix}`,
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
      photos: {},
    },
    {
      entry: {
        id: `e3-${suffix}`,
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
      photos: {},
    },
    {
      entry: {
        id: latestId,
        carId: car1Id,
        dateTime: '2026-12-20T17:42',
        station: 'Tesco',
        fuelType: 'E10',
        beforeFuelPct: 15,
        beforeRangeMiles: 62,
        odometerMiles: 24512,
        beforePhotoId: `${latestId}-before`,
        pricePerLitrePence: 136.9,
        litres: 29.85,
        totalCostGbp: 40.86,
        receiptPhotoId: `${latestId}-receipt`,
        afterFuelPct: 100,
        afterRangeMiles: 468,
        afterPhotoId: `${latestId}-after`,
        isFullTank: true,
        notes: 'Cold weather week, still over 61 MPG',
        createdAt: '2026-12-20T17:42:00.000Z',
        updatedAt: '2026-12-20T17:42:00.000Z',
      },
      photos: {
        before: makeSampleDashImage('BEFORE REFUEL', 15, 24512, 62),
        after: makeSampleDashImage('AFTER REFUEL', 100, 24512, 468),
        receipt: makeSampleReceiptImage('Tesco Extra', 29.85, 136.9, 40.86, '20/12/2026 17:42'),
      },
    },
    {
      entry: {
        id: `g1-${suffix}`,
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
      photos: {},
    },
    {
      entry: {
        id: `g2-${suffix}`,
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
      photos: {},
    },
  ];

  for (const item of entries) {
    await saveRefuelToCloud(uid, item.entry, item.photos, [], {});
  }

  return car1Id;
}
