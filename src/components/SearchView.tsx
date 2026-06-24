import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { searchUK } from "../api";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { RecentStore, useRecentItems, type RecentItem } from "../recents";
import { useAppData } from "../state";
import type { SearchFilter, SearchResult } from "../types";
import { FILTER_LABEL } from "../types";
import { CodeRow } from "./CodeRow";

interface Props {
  selectedKey: string | null;
  onSelect: (compositeKey: string | null) => void;
  onSelectItem?: (item: SearchResult | null) => void;
  onQueryChange?: (query: string) => void;
}

const HINTS: Array<[string, string]> = [
  ["s 35",            "Personal Allowance (ITA 2007)"],
  ["s 169H",          "BADR (TCGA 1992)"],
  ["ita2007-s55B",    "Marriage Allowance"],
  ["BIM14010",        "HMRC manual page by ID"],
  ["EIM",             "Employment Income Manual pages"],
  ["personal allowance", "FTS5 full-text search"],
  ["capital gains",   "Search across Acts + Manuals"],
  ["2026-27",         "Rates for a specific tax year"],
];

const FILTERS: SearchFilter[] = ["all", "statutes", "manuals", "rates"];

type SortKey = "relevance" | "code";

export function SearchView({ selectedKey, onSelect, onSelectItem, onQueryChange }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SearchFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>("relevance");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isFavorite, toggleFavorite } = useAppData();
  const recents = useRecentItems();
  const inputRef = useRef<HTMLInputElement>(null);

  // Frozen snapshot of recents — only update when the set of IDs changes,
  // not on every reorder (prevents ping-pong with CodeDetailView pushRecent).
  const [stableRecents, setStableRecents] = useState(recents);
  useEffect(() => {
    setStableRecents((prev) => {
      if (prev.length !== recents.length) return recents;
      const prevSet = new Set(prev.map((r) => r.id));
      const hasNew = recents.some((r) => !prevSet.has(r.id));
      return hasNew ? recents : prev;
    });
  }, [recents]);

  const trimmed = query.trim();

  const handleSelect = useCallback(
    (compositeKey: string) => {
      onSelect(compositeKey);
      const item =
        results.find((r) => r.id === compositeKey) ??
        (recents.find((r) => r.id === compositeKey)
          ? recentToSearchResult(recents.find((r) => r.id === compositeKey)!)
          : null);
      onSelectItem?.(item);
    },
    [onSelect, onSelectItem, results, recents],
  );

  useEffect(() => { onQueryChange?.(query); }, [query, onQueryChange]);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const runId = useRef(0);
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = ++runId.current;
    const timer = setTimeout(() => {
      searchUK(trimmed, filter)
        .then((res) => {
          if (id !== runId.current) return;
          setResults(res);
          setError(null);
        })
        .catch((e) => {
          if (id !== runId.current) return;
          setError(String(e));
          setResults([]);
        })
        .finally(() => {
          if (id === runId.current) setLoading(false);
        });
    }, 200);
    return () => clearTimeout(timer);
  }, [query, filter]);

  const sortedResults = useMemo(() => {
    if (sortKey === "relevance") return results;
    return [...results].sort((a, b) => sortCode(a).localeCompare(sortCode(b)));
  }, [results, sortKey]);

  // Nav items: results when searching, frozen recents when idle
  const navItems = useMemo<{ code: string }[]>(
    () =>
      trimmed
        ? sortedResults.map((r) => ({ code: r.id }))
        : stableRecents.map((r) => ({ code: r.id })),
    [trimmed, sortedResults, stableRecents],
  );

  useListKeyNav(navItems, selectedKey, handleSelect);

  const summary = useSummary(results);

  return (
    <div className="list-pane">
      <div className="search-bar">
        <span className="search-bar__icon">⌕</span>
        <input
          ref={inputRef}
          className="search-bar__input"
          placeholder="Search Act §, HMRC Manual, or Rate…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        {query && (
          <button
            className="search-bar__clear"
            onClick={() => setQuery("")}
            title="Clear"
          >
            ✕
          </button>
        )}
      </div>

      <div className="filter-pills">
        {FILTERS.map((f) => (
          <button
            key={f}
            className={`filter-pill${filter === f ? " filter-pill--active" : ""}`}
            onClick={() => setFilter(f)}
          >
            {FILTER_LABEL[f]}
          </button>
        ))}
      </div>

      {!error && trimmed && !loading && results.length > 0 && (
        <div className="sort-bar">
          <span className="result-summary">{summary}</span>
          <div className="segmented segmented--sm">
            {(["relevance", "code"] as SortKey[]).map((k) => (
              <button
                key={k}
                className={`segmented__opt${sortKey === k ? " segmented__opt--on" : ""}`}
                onClick={() => setSortKey(k)}
              >
                {k === "relevance" ? "Relevance" : "Code"}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="list-scroll">
        {error && <div className="state-msg state-msg--error">{error}</div>}
        {!error && !trimmed && (
          <div className="idle-content">
            {stableRecents.length > 0 && (
              <section className="idle-section">
                <div className="idle-section__head">
                  <span className="idle-section__title">Recently viewed</span>
                  <button
                    className="idle-section__clear"
                    onClick={async () => {
                      const yes = await ask("Clear all recent codes? This cannot be undone.", {
                        title: "Clear Recents",
                        kind: "warning",
                      });
                      if (yes) { RecentStore.clear(); onSelect(null); onSelectItem?.(null); }
                    }}
                  >
                    Clear
                  </button>
                </div>
                {stableRecents.map((r) => {
                  const item = recentToSearchResult(r);
                  return (
                    <CodeRow
                      key={r.id}
                      item={item}
                      selected={item.id === selectedKey}
                      favorite={isFavorite(item.id)}
                      onSelect={() => handleSelect(item.id)}
                      onToggleFavorite={() => toggleFavorite(item)}
                    />
                  );
                })}
              </section>
            )}
            <section className="idle-section idle-section--hints">
              <div className="idle-section__head">
                <span className="idle-section__title">Try searching</span>
              </div>
              {HINTS.map(([q, desc]) => (
                <div key={q} className="hint-row hint-row--static">
                  <span className="hint-row__query">{q}</span>
                  <span className="hint-row__dash">—</span>
                  <span className="hint-row__desc">{desc}</span>
                </div>
              ))}
            </section>
          </div>
        )}
        {!error && trimmed && !loading && results.length === 0 && (
          <div className="state-msg">
            <p className="state-msg__title">No results</p>
            <p>No Acts, manuals, or rates match "{trimmed}".</p>
          </div>
        )}
        {sortedResults.map((item) => (
          <CodeRow
            key={item.id}
            item={item}
            selected={item.id === selectedKey}
            favorite={isFavorite(item.id)}
            onSelect={() => handleSelect(item.id)}
            onToggleFavorite={() => toggleFavorite(item)}
          />
        ))}
      </div>
    </div>
  );
}


function sortCode(r: SearchResult): string {
  switch (r.kind) {
    case "statute": return r.data.shortCitation;
    case "manual":  return r.data.pageId;
    case "rate":    return `${r.data.taxYear} ${r.data.rateType}`;
  }
}

// Reconstruct a minimal SearchResult from a RecentItem so ⌘D can toggle
// favourites from the idle recently-viewed list, not just from search results.
function recentToSearchResult(r: RecentItem): SearchResult {
  switch (r.kind) {
    case "statute":
      return {
        kind: "statute", id: r.id,
        data: { statuteId: "", statuteShort: "", section: "", bodyExcerpt: "",
          shortCitation: r.primaryNumber, heading: r.headlineText,
          popularName: r.secondaryText || null },
      };
    case "manual":
      return {
        kind: "manual", id: r.id,
        data: { pageId: r.primaryNumber, manualCode: r.secondaryText,
          heading: r.headlineText, bodyExcerpt: "", breadcrumb: null },
      };
    default: { // "rate"
      const [rateValue = r.primaryNumber, taxYear = ""] = r.primaryNumber.split(" · ");
      return {
        kind: "rate", id: r.id,
        data: { rateId: r.id.replace(/^r:/, ""), rateType: r.headlineText,
          rateValue, taxYear, taxArea: r.secondaryText,
          threshold: null, notes: null },
      };
    }
  }
}

function useSummary(results: SearchResult[]): string {
  let statute = 0, manual = 0, rate = 0;
  for (const r of results) {
    if (r.kind === "statute") statute++;
    else if (r.kind === "manual") manual++;
    else rate++;
  }
  const parts: string[] = [`${results.length} result${results.length === 1 ? "" : "s"}`];
  if (statute) parts.push(`${statute} Act`);
  if (manual)  parts.push(`${manual} Manual`);
  if (rate)    parts.push(`${rate} Rate`);
  return parts.join(" · ");
}
