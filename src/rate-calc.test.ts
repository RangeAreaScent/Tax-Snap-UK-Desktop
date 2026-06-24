import { describe, expect, it } from "vitest";
import {
  calculateCGT,
  calculateIncomeTax,
  calculateNIC,
  calculateSDLT,
  calculateVAT,
  parseMoney,
  parsePercent,
  parseRange,
  type CgtBands,
  type IncomeBands,
  type NicBands,
  type SdltBand,
} from "./rate-calc";

// ─── 2026-27 reference bands (rest of UK) ───
const BANDS_2026: IncomeBands = {
  pa: 12570,
  higherThreshold: 50270,
  additionalThreshold: 125140,
  basicRate: 0.20,
  higherRate: 0.40,
  additionalRate: 0.45,
};

const NIC_2026: NicBands = {
  pt: 12570,
  uel: 50270,
  primaryRate: 0.08,
  additionalRate: 0.02,
};

const SDLT_2026: SdltBand[] = [
  { from: 0,       to: 125000,    rate: 0.00 },
  { from: 125000,  to: 250000,    rate: 0.02 },
  { from: 250000,  to: 925000,    rate: 0.05 },
  { from: 925000,  to: 1500000,   rate: 0.10 },
  { from: 1500000, to: null,      rate: 0.12 },
];

const CGT_2026: CgtBands = {
  exemptIndividual: 3000,
  basicRateRes: 0.18,
  higherRateRes: 0.24,
  basicRateNonRes: 0.18,
  higherRateNonRes: 0.24,
};

// Round to nearest penny for comparisons
const r = (n: number) => Math.round(n * 100) / 100;

// ═══════════════════════════════════════════════════════════
//  Parsers
// ═══════════════════════════════════════════════════════════
describe("parseMoney", () => {
  it("parses '£12,570' → 12570", () => expect(parseMoney("£12,570")).toBe(12570));
  it("parses '£1,500,000' → 1500000", () => expect(parseMoney("£1,500,000")).toBe(1500000));
  it("parses '£3.65/week' → 3.65", () => expect(parseMoney("£3.65/week")).toBe(3.65));
  it("returns null on empty/null", () => {
    expect(parseMoney(null)).toBe(null);
    expect(parseMoney("")).toBe(null);
    expect(parseMoney(undefined)).toBe(null);
  });
});

describe("parsePercent", () => {
  it("parses '20%' → 0.20", () => expect(parsePercent("20%")).toBeCloseTo(0.20));
  it("parses '5%' → 0.05", () => expect(parsePercent("5%")).toBeCloseTo(0.05));
  it("parses '10.75%' → 0.1075", () => expect(parsePercent("10.75%")).toBeCloseTo(0.1075));
  it("parses '+5%' (with sign)", () => expect(parsePercent("+5%")).toBe(null)); // intentionally fails — '+' not allowed
  it("returns null on missing %", () => expect(parsePercent("20")).toBe(null));
});

describe("parseRange", () => {
  it("parses '£12,570 - £50,270'", () =>
    expect(parseRange("£12,570 - £50,270")).toEqual([12570, 50270]));
  it("parses '£125,001 - £250,000'", () =>
    expect(parseRange("£125,001 - £250,000")).toEqual([125001, 250000]));
  it("returns null on 'Above £50,270'", () =>
    expect(parseRange("Above £50,270")).toBe(null));
});

// ═══════════════════════════════════════════════════════════
//  Income Tax
// ═══════════════════════════════════════════════════════════
describe("calculateIncomeTax", () => {
  it("£0 income → no tax", () => {
    const res = calculateIncomeTax(0, BANDS_2026);
    expect(res.tax).toBe(0);
    expect(res.taxable).toBe(0);
    expect(res.effectivePA).toBe(12570);
    expect(res.bands).toEqual([]);
  });

  it("income = PA → no tax", () => {
    const res = calculateIncomeTax(12570, BANDS_2026);
    expect(res.tax).toBe(0);
    expect(res.taxable).toBe(0);
  });

  it("£20,000 → all basic rate", () => {
    const res = calculateIncomeTax(20000, BANDS_2026);
    // taxable = 7,430 × 20% = 1,486
    expect(r(res.tax)).toBe(1486);
    expect(res.bands).toHaveLength(1);
    expect(res.bands[0].label).toContain("Basic");
  });

  it("£50,270 (at higher threshold) → basic only", () => {
    const res = calculateIncomeTax(50270, BANDS_2026);
    // taxable = 37,700 × 20% = 7,540
    expect(r(res.tax)).toBe(7540);
    expect(res.bands).toHaveLength(1);
  });

  it("£60,000 → basic + higher", () => {
    const res = calculateIncomeTax(60000, BANDS_2026);
    // Basic: 37,700 × 20% = 7,540
    // Higher: 9,730 × 40% = 3,892
    // Total: 11,432
    expect(r(res.tax)).toBe(11432);
    expect(res.bands).toHaveLength(2);
  });

  it("£100,000 → no PA taper yet", () => {
    const res = calculateIncomeTax(100000, BANDS_2026);
    expect(res.effectivePA).toBe(12570);
    // Basic: 7,540, Higher: 49,730 × 40% = 19,892, Total: 27,432
    expect(r(res.tax)).toBe(27432);
  });

  it("£110,000 → PA tapered by £5,000", () => {
    const res = calculateIncomeTax(110000, BANDS_2026);
    // PA reduced by (110k-100k)/2 = 5k → effectivePA = 7,570
    expect(res.effectivePA).toBe(7570);
  });

  it("£125,140 → PA fully tapered to 0", () => {
    const res = calculateIncomeTax(125140, BANDS_2026);
    expect(res.effectivePA).toBe(0);
  });

  it("£150,000 → includes additional rate", () => {
    const res = calculateIncomeTax(150000, BANDS_2026);
    // PA fully tapered (income ≥ 125,140)
    // Effective PA = max(0, 12570 - (150000-100000)/2) = 0
    // Taxable = 150,000
    // Basic: 37,700 × 20% = 7,540
    // Higher band: 50,270-12,570 → 125,140-0 → 125,140
    //   Actually higherBandEnd = max(basicBandWidth, additionalThreshold - 0) = max(37700, 125140) = 125,140
    //   Higher band width: 125,140 - 37,700 = 87,440 × 40% = 34,976
    // Additional: 150,000 - 125,140 = 24,860 × 45% = 11,187
    // Total: 7,540 + 34,976 + 11,187 = 53,703
    expect(r(res.tax)).toBe(53703);
    expect(res.bands).toHaveLength(3);
  });

  it("£500,000 → high earner sanity check", () => {
    const res = calculateIncomeTax(500000, BANDS_2026);
    // PA = 0
    // Basic: 7,540
    // Higher band: 87,440 × 40% = 34,976
    // Additional: 500,000 - 125,140 = 374,860 × 45% = 168,687
    // Total: 211,203
    expect(r(res.tax)).toBe(211203);
  });

  it("monotonic — higher income always pays more tax", () => {
    const incomes = [10000, 20000, 30000, 50000, 75000, 100000, 130000, 200000, 500000];
    let prev = -1;
    for (const inc of incomes) {
      const tax = calculateIncomeTax(inc, BANDS_2026).tax;
      expect(tax).toBeGreaterThanOrEqual(prev);
      prev = tax;
    }
  });
});

// ═══════════════════════════════════════════════════════════
//  NIC (Class 1 employee)
// ═══════════════════════════════════════════════════════════
describe("calculateNIC", () => {
  it("£0 → no NIC", () => {
    expect(calculateNIC(0, NIC_2026).total).toBe(0);
  });

  it("at PT (£12,570) → no NIC", () => {
    expect(calculateNIC(12570, NIC_2026).total).toBe(0);
  });

  it("£20,000 → primary only", () => {
    const res = calculateNIC(20000, NIC_2026);
    // (20,000 - 12,570) × 8% = 594.40
    expect(r(res.total)).toBe(594.40);
  });

  it("£50,270 (at UEL) → primary maxed", () => {
    const res = calculateNIC(50270, NIC_2026);
    // (50,270 - 12,570) × 8% = 3,016
    expect(r(res.total)).toBe(3016);
    expect(res.bands).toHaveLength(1);
  });

  it("£60,000 → primary + additional", () => {
    const res = calculateNIC(60000, NIC_2026);
    // Primary: 37,700 × 8% = 3,016
    // Additional: 9,730 × 2% = 194.60
    // Total: 3,210.60
    expect(r(res.total)).toBe(3210.60);
    expect(res.bands).toHaveLength(2);
  });

  it("£100,000 → high earner NIC", () => {
    const res = calculateNIC(100000, NIC_2026);
    // Primary: 3,016
    // Additional: 49,730 × 2% = 994.60
    // Total: 4,010.60
    expect(r(res.total)).toBe(4010.60);
  });
});

// ═══════════════════════════════════════════════════════════
//  Combined Take-home (Income Tax + NIC)
// ═══════════════════════════════════════════════════════════
describe("Take-home pay (combined)", () => {
  it("£60,000 → £45,357 take-home", () => {
    const tax = calculateIncomeTax(60000, BANDS_2026).tax;
    const nic = calculateNIC(60000, NIC_2026).total;
    const takeHome = 60000 - tax - nic;
    expect(r(takeHome)).toBe(45357.40);
  });

  it("£30,000 → realistic mid-income take-home", () => {
    const tax = calculateIncomeTax(30000, BANDS_2026).tax;
    const nic = calculateNIC(30000, NIC_2026).total;
    // Tax: (30000-12570)*0.20 = 3,486
    // NIC: (30000-12570)*0.08 = 1,394.40
    // Take-home: 25,119.60
    expect(r(tax)).toBe(3486);
    expect(r(nic)).toBe(1394.40);
    expect(r(30000 - tax - nic)).toBe(25119.60);
  });
});

// ═══════════════════════════════════════════════════════════
//  SDLT
// ═══════════════════════════════════════════════════════════
const OPTS_NONE = { firstTimeBuyer: false, additionalDwelling: false, nonResident: false };

describe("calculateSDLT", () => {
  it("£100,000 → £0 (below band 1)", () => {
    expect(calculateSDLT(100000, SDLT_2026, OPTS_NONE).total).toBe(0);
  });

  it("£250,000 → £2,500", () => {
    const res = calculateSDLT(250000, SDLT_2026, OPTS_NONE);
    // Band 1: 0, Band 2: 125,000 × 2% = 2,500
    expect(r(res.total)).toBe(2500);
  });

  it("£450,000 (HMRC reference) → £12,500", () => {
    const res = calculateSDLT(450000, SDLT_2026, OPTS_NONE);
    // 0 + 2,500 + 10,000 = 12,500
    expect(r(res.total)).toBe(12500);
  });

  it("£925,000 → £31,250", () => {
    const res = calculateSDLT(925000, SDLT_2026, OPTS_NONE);
    // 0 + 2,500 + 33,750 = 36,250... wait
    // Band 1: £125k × 0% = 0
    // Band 2: £125k × 2% = 2,500
    // Band 3: £675k × 5% = 33,750
    // Total: 36,250
    expect(r(res.total)).toBe(36250);
  });

  it("£1,500,000 → top of band 4", () => {
    const res = calculateSDLT(1500000, SDLT_2026, OPTS_NONE);
    // 0 + 2,500 + 33,750 + 57,500 (575k × 10%) = 93,750
    expect(r(res.total)).toBe(93750);
  });

  it("£2,000,000 → into band 5", () => {
    const res = calculateSDLT(2000000, SDLT_2026, OPTS_NONE);
    // 93,750 + 500k × 12% = 93,750 + 60,000 = 153,750
    expect(r(res.total)).toBe(153750);
  });

  it("FTB £300,000 → £0", () => {
    const res = calculateSDLT(300000, SDLT_2026, { ...OPTS_NONE, firstTimeBuyer: true });
    expect(r(res.total)).toBe(0);
  });

  it("FTB £400,000 → £5,000", () => {
    const res = calculateSDLT(400000, SDLT_2026, { ...OPTS_NONE, firstTimeBuyer: true });
    // 0 to 300k: 0, 300k-400k: 100k × 5% = 5,000
    expect(r(res.total)).toBe(5000);
  });

  it("FTB £500,000 → £10,000", () => {
    const res = calculateSDLT(500000, SDLT_2026, { ...OPTS_NONE, firstTimeBuyer: true });
    // 200k × 5% = 10,000
    expect(r(res.total)).toBe(10000);
  });

  it("FTB £600,000 (above relief) → standard rates", () => {
    const res = calculateSDLT(600000, SDLT_2026, { ...OPTS_NONE, firstTimeBuyer: true });
    const standard = calculateSDLT(600000, SDLT_2026, OPTS_NONE);
    expect(r(res.total)).toBe(r(standard.total));
  });

  it("£450,000 + additional dwelling → +5% on each band", () => {
    const res = calculateSDLT(450000, SDLT_2026, { ...OPTS_NONE, additionalDwelling: true });
    // Band 1: 125k × 5% = 6,250
    // Band 2: 125k × 7% = 8,750
    // Band 3: 200k × 10% = 20,000
    // Total: 35,000
    expect(r(res.total)).toBe(35000);
  });

  it("£450,000 + non-resident → +2% on each band", () => {
    const res = calculateSDLT(450000, SDLT_2026, { ...OPTS_NONE, nonResident: true });
    // 125k × 2% + 125k × 4% + 200k × 7% = 2,500 + 5,000 + 14,000 = 21,500
    expect(r(res.total)).toBe(21500);
  });

  it("£450,000 + both surcharges → +7% on each band", () => {
    const res = calculateSDLT(450000, SDLT_2026, {
      firstTimeBuyer: false,
      additionalDwelling: true,
      nonResident: true,
    });
    // 125k × 7% + 125k × 9% + 200k × 12% = 8,750 + 11,250 + 24,000 = 44,000
    expect(r(res.total)).toBe(44000);
  });

  it("effective rate is reasonable", () => {
    const res = calculateSDLT(500000, SDLT_2026, OPTS_NONE);
    expect(res.effectiveRate).toBeGreaterThan(0);
    expect(res.effectiveRate).toBeLessThan(0.05);
  });
});

// ═══════════════════════════════════════════════════════════
//  VAT
// ═══════════════════════════════════════════════════════════
describe("calculateVAT", () => {
  it("net £1,000 + 20% → gross £1,200", () => {
    const res = calculateVAT(1000, 0.20, "net-to-gross");
    expect(r(res.net)).toBe(1000);
    expect(r(res.vat)).toBe(200);
    expect(r(res.gross)).toBe(1200);
  });

  it("gross £1,200 ÷ 20% → net £1,000", () => {
    const res = calculateVAT(1200, 0.20, "gross-to-net");
    expect(r(res.net)).toBe(1000);
    expect(r(res.vat)).toBe(200);
    expect(r(res.gross)).toBe(1200);
  });

  it("round-trip net→gross→net", () => {
    const step1 = calculateVAT(537.42, 0.20, "net-to-gross");
    const step2 = calculateVAT(step1.gross, 0.20, "gross-to-net");
    expect(r(step2.net)).toBe(537.42);
  });

  it("reduced rate 5% on £100", () => {
    const res = calculateVAT(100, 0.05, "net-to-gross");
    expect(r(res.vat)).toBe(5);
    expect(r(res.gross)).toBe(105);
  });

  it("zero rate", () => {
    const res = calculateVAT(500, 0, "net-to-gross");
    expect(res.vat).toBe(0);
    expect(res.gross).toBe(500);
  });

  it("VAT-inclusive £120 extract — VAT = £20", () => {
    const res = calculateVAT(120, 0.20, "gross-to-net");
    expect(r(res.net)).toBe(100);
    expect(r(res.vat)).toBe(20);
  });
});

// ═══════════════════════════════════════════════════════════
//  CGT
// ═══════════════════════════════════════════════════════════
describe("calculateCGT", () => {
  it("gain ≤ exemption → no CGT", () => {
    const res = calculateCGT(2500, 40000, false, CGT_2026, BANDS_2026);
    expect(res.total).toBe(0);
    expect(res.taxable).toBe(0);
  });

  it("gain = exemption → no CGT", () => {
    const res = calculateCGT(3000, 40000, false, CGT_2026, BANDS_2026);
    expect(res.total).toBe(0);
  });

  it("£50k gain, £40k income, non-res → £10,664", () => {
    const res = calculateCGT(50000, 40000, false, CGT_2026, BANDS_2026);
    // Exempt: 3k, taxable: 47k
    // taxableOther: 40k - 12,570 = 27,430
    // remainingBasic: 37,700 - 27,430 = 10,270
    // inBasic: 10,270 × 18% = 1,848.60
    // inHigher: 36,730 × 24% = 8,815.20
    // Total: 10,663.80
    expect(r(res.total)).toBe(10663.80);
    expect(r(res.netGain)).toBe(39336.20);
  });

  it("high earner — all gain at higher rate", () => {
    const res = calculateCGT(50000, 200000, false, CGT_2026, BANDS_2026);
    // PA fully tapered (income > 125,140)
    // remainingBasic = 0
    // All 47k at 24% = 11,280
    expect(r(res.total)).toBe(11280);
  });

  it("low earner — all gain at basic rate", () => {
    const res = calculateCGT(20000, 15000, false, CGT_2026, BANDS_2026);
    // Exempt: 3k, taxable: 17k
    // taxableOther: 15k - 12,570 = 2,430
    // remainingBasic: 37,700 - 2,430 = 35,270 (plenty)
    // 17k × 18% = 3,060
    expect(r(res.total)).toBe(3060);
  });

  it("residential vs non-residential — same in 2026-27", () => {
    const a = calculateCGT(50000, 40000, true, CGT_2026, BANDS_2026);
    const b = calculateCGT(50000, 40000, false, CGT_2026, BANDS_2026);
    expect(r(a.total)).toBe(r(b.total));
  });

  it("split exactly at basic/higher boundary", () => {
    // Other income = PA → all basic band available (37,700)
    // Gain after exempt: 50k - 3k = 47k → 37,700 basic + 9,300 higher
    const res = calculateCGT(50000, 12570, false, CGT_2026, BANDS_2026);
    expect(r(res.inBasic)).toBe(37700);
    expect(r(res.inHigher)).toBe(9300);
    // 37,700 × 18% + 9,300 × 24% = 6,786 + 2,232 = 9,018
    expect(r(res.total)).toBe(9018);
  });

  it("effective rate between basic and higher", () => {
    const res = calculateCGT(50000, 40000, false, CGT_2026, BANDS_2026);
    expect(res.effectiveRate).toBeGreaterThan(0.18);
    expect(res.effectiveRate).toBeLessThan(0.24);
  });
});
