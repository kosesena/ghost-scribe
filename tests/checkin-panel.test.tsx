// Proves: 9.47 and 9.48 (CheckIn panel by role and name, wired to the pipeline check-in actions; Begin hidden
// while the stage is outside; the panel sits in the room's 2D greeting overlay next to the demo picker)
// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { useState } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { INITIAL_CHECKIN, CHOICE_LINE, WELCOME_LINE, reduceCheckIn } from "../shared/checkin";
import type { CheckInState, IdCard, PatientRecord } from "../shared/schema";
import { CheckIn, LobbyPanel, type PanelData } from "../client/panels";
import { ControlBar } from "../client/room/ControlBar";
import { FlatView } from "../client/room/FlatView";
import { RoomView } from "../client/room/RoomView";
import { roomViewModel } from "../client/room/viewModel";
import { demoVisitAt } from "../client/room/demoVisit";

afterEach(cleanup);
const idle = demoVisitAt("idle");

function rec(id: string, fullName: string, idNumber: string, birthDate: string): PatientRecord {
  return {
    synthetic: true, id, fullName, birthDate, idNumber, appointment: { doctor: "Dr. A", room: "Room 1" }, age: 40,
    conditions: [], medications: [], allergies: [], pastNotes: [],
  };
}
const A = rec("a", "Maria Lindqvist", "SYN-1", "1959-01-10");
const B = rec("b", "Tomas Okafor", "SYN-2", "1981-01-15");
const C = rec("c", "Maria Lindqvist", "SYN-3", "1959-01-10");
const card = (label: string, idNumber: string, fullName: string, birthDate: string): IdCard => ({ synthetic: true, label, idNumber, fullName, birthDate });
const CARDS = [card("Maria card", "SYN-1", "Maria Lindqvist", "1959-01-10"), card("Nobody card", "SYN-99", "No One", "2000-01-01")];

/** The panel wired to the same pure reducer the pipeline actions use. */
function Wired({ records, start = INITIAL_CHECKIN, cardsError, children }: { records: PatientRecord[]; start?: CheckInState; cardsError?: string; children?: (d: PanelData) => React.ReactNode }) {
  const [s, setS] = useState(start);
  const data: PanelData = {
    visit: idle.visit,
    warnings: [],
    records,
    checkIn: {
      state: s,
      cards: CARDS,
      ...(cardsError ? { cardsError } : {}),
      onEnter: () => setS((x) => reduceCheckIn(x, { type: "enter" })),
      onOpenScan: () => setS((x) => reduceCheckIn(x, { type: "openScan" })),
      onScanCard: (c) => setS((x) => reduceCheckIn(x, { type: "scan", card: c, records })),
      onChoose: (id) => setS((x) => reduceCheckIn(x, { type: "choose", recordId: id, records })),
      onNotThisPatient: () => setS((x) => reduceCheckIn(x, { type: "detach" })),
    },
  };
  return <>{children ? children(data) : <CheckIn {...data} />}</>;
}

describe("CheckIn panel", () => {
  it("outside: Kiro's line is a polite status, Enter the clinic is offered, nothing else", () => {
    render(<Wired records={[A, B]} />);
    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toMatch(/Enter the clinic/);
    expect(screen.queryByRole("button", { name: "Scan ID card" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Enter the clinic" }));
    expect(screen.getByRole("status").textContent).toBe(WELCOME_LINE);
    expect(screen.queryByRole("button", { name: "Enter the clinic" })).toBeNull();
  });

  it("Scan ID card lists the cards by label; a single match greets by name", () => {
    render(<Wired records={[A, B]} start={{ stage: "inside", scanning: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan ID card" }));
    const list = screen.getByRole("list", { name: "ID cards" });
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(["Maria card", "Nobody card"]);
    fireEvent.click(screen.getByRole("button", { name: "Maria card" }));
    expect(screen.getByRole("status").textContent).toBe("Welcome, Maria Lindqvist. Dr. A, Room 1.");
    expect(screen.getByRole("button", { name: "Not this patient" })).toBeTruthy();
  });

  it("an ambiguous card asks which patient and the choice checks that patient in", () => {
    render(<Wired records={[A, C, B]} start={{ stage: "inside", scanning: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan ID card" }));
    fireEvent.click(screen.getByRole("button", { name: "Nobody card" }));
    expect(screen.getByRole("status").textContent).toBe(CHOICE_LINE);
    const group = screen.getByRole("group", { name: "Which patient?" });
    expect(within(group).getAllByRole("button")).toHaveLength(3); // no match: every record is offered
    fireEvent.click(within(group).getByRole("button", { name: "Tomas Okafor" }));
    expect(screen.getByRole("status").textContent).toMatch(/Welcome, Tomas Okafor/);
    expect(screen.queryByRole("group", { name: "Which patient?" })).toBeNull();
  });

  it("Not this patient clears the result and Scan ID card returns", () => {
    render(<Wired records={[A, B]} start={{ stage: "inside", scanning: false }} />);
    fireEvent.click(screen.getByRole("button", { name: "Scan ID card" }));
    fireEvent.click(screen.getByRole("button", { name: "Maria card" }));
    fireEvent.click(screen.getByRole("button", { name: "Not this patient" }));
    expect(screen.getByRole("status").textContent).toBe(WELCOME_LINE);
    expect(screen.getByRole("button", { name: "Scan ID card" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Not this patient" })).toBeNull();
  });

  it("hides Scan ID card when the cards failed to load", () => {
    render(<Wired records={[A]} start={{ stage: "inside", scanning: false }} cardsError="bad" />);
    expect(screen.queryByRole("button", { name: "Scan ID card" })).toBeNull();
  });

  it("renders nothing without check-in data or once a visit runs", () => {
    const { container, rerender } = render(<CheckIn visit={idle.visit} warnings={[]} />);
    expect(container.innerHTML).toBe("");
    const live = demoVisitAt("listening");
    rerender(<CheckIn visit={live.visit} warnings={[]} checkIn={{ state: INITIAL_CHECKIN, cards: CARDS }} />);
    expect(container.innerHTML).toBe("");
  });

  it("has no camera, file input or OCR", () => {
    const { container } = render(<Wired records={[A]} start={{ stage: "inside", scanning: true }} />);
    expect(container.querySelector("input[type=file], video")).toBeNull();
  });
});

describe("Begin and the check-in stage", () => {
  const bar = (stage?: "outside" | "inside") =>
    render(<ControlBar state="idle" {...(stage ? { stage } : {})} view="flat" onToggleView={() => {}} connection="c" onBegin={() => {}} />);

  it("the control bar hides Begin while outside and shows it inside", () => {
    bar("outside");
    expect(screen.queryByRole("button", { name: "Begin" })).toBeNull();
    cleanup();
    bar("inside");
    expect(screen.getByRole("button", { name: "Begin" })).toBeTruthy();
    cleanup();
    bar();
    expect(screen.getByRole("button", { name: "Begin" })).toBeTruthy();
  });

  it("the lobby panel hides Begin visit while outside", () => {
    const data = { visit: idle.visit, warnings: [], onBegin: () => {} };
    const { rerender } = render(<LobbyPanel {...data} checkIn={{ state: INITIAL_CHECKIN, cards: CARDS }} />);
    expect(screen.queryByRole("button", { name: "Begin visit" })).toBeNull();
    rerender(<LobbyPanel {...data} checkIn={{ state: { stage: "inside", scanning: false }, cards: CARDS }} />);
    expect(screen.getByRole("button", { name: "Begin visit" })).toBeTruthy();
  });

  it("the flat view shows the check-in panel before the demo picker", () => {
    render(<FlatView visit={idle.visit} warnings={[]} onBegin={() => {}} checkIn={{ state: INITIAL_CHECKIN, cards: CARDS }} />);
    const checkIn = screen.getByRole("region", { name: "Check-in" });
    const [demos] = screen.getAllByRole("region", { name: "Demo visits" }) as [HTMLElement]; // the flat view already lists it twice
    expect(checkIn.compareDocumentPosition(demos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("room greeting overlay", () => {
  // Sena, 26 Nov: in the room, reception is a game-style dialogue with Kiro (the flat view keeps the panel).
  it("shows Kiro's dialogue with numbered choices once the visitor is inside", async () => {
    const scene = { canvas: document.createElement("canvas"), slots: undefined, setModel() {}, setShot() {}, setView() {}, dispose() {}, portrait: () => undefined };
    const load = (async () => ({ ok: true as const, scene: { start: (_h: HTMLElement, o: { onEnter?: () => void }) => { setTimeout(() => o.onEnter?.(), 0); return scene; } } })) as never;
    const model = roomViewModel({ visit: idle.visit, warnings: [] });
    render(<RoomView visit={idle.visit} warnings={[]} model={model} load={load} onFallback={() => {}} checkIn={{ state: { stage: "inside", scanning: false }, cards: CARDS }} />);
    const dialog = await screen.findByRole("dialog", { name: "Kiro at reception" });
    fireEvent.click(within(dialog).getByRole("status")); // skip the typing
    fireEvent.click(await within(dialog).findByRole("button", { name: "Happy Halloween, Kiro!" }));
    fireEvent.click(within(dialog).getByRole("status"));
    expect(await within(dialog).findByRole("button", { name: "Meet today's patients" })).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Show me around first" })).toBeTruthy();
  });
});
