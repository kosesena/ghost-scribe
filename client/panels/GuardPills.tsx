import { useEffect, useRef, useState } from "react";
import type { DroppedItem, DroppedReason } from "../../shared/chart";

/** How long a dropped item stays on screen (Req 14.1). */
export const GUARD_MS = 6000;

export function reasonText(reason: DroppedReason): string {
  return reason === "unsupported-evidence" ? "quote not in that turn" : "not said in this visit";
}

export function droppedLabel(d: DroppedItem): string {
  const i = d.item as unknown as Record<string, unknown>;
  if (d.section === "vitals") return `${String(i.kind)}: ${String(i.value)}`;
  return String(d.section === "chiefComplaint" ? i.text : i.name);
}

interface Shown {
  id: number;
  label: string;
  reason: DroppedReason;
}

/**
 * Items `filterPatch` dropped, as struck-through pills for 6 seconds with the reason (Req 14.1). A view of the
 * debug list only: nothing here reaches the chart. Items dropped before this panel mounted are not shown.
 */
export function GuardPills({ dropped }: { dropped: readonly DroppedItem[] | undefined }) {
  const list = dropped ?? [];
  const seen = useRef(list.length);
  const nextId = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const [shown, setShown] = useState<Shown[]>([]);

  useEffect(() => {
    if (list.length < seen.current) {
      seen.current = list.length; // a new visit starts with no pills (Req 14.4)
      setShown([]);
      return;
    }
    const added = list.slice(seen.current).map((d) => ({ id: nextId.current++, label: droppedLabel(d), reason: d.reason }));
    seen.current = list.length;
    if (added.length === 0) return;
    setShown((s) => [...s, ...added]);
    const ids = new Set(added.map((a) => a.id));
    const t = setTimeout(() => {
      timers.current.delete(t);
      setShown((s) => s.filter((p) => !ids.has(p.id)));
    }, GUARD_MS);
    timers.current.add(t);
  }, [list.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const all = timers.current;
    return () => all.forEach(clearTimeout);
  }, []);

  return (
    <div aria-live="polite" data-guard="">
      {shown.map((p) => (
        <span
          key={p.id}
          data-reason={p.reason}
          style={{ display: "inline-block", margin: "2px 6px 2px 0", padding: "1px 8px", border: "1px solid #999", borderRadius: 12 }}
        >
          <s>{p.label}</s> <span>{reasonText(p.reason)}</span>
        </span>
      ))}
    </div>
  );
}
