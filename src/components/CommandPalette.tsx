import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { searchUK } from "../api";
import { useRecentItems } from "../recents";
import { useAppData } from "../state";
import type { SearchResult } from "../types";

type Tab = "search" | "rates" | "manuals" | "favorites" | "collections" | "settings";

interface Props {
  open: boolean;
  onClose: () => void;
  onJumpToCode: (compositeKey: string) => void;
  onJumpToTab: (tab: Tab) => void;
}

export function CommandPalette({ open, onClose, onJumpToCode, onJumpToTab }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const recents = useRecentItems();
  const { favorites } = useAppData();

  useEffect(() => {
    if (!open) { setQuery(""); setResults([]); }
  }, [open]);

  useEffect(() => {
    if (query.length < 2) { setResults([]); return; }
    let active = true;
    searchUK(query, "all", 5).then((r) => { if (active) setResults(r); }).catch(() => {});
    return () => { active = false; };
  }, [query]);

  if (!open) return null;

  function pick(fn: () => void) {
    fn();
    onClose();
  }

  const isMac = navigator.platform.toLowerCase().includes("mac");
  const mod = isMac ? "⌘" : "Ctrl";

  return (
    <div className="cmdk-overlay" onClick={onClose}>
      <div className="cmdk-root" onClick={(e) => e.stopPropagation()}>
        <Command cmdk-root="" shouldFilter={query.length >= 2 ? false : true}>
          <Command.Input
            autoFocus
            placeholder="Search or jump to…"
            value={query}
            onValueChange={setQuery}
            className="cmdk-input"
          />
          <Command.List className="cmdk-list">
            <Command.Empty className="cmdk-empty">No results</Command.Empty>

            {/* Codes group — only when query ≥ 2 chars */}
            {query.length >= 2 && results.length > 0 && (
              <Command.Group heading="Tax Law" className="cmdk-group">
                {results.map((r) => (
                  <Command.Item
                    key={r.id}
                    value={r.id}
                    onSelect={() => pick(() => onJumpToCode(r.id))}
                    className="cmdk-item"
                  >
                    <span className="cmdk-item__badge">
                      {r.kind === "statute" ? "Act" : r.kind === "manual" ? "Manual" : "Rate"}
                    </span>
                    <span className="cmdk-item__label">
                      {r.kind === "statute"
                        ? r.data.shortCitation
                        : r.kind === "manual"
                        ? r.data.pageId
                        : r.data.rateType}
                    </span>
                    <span className="cmdk-item__desc">
                      {r.kind === "statute"
                        ? r.data.heading
                        : r.kind === "manual"
                        ? r.data.heading
                        : `${r.data.rateValue} · ${r.data.taxYear}`}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Recent — only when idle (no query) */}
            {query.length === 0 && recents.length > 0 && (
              <Command.Group heading="Recent" className="cmdk-group">
                {recents.slice(0, 3).map((r) => (
                  <Command.Item
                    key={r.id}
                    value={r.id}
                    onSelect={() => pick(() => onJumpToCode(r.id))}
                    className="cmdk-item"
                  >
                    <span className="cmdk-item__badge">
                      {r.kind === "statute" ? "Act" : r.kind === "manual" ? "Manual" : "Rate"}
                    </span>
                    <span className="cmdk-item__label">{r.primaryNumber}</span>
                    <span className="cmdk-item__desc">{r.headlineText}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Favorites — only when idle */}
            {query.length === 0 && favorites.length > 0 && (
              <Command.Group heading="Favourites" className="cmdk-group">
                {favorites.slice(0, 3).map((f) => (
                  <Command.Item
                    key={f.compositeKey}
                    value={`${f.compositeKey} ${f.primaryNumber} ${f.headlineText}`}
                    onSelect={() => pick(() => onJumpToCode(f.compositeKey))}
                    className="cmdk-item"
                  >
                    <span className="cmdk-item__badge">★</span>
                    <span className="cmdk-item__label">{f.primaryNumber}</span>
                    <span className="cmdk-item__desc">{f.headlineText}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Go to — always shown, cmdk fuzzy filters */}
            <Command.Group heading="Go to" className="cmdk-group">
              {(
                [
                  ["Search",      "⌕", "search",      `${mod}1`],
                  ["Rates",       "%", "rates",        `${mod}2`],
                  ["Manuals",     "📖","manuals",       `${mod}3`],
                  ["Favourites",  "★", "favorites",    `${mod}4`],
                  ["Collections", "🗂","collections",  `${mod}5`],
                  ["Settings",    "⚙", "settings",     `${mod}6`],
                ] as [string, string, Tab, string][]
              ).map(([label, icon, tab, hint]) => (
                <Command.Item
                  key={tab}
                  value={`go to ${label} ${label.toLowerCase()} tab section`}
                  onSelect={() => pick(() => onJumpToTab(tab))}
                  className="cmdk-item"
                >
                  <span className="cmdk-item__icon">{icon}</span>
                  <span className="cmdk-item__label">{label}</span>
                  <span className="cmdk-item__hint">{hint}</span>
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
