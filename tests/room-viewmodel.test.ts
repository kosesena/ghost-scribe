// Proves: 9.11 (view model per visit state, partial-over-final bubbles, reduced-motion cut, easing)
import { describe, expect, it } from "vitest";
import { demoPartial, demoVisitAt } from "../client/room/demoVisit";
import { MOVE_SECONDS, SHOTS, easeInOutCubic, moveDone, poseAt, startMove } from "../client/room/shots";
import { roomViewModel, shotFor } from "../client/room/viewModel";

const vm = (state: "idle" | "listening" | "ended" | "signed", withPartial = false) => {
  const d = demoVisitAt(state);
  return roomViewModel({ visit: d.visit, warnings: d.warnings, ...(withPartial ? { partial: demoPartial } : {}) });
};

describe("roomViewModel", () => {
  it("idle is the lobby, with nothing raised or shown", () => {
    // firedRules (Claude Code, Sena 24 Nov): the Rule Room lights the drawer of each warning's rule.
    expect(vm("idle")).toEqual({ shot: "lobby", patient: "absent", bubbles: {}, warningVisible: false, firedRules: expect.any(Array), noteRaised: false });
  });

  it("listening is the live shot with the warning, bubbles and last speaker", () => {
    const m = vm("listening");
    expect(m.shot).toBe("live");
    expect(m.warningVisible).toBe(true);
    expect(m.noteRaised).toBe(false);
    expect(m.bubbles.doctor).toEqual({ text: expect.stringContaining("134 over 82"), partial: false });
    expect(m.bubbles.patient).toEqual({ text: expect.stringContaining("every morning"), partial: false });
    expect(m.activeSpeaker).toBe("doctor");
    expect(m.firedRules.length).toBeGreaterThan(0); // the drawer of every warning's rule lights in the Rule Room
  });

  it("a partial turn wins over the last final turn of the same speaker only", () => {
    const m = vm("listening", true);
    expect(m.bubbles.patient).toEqual({ text: demoPartial.text, partial: true });
    expect(m.bubbles.doctor?.partial).toBe(false);
    expect(m.activeSpeaker).toBe("patient");
  });

  it("an empty partial does not replace the final turn", () => {
    const d = demoVisitAt("listening");
    const m = roomViewModel({ visit: d.visit, warnings: d.warnings, partial: { speaker: "patient", text: "  " } });
    expect(m.bubbles.patient?.partial).toBe(false);
  });

  it("ended and signed are the note shot with the sheet raised and no bubbles", () => {
    for (const s of ["ended", "signed"] as const) {
      const m = vm(s);
      expect(m).toMatchObject({ shot: "note", noteRaised: true, bubbles: {} });
      expect(m.activeSpeaker).toBeUndefined();
    }
  });

  it("the patient is absent when idle, entering on a listening visit and seated once it ends", () => {
    expect(["idle", "listening", "ended", "signed"].map((s) => vm(s as never).patient)).toEqual(["absent", "entering", "seated", "seated"]);
  });

  it("the profile card follows the open record and is gone when idle or detached", () => {
    expect(vm("idle").profileCard).toBeUndefined();
    expect(vm("listening").profileCard).toEqual({
      name: "Maria Lindqvist",
      age: 67,
      medications: ["warfarin 5 mg daily", "lisinopril 10 mg daily"],
      allergies: ["penicillin (rash)"],
    });
    const d = demoVisitAt("listening");
    const { record: _record, ...detached } = d.visit;
    expect(roomViewModel({ visit: detached, warnings: d.warnings }).profileCard).toBeUndefined();
  });

  it("no warnings hides the warning", () => {
    const d = demoVisitAt("listening");
    expect(roomViewModel({ visit: d.visit, warnings: [] }).warningVisible).toBe(false);
  });

  it("after the visit ends the warning stays only while it is unacknowledged", () => {
    const d = demoVisitAt("ended");
    expect(roomViewModel({ visit: d.visit, warnings: d.warnings }).warningVisible).toBe(true);
    const acked = d.warnings.map((w) => ({ ...w, acknowledgedAt: "2026-01-01T00:00:00Z" }));
    expect(roomViewModel({ visit: d.visit, warnings: acked }).warningVisible).toBe(false);
    expect(roomViewModel({ visit: demoVisitAt("listening").visit, warnings: acked }).warningVisible).toBe(true);
  });

  it("shotFor covers every state", () => {
    expect(["idle", "listening", "ended", "signed"].map((s) => shotFor(s as never))).toEqual(["lobby", "live", "note", "note"]);
  });
});

describe("shots", () => {
  it("ease runs 0 to 1, clamped and monotonic", () => {
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.3)).toBeLessThan(easeInOutCubic(0.7));
  });

  it("a normal move glides from the start pose to the shot", () => {
    const move = startMove(SHOTS.lobby, "live", 10, false);
    expect(poseAt(move, 10)).toEqual(SHOTS.lobby);
    const mid = poseAt(move, 10 + MOVE_SECONDS / 2);
    expect(mid.position.x).toBeCloseTo((SHOTS.lobby.position.x + SHOTS.live.position.x) / 2);
    expect(moveDone(move, 10 + MOVE_SECONDS / 2)).toBe(false);
    expect(poseAt(move, 10 + MOVE_SECONDS)).toEqual(SHOTS.live);
    expect(moveDone(move, 10 + MOVE_SECONDS)).toBe(true);
  });

  it("reduced motion cuts at once", () => {
    const move = startMove(SHOTS.lobby, "note", 5, true);
    expect(poseAt(move, 5)).toEqual(SHOTS.note);
    expect(moveDone(move, 5)).toBe(true);
  });

  it("a request mid-move starts from the current pose", () => {
    const first = startMove(SHOTS.lobby, "live", 0, false);
    const here = poseAt(first, 0.3);
    const second = startMove(here, "note", 0.3, false);
    expect(poseAt(second, 0.3)).toEqual(here);
    expect(poseAt(second, 0.3 + MOVE_SECONDS + 0.01)).toEqual(SHOTS.note);
  });
});
