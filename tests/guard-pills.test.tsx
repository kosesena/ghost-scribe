// Proves: Req 14.1 to 14.5 (dropped items shown for 6 s as struck-through pills with the reason)
// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Chart } from "../client/panels";
import { GUARD_MS } from "../client/panels/GuardPills";
import { filterPatch, type DroppedItem } from "../shared/chart";
import type { Turn } from "../shared/schema";
import { demoVisitAt } from "../client/room/demoVisit";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const visit = demoVisitAt("listening").visit;
const turns: Turn[] = [{ id: "t1", order: 1, speaker: "patient", rawSpeakerLabel: "B", text: "My knee hurts", startMs: 0, extraction: "done" }];
const ev = (sourceTurnIds: string[], evidence: string) => ({ sourceTurnIds, evidence });

function dropsFor(): DroppedItem[] {
  return filterPatch(
    {
      symptoms: [{ name: "chest pain", ...ev(["t1"], "chest pain") }, { name: "ghost", ...ev(["t99"], "ghost") }],
      vitals: [{ kind: "hr", value: "90", ...ev(["t1"], "90") }],
    },
    turns,
  ).dropped;
}

describe("GuardPills (Req 14)", () => {
  it("shows a new drop for 6 s, struck through, with the reason, then removes it", () => {
    vi.useFakeTimers();
    const { rerender, container } = render(<Chart visit={visit} warnings={[]} dropped={[]} />);
    const drops = dropsFor();
    expect(drops.map((d) => d.reason)).toEqual(["unsupported-evidence", "unknown-turn", "unsupported-evidence"]);
    rerender(<Chart visit={visit} warnings={[]} dropped={drops} />);
    const pills = container.querySelectorAll("[data-guard] [data-reason]");
    expect(pills).toHaveLength(3);
    expect(pills[0]!.querySelector("s")!.textContent).toBe("chest pain");
    expect(pills[0]!.textContent).toContain("quote not in that turn");
    expect(pills[1]!.textContent).toContain("not said in this visit");
    expect(pills[2]!.querySelector("s")!.textContent).toBe("hr: 90");
    const region = container.querySelector("[data-guard]")!;
    expect(region.getAttribute("aria-live")).toBe("polite");
    expect(region.closest("[role=alert]")).toBeNull();
    act(() => void vi.advanceTimersByTime(GUARD_MS - 1));
    expect(container.querySelectorAll("[data-guard] [data-reason]")).toHaveLength(3);
    act(() => void vi.advanceTimersByTime(1));
    expect(container.querySelectorAll("[data-guard] [data-reason]")).toHaveLength(0);
  });

  it("does not show items dropped before it mounted, and clears on a new visit", () => {
    vi.useFakeTimers();
    const drops = dropsFor();
    const { rerender, container } = render(<Chart visit={visit} warnings={[]} dropped={drops} />);
    expect(container.querySelectorAll("[data-reason]")).toHaveLength(0);
    rerender(<Chart visit={visit} warnings={[]} dropped={[...drops, drops[0]!]} />);
    expect(container.querySelectorAll("[data-reason]")).toHaveLength(1);
    rerender(<Chart visit={visit} warnings={[]} dropped={[]} />);
    expect(container.querySelectorAll("[data-reason]")).toHaveLength(0);
  });

  it("keeps the chart's own hooks and adds nothing to the chart", () => {
    const { container } = render(<Chart visit={visit} warnings={[]} dropped={dropsFor()} />);
    expect(container.querySelector("section.panel.panel-chart")).toBeTruthy();
    expect(screen.queryByText("chest pain")).toBeNull();
  });
});
