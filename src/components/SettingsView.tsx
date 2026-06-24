import { useCallback, useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { entityCounts } from "../api";
import {
  FONT_FAMILIES,
  FONT_LABELS,
  FONT_SIZE_LABELS,
  FONT_SIZES,
  FREE_THEMES,
  PREMIUM_THEMES,
  THEME_LABELS,
  useSettings,
  type FontFamily,
  type Theme,
} from "../settings";
import { FREE_COLLECTIONS_MAX, FREE_FAVORITES_MAX, useAppData } from "../state";
import type { EntityCounts } from "../types";

const FONT_PREVIEW: Record<FontFamily, string> = {
  system: '-apple-system, "Segoe UI", Roboto, sans-serif',
  inter: '"Inter Variable", sans-serif',
  atkinson: '"Atkinson Hyperlegible", sans-serif',
  quattro: '"iA Writer Quattro", sans-serif',
};

function useSecretRhythm(onTrigger: () => void) {
  const taps = useRef<number[]>([]);
  return useCallback(() => {
    const now = Date.now();
    const t = taps.current;
    if (t.length > 0 && now - t[t.length - 1] > 6000) t.length = 0;
    t.push(now);
    if (t.length > 6) t.splice(0, t.length - 6);
    if (t.length === 6) {
      const g = [t[1]-t[0], t[2]-t[1], t[3]-t[2], t[4]-t[3], t[5]-t[4]];
      const pair = (x: number) => x < 700;
      const gap  = (x: number) => x >= 700 && x <= 4500;
      if (pair(g[0]) && gap(g[1]) && pair(g[2]) && gap(g[3]) && pair(g[4])) {
        taps.current = [];
        onTrigger();
      }
    }
  }, [onTrigger]);
}

const SWATCH: Record<Theme, [string, string]> = {
  system:         ["#ffffff", "#1c1d21"],
  light:          ["#f4f5f7", "#2f6df0"],
  dark:           ["#1e2023", "#5a8df5"],
  "sky-blue":     ["#c9d3de", "#5c7ba3"],
  "peach-pink":   ["#eac3b7", "#c77f66"],
  "deep-charcoal":["#262424", "#e8b87a"],
  blueberry:      ["#3e4e66", "#b8c9e0"],
};

export function SettingsView() {
  const {
    theme, setTheme,
    fontFamily, setFontFamily,
    fontSize, setFontSize,
    unlocked, licenseKey,
    activateLicense, deactivateLicense, togglePremiumOverride,
  } = useSettings();

  const [counts, setCounts] = useState<EntityCounts | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const secretTap = useSecretRhythm(() => {
    togglePremiumOverride().then(() => {
      setFlash("Premium override toggled");
      setTimeout(() => setFlash((f) => (f ? null : f)), 2500);
    });
  });

  useEffect(() => {
    entityCounts().then(setCounts).catch(console.error);
  }, []);

  return (
    <div className="settings-pane">
      <div className="settings-scroll">
        <h1 className="settings-title">Settings</h1>

        <section className="settings-section">
          <h2 className="settings-heading">Appearance</h2>
          <p className="settings-sub">Free themes</p>
          <div className="theme-grid">
            {FREE_THEMES.map((t) => (
              <ThemeCard key={t} theme={t} selected={theme === t} locked={false} onClick={() => setTheme(t)} />
            ))}
          </div>
          <p className="settings-sub">Premium themes {unlocked ? "" : "🔒"}</p>
          <div className="theme-grid">
            {PREMIUM_THEMES.map((t) => (
              <ThemeCard key={t} theme={t} selected={theme === t} locked={!unlocked} onClick={() => unlocked && setTheme(t)} />
            ))}
          </div>
          {!unlocked && <p className="settings-hint">Unlock all premium themes below.</p>}

          <p className="settings-sub">Font</p>
          <div className="theme-grid">
            {FONT_FAMILIES.map((f) => (
              <button
                key={f}
                className={`theme-card${fontFamily === f ? " theme-card--selected" : ""}`}
                onClick={() => setFontFamily(f)}
              >
                <span className="font-preview" style={{ fontFamily: FONT_PREVIEW[f] }}>Aa</span>
                <span className="theme-card__label">{FONT_LABELS[f]}</span>
                {fontFamily === f && <span className="theme-card__check">✓</span>}
              </button>
            ))}
          </div>

          <p className="settings-sub">Text size</p>
          <div className="segmented">
            {FONT_SIZES.map((s) => (
              <button
                key={s}
                className={`segmented__opt${fontSize === s ? " segmented__opt--on" : ""}`}
                onClick={() => setFontSize(s)}
              >
                {FONT_SIZE_LABELS[s]}
              </button>
            ))}
          </div>
        </section>

        <PremiumSection
          unlocked={unlocked}
          licenseKey={licenseKey}
          activateLicense={activateLicense}
          deactivateLicense={deactivateLicense}
          togglePremiumOverride={togglePremiumOverride}
        />

        <section className="settings-section">
          <h2 className="settings-heading">Data</h2>
          <InfoRow
            label="Acts (statutes)"
            value={counts ? `${counts.statutes.toLocaleString()} sections` : "…"}
          />
          <InfoRow
            label="HMRC Manuals"
            value={counts ? `${counts.manuals.toLocaleString()} pages (10 manuals)` : "…"}
          />
          <InfoRow
            label="Tax Rates"
            value={counts ? `${counts.rates} rows (2017-18 → 2026-27)` : "…"}
          />
          <InfoRow label="Source" value="legislation.gov.uk · gov.uk/hmrc-manuals (OGL v3)" />
        </section>

        <section className="settings-section">
          <h2 className="settings-heading">Help</h2>
          <button className="btn btn--block" onClick={() => setShowHelp(true)}>
            How to Use
          </button>
        </section>

        <section className="settings-section">
          <h2 className="settings-heading">Reset</h2>
          <button
            className="btn btn--block"
            onClick={() => {
              import("../recents").then(({ RecentStore }) => {
                RecentStore.clear();
                setFlash("Recently viewed cleared");
                setTimeout(() => setFlash(null), 2000);
              });
            }}
          >
            Clear Recently Viewed
          </button>
          <button
            className="btn btn--block"
            onClick={() => {
              localStorage.removeItem("hasSeenOnboarding");
              setFlash("Onboarding will show on next launch");
              setTimeout(() => setFlash(null), 2000);
            }}
          >
            Reset Onboarding
          </button>
        </section>

        <section className="settings-section">
          <h2 className="settings-heading">About</h2>
          <div className="info-row">
            <span className="info-row__label">Tax Snap (UK)</span>
            <span className="info-row__value" onClick={secretTap}>
              Version 1.0.0
            </span>
          </div>
          {flash && <p className="settings-hint">{flash}</p>}
          <button className="btn btn--block" onClick={() => setShowAbout(true)}>
            About Tax Snap (UK)
          </button>
        </section>
      </div>
      {showHelp && <HowToUseModal onClose={() => setShowHelp(false)} />}
      {showAbout && <AboutModal onClose={() => setShowAbout(false)} />}
    </div>
  );
}

function ThemeCard({
  theme, selected, locked, onClick,
}: {
  theme: Theme; selected: boolean; locked: boolean; onClick: () => void;
}) {
  const [bg, accent] = SWATCH[theme];
  return (
    <button
      className={`theme-card${selected ? " theme-card--selected" : ""}${locked ? " theme-card--locked" : ""}`}
      onClick={onClick}
    >
      <span className="theme-swatch" style={{ background: bg }}>
        <span className="theme-swatch__dot" style={{ background: accent }} />
        {locked && <span className="theme-swatch__lock">🔒</span>}
      </span>
      <span className="theme-card__label">{THEME_LABELS[theme]}</span>
      {selected && <span className="theme-card__check">✓</span>}
    </button>
  );
}

function PremiumSection({
  unlocked, licenseKey, activateLicense, deactivateLicense, togglePremiumOverride,
}: {
  unlocked: boolean;
  licenseKey: string | null;
  activateLicense: (key: string) => Promise<void>;
  deactivateLicense: () => Promise<void>;
  togglePremiumOverride: () => Promise<void>;
}) {
  const { favorites, collections } = useAppData();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDev = import.meta.env.DEV;

  async function activate() {
    setBusy(true);
    setError(null);
    try {
      await activateLicense(key);
      setKey("");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    const yes = await ask("Deactivate premium on this computer?", {
      title: "Deactivate",
      kind: "warning",
    });
    if (!yes) return;
    setBusy(true);
    setError(null);
    try {
      await deactivateLicense();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-section">
      <h2 className="settings-heading">Premium</h2>
      {unlocked ? (
        <div className="premium-box premium-box--on">
          <p className="premium-box__title">✓ Premium unlocked</p>
          <p className="premium-box__text">Thank you for supporting Tax Snap (UK).</p>
          {licenseKey && <p className="premium-box__key">Key: {maskKey(licenseKey)}</p>}
          <button className="btn" onClick={deactivate} disabled={busy}>
            Deactivate on this computer
          </button>
        </div>
      ) : (
        <div className="premium-box">
          <p className="premium-box__text">
            Tax Snap (UK) is free to use. A one-time premium license unlocks all
            four premium themes plus unlimited favorites and collections.
          </p>
          <p className="premium-box__text">
            Free plan: {favorites.length} / {FREE_FAVORITES_MAX} favorites
            {" · "}
            {collections.length} / {FREE_COLLECTIONS_MAX} collections.
          </p>
          <p className="premium-box__text">
            Enter your license key (works on up to 2 computers):
          </p>
          <div className="license-row">
            <input
              className="text-input"
              placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              spellCheck={false}
              disabled={busy}
            />
            <button
              className="btn btn--primary"
              onClick={activate}
              disabled={busy || !key.trim()}
            >
              {busy ? "Activating…" : "Activate"}
            </button>
          </div>
          {error && <p className="license-error">{error}</p>}
        </div>
      )}
      {isDev && (
        <button className="btn dev-btn" onClick={() => togglePremiumOverride()}>
          Dev: toggle premium override
        </button>
      )}
    </section>
  );
}

function maskKey(key: string): string {
  if (key.length <= 8) return key;
  return `${key.slice(0, 4)}…${key.slice(-4)}`;
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="info-row">
      <span className="info-row__label">{label}</span>
      <span className="info-row__value">{value}</span>
    </div>
  );
}

function Keys({ children }: { children: React.ReactNode }) {
  return <span className="howto-keys">{children}</span>;
}

function HowToUseModal({ onClose }: { onClose: () => void }) {
  const isMac = navigator.platform.toLowerCase().includes("mac");
  const Mod = isMac ? "⌘" : "Ctrl";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">How to Use Tax Snap (UK)</h3>
          <button className="modal__close" onClick={onClose}>✕</button>
        </div>
        <div className="modal__body">
          <p className="howto-intro">
            Fast offline reference for UK tax law — Acts, HMRC Manuals, and Tax Rates.
            All data is bundled locally; no internet connection required.
          </p>

          <h4 className="howto-heading">Content Types</h4>
          <table className="howto-table">
            <tbody>
              <tr>
                <td><span className="badge badge--irc">Act</span></td>
                <td>Income Tax Act 2007, Corporation Tax Act 2009, VATA 1994, and more — section-level detail with citation references.</td>
              </tr>
              <tr>
                <td><span className="badge badge--manual">Manual</span></td>
                <td>HMRC technical manuals (CTM, BIM, IHTM, PAYE, etc.) — guidance pages as published on gov.uk/hmrc-manuals.</td>
              </tr>
              <tr>
                <td><span className="badge badge--rate">Rate</span></td>
                <td>Income Tax, NIC, CGT, IHT, VAT, and Stamp Duty rates from 2017–18 to 2026–27.</td>
              </tr>
            </tbody>
          </table>

          <h4 className="howto-heading">Keyboard Shortcuts</h4>
          <table className="howto-table">
            <tbody>
              <tr>
                <td><Keys><kbd>↑</kbd> <kbd>↓</kbd></Keys></td>
                <td>Navigate results</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>F</kbd></Keys></td>
                <td>Focus search</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>K</kbd></Keys></td>
                <td>Open command palette</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>C</kbd></Keys></td>
                <td>Copy identifier of selected item</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>D</kbd></Keys></td>
                <td>Toggle favourite on selected item</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>1</kbd>–<kbd>6</kbd></Keys></td>
                <td>Switch section (Search / Rates / Manuals / Favourites / Collections / Settings)</td>
              </tr>
              <tr>
                <td><Keys><kbd>{Mod}</kbd><kbd>,</kbd></Keys></td>
                <td>Open Settings</td>
              </tr>
              <tr>
                <td><Keys><kbd>Esc</kbd></Keys></td>
                <td>Back / clear / close</td>
              </tr>
            </tbody>
          </table>

          <h4 className="howto-heading">Tips</h4>
          <ul className="howto-tips">
            <li>Drag the divider bar between the list and detail panes to resize them.</li>
            <li>Use <Keys><kbd>{Mod}</kbd><kbd>E</kbd></Keys> in Collections to export a collection as CSV.</li>
            <li>In Favourites, tap <strong>Select</strong> to enter multi-select mode — bulk export PDF, add to collection, or remove.</li>
            <li>Free plan: up to {FREE_FAVORITES_MAX} favourites and {FREE_COLLECTIONS_MAX} collections. Unlock unlimited with Premium.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal--wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">About Tax Snap (UK)</h3>
          <button className="modal__close" onClick={onClose}>✕</button>
        </div>
        <div className="modal__body">
          <p className="about__lede">
            A fast, offline reference for UK tax law — Acts, HMRC Manuals, and Tax Rates —
            built for tax advisers, accountants, and anyone who needs an answer at the desk
            rather than after a search-engine detour.
          </p>

          <h4 className="howto-heading">Why offline?</h4>
          <ul className="howto-tips">
            <li>
              <strong>Speed.</strong> The full dataset — 10,920 Act sections, 16,470 HMRC
              manual pages, and 222 Rate rows from 2017-18 to 2026-27 — lives on disk.
              FTS5 full-text search returns in milliseconds with no network round-trip.
            </li>
            <li>
              <strong>Privacy.</strong> Nothing you search, save, or note ever leaves your
              machine. No telemetry, no accounts, no cloud sync.
            </li>
            <li>
              <strong>Reliability.</strong> Works on a train, on a plane, during a client
              meeting with patchy Wi-Fi, or when gov.uk is down. The reference you need
              is always there.
            </li>
            <li>
              <strong>Stability.</strong> The data set is versioned with the app — a
              section you cited yesterday reads the same way tomorrow, regardless of any
              upstream redesigns to legislation.gov.uk or HMRC manuals.
            </li>
          </ul>

          <h4 className="howto-heading">Why a personal code-management tool?</h4>
          <ul className="howto-tips">
            <li>
              <strong>Favourites.</strong> Star the dozen sections, manual pages, and
              rates you reach for every week. Your shortlist is one keystroke away.
            </li>
            <li>
              <strong>Collections.</strong> Group provisions by matter, client, or topic —
              "Schedule A self-assessment", "BADR planning", "VAT registration" — then
              export the entire collection as CSV or PDF when you need to share or file.
            </li>
            <li>
              <strong>Private notes.</strong> Attach your own commentary to any section
              without altering the source. Notes travel with exports.
            </li>
            <li>
              <strong>Keyboard-first.</strong> ⌘F, ⌘K, ⌘D, ⌘1–6 — designed to stay out of
              your way while you read.
            </li>
          </ul>

          <h4 className="howto-heading">Data &amp; licensing</h4>
          <ul className="howto-tips">
            <li>
              Statutes from{" "}
              <span className="howto-keys">legislation.gov.uk</span> — UK Public General
              Acts (Income Tax Act 2007, Corporation Tax Act 2009, VATA 1994, TCGA 1992,
              IHTA 1984, and more).
            </li>
            <li>
              HMRC Manuals from{" "}
              <span className="howto-keys">gov.uk/hmrc-manuals</span> — BIM, EIM, CG,
              IHTM, CFM, PAYE, SAM, CIS, PIM, VATGPB.
            </li>
            <li>
              Rates compiled from HMRC publications and Autumn/Spring Budget documents.
            </li>
            <li>
              All public-sector content is licensed under the{" "}
              <strong>Open Government Licence v3.0</strong>. Contains public sector
              information licensed under that licence.
            </li>
          </ul>

          <h4 className="howto-heading">Open-source components</h4>
          <ul className="howto-tips">
            <li>Tauri 2 (MIT/Apache-2.0) — desktop runtime.</li>
            <li>React 19 + Vite (MIT) — interface.</li>
            <li>SQLite + FTS5 (public domain) — search engine.</li>
            <li>Inter, Atkinson Hyperlegible, iA Writer Quattro — OFL 1.1 typefaces.</li>
          </ul>

          <p className="about__disclaimer">
            Not affiliated with HM Revenue &amp; Customs, HM Treasury, or any branch of
            HM Government. For reference only — always verify with current HMRC guidance
            and consult a qualified tax adviser before acting on any provision shown here.
          </p>

          <p className="about__credit">
            Tax Snap (UK) · Version 1.0.0
          </p>
        </div>
      </div>
    </div>
  );
}
