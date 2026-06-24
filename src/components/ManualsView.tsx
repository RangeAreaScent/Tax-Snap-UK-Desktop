import { useEffect, useRef, useState } from "react";
import { fetchManualCodes, fetchManualPages } from "../api";
import { useAppData } from "../state";
import type { ManualCodeInfo, ManualPageSummary } from "../types";

interface Props {
  selectedKey: string | null;
  onSelect: (compositeKey: string) => void;
}

export function ManualsView({ selectedKey, onSelect }: Props) {
  const [codes, setCodes] = useState<ManualCodeInfo[]>([]);
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [pages, setPages] = useState<ManualPageSummary[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { isFavorite, toggleFavorite } = useAppData();
  const searchRef = useRef<HTMLInputElement>(null);

  // Load manual codes once
  useEffect(() => {
    fetchManualCodes()
      .then((c) => {
        setCodes(c);
        if (c.length > 0) setActiveCode(c[0].code);
      })
      .catch((e) => setError(String(e)));
  }, []);

  // Load/search pages when code or search changes
  const runId = useRef(0);
  useEffect(() => {
    if (!activeCode) return;
    const id = ++runId.current;
    const trimmed = search.trim();
    const delay = trimmed ? 200 : 0;
    setLoading(true);
    const timer = setTimeout(() => {
      fetchManualPages(activeCode, trimmed || undefined)
        .then((p) => {
          if (id !== runId.current) return;
          setPages(p);
          setError(null);
        })
        .catch((e) => {
          if (id !== runId.current) return;
          setError(String(e));
        })
        .finally(() => {
          if (id === runId.current) setLoading(false);
        });
    }, delay);
    return () => clearTimeout(timer);
  }, [activeCode, search]);

  // Reset search when switching codes
  function switchCode(code: string) {
    setActiveCode(code);
    setSearch("");
    searchRef.current?.focus();
  }

  return (
    <div className="manuals-shell">
      {/* Left: code list */}
      <nav className="manual-codes">
        {codes.map((c) => (
          <button
            key={c.code}
            className={`manual-code-btn${activeCode === c.code ? " manual-code-btn--active" : ""}`}
            onClick={() => switchCode(c.code)}
            title={c.name}
          >
            <span className="manual-code-btn__code">{c.code}</span>
            <span className="manual-code-btn__count">{c.pageCount.toLocaleString()}</span>
          </button>
        ))}
      </nav>

      {/* Right: page list */}
      <div className="list-pane">
        {activeCode && (
          <>
            <div className="manual-header">
              <span className="manual-header__code">{activeCode}</span>
              <span className="manual-header__name">
                {codes.find((c) => c.code === activeCode)?.name ?? ""}
              </span>
            </div>

            <div className="search-bar">
              <span className="search-bar__icon">⌕</span>
              <input
                ref={searchRef}
                className="search-bar__input"
                placeholder={`Search ${activeCode}…`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                spellCheck={false}
                autoComplete="off"
              />
              {search && (
                <button
                  className="search-bar__clear"
                  onClick={() => setSearch("")}
                  title="Clear"
                >
                  ✕
                </button>
              )}
            </div>
          </>
        )}

        <div className="list-scroll">
          {error && <div className="state-msg state-msg--error">{error}</div>}
          {loading && <div className="state-msg">Loading…</div>}
          {!loading && !error && pages.length === 0 && activeCode && (
            <div className="state-msg">
              {search.trim()
                ? `No pages match "${search.trim()}" in ${activeCode}.`
                : `No pages found for ${activeCode}.`}
            </div>
          )}
          {!loading &&
            pages.map((page) => {
              const key = `m:${page.pageId}`;
              const fav = isFavorite(key);
              return (
                <div
                  key={page.pageId}
                  className={`code-row${selectedKey === key ? " code-row--selected" : ""}`}
                  onClick={() => onSelect(key)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(key);
                    }
                  }}
                >
                  <div className="code-row__main">
                    <div className="code-row__top">
                      <span className="code-row__code">{page.pageId}</span>
                      <span className="badge badge--manual">{page.manualCode}</span>
                    </div>
                    <div className="code-row__desc">{page.heading}</div>
                    {page.breadcrumb && (
                      <div className="code-row__chapter">{page.breadcrumb}</div>
                    )}
                  </div>
                  <button
                    className={`star-btn${fav ? " star-btn--on" : ""}`}
                    title={fav ? "Remove from favorites" : "Add to favorites"}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite({
                        kind: "manual",
                        id: key,
                        data: page,
                      });
                    }}
                  >
                    {fav ? "★" : "☆"}
                  </button>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}
