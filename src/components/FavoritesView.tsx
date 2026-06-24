import { useState, useMemo } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { useListKeyNav } from "../hooks/useListKeyNav";
import { useAppData } from "../state";
import { exportCollectionPDF } from "../export";
import { showToast } from "./Toaster";
import type { Collection, CollectionItem, Favorite } from "../types";

interface Props {
  selectedKey: string | null;
  onSelect: (compositeKey: string) => void;
}

export function FavoritesView({ selectedKey, onSelect }: Props) {
  const { favorites, removeFavorite, collections, bulkAddToCollection } = useAppData();
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [showBulkAdd, setShowBulkAdd] = useState(false);

  const navItems = useMemo(
    () => favorites.map((f) => ({ code: f.compositeKey })),
    [favorites],
  );
  useListKeyNav(selecting ? [] : navItems, selectedKey, onSelect);

  function togglePick(key: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function enterSelect() {
    setSelecting(true);
    setPicked(new Set());
  }

  function exitSelect() {
    setSelecting(false);
    setPicked(new Set());
  }

  async function handleRemove() {
    if (picked.size === 0) return;
    const yes = await ask(
      `Remove ${picked.size} favourite${picked.size === 1 ? "" : "s"}? This cannot be undone.`,
      { title: "Remove Favourites", kind: "warning" },
    );
    if (!yes) return;
    for (const key of picked) removeFavorite(key);
    exitSelect();
  }

  async function handleExport() {
    if (picked.size === 0) return;
    const items = favorites.filter((f) => picked.has(f.compositeKey)) as CollectionItem[];
    const synthetic: Collection = {
      id: "__bulk__",
      name: `Selection (${picked.size})`,
      iconSymbol: "★",
      createdAt: Date.now(),
      items,
    };
    const ok = await exportCollectionPDF(synthetic, {});
    if (ok) showToast(`Exported ${picked.size} item${picked.size === 1 ? "" : "s"}`);
  }

  const pickedItems = favorites.filter((f) => picked.has(f.compositeKey)) as CollectionItem[];

  return (
    <div className="list-pane">
      <div className="pane-header">
        <h2 className="pane-header__title">Favorites</h2>
        {selecting ? (
          <div className="multisel-bar">
            <span className="multisel-bar__count">{picked.size} selected</span>
            <button
              className="icon-btn"
              title="Add to collection"
              disabled={picked.size === 0}
              onClick={() => picked.size > 0 && setShowBulkAdd(true)}
            >📁</button>
            <button
              className="icon-btn"
              title="Export PDF"
              disabled={picked.size === 0}
              onClick={handleExport}
            >📄</button>
            <button
              className="icon-btn icon-btn--danger"
              title={`Remove ${picked.size} selected`}
              disabled={picked.size === 0}
              onClick={handleRemove}
            >🗑</button>
            <button className="icon-btn" title="Cancel" onClick={exitSelect}>✕</button>
          </div>
        ) : (
          <>
            <span className="pane-header__count">{favorites.length}</span>
            {favorites.length > 0 && (
              <button className="pane-header__btn" onClick={enterSelect}>Select</button>
            )}
          </>
        )}
      </div>
      <div className="list-scroll">
        {favorites.length === 0 && (
          <div className="state-msg">
            <p className="state-msg__title">No favorites yet</p>
            <p>Tap the ☆ on any search result to save it here.</p>
          </div>
        )}
        {favorites.map((fav) => (
          <FavoriteRow
            key={fav.compositeKey}
            fav={fav}
            selected={fav.compositeKey === selectedKey}
            selecting={selecting}
            checked={picked.has(fav.compositeKey)}
            onSelect={() => selecting ? togglePick(fav.compositeKey) : onSelect(fav.compositeKey)}
            onRemove={() => removeFavorite(fav.compositeKey)}
          />
        ))}
      </div>
      {showBulkAdd && (
        <BulkAddToCollectionModal
          items={pickedItems}
          collections={collections}
          onAdd={(collectionId) => {
            bulkAddToCollection(collectionId, pickedItems);
            showToast(`Added ${pickedItems.length} item${pickedItems.length === 1 ? "" : "s"} to collection`);
            setShowBulkAdd(false);
            exitSelect();
          }}
          onClose={() => setShowBulkAdd(false)}
        />
      )}
    </div>
  );
}

function FavoriteRow({
  fav,
  selected,
  selecting,
  checked,
  onSelect,
  onRemove,
}: {
  fav: Favorite;
  selected: boolean;
  selecting: boolean;
  checked: boolean;
  onSelect: () => void;
  onRemove: () => void;
}) {
  const badge =
    fav.kind === "statute"
      ? { label: "Act", cls: "irc" }
      : fav.kind === "manual"
      ? { label: "Manual", cls: "manual" }
      : { label: "Rate", cls: "rate" };

  return (
    <div
      className={`code-row${selected ? " code-row--selected" : ""}${checked ? " code-row--checked" : ""}`}
      data-code={fav.compositeKey}
      onClick={onSelect}
      role="button"
      tabIndex={0}
    >
      {selecting && (
        <div className="code-row__checkbox">
          <input type="checkbox" readOnly checked={checked} tabIndex={-1} />
        </div>
      )}
      <div className="code-row__main">
        <div className="code-row__top">
          <span className="code-row__code">{fav.primaryNumber}</span>
          <span className={`badge badge--${badge.cls}`}>{badge.label}</span>
        </div>
        <div className="code-row__desc">{fav.headlineText}</div>
        {fav.secondaryText && (
          <div className="code-row__chapter">{fav.secondaryText}</div>
        )}
      </div>
      {!selecting && (
        <button
          className="star-btn star-btn--on"
          title="Remove from favorites"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          ★
        </button>
      )}
    </div>
  );
}

function BulkAddToCollectionModal({
  items,
  collections,
  onAdd,
  onClose,
}: {
  items: CollectionItem[];
  collections: import("../types").Collection[];
  onAdd: (collectionId: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal__header">
          <h3 className="modal__title">Add {items.length} item{items.length === 1 ? "" : "s"} to collection</h3>
          <button className="modal__close" onClick={onClose}>✕</button>
        </div>
        {collections.length === 0 ? (
          <p className="modal-empty">No collections yet — create one first.</p>
        ) : (
          <div className="pick-list">
            {collections.map((c) => (
              <button
                key={c.id}
                className="pick-row"
                onClick={() => onAdd(c.id)}
              >
                <span className="pick-row__icon">{c.iconSymbol}</span>
                <span className="pick-row__name">{c.name}</span>
                <span className="pick-row__count">{c.items.length}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
