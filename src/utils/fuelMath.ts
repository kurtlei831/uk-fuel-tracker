import type { CarSummaryStats, ComputedEntryMetrics, FuelEntry } from '../types/fuel';
import { UK_GALLON_LITRES } from './i18n';

/**
 * Computes UK Imperial MPG (4.54609 L = 1 UK gallon), pence/mile, pence/litre,
 * and before-vs-after gauge/range deltas for all entries of a single car.
 *
 * Handles:
 *  - Exact full-to-full tank calculations (including bridging intermediate partial fills!)
 *  - Explicit Trip Miles entered by the user (great for first fill-up!)
 *  - Range-gained estimation fallback when no odometer delta or trip miles are provided
 */
export function computeCarEntries(entries: FuelEntry[]): ComputedEntryMetrics[] {
  // Sort oldest -> newest for chronological tank-to-tank calculations
  const chronological = [...entries].sort(
    (a, b) => new Date(a.dateTime).getTime() - new Date(b.dateTime).getTime()
  );

  const computedMap = new Map<string, ComputedEntryMetrics>();

  let lastFullOdometer: number | undefined;
  let accumulatedLitresSinceLastFull = 0;
  let accumulatedCostSinceLastFull = 0;
  let prevOdometer: number | undefined;

  for (const entry of chronological) {
    const litres = entry.litres && entry.litres > 0 ? entry.litres : undefined;
    const totalCostGbp =
      entry.totalCostGbp && entry.totalCostGbp > 0
        ? entry.totalCostGbp
        : litres && entry.pricePerLitrePence
          ? (litres * entry.pricePerLitrePence) / 100
          : undefined;

    const pencePerLitre =
      entry.pricePerLitrePence && entry.pricePerLitrePence > 0
        ? entry.pricePerLitrePence
        : totalCostGbp && litres
          ? (totalCostGbp * 100) / litres
          : undefined;

    const fuelPctGain = Math.round((entry.afterFuelPct - entry.beforeFuelPct) * 10) / 10;
    const rangeMilesGain =
      entry.afterRangeMiles !== undefined && entry.beforeRangeMiles !== undefined
        ? Math.round(entry.afterRangeMiles - entry.beforeRangeMiles)
        : undefined;

    let milesDriven: number | undefined;
    let milesSource: ComputedEntryMetrics['milesSource'];
    let litresUsedForMpg: number | undefined;
    let costForPpmGbp: number | undefined;
    let isEstimatedMpg = false;

    const odoDeltaSinceLastFull =
      entry.odometerMiles !== undefined &&
      lastFullOdometer !== undefined &&
      entry.odometerMiles > lastFullOdometer
        ? entry.odometerMiles - lastFullOdometer
        : undefined;

    const odoDeltaSincePrev =
      entry.odometerMiles !== undefined &&
      prevOdometer !== undefined &&
      entry.odometerMiles > prevOdometer
        ? entry.odometerMiles - prevOdometer
        : undefined;

    if (entry.isFullTank && odoDeltaSinceLastFull !== undefined && litres) {
      // Gold-standard UK full-to-full tank calculation (includes any partial fills in between)
      milesDriven = odoDeltaSinceLastFull;
      milesSource = 'odometer';
      litresUsedForMpg = accumulatedLitresSinceLastFull + litres;
      costForPpmGbp =
        totalCostGbp !== undefined ? accumulatedCostSinceLastFull + totalCostGbp : undefined;
      isEstimatedMpg = false;
    } else if (entry.tripMiles !== undefined && entry.tripMiles > 0 && litres) {
      // User directly entered trip counter miles since last fill
      milesDriven = entry.tripMiles;
      milesSource = 'trip';
      litresUsedForMpg = litres;
      costForPpmGbp = totalCostGbp;
      isEstimatedMpg = !entry.isFullTank;
    } else if (odoDeltaSincePrev !== undefined && litres) {
      // Consecutive odometer reading on a partial fill (approximate)
      milesDriven = odoDeltaSincePrev;
      milesSource = 'odometer';
      litresUsedForMpg = litres;
      costForPpmGbp = totalCostGbp;
      isEstimatedMpg = true;
    } else if (rangeMilesGain !== undefined && rangeMilesGain > 10 && litres) {
      // Helpful estimate using the car's own before/after range delta when no odometer baseline exists yet
      milesDriven = rangeMilesGain;
      milesSource = 'range_est';
      litresUsedForMpg = litres;
      costForPpmGbp = totalCostGbp;
      isEstimatedMpg = true;
    }

    const mpg =
      milesDriven && litresUsedForMpg && litresUsedForMpg > 0
        ? milesDriven / (litresUsedForMpg / UK_GALLON_LITRES)
        : undefined;

    const pencePerMile =
      milesDriven && costForPpmGbp !== undefined && milesDriven > 0
        ? (costForPpmGbp * 100) / milesDriven
        : undefined;

    // Update running full-tank accumulators
    if (entry.isFullTank) {
      if (entry.odometerMiles !== undefined) {
        lastFullOdometer = entry.odometerMiles;
      }
      accumulatedLitresSinceLastFull = 0;
      accumulatedCostSinceLastFull = 0;
    } else {
      if (litres) accumulatedLitresSinceLastFull += litres;
      if (totalCostGbp) accumulatedCostSinceLastFull += totalCostGbp;
    }

    if (entry.odometerMiles !== undefined) {
      prevOdometer = entry.odometerMiles;
    }

    computedMap.set(entry.id, {
      entry,
      milesDriven,
      milesSource,
      litresUsedForMpg,
      mpg,
      pencePerMile,
      pencePerLitre,
      fuelPctGain,
      rangeMilesGain,
      isEstimatedMpg,
    });
  }

  // Return newest -> oldest for UI display
  return [...entries]
    .sort((a, b) => new Date(b.dateTime).getTime() - new Date(a.dateTime).getTime())
    .map((e) => computedMap.get(e.id)!);
}

export function computeCarSummary(carId: string, computed: ComputedEntryMetrics[]): CarSummaryStats {
  const fillCount = computed.length;
  let totalSpentGbp = 0;
  let totalLitres = 0;
  let totalMilesExact = 0;
  let totalLitresExact = 0;
  let totalCostExactGbp = 0;

  // Fallback weighted sums if only estimated entries exist so far
  let totalMilesAny = 0;
  let totalLitresAny = 0;
  let totalCostAnyGbp = 0;

  let bestMpg: number | undefined;
  let lowestPencePerMile: number | undefined;

  for (const item of computed) {
    const litres = item.entry.litres ?? 0;
    const costGbp =
      item.entry.totalCostGbp ??
      (litres && item.pencePerLitre ? (litres * item.pencePerLitre) / 100 : 0);

    totalSpentGbp += costGbp;
    totalLitres += litres;

    if (item.milesDriven && item.litresUsedForMpg) {
      totalMilesAny += item.milesDriven;
      totalLitresAny += item.litresUsedForMpg;
      totalCostAnyGbp += costGbp;

      if (!item.isEstimatedMpg) {
        totalMilesExact += item.milesDriven;
        totalLitresExact += item.litresUsedForMpg;
        totalCostExactGbp += costGbp;
      }
    }

    if (item.mpg !== undefined) {
      bestMpg = bestMpg === undefined ? item.mpg : Math.max(bestMpg, item.mpg);
    }
    if (item.pencePerMile !== undefined) {
      lowestPencePerMile =
        lowestPencePerMile === undefined
          ? item.pencePerMile
          : Math.min(lowestPencePerMile, item.pencePerMile);
    }
  }

  const useExact = totalMilesExact > 0 && totalLitresExact > 0;
  const milesForAvg = useExact ? totalMilesExact : totalMilesAny;
  const litresForAvg = useExact ? totalLitresExact : totalLitresAny;
  const costForAvg = useExact ? totalCostExactGbp : totalCostAnyGbp;

  const avgMpg =
    milesForAvg > 0 && litresForAvg > 0
      ? milesForAvg / (litresForAvg / UK_GALLON_LITRES)
      : undefined;

  const avgPencePerMile =
    milesForAvg > 0 && costForAvg > 0 ? (costForAvg * 100) / milesForAvg : undefined;

  const avgPencePerLitre =
    totalLitres > 0 && totalSpentGbp > 0 ? (totalSpentGbp * 100) / totalLitres : undefined;

  const latest = computed[0];
  const latestWithMpg = computed.find((c) => c.mpg !== undefined);
  const latestWithPpm = computed.find((c) => c.pencePerMile !== undefined);

  return {
    carId,
    fillCount,
    totalSpentGbp,
    totalLitres,
    totalMilesTracked: milesForAvg,
    avgMpg,
    avgPencePerMile,
    avgPencePerLitre,
    latestPencePerLitre: latest?.pencePerLitre,
    latestMpg: latestWithMpg?.mpg,
    latestPencePerMile: latestWithPpm?.pencePerMile,
    bestMpg,
    lowestPencePerMile,
  };
}

/**
 * Live preview helper inside the refuel form before saving.
 */
export function previewLiveMetrics(params: {
  litres?: number;
  totalCostGbp?: number;
  pricePerLitrePence?: number;
  odometerMiles?: number;
  tripMiles?: number;
  previousFullOdometer?: number;
  previousAnyOdometer?: number;
  beforeRangeMiles?: number;
  afterRangeMiles?: number;
  isFullTank: boolean;
}) {
  const litres = params.litres && params.litres > 0 ? params.litres : undefined;
  const costGbp =
    params.totalCostGbp && params.totalCostGbp > 0
      ? params.totalCostGbp
      : litres && params.pricePerLitrePence
        ? (litres * params.pricePerLitrePence) / 100
        : undefined;

  const pencePerLitre =
    params.pricePerLitrePence && params.pricePerLitrePence > 0
      ? params.pricePerLitrePence
      : litres && costGbp
        ? (costGbp * 100) / litres
        : undefined;

  let miles: number | undefined;
  let isEstimated = false;

  if (
    params.isFullTank &&
    params.odometerMiles &&
    params.previousFullOdometer &&
    params.odometerMiles > params.previousFullOdometer
  ) {
    miles = params.odometerMiles - params.previousFullOdometer;
    isEstimated = false;
  } else if (params.tripMiles && params.tripMiles > 0) {
    miles = params.tripMiles;
    isEstimated = !params.isFullTank;
  } else if (
    params.odometerMiles &&
    params.previousAnyOdometer &&
    params.odometerMiles > params.previousAnyOdometer
  ) {
    miles = params.odometerMiles - params.previousAnyOdometer;
    isEstimated = true;
  } else if (
    params.afterRangeMiles !== undefined &&
    params.beforeRangeMiles !== undefined &&
    params.afterRangeMiles - params.beforeRangeMiles > 10
  ) {
    miles = params.afterRangeMiles - params.beforeRangeMiles;
    isEstimated = true;
  }

  const mpg =
    miles && litres ? miles / (litres / UK_GALLON_LITRES) : undefined;
  const pencePerMile =
    miles && costGbp ? (costGbp * 100) / miles : undefined;

  return {
    miles,
    mpg,
    pencePerMile,
    pencePerLitre,
    isEstimated,
  };
}
