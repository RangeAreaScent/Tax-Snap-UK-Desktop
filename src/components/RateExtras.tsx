import { useEffect, useMemo, useState } from "react";
import { availableTaxYears, fetchRatesForYear } from "../api";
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
  type VatDirection,
} from "../rate-calc";
import type { RateRow } from "../types";

// ─── Module-level cache: tax_year → RateRow[] ───
const ratesCache: Map<string, Promise<RateRow[]>> = new Map();
function getYearRates(year: string): Promise<RateRow[]> {
  let p = ratesCache.get(year);
  if (!p) {
    p = fetchRatesForYear(year).catch((e) => {
      ratesCache.delete(year);
      throw e;
    });
    ratesCache.set(year, p);
  }
  return p;
}

let yearsCache: Promise<string[]> | null = null;
function getYears(): Promise<string[]> {
  if (!yearsCache) {
    yearsCache = availableTaxYears().catch((e) => {
      yearsCache = null;
      throw e;
    });
  }
  return yearsCache;
}

function fmtGBP(n: number): string {
  return "£" + Math.round(n).toLocaleString("en-GB");
}

// ───────────────────────────────────────────────────────────
//  RateHistoryStrip — shows this rate type across all years
// ───────────────────────────────────────────────────────────
interface HistoryProps {
  rateType: string;
  taxArea: string;
  currentYear: string;
}

export function RateHistoryStrip({ rateType, taxArea, currentYear }: HistoryProps) {
  const [years, setYears] = useState<string[]>([]);
  const [rows, setRows] = useState<Array<{ year: string; value: string | null }>>([]);

  useEffect(() => {
    let alive = true;
    getYears().then(async (ys) => {
      if (!alive) return;
      setYears(ys);
      const all = await Promise.all(ys.map((y) => getYearRates(y).catch(() => [] as RateRow[])));
      if (!alive) return;
      const out = ys.map((y, i) => {
        const match = all[i].find(
          (r) => r.rateType === rateType && r.taxArea === taxArea,
        );
        return { year: y, value: match ? match.rateValue : null };
      });
      setRows(out);
    });
    return () => { alive = false; };
  }, [rateType, taxArea]);

  if (years.length === 0 || rows.length === 0) return null;

  // Count distinct values to decide whether to highlight changes
  const distinctVals = new Set(rows.map((r) => r.value).filter(Boolean));
  if (distinctVals.size <= 1) {
    // Frozen rate — show a compact note instead of a table
    return (
      <div className="detail-section">
        <div className="detail-section__label">Year history</div>
        <div className="rate-history__frozen">
          Unchanged across {rows.filter((r) => r.value).length} years
          ({rows.find((r) => r.value)?.year} → {[...rows].reverse().find((r) => r.value)?.year}).
        </div>
      </div>
    );
  }

  return (
    <div className="detail-section">
      <div className="detail-section__label">Year history</div>
      <div className="rate-history">
        {rows.map((r) => (
          <div
            key={r.year}
            className={`rate-history__row${r.year === currentYear ? " rate-history__row--current" : ""}`}
          >
            <span className="rate-history__year">{r.year}</span>
            <span className="rate-history__value">{r.value ?? "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
//  TakeHomePayCalculator — for taxArea === "Income Tax" or "NIC"
// ───────────────────────────────────────────────────────────
interface CalcProps {
  taxYear: string;
}

function findBands(rates: RateRow[]): IncomeBands | null {
  const pa = parseMoney(rates.find((r) => r.rateType === "Personal Allowance")?.rateValue);
  const higher = parseMoney(rates.find((r) => r.rateType.startsWith("Higher rate threshold"))?.rateValue);
  const additional = parseMoney(rates.find((r) => r.rateType === "Additional rate threshold")?.rateValue);
  const basicPct = parsePercent(rates.find((r) => r.rateType === "Basic rate")?.rateValue);
  if (pa == null || higher == null || additional == null || basicPct == null) return null;
  return {
    pa,
    higherThreshold: higher,
    additionalThreshold: additional,
    basicRate: basicPct,
    higherRate: 0.40,
    additionalRate: 0.45,
  };
}

function findNicBands(rates: RateRow[]): NicBands | null {
  const primary = rates.find((r) => r.rateType === "Class 1 employee primary rate (PT → UEL)");
  const additional = rates.find((r) => r.rateType === "Class 1 employee additional rate (above UEL)");
  if (!primary || !additional) return null;
  const primaryRate = parsePercent(primary.rateValue);
  const additionalRate = parsePercent(additional.rateValue);
  const range = parseRange(primary.threshold);
  if (primaryRate == null || additionalRate == null || !range) return null;
  return { pt: range[0], uel: range[1], primaryRate, additionalRate };
}

export function TakeHomePayCalculator({ taxYear }: CalcProps) {
  const [bands, setBands] = useState<IncomeBands | null>(null);
  const [nicBands, setNicBands] = useState<NicBands | null>(null);
  const [incomeStr, setIncomeStr] = useState("60000");

  useEffect(() => {
    let alive = true;
    getYearRates(taxYear)
      .then((rates) => {
        if (!alive) return;
        setBands(findBands(rates));
        setNicBands(findNicBands(rates));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [taxYear]);

  const income = useMemo(() => {
    const n = parseFloat(incomeStr.replace(/[£,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [incomeStr]);

  if (!bands && !nicBands) return null;

  const taxResult = bands ? calculateIncomeTax(income, bands) : null;
  const nicResult = nicBands ? calculateNIC(income, nicBands) : null;
  const tapered = taxResult && bands && taxResult.effectivePA < bands.pa;

  const totalTax = taxResult?.tax ?? 0;
  const totalNic = nicResult?.total ?? 0;
  const totalDeductions = totalTax + totalNic;
  const takeHome = income - totalDeductions;
  const effectiveRate = income > 0 ? totalDeductions / income : 0;

  return (
    <div className="detail-section">
      <div className="detail-section__label">Take-home pay calculator — {taxYear}</div>
      <div className="calc">
        <label className="calc__input-row">
          <span className="calc__input-label">Annual gross salary</span>
          <div className="calc__input-wrap">
            <span className="calc__input-prefix">£</span>
            <input
              className="calc__input"
              type="text"
              inputMode="decimal"
              value={incomeStr}
              onChange={(e) => setIncomeStr(e.target.value)}
              placeholder="60000"
            />
          </div>
        </label>

        {taxResult && bands && (
          <div className="calc__summary">
            <div className="calc__summary-row">
              <span>Personal Allowance</span>
              <span>
                {fmtGBP(taxResult.effectivePA)}
                {tapered && <span className="calc__taper"> (tapered from {fmtGBP(bands.pa)})</span>}
              </span>
            </div>
            <div className="calc__summary-row">
              <span>Taxable income</span>
              <span>{fmtGBP(taxResult.taxable)}</span>
            </div>
            {taxResult.bands.map((b) => (
              <div key={b.label} className="calc__band-row">
                <span className="calc__band-label">{b.label}</span>
                <span className="calc__band-amount">on {fmtGBP(b.amount)}</span>
                <span className="calc__band-tax">{fmtGBP(b.tax)}</span>
              </div>
            ))}
          </div>
        )}

        {nicResult && nicResult.bands.length > 0 && (
          <div className="calc__summary">
            {nicResult.bands.map((b) => (
              <div key={b.label} className="calc__band-row">
                <span className="calc__band-label">{b.label}</span>
                <span className="calc__band-amount">on {fmtGBP(b.amount)}</span>
                <span className="calc__band-tax">{fmtGBP(b.tax)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="calc__result">
          {taxResult && (
            <div className="calc__result-row">
              <span>Income tax</span>
              <span>{fmtGBP(totalTax)}</span>
            </div>
          )}
          {nicResult && (
            <div className="calc__result-row">
              <span>Employee NIC (Class 1)</span>
              <span>{fmtGBP(totalNic)}</span>
            </div>
          )}
          <div className="calc__result-row">
            <span>Total deductions</span>
            <strong>{fmtGBP(totalDeductions)}</strong>
          </div>
          <div className="calc__result-row">
            <span>Take-home (annual)</span>
            <strong>{fmtGBP(takeHome)}</strong>
          </div>
          <div className="calc__result-row calc__result-row--muted">
            <span>Take-home (monthly)</span>
            <span>{fmtGBP(takeHome / 12)}</span>
          </div>
          <div className="calc__result-row calc__result-row--muted">
            <span>Effective rate</span>
            <span>{(effectiveRate * 100).toFixed(1)}%</span>
          </div>
        </div>

        <p className="calc__disclaimer">
          Rest-of-UK rates, Class 1 employee NIC only. Excludes student loan,
          pension contributions, salary sacrifice, and Scottish income tax bands.
          For guidance only — verify with HMRC.
        </p>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
//  SdltCalculator — for taxArea === "SDLT"
// ───────────────────────────────────────────────────────────
interface SdltCalcProps {
  taxYear: string;
}

function parseSdltBands(rates: RateRow[]): SdltBand[] | null {
  const bandRows = rates.filter((r) => r.rateType.startsWith("Standard rate — band"));
  if (bandRows.length === 0) return null;
  const bands: SdltBand[] = [];
  for (const row of bandRows) {
    const pct = parsePercent(row.rateValue);
    if (pct == null) continue;
    const thresh = row.threshold ?? "";
    let from = 0;
    let to: number | null = null;
    const upTo = thresh.match(/Up to £([\d,]+)/);
    const range = thresh.match(/£([\d,]+)\s*-\s*£([\d,]+)/);
    const above = thresh.match(/Above £([\d,]+)/);
    if (upTo) {
      from = 0;
      to = parseInt(upTo[1].replace(/,/g, ""), 10);
    } else if (range) {
      from = parseInt(range[1].replace(/,/g, ""), 10) - 1; // £125,001 → band starts where last ended
      to = parseInt(range[2].replace(/,/g, ""), 10);
    } else if (above) {
      from = parseInt(above[1].replace(/,/g, ""), 10);
      to = null;
    } else {
      continue;
    }
    bands.push({ from, to, rate: pct });
  }
  return bands.sort((a, b) => a.from - b.from);
}

export function SdltCalculator({ taxYear }: SdltCalcProps) {
  const [bands, setBands] = useState<SdltBand[] | null>(null);
  const [priceStr, setPriceStr] = useState("450000");
  const [firstTimeBuyer, setFTB] = useState(false);
  const [additionalDwelling, setAdditional] = useState(false);
  const [nonResident, setNonResident] = useState(false);

  useEffect(() => {
    let alive = true;
    getYearRates(taxYear)
      .then((rates) => { if (alive) setBands(parseSdltBands(rates)); })
      .catch(() => {});
    return () => { alive = false; };
  }, [taxYear]);

  const price = useMemo(() => {
    const n = parseFloat(priceStr.replace(/[£,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [priceStr]);

  if (!bands) return null;

  const ftbActive = firstTimeBuyer && price <= 500000;
  const result = calculateSDLT(price, bands, { firstTimeBuyer, additionalDwelling, nonResident });

  return (
    <div className="detail-section">
      <div className="detail-section__label">Calculator — {taxYear} (England + NI)</div>
      <div className="calc">
        <label className="calc__input-row">
          <span className="calc__input-label">Property price</span>
          <div className="calc__input-wrap">
            <span className="calc__input-prefix">£</span>
            <input
              className="calc__input"
              type="text"
              inputMode="decimal"
              value={priceStr}
              onChange={(e) => setPriceStr(e.target.value)}
              placeholder="450000"
            />
          </div>
        </label>

        <div className="calc__toggles">
          <label className="calc__toggle">
            <input
              type="checkbox"
              checked={firstTimeBuyer}
              onChange={(e) => {
                setFTB(e.target.checked);
                if (e.target.checked) setAdditional(false);
              }}
            />
            <span>First-time buyer</span>
            {firstTimeBuyer && !ftbActive && (
              <span className="calc__toggle-warn">price &gt; £500k — relief doesn't apply</span>
            )}
          </label>
          <label className="calc__toggle">
            <input
              type="checkbox"
              checked={additionalDwelling}
              onChange={(e) => {
                setAdditional(e.target.checked);
                if (e.target.checked) setFTB(false);
              }}
            />
            <span>Additional property (+5%)</span>
          </label>
          <label className="calc__toggle">
            <input
              type="checkbox"
              checked={nonResident}
              onChange={(e) => setNonResident(e.target.checked)}
            />
            <span>Non-UK resident (+2%)</span>
          </label>
        </div>

        {result.bands.length > 0 && (
          <div className="calc__summary">
            {result.bands.map((b) => (
              <div key={b.from} className="calc__band-row">
                <span className="calc__band-label">
                  {fmtGBP(b.from)} – {fmtGBP(b.to)}
                </span>
                <span className="calc__band-amount">@ {(b.rate * 100).toFixed(2).replace(/\.?0+$/, "")}%</span>
                <span className="calc__band-tax">{fmtGBP(b.tax)}</span>
              </div>
            ))}
          </div>
        )}

        <div className="calc__result">
          <div className="calc__result-row">
            <span>Total SDLT</span>
            <strong>{fmtGBP(result.total)}</strong>
          </div>
          <div className="calc__result-row calc__result-row--muted">
            <span>Effective rate</span>
            <span>{(result.effectiveRate * 100).toFixed(2)}%</span>
          </div>
        </div>

        <p className="calc__disclaimer">
          Residential purchase, England + NI only. LBTT (Scotland) and LTT (Wales)
          differ. Excludes corporate 15% flat rate, leases, and reliefs other than
          first-time buyer. For guidance only — verify with HMRC.
        </p>
      </div>
    </div>
  );
}

// ───────────────────────────────────────────────────────────
//  VatCalculator — for taxArea === "VAT"
// ───────────────────────────────────────────────────────────
interface VatCalcProps {
  taxYear: string;
}

interface VatRateOption {
  label: string;        // "Standard rate"
  pct: number;          // 0.20
}

function parseVatRates(rates: RateRow[]): VatRateOption[] {
  const out: VatRateOption[] = [];
  for (const r of rates) {
    if (!r.rateType.endsWith("rate")) continue;
    const pct = parsePercent(r.rateValue);
    if (pct == null) continue;
    out.push({ label: r.rateType, pct });
  }
  return out;
}

export function VatCalculator({ taxYear }: VatCalcProps) {
  const [options, setOptions] = useState<VatRateOption[] | null>(null);
  const [rateIdx, setRateIdx] = useState(0);
  const [direction, setDirection] = useState<VatDirection>("net-to-gross");
  const [amountStr, setAmountStr] = useState("1000");

  useEffect(() => {
    let alive = true;
    getYearRates(taxYear).then((rates) => {
      if (!alive) return;
      const opts = parseVatRates(rates);
      setOptions(opts);
      // Default to standard rate (20%) — usually first non-zero
      const stdIdx = opts.findIndex((o) => o.label === "Standard rate");
      setRateIdx(stdIdx >= 0 ? stdIdx : 0);
    }).catch(() => {});
    return () => { alive = false; };
  }, [taxYear]);

  const amount = useMemo(() => {
    const n = parseFloat(amountStr.replace(/[£,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [amountStr]);

  if (!options || options.length === 0) return null;
  const rate = options[rateIdx]?.pct ?? 0;

  const result = calculateVAT(amount, rate, direction);

  return (
    <div className="detail-section">
      <div className="detail-section__label">Calculator — {taxYear}</div>
      <div className="calc">
        <div className="segmented">
          <button
            className={`segmented__opt${direction === "net-to-gross" ? " segmented__opt--on" : ""}`}
            onClick={() => setDirection("net-to-gross")}
          >Add VAT (net → gross)</button>
          <button
            className={`segmented__opt${direction === "gross-to-net" ? " segmented__opt--on" : ""}`}
            onClick={() => setDirection("gross-to-net")}
          >Extract VAT (gross → net)</button>
        </div>

        {options.length > 1 && (
          <div className="segmented segmented--sm">
            {options.map((o, i) => (
              <button
                key={o.label}
                className={`segmented__opt${rateIdx === i ? " segmented__opt--on" : ""}`}
                onClick={() => setRateIdx(i)}
              >{o.label.replace(" rate", "")} {(o.pct * 100).toFixed(0)}%</button>
            ))}
          </div>
        )}

        <label className="calc__input-row">
          <span className="calc__input-label">
            {direction === "net-to-gross" ? "Net amount" : "Gross amount"}
          </span>
          <div className="calc__input-wrap">
            <span className="calc__input-prefix">£</span>
            <input
              className="calc__input"
              type="text"
              inputMode="decimal"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              placeholder="1000"
            />
          </div>
        </label>

        <div className="calc__result">
          <div className="calc__result-row">
            <span>Net</span>
            <span>{fmtMoney2(result.net)}</span>
          </div>
          <div className="calc__result-row">
            <span>VAT ({(rate * 100).toFixed(0)}%)</span>
            <span>{fmtMoney2(result.vat)}</span>
          </div>
          <div className="calc__result-row">
            <span>Gross</span>
            <strong>{fmtMoney2(result.gross)}</strong>
          </div>
        </div>

        <p className="calc__disclaimer">
          UK VAT only. Excludes special schemes (flat rate, margin, cash accounting)
          and partial exemption.
        </p>
      </div>
    </div>
  );
}

function fmtMoney2(n: number): string {
  return "£" + n.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ───────────────────────────────────────────────────────────
//  CgtCalculator — for taxArea === "CGT"
// ───────────────────────────────────────────────────────────
interface CgtCalcProps {
  taxYear: string;
}

function findCgtBands(rates: RateRow[]): CgtBands | null {
  const exempt = parseMoney(rates.find((r) => r.rateType === "Annual exempt amount (individuals)")?.rateValue);
  const basicRes = parsePercent(rates.find((r) => r.rateType === "Basic-rate CGT (residential property)")?.rateValue);
  const higherRes = parsePercent(rates.find((r) => r.rateType === "Higher-rate CGT (residential property)")?.rateValue);
  const basicNon = parsePercent(rates.find((r) => r.rateType === "Basic-rate CGT (non-residential)")?.rateValue);
  const higherNon = parsePercent(rates.find((r) => r.rateType === "Higher-rate CGT (non-residential)")?.rateValue);
  if (exempt == null || basicRes == null || higherRes == null || basicNon == null || higherNon == null) return null;
  return {
    exemptIndividual: exempt,
    basicRateRes: basicRes,
    higherRateRes: higherRes,
    basicRateNonRes: basicNon,
    higherRateNonRes: higherNon,
  };
}

export function CgtCalculator({ taxYear }: CgtCalcProps) {
  const [cgt, setCgt] = useState<CgtBands | null>(null);
  const [income, setIncome] = useState<IncomeBands | null>(null);
  const [gainStr, setGainStr] = useState("50000");
  const [otherIncomeStr, setOtherIncomeStr] = useState("40000");
  const [isResidential, setIsResidential] = useState(false);

  useEffect(() => {
    let alive = true;
    getYearRates(taxYear).then((rates) => {
      if (!alive) return;
      setCgt(findCgtBands(rates));
      setIncome(findBands(rates));
    }).catch(() => {});
    return () => { alive = false; };
  }, [taxYear]);

  const gain = useMemo(() => {
    const n = parseFloat(gainStr.replace(/[£,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [gainStr]);
  const otherIncome = useMemo(() => {
    const n = parseFloat(otherIncomeStr.replace(/[£,\s]/g, ""));
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [otherIncomeStr]);

  if (!cgt || !income) return null;

  const result = calculateCGT(gain, otherIncome, isResidential, cgt, income);
  const { exempted, taxable, remainingBasic, inBasic, inHigher, taxBasic, taxHigher, total: totalTax, netGain, effectiveRate } = result;
  const basicRate = isResidential ? cgt.basicRateRes : cgt.basicRateNonRes;
  const higherRate = isResidential ? cgt.higherRateRes : cgt.higherRateNonRes;

  return (
    <div className="detail-section">
      <div className="detail-section__label">CGT calculator — {taxYear}</div>
      <div className="calc">
        <label className="calc__input-row">
          <span className="calc__input-label">Capital gain</span>
          <div className="calc__input-wrap">
            <span className="calc__input-prefix">£</span>
            <input
              className="calc__input"
              type="text"
              inputMode="decimal"
              value={gainStr}
              onChange={(e) => setGainStr(e.target.value)}
              placeholder="50000"
            />
          </div>
        </label>

        <label className="calc__input-row">
          <span className="calc__input-label">Other taxable income (annual)</span>
          <div className="calc__input-wrap">
            <span className="calc__input-prefix">£</span>
            <input
              className="calc__input"
              type="text"
              inputMode="decimal"
              value={otherIncomeStr}
              onChange={(e) => setOtherIncomeStr(e.target.value)}
              placeholder="40000"
            />
          </div>
        </label>

        <div className="segmented segmented--sm">
          <button
            className={`segmented__opt${!isResidential ? " segmented__opt--on" : ""}`}
            onClick={() => setIsResidential(false)}
          >Non-residential</button>
          <button
            className={`segmented__opt${isResidential ? " segmented__opt--on" : ""}`}
            onClick={() => setIsResidential(true)}
          >Residential</button>
        </div>

        <div className="calc__summary">
          <div className="calc__summary-row">
            <span>Annual exempt amount</span>
            <span>− {fmtGBP(exempted)}</span>
          </div>
          <div className="calc__summary-row">
            <span>Taxable gain</span>
            <span>{fmtGBP(taxable)}</span>
          </div>
          <div className="calc__summary-row">
            <span>Basic-rate band remaining</span>
            <span>{fmtGBP(remainingBasic)}</span>
          </div>
          {inBasic > 0 && (
            <div className="calc__band-row">
              <span className="calc__band-label">Basic rate ({(basicRate * 100).toFixed(0)}%)</span>
              <span className="calc__band-amount">on {fmtGBP(inBasic)}</span>
              <span className="calc__band-tax">{fmtGBP(taxBasic)}</span>
            </div>
          )}
          {inHigher > 0 && (
            <div className="calc__band-row">
              <span className="calc__band-label">Higher rate ({(higherRate * 100).toFixed(0)}%)</span>
              <span className="calc__band-amount">on {fmtGBP(inHigher)}</span>
              <span className="calc__band-tax">{fmtGBP(taxHigher)}</span>
            </div>
          )}
        </div>

        <div className="calc__result">
          <div className="calc__result-row">
            <span>CGT due</span>
            <strong>{fmtGBP(totalTax)}</strong>
          </div>
          <div className="calc__result-row">
            <span>Net gain after CGT</span>
            <strong>{fmtGBP(netGain)}</strong>
          </div>
          <div className="calc__result-row calc__result-row--muted">
            <span>Effective rate</span>
            <span>{(effectiveRate * 100).toFixed(1)}%</span>
          </div>
        </div>

        <p className="calc__disclaimer">
          Individuals only (not trusts). Excludes BADR, Investors' Relief, carried
          interest, and gift hold-over. Assumes the gain is realised after other
          income is taxed. For guidance only — verify with HMRC.
        </p>
      </div>
    </div>
  );
}
