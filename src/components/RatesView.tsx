import { useEffect, useMemo, useRef, useState } from "react";
import { availableTaxYears, fetchRatesForYear } from "../api";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { useAppData } from "../state";
import type { RateRow, TaxAreaBucket } from "../types";
import {
  TAX_AREA_LABEL,
  TAX_AREA_ORDER,
  bucketForRate,
} from "../types";

interface Props {
  selectedKey: string | null;
  onSelect: (compositeKey: string) => void;
}

export function RatesView({ selectedKey, onSelect }: Props) {
  const [taxYears, setTaxYears] = useState<string[]>([]);
  const [activeYear, setActiveYear] = useState<string | null>(null);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isFavorite, toggleFavorite } = useAppData();

  useEffect(() => {
    availableTaxYears()
      .then((years) => {
        setTaxYears(years);
        if (years.length > 0) setActiveYear(years[0]);
      })
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (!activeYear) return;
    setLoading(true);
    setError(null);
    fetchRatesForYear(activeYear)
      .then(setRates)
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false));
  }, [activeYear]);

  const grouped = groupByBucket(rates);

  // Flat ordered list of rate keys for arrow-key navigation (follows visual bucket order)
  const navItems = useMemo(() => {
    const out: { code: string }[] = [];
    for (const bucket of TAX_AREA_ORDER) {
      for (const r of grouped[bucket] ?? []) out.push({ code: `r:${r.rateId}` });
    }
    return out;
  }, [grouped]);
  useListKeyNav(navItems, selectedKey, onSelect);

  // Mouse wheel → horizontal scroll on the year picker
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = tabsRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (!el) return;
      if (e.deltaY === 0) return;
      if (el.scrollWidth <= el.clientWidth) return;
      e.preventDefault();
      el.scrollLeft += e.deltaY;
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  return (
    <div className="list-pane">
      <div className="fy-picker">
        <span className="fy-picker__label">Tax Year</span>
        <div className="fy-picker__tabs" ref={tabsRef}>
          {taxYears.map((y) => (
            <button
              key={y}
              className={`fy-tab${activeYear === y ? " fy-tab--active" : ""}`}
              onClick={() => setActiveYear(y)}
            >
              {y}
            </button>
          ))}
        </div>
      </div>

      <div className="list-scroll">
        {error && <div className="state-msg state-msg--error">{error}</div>}
        {loading && <div className="state-msg">Loading…</div>}
        {!loading && !error && rates.length === 0 && activeYear && (
          <div className="state-msg">No rates found for {activeYear}.</div>
        )}

        {!loading && !error && TAX_AREA_ORDER.map((bucket) => {
          const items = grouped[bucket];
          if (!items || items.length === 0) return null;
          return (
            <section key={bucket} className="rate-group">
              <div className="rate-group__header">
                {TAX_AREA_LABEL[bucket]}
              </div>
              {items.map((r) => {
                const key = `r:${r.rateId}`;
                const fav = isFavorite(key);
                return (
                  <div
                    key={r.rateId}
                    className={`rate-row${selectedKey === key ? " rate-row--selected" : ""}`}
                    data-code={key}
                    onClick={() => onSelect(key)}
                  >
                    <div className="rate-row__left">
                      <span className="rate-row__type">{r.rateType}</span>
                      {r.threshold && (
                        <span className="rate-row__threshold">{r.threshold}</span>
                      )}
                      {r.notes && (
                        <span className="rate-row__notes">{r.notes}</span>
                      )}
                    </div>
                    <div className="rate-row__right">
                      <span className="rate-row__value">{r.rateValue}</span>
                      <button
                        className={`rate-row__star${fav ? " star-btn--on" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite({
                            kind: "rate",
                            id: key,
                            data: r,
                          });
                        }}
                        title={fav ? "Remove from favorites" : "Add to favorites"}
                      >
                        {fav ? "★" : "☆"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </div>
  );
}

function groupByBucket(rates: RateRow[]): Partial<Record<TaxAreaBucket, RateRow[]>> {
  const out: Partial<Record<TaxAreaBucket, RateRow[]>> = {};
  for (const r of rates) {
    const b = bucketForRate(r);
    (out[b] ??= []).push(r);
  }
  return out;
}
