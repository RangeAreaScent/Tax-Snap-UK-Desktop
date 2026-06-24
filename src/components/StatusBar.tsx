import { useEffect, useState } from "react";
import { entityCounts } from "../api";
import type { EntityCounts } from "../types";

export function StatusBar() {
  const [counts, setCounts] = useState<EntityCounts | null>(null);

  useEffect(() => {
    entityCounts().then(setCounts).catch(() => {});
  }, []);

  return (
    <div className="status-bar">
      <span className="status-bar__app">Tax Snap (UK)</span>
      {counts && (
        <span className="status-bar__counts">
          {counts.statutes.toLocaleString()} Acts
          {" · "}
          {counts.manuals.toLocaleString()} Manual pages
          {" · "}
          {counts.rates.toLocaleString()} Rates
        </span>
      )}
    </div>
  );
}
