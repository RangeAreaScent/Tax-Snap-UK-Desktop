import { useEffect, useRef, useState } from "react";
import "./styles.css";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { CodeDetailView } from "./components/CodeDetailView";
import { CollectionsView } from "./components/CollectionsView";
import { FavoritesView } from "./components/FavoritesView";
import { ManualsView } from "./components/ManualsView";
import { OnboardingView } from "./components/OnboardingView";
import { PremiumPromptModal } from "./components/PremiumPromptModal";
import { RatesView } from "./components/RatesView";
import { SearchView } from "./components/SearchView";
import { SettingsView } from "./components/SettingsView";
import { CommandPalette } from "./components/CommandPalette";
import { Splitter } from "./components/Splitter";
import { StatusBar } from "./components/StatusBar";
import { Toaster, showToast } from "./components/Toaster";
import { AppDataProvider, useAppData } from "./state";
import { SettingsProvider, useSettings } from "./settings";
import type { SearchResult } from "./types";

const NARROW_PX = 900;

function useIsNarrow() {
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW_PX);
  useEffect(() => {
    function onResize() { setNarrow(window.innerWidth < NARROW_PX); }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return narrow;
}

type Tab = "search" | "rates" | "manuals" | "favorites" | "collections" | "settings";

function App() {
  return (
    <SettingsProvider>
      <AppDataProvider>
        <AppShell />
      </AppDataProvider>
    </SettingsProvider>
  );
}

function AppShell() {
  const [tab, setTab] = useState<Tab>("search");
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<SearchResult | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [narrowDetailOpen, setNarrowDetailOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const isNarrow = useIsNarrow();
  const { premiumPrompt, clearPremiumPrompt, isFavorite, toggleFavorite, removeFavorite } = useAppData();
  const { hasSeenOnboarding, dismissOnboarding } = useSettings();

  // Keep a ref for use inside stable event handlers
  const selectedKeyRef = useRef(selectedKey);
  const selectedItemRef = useRef(selectedItem);
  useEffect(() => { selectedKeyRef.current = selectedKey; }, [selectedKey]);
  useEffect(() => { selectedItemRef.current = selectedItem; }, [selectedItem]);

  // Clear selectedItem and narrow detail when tab changes
  useEffect(() => { setSelectedItem(null); setNarrowDetailOpen(false); }, [tab]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();

      if (k === "f") {
        e.preventDefault();
        setTab("search");
        setTimeout(() => {
          (document.querySelector(".search-bar__input") as HTMLInputElement | null)?.focus();
        }, 0);
        return;
      }

      if (k === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
        return;
      }

      if (k === ",") {
        e.preventDefault();
        setTab("settings");
        return;
      }

      const target = e.target as HTMLElement | null;
      const editing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA";

      if (k === "c" && !editing) {
        const key = selectedKeyRef.current;
        if (!key) return;
        e.preventDefault();
        navigator.clipboard.writeText(key).then(() => {
          showToast(`Copied ${key}`);
        }).catch(() => {});
        return;
      }

      if (k === "d" && !editing) {
        e.preventDefault();
        const item = selectedItemRef.current;
        const key = selectedKeyRef.current;
        if (item) {
          toggleFavorite(item);
          showToast(isFavorite(item.id) ? "Removed from favourites" : "Added to favourites");
        } else if (key && isFavorite(key)) {
          removeFavorite(key);
          showToast("Removed from favourites");
        } else if (key) {
          showToast("Open from Search to favourite");
        }
        return;
      }

      if (editing) return;
      switch (e.key) {
        case "1": e.preventDefault(); setTab("search");      break;
        case "2": e.preventDefault(); setTab("rates");       break;
        case "3": e.preventDefault(); setTab("manuals");     break;
        case "4": e.preventDefault(); setTab("favorites");   break;
        case "5": e.preventDefault(); setTab("collections"); break;
        case "6": e.preventDefault(); setTab("settings");    break;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFavorite, toggleFavorite, removeFavorite]);

  // Esc handler (priority: narrow detail close → search input focus)
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (paletteOpen) return; // cmdk handles its own Esc
      if (isNarrow && narrowDetailOpen) { setNarrowDetailOpen(false); return; }
      if (tab === "search") {
        const active = document.activeElement as HTMLElement | null;
        if (active?.tagName?.toLowerCase() === "input") return;
        (document.querySelector(".search-bar__input") as HTMLInputElement | null)?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isNarrow, narrowDetailOpen, paletteOpen, tab]);

  // Native menu events (Tauri). Empty deps — uses stable setState dispatchers and refs only.
  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let alive = true;

    const tabEvents: Array<[string, Tab]> = [
      ["menu:tab_search",      "search"],
      ["menu:tab_rates",       "rates"],
      ["menu:tab_manuals",     "manuals"],
      ["menu:tab_favorites",   "favorites"],
      ["menu:tab_collections", "collections"],
      ["menu:tab_settings",    "settings"],
    ];

    Promise.all([
      ...tabEvents.map(([evt, t]) => listen(evt, () => setTab(t))),
      listen("menu:file_new_search", () => {
        setTab("search");
        setTimeout(() => {
          (document.querySelector(".search-bar__input") as HTMLInputElement | null)?.focus();
        }, 0);
      }),
      listen("menu:file_open_palette", () => setPaletteOpen(true)),
      listen("menu:file_export", () => {
        window.dispatchEvent(new CustomEvent("taxsnap:menu-export"));
      }),
      listen("menu:help_hmrc", () => {
        openUrl("https://www.gov.uk/government/organisations/hm-revenue-customs").catch(() => {});
      }),
      listen("menu:help_legislation", () => {
        openUrl("https://www.legislation.gov.uk").catch(() => {});
      }),
    ]).then((fns) => {
      if (alive) fns.forEach((fn) => unlisteners.push(fn));
      else fns.forEach((fn) => fn());
    }).catch(() => {});

    return () => {
      alive = false;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  const showDetail = tab !== "settings";

  const contentClass = [
    "content",
    isNarrow && showDetail ? "content--narrow" : "",
    isNarrow && showDetail && narrowDetailOpen ? "content--detail-overlay" : "",
  ].filter(Boolean).join(" ");

  function handleSelect(key: string | null) {
    setSelectedKey(key);
    if (key && isNarrow && showDetail) setNarrowDetailOpen(true);
    if (!key) setNarrowDetailOpen(false);
  }

  return (
    <div className="app">
      <div className="app__main">
        <nav className="rail">
          <div className="rail__brand">UK</div>
          <RailTab label="Search"      icon="⌕" active={tab === "search"}      onClick={() => setTab("search")} />
          <RailTab label="Rates"       icon="%" active={tab === "rates"}        onClick={() => setTab("rates")} />
          <RailTab label="Manuals"     icon="📖" active={tab === "manuals"}     onClick={() => setTab("manuals")} />
          <RailTab label="Favorites"   icon="★" active={tab === "favorites"}   onClick={() => setTab("favorites")} />
          <RailTab label="Collections" icon="🗂" active={tab === "collections"} onClick={() => setTab("collections")} />
          <div className="rail__spacer" />
          <RailTab label="Settings"    icon="⚙" active={tab === "settings"}    onClick={() => setTab("settings")} />
        </nav>

        <main className={contentClass}>
          {tab === "search" && (
            <SearchView
              selectedKey={selectedKey}
              onSelect={(key) => { handleSelect(key); }}
              onSelectItem={setSelectedItem}
              onQueryChange={setSearchQuery}
            />
          )}
          {tab === "rates" && (
            <RatesView
              selectedKey={selectedKey}
              onSelect={setSelectedKey}
            />
          )}
          {tab === "manuals" && (
            <ManualsView
              selectedKey={selectedKey}
              onSelect={setSelectedKey}
            />
          )}
          {tab === "favorites" && (
            <FavoritesView
              selectedKey={selectedKey}
              onSelect={(key) => handleSelect(key)}
            />
          )}
          {tab === "collections" && (
            <CollectionsView
              selectedKey={selectedKey}
              onSelect={(key) => handleSelect(key)}
            />
          )}
          {tab === "settings" ? (
            <SettingsView />
          ) : showDetail ? (
            <>
              {!isNarrow && <Splitter />}
              <CodeDetailView
                compositeKey={selectedKey}
                onSelect={setSelectedKey}
                onClose={isNarrow ? () => setNarrowDetailOpen(false) : undefined}
                highlightQuery={tab === "search" ? searchQuery : ""}
              />
            </>
          ) : null}
        </main>
      </div>

      <StatusBar />

      {premiumPrompt && (
        <PremiumPromptModal
          message={premiumPrompt}
          onClose={clearPremiumPrompt}
          onGoSettings={() => {
            clearPremiumPrompt();
            setTab("settings");
          }}
        />
      )}

      {!hasSeenOnboarding && (
        <OnboardingView onDismiss={dismissOnboarding} />
      )}
      <Toaster />
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onJumpToCode={(key) => {
          setSelectedKey(key);
          setTab("search");
          setNarrowDetailOpen(true);
        }}
        onJumpToTab={setTab}
      />
    </div>
  );
}

function RailTab({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      className={`rail__tab${active ? " rail__tab--active" : ""}`}
      onClick={onClick}
      title={label}
    >
      <span className="rail__icon">{icon}</span>
      <span className="rail__label">{label}</span>
    </button>
  );
}

export default App;
