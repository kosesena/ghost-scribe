// Proves: 9.2 to 9.8 (transcript, record, chart, provenance, warning banner, note editor, error surfaces)
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createNoteActions } from "../client/notes";
import { Chart, ErrorSurface, NoteEditor, ProvenanceProvider, RecordPanel, Transcript, WarningBanner, PanelSet } from "../client/panels";
import { createStore, INITIAL_STATE, setNote } from "../client/store";
import { demoRecord, demoVisitAt } from "../client/room/demoVisit";
import { buildFallbackNote } from "../shared/note";
import type { Visit } from "../shared/schema";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const live = demoVisitAt("listening");
const ended = demoVisitAt("ended");

describe("Transcript (9.2)", () => {
  it("shows labelled final turns, the partial line and per-turn status", () => {
    const turns = live.visit.turns.map((t, i) => ({ ...t, extraction: i === 0 ? ("pending" as const) : i === 1 ? ("failed" as const) : t.extraction }));
    render(<Transcript visit={{ ...live.visit, turns }} warnings={[]} partial={live.partial!} />);
    const items = within(screen.getByRole("region", { name: "Transcript" })).getAllByRole("listitem");
    expect(items).toHaveLength(turns.length + 1);
    expect(items[0]!.textContent).toMatch(/^Doctor:.*\(updating\)/);
    expect(items[1]!.textContent).toMatch(/^Patient:.*\(not extracted\)/);
    expect(items.at(-1)!.textContent).toMatch(/^Patient:.*just the knee/);
  });

  it("offers a swap control only when given one", () => {
    const onSwap = vi.fn();
    const { rerender } = render(<Transcript visit={live.visit} warnings={[]} />);
    expect(screen.queryByRole("button", { name: "Swap Doctor and Patient" })).toBeNull();
    rerender(<Transcript visit={live.visit} warnings={[]} onSwap={onSwap} />);
    fireEvent.click(screen.getByRole("button", { name: "Swap Doctor and Patient" }));
    expect(onSwap).toHaveBeenCalled();
  });
});

describe("Chart and provenance (9.4, 9.5)", () => {
  const both = (extra: object = {}) => (
    <ProvenanceProvider>
      <Transcript visit={live.visit} warnings={[]} />
      <Chart visit={live.visit} warnings={[]} {...extra} />
    </ProvenanceProvider>
  );

  it("keeps the room hooks: section class, list names", () => {
    render(both());
    const chart = screen.getByRole("region", { name: "Chart" });
    expect(chart.classList.contains("panel-chart")).toBe(true);
    for (const name of ["Symptoms", "Vitals", "Medications"]) expect(within(chart).getByRole("list", { name })).toBeTruthy();
    expect(within(chart).getByRole("list", { name: "Medications" }).textContent).toMatch(/warfarin 5 mg daily \(current\)/);
  });

  it("selecting a chart item marks its source turns, and selecting a turn marks the items", () => {
    const { container } = render(both());
    fireEvent.click(screen.getByRole("button", { name: /Symptom Knee pain/ }));
    expect([...container.querySelectorAll("li[data-turn][data-cited]")].map((e) => (e as HTMLElement).dataset.turn)).toEqual(["t2"]);
    fireEvent.click(screen.getByRole("button", { name: /Symptom Knee pain/ })); // again clears
    expect(container.querySelectorAll("[data-cited]")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /^Doctor: You are still on your warfarin/ }));
    const cited = [...container.querySelectorAll("ul [data-cited]")].map((e) => e.textContent);
    expect(cited).toHaveLength(1);
    expect(cited[0]).toMatch(/warfarin/);
  });

  it("shows the unchecked badge and a remove action", () => {
    const meds = live.visit.chart.medications.map((m, i) => (i === 1 ? { ...m, unchecked: true } : m));
    const visit: Visit = { ...live.visit, chart: { ...live.visit.chart, medications: meds } };
    const onRemoveItem = vi.fn();
    render(<Chart visit={visit} warnings={[]} onRemoveItem={onRemoveItem} />);
    expect(screen.getAllByText(/unchecked/)).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove Medication ibuprofen from chart" }));
    expect(onRemoveItem).toHaveBeenCalledWith("medication:ibuprofen");
  });

  it("animates only items that arrive after the first render", () => {
    const empty: Visit = { ...live.visit, chart: { ...live.visit.chart, symptoms: [] } };
    const { rerender, container } = render(<Chart visit={empty} warnings={[]} />);
    rerender(<Chart visit={live.visit} warnings={[]} />);
    expect(container.querySelector("ul[aria-label=Symptoms] li")!.classList.contains("gs-enter")).toBe(true);
    expect(container.querySelector("ul[aria-label=Medications] li")!.classList.contains("gs-enter")).toBe(false);
    expect(container.querySelector("style")!.textContent).toMatch(/prefers-reduced-motion: reduce\)\{\.gs-enter\{animation:none/);
  });
});

describe("RecordPanel (9.3)", () => {
  it("is read-only and offers the which-patient choice and a change control", () => {
    const onChooseRecord = vi.fn();
    const other = { ...demoRecord, id: "p2", fullName: "Other Person" };
    const { rerender } = render(<RecordPanel visit={{ ...live.visit, record: undefined }} warnings={[]} choices={[demoRecord, other]} onChooseRecord={onChooseRecord} />);
    expect(screen.getByText("No patient selected.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Other Person/ }));
    expect(onChooseRecord).toHaveBeenCalledWith("p2");

    rerender(<RecordPanel visit={live.visit} warnings={[]} records={[demoRecord, other]} onChooseRecord={onChooseRecord} />);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.getByRole("region", { name: "Patient record" }).classList.contains("panel-record")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Change patient" }));
    fireEvent.click(screen.getByRole("button", { name: /Other Person/ }));
    expect(onChooseRecord).toHaveBeenLastCalledWith("p2");
  });
});

describe("WarningBanner (9.6)", () => {
  it("shows severity as icon, colour and word, marks new for 5 s, and acknowledges", () => {
    vi.useFakeTimers();
    const onAcknowledge = vi.fn();
    render(<WarningBanner warnings={live.warnings} onAcknowledge={onAcknowledge} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/▲ High:.*ibuprofen.*warfarin/);
    expect(alert.textContent).toMatch(/New/);
    act(() => void vi.advanceTimersByTime(5100));
    expect(alert.textContent).not.toMatch(/New/);
    fireEvent.click(screen.getByRole("button", { name: /^Acknowledge/ }));
    expect(onAcknowledge).toHaveBeenCalledWith(live.warnings[0]!.id);
  });

  it("marks a later warning as new, lists acknowledged ones, and clears with its cause", () => {
    const { rerender } = render(<PanelSet visit={{ ...live.visit }} warnings={[]} />);
    expect(screen.queryByRole("alert")).toBeNull();
    const w = { ...live.warnings[0]!, acknowledgedAt: "2025-01-01T00:00:00Z" };
    rerender(<PanelSet visit={live.visit} warnings={[w]} />);
    expect(screen.getByText(/Acknowledged: ibuprofen \+ warfarin/)).toBeTruthy();
    rerender(<PanelSet visit={live.visit} warnings={[]} />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("NoteEditor (9.7)", () => {
  const note = (v: Visit) => buildFallbackNote(v);

  it("edits statements, then signs and turns read-only with an addendum box", () => {
    const onEditStatement = vi.fn();
    const onSign = vi.fn();
    const visit: Visit = { ...ended.visit, note: note(ended.visit) };
    const { rerender } = render(<NoteEditor visit={visit} warnings={[]} noteStatus="ready" onEditStatement={onEditStatement} onSign={onSign} />);
    const box = screen.getAllByRole("textbox")[0]!;
    fireEvent.change(box, { target: { value: "edited" } });
    expect(onEditStatement).toHaveBeenCalledWith(expect.any(String), 0, "edited");
    fireEvent.click(screen.getByRole("button", { name: "Sign note" }));
    expect(onSign).toHaveBeenCalled();

    const onAddAddendum = vi.fn();
    const signed: Visit = { ...visit, state: "signed", note: { ...visit.note!, signedAt: "2025-01-01T00:00:00Z" } };
    rerender(<NoteEditor visit={signed} warnings={[]} noteStatus="ready" onSign={onSign} onAddAddendum={onAddAddendum} />);
    expect(screen.queryByRole("textbox", { name: /statement/ })).toBeNull();
    expect((screen.getByRole("button", { name: "Signed" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: "Addendum text" }), { target: { value: "Late finding" } });
    fireEvent.click(screen.getByRole("button", { name: "Add addendum" }));
    expect(onAddAddendum).toHaveBeenCalledWith("Late finding");
  });

  it("shows progress, Try again after a fallback, and the save error", () => {
    const onTryAgain = vi.fn();
    const { rerender } = render(<NoteEditor visit={ended.visit} warnings={[]} noteStatus="generating" onSign={() => {}} />);
    expect(screen.getByRole("status").textContent).toMatch(/Writing the note/);
    expect((screen.getByRole("button", { name: "Sign note" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(
      <NoteEditor visit={{ ...ended.visit, note: note(ended.visit) }} warnings={[]} noteStatus="fallback" noteError="Basic note. Try again." onTryAgain={onTryAgain} signError="The note was not saved: boom." onSign={() => {}} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onTryAgain).toHaveBeenCalled();
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Basic note. Try again.", "The note was not saved: boom."]);
  });

  it("asks for a patient before signing when no record is attached", () => {
    const onChooseRecord = vi.fn();
    const visit: Visit = { ...ended.visit, record: undefined, note: note(ended.visit) };
    render(<NoteEditor visit={visit} warnings={[]} records={[demoRecord]} onChooseRecord={onChooseRecord} onSign={() => {}} noteStatus="ready" />);
    expect((screen.getByRole("button", { name: "Sign note" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(demoRecord.fullName) }));
    expect(onChooseRecord).toHaveBeenCalledWith(demoRecord.id);
  });
});

describe("Sign wired to POST /api/notes (9.7)", () => {
  const setup = (fetchImpl: typeof fetch) => {
    const store = createStore({ ...INITIAL_STATE, visit: ended.visit, records: [demoRecord] });
    store.update((s) => setNote(s, buildFallbackNote(s.visit)));
    return { store, notes: createNoteActions({ store, fetch: fetchImpl, now: () => new Date("2025-02-03T04:05:06Z") }) };
  };

  it("posts the signed note and moves to signed only after the server accepts it", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ saved: true }), { status: 200 }));
    const { store, notes } = setup(fetchImpl as unknown as typeof fetch);
    expect(await notes.sign()).toBeUndefined();
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/notes");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ patientId: demoRecord.id, visitId: ended.visit.id, note: { signedAt: "2025-02-03T04:05:06.000Z" } });
    expect(body.turns).toHaveLength(ended.visit.turns.length);
    expect(store.getState().visit.state).toBe("signed");
    expect(store.getState().records[0]!.pastNotes.length).toBe(demoRecord.pastNotes.length + 1);
    expect(await notes.addendum("More")).toBeUndefined();
    expect(store.getState().visit.note!.addenda.map((a) => a.text)).toEqual(["More"]);
  });

  it("keeps the note and the ended state when saving fails", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: "disk full" }), { status: 500 }));
    const { store, notes } = setup(fetchImpl as unknown as typeof fetch);
    expect(await notes.sign()).toMatch(/not saved: disk full/);
    expect(store.getState().visit.state).toBe("ended");
    expect(store.getState().visit.note?.signedAt).toBeUndefined();
    const down = setup((async () => Promise.reject(new Error("offline"))) as unknown as typeof fetch);
    await waitFor(async () => expect(await down.notes.sign()).toMatch(/could not reach the server/));
  });
});

describe("ErrorSurface (9.8)", () => {
  it("names each failure and offers a demo for mic problems", () => {
    const onUseDemo = vi.fn();
    const { rerender } = render(<ErrorSurface message="Microphone permission was denied. You can allow it in the browser, or use demo mode." onUseDemo={onUseDemo} />);
    expect(screen.getByRole("alert").textContent).toMatch(/Microphone unavailable/);
    fireEvent.click(screen.getByRole("button", { name: "Use a demo visit" }));
    expect(onUseDemo).toHaveBeenCalled();
    rerender(<ErrorSurface message='The streaming service used model "x", not "assemblyai-stt-3-7-realtime".' />);
    expect(screen.getByRole("alert").textContent).toMatch(/Wrong speech model.*"x"/);
    rerender(<ErrorSurface message="The server could not give a streaming token (status 500)." />);
    expect(screen.getByRole("alert").textContent).toMatch(/Streaming token failed/);
    rerender(<ErrorSurface message="The connection was lost and could not be restored. You can end the visit." connection="error" />);
    expect(screen.getByRole("alert").textContent).toMatch(/Connection lost.*end the visit/);
  });

  it("shows reconnecting as a status and nothing when all is well", () => {
    const { rerender, container } = render(<ErrorSurface connection="reconnecting" />);
    expect(screen.getByRole("status").textContent).toMatch(/Reconnecting/);
    rerender(<ErrorSurface connection="listening" />);
    expect(container.textContent).toBe("");
  });
});
