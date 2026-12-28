import { createWorker } from 'tesseract.js';
import type { FuelType } from '../types/fuel';
import { preprocessImageForOcr } from './imageCompress';

export interface ReceiptOcrResult {
  rawText: string;
  station?: string;
  fuelType?: FuelType;
  pricePerLitrePence?: number;
  litres?: number;
  totalCostGbp?: number;
  confidenceNote?: string;
}

export interface DashboardOcrResult {
  rawText: string;
  odometerMiles?: number;
  rangeMiles?: number;
}

const STATION_PATTERNS: Array<{ name: string; regex: RegExp }> = [
  { name: 'Tesco', regex: /\bTESCO\b/i },
  { name: "Sainsbury's", regex: /SAINSBURY/i },
  { name: 'Asda', regex: /\bASDA\b/i },
  { name: 'Morrisons', regex: /MORRISON/i },
  { name: 'Costco', regex: /COSTCO/i },
  { name: 'Shell', regex: /\bSHELL\b/i },
  { name: 'BP', regex: /\bBP\b|BRITISH PETROLEUM/i },
  { name: 'Esso', regex: /\bESSO\b/i },
  { name: 'Texaco', regex: /TEXACO/i },
  { name: 'Jet', regex: /\bJET\b/i },
  { name: 'Applegreen', regex: /APPLEGREEN/i },
  { name: 'MFG', regex: /\bMFG\b|MOTOR FUEL GROUP/i },
  { name: 'Waitrose / Shell', regex: /WAITROSE/i },
];

/**
 * Pure parser for UK petrol receipt text — exported separately so it can be unit-tested too.
 */
export function parseUkReceiptText(rawText: string): ReceiptOcrResult {
  // Normalize common OCR quirks (e.g. O->0 inside numbers, comma decimals)
  const normalized = rawText
    .replace(/\r/g, '\n')
    .replace(/[£₤]/g, '£')
    .replace(/(\d),(\d{2,3})\b/g, '$1.$2');

  let station: string | undefined;
  for (const s of STATION_PATTERNS) {
    if (s.regex.test(normalized)) {
      station = s.name;
      break;
    }
  }

  let fuelType: FuelType | undefined;
  if (/\bV-?POWER\b|\bSUPER\b|\bMOMENTUM\b|\bSYNERGY\s*SUPREME\b|\bULTIMATE\b|\bE5\b/i.test(normalized)) {
    fuelType = /DIESEL|B7/i.test(normalized) ? 'PremiumDiesel' : 'E5';
  } else if (/\bDIESEL\b|\bB7\b|\bDERV\b/i.test(normalized)) {
    fuelType = 'B7';
  } else if (/\bUNLEADED\b|\bE10\b|\bPETROL\b|\bULG\b/i.test(normalized)) {
    fuelType = 'E10';
  }

  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Collect candidate values for Litres, Price (p/L), and Total (£)
  const litreCandidates: number[] = [];
  const pplCandidates: number[] = [];
  const totalCandidates: number[] = [];

  for (const line of lines) {
    // 1. Price per litre in pence: e.g. "139.9 p/L", "139.9p", "@ 141.9", "PRICE 136.9"
    const pplMatchPence = line.match(
      /(?:PRICE|P\/L|PPL|@|UNIT)?\s*\b(1[0-9]{2}\.\d|2[0-4]\d\.\d|9\d\.\d)\s*(?:p(?:\/l|pl|\b)|pence)?/i
    );
    if (pplMatchPence) {
      const val = parseFloat(pplMatchPence[1]);
      if (val >= 90 && val <= 260) pplCandidates.push(val);
    }

    // Price per litre in pounds: e.g. "£1.399", "1.399 /L", "1.399 L"
    const pplMatchPounds = line.match(/(?:£|\b)(1\.\d{3}|2\.[0-4]\d{2})(?:\s*(?:\/L|PER|P\/L|\b))/i);
    if (pplMatchPounds) {
      const val = Math.round(parseFloat(pplMatchPounds[1]) * 1000) / 10;
      if (val >= 90 && val <= 260) pplCandidates.push(val);
    }

    // 2. Litres: e.g. "38.42 L", "38.42 LTR", "VOLUME 38.42", "QTY 38.42"
    const litreExplicit = line.match(
      /(?:VOL(?:UME)?|QTY|LITRES?|LTRS?)[:\s]*(\d{1,3}\.\d{1,3})\b|\b(\d{1,3}\.\d{1,3})\s*(?:L\b|LTR|LITRE)/i
    );
    if (litreExplicit) {
      const val = parseFloat(litreExplicit[1] ?? litreExplicit[2]);
      if (val >= 1 && val <= 150) litreCandidates.push(val);
    }

    // 3. Total £: e.g. "TOTAL £53.75", "SALE £53.75", "FUEL £53.75", "£53.75"
    // Avoid VAT line unless nothing else matches
    const isVatLine = /\bVAT\b|\bNET\b|\bTAX\b/i.test(line) && !/\bTOTAL\b/i.test(line);
    if (!isVatLine) {
      const totalExplicit = line.match(
        /(?:TOTAL|SALE|AMOUNT|DUE|CARD|GBP|PAID|FUEL)[^\d£]{0,12}£?\s*(\d{1,3}\.\d{2})\b|£\s*(\d{1,3}\.\d{2})\b/i
      );
      if (totalExplicit) {
        const val = parseFloat(totalExplicit[1] ?? totalExplicit[2]);
        if (val >= 2 && val <= 350) totalCandidates.push(val);
      }
    }
  }

  // Fallback sweep across all decimals in receipt if explicit keywords were blurry
  const allDecimals = [...normalized.matchAll(/\b(\d{1,3}\.\d{1,3})\b/g)].map((m) => parseFloat(m[1]));
  if (pplCandidates.length === 0) {
    for (const v of allDecimals) {
      if (v >= 105 && v <= 230 && Number.isInteger(Math.round(v * 10))) {
        pplCandidates.push(v);
      }
    }
  }
  if (litreCandidates.length === 0) {
    for (const v of allDecimals) {
      if (v >= 3 && v <= 110 && !pplCandidates.includes(v)) {
        litreCandidates.push(v);
      }
    }
  }
  if (totalCandidates.length === 0) {
    for (const v of allDecimals) {
      if (v >= 5 && v <= 220 && !pplCandidates.includes(v)) {
        totalCandidates.push(v);
      }
    }
  }

  // Cross-validate triplet: total ≈ litres * (ppl / 100)
  let bestLitres: number | undefined;
  let bestPpl: number | undefined;
  let bestTotal: number | undefined;
  let bestError = Number.POSITIVE_INFINITY;

  for (const l of litreCandidates) {
    for (const p of pplCandidates) {
      const expectedTotal = (l * p) / 100;
      for (const tot of totalCandidates) {
        const diff = Math.abs(expectedTotal - tot);
        if (diff <= 0.12 && diff < bestError) {
          bestError = diff;
          bestLitres = l;
          bestPpl = p;
          bestTotal = tot;
        }
      }
    }
  }

  // If no full triplet matched, pick strongest individual values and derive the missing third
  if (bestLitres === undefined && bestPpl === undefined && bestTotal === undefined) {
    bestPpl = pplCandidates[0];
    bestLitres = litreCandidates[0];
    bestTotal = totalCandidates[totalCandidates.length - 1]; // TOTAL is usually near bottom

    if (bestLitres && bestPpl && !bestTotal) {
      bestTotal = Math.round(((bestLitres * bestPpl) / 100) * 100) / 100;
    } else if (bestTotal && bestPpl && !bestLitres) {
      bestLitres = Math.round(((bestTotal * 100) / bestPpl) * 100) / 100;
    } else if (bestTotal && bestLitres && !bestPpl) {
      const derived = Math.round(((bestTotal * 100) / bestLitres) * 10) / 10;
      if (derived >= 80 && derived <= 260) bestPpl = derived;
    }
  }

  return {
    rawText,
    station,
    fuelType,
    pricePerLitrePence: bestPpl !== undefined ? Math.round(bestPpl * 10) / 10 : undefined,
    litres: bestLitres !== undefined ? Math.round(bestLitres * 100) / 100 : undefined,
    totalCostGbp: bestTotal !== undefined ? Math.round(bestTotal * 100) / 100 : undefined,
    confidenceNote: bestError <= 0.12 ? 'verified_math' : undefined,
  };
}

export async function runReceiptOcr(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<ReceiptOcrResult> {
  const preprocessed = await preprocessImageForOcr(imageDataUrl);
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(preprocessed);
    return parseUkReceiptText(data.text || '');
  } finally {
    await worker.terminate();
  }
}

export async function runDashboardOcr(
  imageDataUrl: string,
  onProgress?: (pct: number) => void
): Promise<DashboardOcrResult> {
  const preprocessed = await preprocessImageForOcr(imageDataUrl);
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const { data } = await worker.recognize(preprocessed);
    const rawText = data.text || '';

    let odometerMiles: number | undefined;
    let rangeMiles: number | undefined;

    // Look for "ODO 24512" or 5-6 digit number
    const odoMatch = rawText.match(/(?:ODO|TOTAL)\s*[:.]?\s*(\d{1,3}[,\s]?\d{3})\b/i);
    if (odoMatch) {
      odometerMiles = parseInt(odoMatch[1].replace(/[,\s]/g, ''), 10);
    }

    // Look for range e.g. "62 mi", "468 miles", "RANGE 340"
    const rangeMatch = rawText.match(
      /(?:RANGE|DIST)\s*[:.]?\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:mi|miles)\b/i
    );
    if (rangeMatch) {
      const val = parseInt(rangeMatch[1] ?? rangeMatch[2], 10);
      if (val >= 0 && val <= 900) rangeMiles = val;
    }

    // Fallback: largest plausible odometer integer between 1,000 and 300,000
    if (odometerMiles === undefined) {
      const bigNums = [...rawText.matchAll(/\b(\d{4,6})\b/g)]
        .map((m) => parseInt(m[1], 10))
        .filter((n) => n >= 1000 && n <= 300000);
      if (bigNums.length > 0) {
        odometerMiles = Math.max(...bigNums);
      }
    }

    return { rawText, odometerMiles, rangeMiles };
  } finally {
    await worker.terminate();
  }
}
