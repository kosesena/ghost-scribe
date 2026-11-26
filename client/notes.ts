// Note actions on the Phase 8 store: edit a statement, add an addendum, sign. Signing posts to
// POST /api/notes and moves the visit to `signed` only after the server confirms the file was written
// (Req 7.14, 7.18). Pure logic stays in shared/note.ts.
import { addAddendum, addToPastNotes, editStatement, isSigned, signNote, type Section } from "../shared/note";
import type { Visit } from "../shared/schema";
import { reduceVisit } from "../shared/visit";
import { setNote, withVisit, type Store } from "./store";

export interface NoteActions {
  edit(section: Section, index: number, text: string): void;
  /** Resolves with an error message, or undefined when the note was saved. */
  sign(): Promise<string | undefined>;
  addendum(text: string): Promise<string | undefined>;
}

export interface NoteDeps {
  store: Store;
  fetch?: typeof fetch;
  now?: () => Date;
}

const REASON = {
  "not-ended": "The visit has not ended yet.",
  "no-record": "Choose the patient before signing.",
  "already-signed": "This note is already signed.",
} as const;

export function createNoteActions(deps: NoteDeps): NoteActions {
  const { store } = deps;
  const doFetch: typeof fetch = deps.fetch ?? ((...a) => fetch(...a));
  const nowIso = () => (deps.now?.() ?? new Date()).toISOString();

  async function save(visit: Visit, patientId: string, note: NonNullable<Visit["note"]>): Promise<string | undefined> {
    try {
      const res = await doFetch("/api/notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patientId, visitId: visit.id, note, turns: visit.turns }),
      });
      if (res.ok) return undefined;
      const body = (await res.json().catch(() => undefined)) as { error?: unknown } | undefined;
      const why = typeof body?.error === "string" ? body.error : `status ${res.status}`;
      return `The note was not saved: ${why}.`;
    } catch {
      return "The note was not saved: could not reach the server.";
    }
  }

  return {
    edit(section, index, text) {
      store.update((s) => (s.visit.note ? setNote(s, editStatement(s.visit.note, section, index, text)) : s));
    },

    async sign() {
      const { visit } = store.getState();
      if (!visit.note) return "There is no note to sign yet.";
      const prepared = signNote(visit, visit.note, nowIso());
      if (!prepared.ok) return REASON[prepared.reason];
      const failed = await save(visit, prepared.entry.patientId, prepared.entry.note);
      if (failed) return failed; // the note stays on screen and the visit stays `ended` (Req 7.18)
      store.update((s) => {
        if (s.visit.id !== visit.id || s.visit.state !== "ended") return s;
        const signed = { ...reduceVisit(s.visit, { type: "sign" }), note: prepared.entry.note };
        const record = s.records.find((r) => r.id === prepared.entry.patientId);
        const records = record ? s.records.map((r) => (r === record ? addToPastNotes(r, prepared.entry.note) : r)) : s.records;
        return { ...withVisit(s, signed), records };
      });
      return undefined;
    },

    async addendum(text) {
      const { visit } = store.getState();
      const note = visit.note;
      if (!note || !isSigned(note) || !visit.record) return "Only a signed note takes an addendum.";
      const next = addAddendum(note, nowIso(), text.trim());
      if (next === note) return "Write the addendum text first.";
      const failed = await save(visit, visit.record.id, next);
      if (failed) return failed;
      store.update((s) => (s.visit.id === visit.id ? setNote(s, next) : s));
      return undefined;
    },
  };
}
