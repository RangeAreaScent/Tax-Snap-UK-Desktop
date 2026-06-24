import { useEffect } from "react";

export function useListKeyNav<T extends { code: string }>(
  items: T[],
  selectedCode: string | null,
  onSelect: (code: string) => void,
) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (items.length === 0) return;

      // Phase C guard — yield to cmdk when open
      if (document.querySelector("[cmdk-root]")) return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      const inEditable = tag === "input" || tag === "textarea";

      if (e.key === "ArrowDown") {
        if (inEditable) {
          e.preventDefault();
          target?.blur();
          onSelect(items[0].code);
          return;
        }
        e.preventDefault();
        const idx = items.findIndex((i) => i.code === selectedCode);
        const next = idx < 0 ? 0 : Math.min(idx + 1, items.length - 1);
        onSelect(items[next].code);
      } else if (e.key === "ArrowUp") {
        if (inEditable) return;
        e.preventDefault();
        const idx = items.findIndex((i) => i.code === selectedCode);
        const next = idx <= 0 ? 0 : idx - 1;
        onSelect(items[next].code);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, selectedCode, onSelect]);

  // Use dataset iteration to avoid CSS special-char issues in compositeKeys (s:, m:, r: prefixes)
  useEffect(() => {
    if (!selectedCode) return;
    const rows = document.querySelectorAll("[data-code]");
    for (const row of rows) {
      if ((row as HTMLElement).dataset.code === selectedCode) {
        (row as HTMLElement).scrollIntoView({ block: "nearest" });
        break;
      }
    }
  }, [selectedCode]);
}
