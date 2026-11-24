// Proves: 9.12 (FlatView and ViewHost: panels present, roles and names, remembered switch, fallback)
// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { demoVisitAt } from "../client/room/demoVisit";
import { FlatView } from "../client/room/FlatView";
import { VIEW_KEY, ViewHost, readView } from "../client/room/ViewHost";

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("FlatView", () => {
  it("shows every live panel with a role and name", () => {
    const d = demoVisitAt("listening");
    render(<FlatView visit={d.visit} warnings={d.warnings} />);
    for (const name of ["Transcript", "Chart", "Patient record", "Medication warnings"]) {
      expect(screen.getByRole(name === "Medication warnings" ? "alert" : "region", { name })).toBeTruthy();
    }
    expect(screen.getByRole("region", { name: "Patient record" }).textContent).toMatch(/Maria Lindqvist, 67/);
    expect(screen.getByText(/ibuprofen \+ warfarin|ibuprofen \+ warfarin/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Note" })).toBeNull();
  });

  it("shows the profile card after the record, with a silhouette and no image, and not when idle", () => {
    const d = demoVisitAt("listening");
    const { unmount } = render(<FlatView visit={d.visit} warnings={d.warnings} />);
    const card = screen.getByRole("region", { name: "Patient profile" });
    expect(card.textContent).toMatch(/Maria Lindqvist/);
    expect(card.textContent).toMatch(/Medications: warfarin 5 mg daily, lisinopril 10 mg daily/);
    expect(card.textContent).toMatch(/Allergies: penicillin \(rash\)/);
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector(".gs-silhouette")?.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("region", { name: "Patient record" }).compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(screen.getByRole("alert")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    const idle = demoVisitAt("idle");
    render(<FlatView visit={idle.visit} warnings={idle.warnings} />);
    expect(screen.queryByRole("region", { name: "Patient profile" })).toBeNull();
  });

  it("the card follows a change of record", () => {
    const d = demoVisitAt("listening");
    const other = { ...d.visit, record: { ...d.visit.record!, id: "p2", fullName: "Jonas Berg", age: 54, medications: [], allergies: [] } };
    const { rerender } = render(<FlatView visit={d.visit} warnings={d.warnings} />);
    rerender(<FlatView visit={other} warnings={d.warnings} />);
    const card = screen.getByRole("region", { name: "Patient profile" });
    expect(card.textContent).toMatch(/Jonas Berg, 54/);
    expect(card.textContent).toMatch(/Medications: none/);
  });

  it("shows the demo picker when idle and the note when ended", () => {
    const idle = demoVisitAt("idle");
    const { unmount } = render(<FlatView visit={idle.visit} warnings={idle.warnings} />);
    expect(screen.getByRole("region", { name: "Demo visits" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    unmount();
    const ended = demoVisitAt("ended");
    render(<FlatView visit={ended.visit} warnings={ended.warnings} />);
    expect(screen.getByRole("region", { name: "Note" })).toBeTruthy();
  });
});

describe("ViewHost", () => {
  it("defaults to the room view and falls back to flat with a notice when WebGL is missing", async () => {
    const d = demoVisitAt("listening");
    const { container } = render(<ViewHost visit={d.visit} warnings={d.warnings} />);
    expect(container.querySelector("[data-view=room]")).toBeTruthy();
    await waitFor(() => expect(container.querySelector("[data-view=flat]")).toBeTruthy());
    expect(screen.getByRole("status").textContent).toMatch(/no WebGL/);
    expect(localStorage.getItem(VIEW_KEY)).toBeNull(); // a fallback does not overwrite the choice
  });

  it("remembers the hand-picked view", async () => {
    const d = demoVisitAt("listening");
    localStorage.setItem(VIEW_KEY, "flat");
    expect(readView()).toBe("flat");
    const { container } = render(<ViewHost visit={d.visit} warnings={d.warnings} />);
    expect(container.querySelector("[data-view=flat]")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Switch to room view" }));
    expect(localStorage.getItem(VIEW_KEY)).toBe("room");
    await waitFor(() => expect(container.querySelector("[data-view=flat]")).toBeTruthy()); // jsdom: no WebGL
    expect(screen.getByRole("button", { name: "Switch to room view" })).toBeTruthy();
  });
});
