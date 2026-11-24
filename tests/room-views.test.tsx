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
    expect(screen.getByText(/Maria Lindqvist, 67/)).toBeTruthy();
    expect(screen.getByText(/ibuprofen \+ warfarin|ibuprofen \+ warfarin/)).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Note" })).toBeNull();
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
