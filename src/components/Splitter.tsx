import { useEffect, useRef } from "react";

const MIN_WIDTH = 320;
const MAX_WIDTH = 680;
const STORAGE_KEY = "taxsnapuk.listWidth";

function loadWidth(): number {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v) {
      const n = parseInt(v, 10);
      if (n >= MIN_WIDTH && n <= MAX_WIDTH) return n;
    }
  } catch {}
  return 380;
}

function applyWidth(w: number) {
  document.documentElement.style.setProperty("--list-width", `${w}px`);
}

export function Splitter() {
  const dragging = useRef(false);
  const startX = useRef(0);
  const startW = useRef(0);
  const elRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyWidth(loadWidth());
  }, []);

  function onMouseDown(e: React.MouseEvent) {
    dragging.current = true;
    startX.current = e.clientX;
    startW.current = parseInt(
      getComputedStyle(document.documentElement)
        .getPropertyValue("--list-width") || "380",
      10,
    );
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    elRef.current?.classList.add("splitter--dragging");
  }

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (!dragging.current) return;
      const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startW.current + (e.clientX - startX.current)));
      applyWidth(w);
    }
    function onMouseUp(e: MouseEvent) {
      if (!dragging.current) return;
      dragging.current = false;
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      elRef.current?.classList.remove("splitter--dragging");
      const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startW.current + (e.clientX - startX.current)));
      try { localStorage.setItem(STORAGE_KEY, String(w)); } catch {}
    }
    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
    return () => {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  return (
    <div
      ref={elRef}
      className="splitter"
      onMouseDown={onMouseDown}
    />
  );
}
