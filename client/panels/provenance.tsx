// Provenance links (Req 5.8, 5.9): selecting a chart item marks its source turns; selecting a turn marks the
// chart items that cite it. One selection at a time, held above the panels so the transcript and the chart
// (which can sit in different places, including portals in the room) share it. Without a provider each
// panel falls back to a private selection and the two panels simply do not link.
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export type Selection =
  | { kind: "item"; key: string; turnIds: readonly string[] }
  | { kind: "turn"; id: string }
  | undefined;

export interface Provenance {
  selection: Selection;
  select(next: Selection): void;
}

const Ctx = createContext<Provenance | undefined>(undefined);

export function ProvenanceProvider({ children }: { children: ReactNode }) {
  const [selection, select] = useState<Selection>();
  const value = useMemo(() => ({ selection, select }), [selection]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useProvenance(): Provenance {
  const shared = useContext(Ctx);
  const [selection, select] = useState<Selection>();
  return shared ?? { selection, select };
}

/** Selecting the same thing again clears the selection. */
export function toggle(current: Selection, next: NonNullable<Selection>): Selection {
  if (!current || current.kind !== next.kind) return next;
  if (current.kind === "item" && next.kind === "item") return current.key === next.key ? undefined : next;
  if (current.kind === "turn" && next.kind === "turn") return current.id === next.id ? undefined : next;
  return next;
}

/** Inline reset so a button inside a list item or sentence keeps the panel's own look (and its focus ring). */
export const plainButton = {
  background: "none",
  border: 0,
  padding: 0,
  font: "inherit",
  color: "inherit",
  cursor: "pointer",
  textAlign: "left",
} as const;
