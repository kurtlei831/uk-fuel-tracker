export type FuelType = 'E10' | 'E5' | 'B7' | 'PremiumDiesel' | 'LPG';

export type Language = 'zh' | 'en';

export interface CarProfile {
  id: string;
  model: string;        // e.g. "Toyota Yaris Cross Hybrid"
  plate: string;        // e.g. "AB21 CDE"
  fuelType: FuelType;
  tankCapacityL?: number;
  notes?: string;
  createdAt: string;
}

export interface FuelEntry {
  id: string;
  carId: string;
  dateTime: string;          // ISO string or datetime-local
  station: string;           // e.g. "Tesco Extra", "Shell", "Costco"
  fuelType: FuelType;

  // Before Refuelling (入油前 Dashboard)
  beforeFuelPct: number;     // 0 - 100
  beforeRangeMiles?: number;
  odometerMiles?: number;    // Odometer reading in miles
  tripMiles?: number;        // Optional manual trip miles since last fill-up
  beforePhotoId?: string;

  // Receipt / Pump data (入油單據 OCR)
  pricePerLitrePence?: number; // e.g. 139.9 p/L
  litres?: number;             // e.g. 38.42 L
  totalCostGbp?: number;       // e.g. 53.75 (£)
  receiptPhotoId?: string;
  ocrRawText?: string;

  // After Refuelling (入油後 Dashboard)
  afterFuelPct: number;      // 0 - 100
  afterRangeMiles?: number;
  isFullTank: boolean;
  afterPhotoId?: string;

  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComputedEntryMetrics {
  entry: FuelEntry;
  milesDriven?: number;
  milesSource?: 'odometer' | 'trip' | 'range_est';
  litresUsedForMpg?: number;
  mpg?: number;                 // UK Imperial MPG (4.54609 L = 1 gal)
  pencePerMile?: number;        // p/mile
  pencePerLitre?: number;       // p/L
  fuelPctGain: number;          // afterFuelPct - beforeFuelPct
  rangeMilesGain?: number;      // afterRangeMiles - beforeRangeMiles
  isEstimatedMpg: boolean;
}

export interface CarSummaryStats {
  carId: string;
  fillCount: number;
  totalSpentGbp: number;
  totalLitres: number;
  totalMilesTracked: number;
  avgMpg?: number;
  avgPencePerMile?: number;
  avgPencePerLitre?: number;
  latestPencePerLitre?: number;
  latestMpg?: number;
  latestPencePerMile?: number;
  bestMpg?: number;
  lowestPencePerMile?: number;
}

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  cars: CarProfile[];
  entries: FuelEntry[];
  photos?: Record<string, string>;
}
