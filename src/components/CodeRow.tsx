import type { SearchResult } from "../types";

interface Props {
  item: SearchResult;
  selected: boolean;
  favorite: boolean;
  onSelect: () => void;
  onToggleFavorite: () => void;
}

export function CodeRow({
  item,
  selected,
  favorite,
  onSelect,
  onToggleFavorite,
}: Props) {
  const { badgeLabel, badgeClass, primary, headline, secondary } = present(item);

  return (
    <div
      className={`code-row${selected ? " code-row--selected" : ""}`}
      data-code={item.id}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <div className="code-row__main">
        <div className="code-row__top">
          <span className="code-row__code">{primary}</span>
          <span className={`badge badge--${badgeClass}`}>{badgeLabel}</span>
        </div>
        <div className="code-row__desc">{headline}</div>
        {secondary && <div className="code-row__chapter">{secondary}</div>}
      </div>
      <button
        className={`star-btn${favorite ? " star-btn--on" : ""}`}
        title={favorite ? "Remove from favorites" : "Add to favorites"}
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
      >
        {favorite ? "★" : "☆"}
      </button>
    </div>
  );
}

interface Presented {
  badgeLabel: string;
  badgeClass: string;
  primary: string;
  headline: string;
  secondary: string;
}

function present(item: SearchResult): Presented {
  switch (item.kind) {
    case "statute":
      return {
        badgeLabel: "Act",
        badgeClass: "irc",
        primary: item.data.shortCitation,
        headline: item.data.heading,
        secondary: item.data.popularName ?? "",
      };
    case "manual":
      return {
        badgeLabel: "Manual",
        badgeClass: "manual",
        primary: item.data.pageId,
        headline: item.data.heading,
        secondary: item.data.manualCode + (item.data.breadcrumb ? " · " + item.data.breadcrumb : ""),
      };
    case "rate":
      return {
        badgeLabel: "Rate",
        badgeClass: "rate",
        primary: `${item.data.rateValue} · ${item.data.taxYear}`,
        headline: item.data.rateType,
        secondary: item.data.taxArea,
      };
  }
}
