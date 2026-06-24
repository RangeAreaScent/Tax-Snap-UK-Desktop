import { useEffect, useState } from "react";
import {
  fetchManualPage,
  fetchRateById,
  fetchStatute,
} from "../api";
import { highlight } from "../highlight";
import { RecentStore } from "../recents";
import { exportItemPDF } from "../export";
import { toFavorite, useAppData } from "../state";
import type {
  ManualPageDetail,
  RateRow,
  SearchResult,
  StatuteDetail,
} from "../types";
import { AddToCollectionModal } from "./AddToCollectionModal";
import { NoteSection } from "./NoteSection";
import { CgtCalculator, RateHistoryStrip, SdltCalculator, TakeHomePayCalculator, VatCalculator } from "./RateExtras";
import { showToast } from "./Toaster";

interface Props {
  compositeKey: string | null;
  onSelect: (compositeKey: string) => void;
  onClose?: () => void;
  highlightQuery?: string;
}

type Loaded =
  | { kind: "statute"; data: StatuteDetail }
  | { kind: "manual";  data: ManualPageDetail }
  | { kind: "rate";    data: RateRow };

export function CodeDetailView({ compositeKey, onSelect, onClose, highlightQuery = "" }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const { isFavorite, toggleFavorite, notes } = useAppData();

  useEffect(() => {
    if (!compositeKey) {
      setLoaded(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    loadByKey(compositeKey)
      .then((d) => {
        if (!active) return;
        setLoaded(d);
        if (!d) {
          setError(`Not found: ${compositeKey}`);
        } else {
          RecentStore.add(toRecentItem(d, compositeKey));
        }
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [compositeKey]);

  async function copy(label: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied((c) => (c === label ? null : c)), 1600);
    } catch (e) {
      console.error("copy failed:", e);
    }
  }

  if (!compositeKey) {
    return <EmptyDetail />;
  }
  if (loading) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>Loading…</p>
      </div>
    );
  }
  if (error || !loaded) {
    return (
      <div className="detail-pane detail-pane--empty">
        <p>{error ?? "Not found."}</p>
      </div>
    );
  }

  const note = notes[compositeKey];
  const noteSuffix = note?.text ? `\n\nNote: ${note.text}` : "";

  async function doExportPDF(item: SearchResult) {
    try {
      if (await exportItemPDF(toFavorite(item), note?.text ?? "")) {
        showToast("PDF saved");
      }
    } catch (e) {
      showToast(`Export failed: ${e}`);
    }
  }

  const view = (() => {
    // ── Statute (Act section) ──
    if (loaded.kind === "statute") {
      const d = loaded.data;
      const asItem: SearchResult = {
        kind: "statute",
        id: compositeKey,
        data: {
          statuteId: d.statuteId,
          statuteShort: d.statuteShort,
          section: d.section,
          heading: d.heading,
          bodyExcerpt: "",
          shortCitation: d.shortCitation,
          popularName: d.popularName,
        },
      };
      const fullText =
        `${d.shortCitation} — ${d.heading}\n` +
        (d.popularName ? `Popular name: ${d.popularName}\n` : "") +
        `\n${d.body}\n` +
        `\nCitation: ${d.citation}` +
        (d.lastAmended ? `\nLast amended: ${d.lastAmended}` : "") +
        noteSuffix;
      return (
        <StatuteLayout
          d={d}
          fullText={fullText}
          copied={copied}
          copy={copy}
          fav={isFavorite(compositeKey)}
          onToggleFavorite={() => toggleFavorite(asItem)}
          onAddToCollection={() => setAdding(true)}
          onExportPDF={() => doExportPDF(asItem)}
          highlightQuery={highlightQuery}
          compositeKey={compositeKey}
        />
      );
    }

    // ── HMRC Manual page ──
    if (loaded.kind === "manual") {
      const d = loaded.data;
      const asItem: SearchResult = {
        kind: "manual",
        id: compositeKey,
        data: {
          pageId: d.pageId,
          manualCode: d.manualCode,
          heading: d.heading,
          bodyExcerpt: "",
          breadcrumb: d.breadcrumb,
        },
      };
      const relatedIds: string[] = d.relatedStatutes
        ? safeParseStringArray(d.relatedStatutes)
        : [];
      const fullText =
        `${d.pageId} — ${d.heading}\n` +
        (d.breadcrumb ? `${d.breadcrumb}\n` : "") +
        `\n${d.body}` +
        (relatedIds.length ? `\n\nRelated statutes: ${relatedIds.join(", ")}` : "") +
        (d.sourceUrl ? `\n\nSource: ${d.sourceUrl}` : "") +
        noteSuffix;
      return (
        <ManualLayout
          d={d}
          relatedIds={relatedIds}
          fullText={fullText}
          copied={copied}
          copy={copy}
          fav={isFavorite(compositeKey)}
          onToggleFavorite={() => toggleFavorite(asItem)}
          onAddToCollection={() => setAdding(true)}
          onExportPDF={() => doExportPDF(asItem)}
          onChipSelect={onSelect}
          highlightQuery={highlightQuery}
          compositeKey={compositeKey}
        />
      );
    }

    // ── Tax Rate ──
    const d = loaded.data;
    const asItem: SearchResult = {
      kind: "rate",
      id: compositeKey,
      data: d,
    };
    const fullText =
      `${d.rateType}: ${d.rateValue}\n` +
      `Tax Year: ${d.taxYear}\n` +
      `Area: ${d.taxArea}\n` +
      (d.threshold ? `Threshold: ${d.threshold}\n` : "") +
      (d.notes ? `Notes: ${d.notes}` : "") +
      noteSuffix;
    return (
      <RateLayout
        d={d}
        fullText={fullText}
        copied={copied}
        copy={copy}
        fav={isFavorite(compositeKey)}
        onToggleFavorite={() => toggleFavorite(asItem)}
        onAddToCollection={() => setAdding(true)}
        onExportPDF={() => doExportPDF(asItem)}
        compositeKey={compositeKey}
      />
    );
  })();

  return (
    <>
      {onClose && (
        <button className="detail-back" onClick={onClose} title="Back">
          ‹ Back
        </button>
      )}
      {view}
      {adding && loaded && (
        <AddToCollectionModal
          item={getAsItem(loaded, compositeKey)}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}

// ─────────────────────── Layouts ───────────────────────

function StatuteLayout(props: {
  d: StatuteDetail;
  fullText: string;
  copied: string | null;
  copy: (label: string, text: string) => void;
  fav: boolean;
  onToggleFavorite: () => void;
  onAddToCollection: () => void;
  onExportPDF: () => void;
  highlightQuery: string;
  compositeKey: string;
}) {
  const { d, fullText, copied, copy, fav, onToggleFavorite, onAddToCollection, onExportPDF, highlightQuery, compositeKey } = props;
  return (
    <div className="detail-pane">
      <DetailToolbar fav={fav} onToggleFavorite={onToggleFavorite} onAddToCollection={onAddToCollection} onExportPDF={onExportPDF} />
      <div className="detail-hero">
        <div className="detail-hero__code">{highlight(d.shortCitation, highlightQuery)}</div>
        <div className="detail-hero__desc">{highlight(d.heading, highlightQuery)}</div>
        {d.popularName && <span className="badge badge--popular">{d.popularName}</span>}
        <span className="badge badge--irc">Act</span>
      </div>
      <CopyButtons
        primary={["Copy Citation  " + d.shortCitation, d.citation]}
        secondary={["Copy Citation + Heading", `${d.shortCitation} — ${d.heading}`]}
        tertiary={["Copy Full Text", fullText]}
        copied={copied}
        copy={copy}
      />
      <div className="detail-section">
        <div className="detail-section__label">OSCOLA Citation</div>
        <div className="detail-citation">{d.citation}</div>
      </div>
      {d.lastAmended && (
        <div className="detail-section">
          <div className="detail-section__label">Last amended</div>
          <div className="detail-meta">{d.lastAmended}</div>
        </div>
      )}
      {(d.taxArea || d.part || d.chapter) && (
        <div className="detail-section">
          <div className="detail-section__label">Location</div>
          <div className="detail-meta">
            {[d.taxArea, d.part, d.chapter].filter(Boolean).join(" · ")}
          </div>
        </div>
      )}
      <div className="detail-section">
        <div className="detail-section__label">
          {d.statuteShort} — {d.statuteFull}
        </div>
        <div className="detail-body">{highlight(d.body, highlightQuery)}</div>
      </div>
      <NoteSection compositeKey={compositeKey} displayHeader={`${d.shortCitation} — ${d.heading}`} />
    </div>
  );
}

function ManualLayout(props: {
  d: ManualPageDetail;
  relatedIds: string[];
  fullText: string;
  copied: string | null;
  copy: (label: string, text: string) => void;
  fav: boolean;
  onToggleFavorite: () => void;
  onAddToCollection: () => void;
  onExportPDF: () => void;
  onChipSelect: (compositeKey: string) => void;
  highlightQuery: string;
  compositeKey: string;
}) {
  const { d, relatedIds, fullText, copied, copy, fav, onToggleFavorite, onAddToCollection, onExportPDF, onChipSelect, highlightQuery, compositeKey } = props;
  return (
    <div className="detail-pane">
      <DetailToolbar fav={fav} onToggleFavorite={onToggleFavorite} onAddToCollection={onAddToCollection} onExportPDF={onExportPDF} />
      <div className="detail-hero">
        <div className="detail-hero__code">{highlight(d.pageId, highlightQuery)}</div>
        <div className="detail-hero__desc">{highlight(d.heading, highlightQuery)}</div>
        {d.breadcrumb && <span className="badge badge--manual-breadcrumb">{d.breadcrumb}</span>}
        <span className="badge badge--manual">{d.manualCode}</span>
      </div>
      <CopyButtons
        primary={[`Copy  ${d.pageId}`, d.pageId]}
        secondary={["Copy ID + Heading", `${d.pageId} — ${d.heading}`]}
        tertiary={["Copy Full Text", fullText]}
        copied={copied}
        copy={copy}
      />
      {d.sourceUrl && (
        <div className="detail-actions">
          <a href={d.sourceUrl} target="_blank" rel="noreferrer" className="action-link action-link--primary">
            Open on HMRC
          </a>
        </div>
      )}
      <div className="detail-section">
        <div className="detail-section__label">
          HMRC {d.manualCode}
          {d.breadcrumb ? ` — ${d.breadcrumb}` : ""}
        </div>
        <div className="detail-body">{highlight(d.body, highlightQuery)}</div>
      </div>
      {relatedIds.length > 0 && (
        <ChipSection
          title="Related statutes"
          chips={relatedIds.map((id) => ({
            label: statuteChipLabel(id),
            compositeKey: `s:${id}`,
          }))}
          onChipSelect={onChipSelect}
        />
      )}
      <NoteSection compositeKey={compositeKey} displayHeader={`${d.pageId} — ${d.heading}`} />
    </div>
  );
}

function RateLayout(props: {
  d: RateRow;
  fullText: string;
  copied: string | null;
  copy: (label: string, text: string) => void;
  fav: boolean;
  onToggleFavorite: () => void;
  onAddToCollection: () => void;
  onExportPDF: () => void;
  compositeKey: string;
}) {
  const { d, fullText, copied, copy, fav, onToggleFavorite, onAddToCollection, onExportPDF, compositeKey } = props;
  return (
    <div className="detail-pane">
      <DetailToolbar fav={fav} onToggleFavorite={onToggleFavorite} onAddToCollection={onAddToCollection} onExportPDF={onExportPDF} />
      <div className="detail-hero">
        <div className="detail-hero__code">{d.rateValue}</div>
        <div className="detail-hero__desc">{d.rateType}</div>
        {d.taxArea && <span className="badge badge--rate">{d.taxArea}</span>}
        <span className="badge badge--fy">{d.taxYear}</span>
      </div>
      <CopyButtons
        primary={["Copy Rate", d.rateValue]}
        secondary={["Copy Type + Rate", `${d.rateType}: ${d.rateValue}`]}
        tertiary={["Copy Full Detail", fullText]}
        copied={copied}
        copy={copy}
      />
      {d.threshold && (
        <div className="detail-section">
          <div className="detail-section__label">Threshold</div>
          <div className="detail-citation">{d.threshold}</div>
        </div>
      )}
      {d.notes && (
        <div className="detail-section">
          <div className="detail-section__label">Notes</div>
          <div className="detail-body">{d.notes}</div>
        </div>
      )}
      {(d.taxArea === "Income Tax" || d.taxArea === "NIC") && (
        <TakeHomePayCalculator taxYear={d.taxYear} />
      )}
      {d.taxArea === "SDLT" && <SdltCalculator taxYear={d.taxYear} />}
      {d.taxArea === "VAT" && <VatCalculator taxYear={d.taxYear} />}
      {d.taxArea === "CGT" && <CgtCalculator taxYear={d.taxYear} />}
      <RateHistoryStrip rateType={d.rateType} taxArea={d.taxArea} currentYear={d.taxYear} />
      <NoteSection compositeKey={compositeKey} displayHeader={`${d.rateType} · ${d.taxYear}`} />
    </div>
  );
}

// ─────────────────────── Shared UI ───────────────────────

function DetailToolbar({
  fav,
  onToggleFavorite,
  onAddToCollection,
  onExportPDF,
}: {
  fav: boolean;
  onToggleFavorite: () => void;
  onAddToCollection: () => void;
  onExportPDF: () => void;
}) {
  return (
    <div className="detail-toolbar">
      <button className="detail-toolbar__btn" onClick={onExportPDF} title="Export as PDF">
        ⬇ PDF
      </button>
      <button className="detail-toolbar__btn" onClick={onAddToCollection} title="Add to collection">
        📁⁺
      </button>
      <button
        className={`detail-toolbar__btn${fav ? " star-btn--on" : ""}`}
        onClick={onToggleFavorite}
        title={fav ? "Remove from favorites" : "Add to favorites"}
      >
        {fav ? "★" : "☆"}
      </button>
    </div>
  );
}

function CopyButtons({
  primary,
  secondary,
  tertiary,
  copied,
  copy,
}: {
  primary: [string, string];
  secondary: [string, string];
  tertiary: [string, string];
  copied: string | null;
  copy: (label: string, text: string) => void;
}) {
  return (
    <div className="copy-group">
      <button className="copy-btn" onClick={() => copy(primary[0], primary[1])}>
        {copied === primary[0] ? "✓ Copied" : primary[0]}
      </button>
      <button className="copy-btn" onClick={() => copy(secondary[0], secondary[1])}>
        {copied === secondary[0] ? "✓ Copied" : secondary[0]}
      </button>
      <button className="copy-btn" onClick={() => copy(tertiary[0], tertiary[1])}>
        {copied === tertiary[0] ? "✓ Copied" : tertiary[0]}
      </button>
    </div>
  );
}

function ChipSection({
  title,
  chips,
  onChipSelect,
}: {
  title: string;
  chips: Array<{ label: string; compositeKey: string }>;
  onChipSelect: (compositeKey: string) => void;
}) {
  return (
    <div className="detail-section">
      <div className="detail-section__label">{title}</div>
      <div className="chip-row">
        {chips.map((c) => (
          <button
            key={c.compositeKey}
            className="chip"
            onClick={() => onChipSelect(c.compositeKey)}
            title={c.compositeKey}
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ─────────────────────── Helpers ───────────────────────

/** UK statute_id shape: "ita2007-s35" → "ITA 2007, s 35" (short citation) */
function statuteChipLabel(id: string): string {
  // Fallback: just show the id with a § prefix on the section part
  const dashIdx = id.indexOf("-s");
  if (dashIdx >= 0) {
    const section = id.slice(dashIdx + 2); // strip "-s"
    return `§ ${section}`;
  }
  return id;
}

function safeParseStringArray(json: string): string[] {
  try {
    const parsed = JSON.parse(json);
    if (Array.isArray(parsed)) return parsed.filter((s) => typeof s === "string");
  } catch {
    // ignore
  }
  return [];
}

async function loadByKey(key: string): Promise<Loaded | null> {
  const colon = key.indexOf(":");
  if (colon < 0) return null;
  const prefix = key.slice(0, colon);
  const value  = key.slice(colon + 1);

  if (prefix === "s") {
    const d = await fetchStatute(value);
    return d ? { kind: "statute", data: d } : null;
  }
  if (prefix === "m") {
    const d = await fetchManualPage(value);
    return d ? { kind: "manual", data: d } : null;
  }
  if (prefix === "r") {
    const d = await fetchRateById(value);
    return d ? { kind: "rate", data: d } : null;
  }
  return null;
}

function toRecentItem(loaded: Loaded, compositeKey: string) {
  switch (loaded.kind) {
    case "statute": {
      const d = loaded.data;
      return { id: compositeKey, kind: "statute" as const, primaryNumber: d.shortCitation, headlineText: d.heading, secondaryText: d.popularName ?? "", parentForm: null };
    }
    case "manual": {
      const d = loaded.data;
      return { id: compositeKey, kind: "manual" as const, primaryNumber: d.pageId, headlineText: d.heading, secondaryText: d.manualCode, parentForm: null };
    }
    case "rate": {
      const d = loaded.data;
      return { id: compositeKey, kind: "rate" as const, primaryNumber: `${d.rateValue} · ${d.taxYear}`, headlineText: d.rateType, secondaryText: d.taxArea, parentForm: null };
    }
  }
}

function getAsItem(loaded: Loaded, key: string): SearchResult {
  switch (loaded.kind) {
    case "statute": {
      const d = loaded.data;
      return { kind: "statute", id: key, data: { statuteId: d.statuteId, statuteShort: d.statuteShort, section: d.section, heading: d.heading, bodyExcerpt: "", shortCitation: d.shortCitation, popularName: d.popularName } };
    }
    case "manual": {
      const d = loaded.data;
      return { kind: "manual", id: key, data: { pageId: d.pageId, manualCode: d.manualCode, heading: d.heading, bodyExcerpt: "", breadcrumb: d.breadcrumb } };
    }
    case "rate": {
      return { kind: "rate", id: key, data: loaded.data };
    }
  }
}

// ── EmptyDetail ──

function EmptyDetail() {
  const isMac = navigator.platform.toLowerCase().includes("mac");
  const mod = isMac ? "⌘" : "Ctrl";
  return (
    <div className="detail-pane detail-pane--empty">
      <div className="detail-empty">
        <p className="detail-empty__title">Select an item to view details</p>
        <ul className="detail-empty__keys">
          <li><kbd>↑</kbd><kbd>↓</kbd> Navigate results</li>
          <li><kbd>{mod}F</kbd> Focus search</li>
          <li><kbd>{mod}C</kbd> Copy identifier</li>
          <li><kbd>{mod}D</kbd> Toggle favourite</li>
          <li><kbd>{mod}1</kbd>–<kbd>6</kbd> Switch section</li>
          <li><kbd>{mod},</kbd> Settings</li>
          <li><kbd>{mod}K</kbd> Command palette</li>
          <li><kbd>Esc</kbd> Back / clear</li>
        </ul>
      </div>
    </div>
  );
}
