// Pure tax-calculation functions — no React, no DOM.
// Extracted so they can be unit-tested in isolation.

// ─── Parsing helpers (exported for tests) ───
export function parseMoney(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.replace(/[£,\s]/g, "").match(/^(\d+(?:\.\d+)?)/);
  return m ? parseFloat(m[1]) : null;
}

export function parsePercent(s: string | null | undefined): number | null {
  if (!s) return null;
  const m = s.replace(/\s/g, "").match(/^(\d+(?:\.\d+)?)\s*%/);
  return m ? parseFloat(m[1]) / 100 : null;
}

export function parseRange(s: string | null | undefined): [number, number] | null {
  if (!s) return null;
  const m = s.match(/£([\d,]+)\s*-\s*£([\d,]+)/);
  if (!m) return null;
  return [
    parseInt(m[1].replace(/,/g, ""), 10),
    parseInt(m[2].replace(/,/g, ""), 10),
  ];
}

// ─── Income Tax ───
export interface IncomeBands {
  pa: number;
  higherThreshold: number;
  additionalThreshold: number;
  basicRate: number;
  higherRate: number;
  additionalRate: number;
}

export interface IncomeTaxResult {
  effectivePA: number;
  taxable: number;
  tax: number;
  bands: Array<{ label: string; amount: number; tax: number }>;
}

export function calculateIncomeTax(income: number, b: IncomeBands): IncomeTaxResult {
  const PA_TAPER_START = 100000;
  const effectivePA = income > PA_TAPER_START
    ? Math.max(0, b.pa - (income - PA_TAPER_START) / 2)
    : b.pa;
  const taxable = Math.max(0, income - effectivePA);

  const basicBandWidth = b.higherThreshold - b.pa;
  const higherBandEnd = Math.max(basicBandWidth, b.additionalThreshold - effectivePA);

  const bands: IncomeTaxResult["bands"] = [];
  let tax = 0;

  if (taxable > 0) {
    const inBasic = Math.min(taxable, basicBandWidth);
    const t = inBasic * b.basicRate;
    tax += t;
    bands.push({ label: `Basic rate (${(b.basicRate * 100).toFixed(0)}%)`, amount: inBasic, tax: t });
  }
  if (taxable > basicBandWidth) {
    const inHigher = Math.min(taxable - basicBandWidth, higherBandEnd - basicBandWidth);
    const t = inHigher * b.higherRate;
    tax += t;
    bands.push({ label: `Higher rate (${(b.higherRate * 100).toFixed(0)}%)`, amount: inHigher, tax: t });
  }
  if (taxable > higherBandEnd) {
    const inAdd = taxable - higherBandEnd;
    const t = inAdd * b.additionalRate;
    tax += t;
    bands.push({ label: `Additional rate (${(b.additionalRate * 100).toFixed(0)}%)`, amount: inAdd, tax: t });
  }

  return { effectivePA, taxable, tax, bands };
}

// ─── NIC (Class 1 employee) ───
export interface NicBands {
  pt: number;
  uel: number;
  primaryRate: number;
  additionalRate: number;
}

export interface NicResult {
  total: number;
  bands: Array<{ label: string; amount: number; tax: number }>;
}

export function calculateNIC(income: number, n: NicBands): NicResult {
  const bands: NicResult["bands"] = [];
  let total = 0;
  if (income > n.pt) {
    const inPrimary = Math.min(income, n.uel) - n.pt;
    const t = inPrimary * n.primaryRate;
    total += t;
    bands.push({ label: `NIC primary (${(n.primaryRate * 100).toFixed(0)}%)`, amount: inPrimary, tax: t });
  }
  if (income > n.uel) {
    const inAdd = income - n.uel;
    const t = inAdd * n.additionalRate;
    total += t;
    bands.push({ label: `NIC additional (${(n.additionalRate * 100).toFixed(0)}%)`, amount: inAdd, tax: t });
  }
  return { total, bands };
}

// ─── SDLT ───
export interface SdltBand {
  from: number;
  to: number | null;
  rate: number;
}

export interface SdltOpts {
  firstTimeBuyer: boolean;
  additionalDwelling: boolean;
  nonResident: boolean;
}

export interface SdltResult {
  total: number;
  effectiveRate: number;
  bands: Array<{ from: number; to: number; rate: number; tax: number }>;
}

export function calculateSDLT(price: number, bands: SdltBand[], opts: SdltOpts): SdltResult {
  const surcharge = (opts.additionalDwelling ? 0.05 : 0) + (opts.nonResident ? 0.02 : 0);

  let activeBands = bands;
  if (opts.firstTimeBuyer && price <= 500000) {
    activeBands = [
      { from: 0, to: 300000, rate: 0 },
      { from: 300000, to: 500000, rate: 0.05 },
    ];
  }

  const out: SdltResult["bands"] = [];
  let total = 0;
  for (const b of activeBands) {
    if (price <= b.from) break;
    const bandTop = b.to ?? price;
    const inBand = Math.min(price, bandTop) - b.from;
    if (inBand <= 0) continue;
    const effRate = b.rate + surcharge;
    const tax = inBand * effRate;
    total += tax;
    out.push({ from: b.from, to: Math.min(price, bandTop), rate: effRate, tax });
  }
  return { total, effectiveRate: price > 0 ? total / price : 0, bands: out };
}

// ─── VAT ───
export type VatDirection = "net-to-gross" | "gross-to-net";

export interface VatResult {
  net: number;
  vat: number;
  gross: number;
}

export function calculateVAT(amount: number, rate: number, direction: VatDirection): VatResult {
  if (direction === "net-to-gross") {
    return { net: amount, vat: amount * rate, gross: amount * (1 + rate) };
  }
  const net = amount / (1 + rate);
  return { net, vat: amount - net, gross: amount };
}

// ─── CGT ───
export interface CgtBands {
  exemptIndividual: number;
  basicRateRes: number;
  higherRateRes: number;
  basicRateNonRes: number;
  higherRateNonRes: number;
}

export interface CgtResult {
  exempted: number;
  taxable: number;
  remainingBasic: number;
  inBasic: number;
  inHigher: number;
  taxBasic: number;
  taxHigher: number;
  total: number;
  netGain: number;
  effectiveRate: number;
}

export function calculateCGT(
  gain: number,
  otherIncome: number,
  isResidential: boolean,
  cgt: CgtBands,
  income: IncomeBands,
): CgtResult {
  const effectivePA = otherIncome > 100000
    ? Math.max(0, income.pa - (otherIncome - 100000) / 2)
    : income.pa;
  const taxableOther = Math.max(0, otherIncome - effectivePA);
  const basicBandWidth = income.higherThreshold - income.pa;
  const remainingBasic = Math.max(0, basicBandWidth - taxableOther);

  const exempted = Math.min(gain, cgt.exemptIndividual);
  const taxable = Math.max(0, gain - cgt.exemptIndividual);

  const basicRate = isResidential ? cgt.basicRateRes : cgt.basicRateNonRes;
  const higherRate = isResidential ? cgt.higherRateRes : cgt.higherRateNonRes;

  const inBasic = Math.min(taxable, remainingBasic);
  const inHigher = taxable - inBasic;
  const taxBasic = inBasic * basicRate;
  const taxHigher = inHigher * higherRate;
  const total = taxBasic + taxHigher;

  return {
    exempted,
    taxable,
    remainingBasic,
    inBasic,
    inHigher,
    taxBasic,
    taxHigher,
    total,
    netGain: gain - total,
    effectiveRate: gain > 0 ? total / gain : 0,
  };
}
