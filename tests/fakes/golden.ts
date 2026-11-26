// The facts a demo golden file keeps (Req 8.7), read from a store. Shared by the golden test and the static demo test.
import type { Store } from "../../client/store";
import { selectRecord, selectWarnings } from "../../client/store";
import type { DemoGolden } from "../../shared/demo";

/** The facts the golden file keeps (Req 8.7): names and values, never ids or times. */
export function summarise(store: Store): DemoGolden {
  const s = store.getState();
  const { chart, note } = s.visit;
  const notes = (list: readonly { text: string }[] | undefined) => (list ?? []).map((x) => x.text);
  return {
    record: selectRecord(s)?.fullName ?? "",
    chart: {
      ...(chart.chiefComplaint ? { chiefComplaint: chart.chiefComplaint.text } : {}),
      symptoms: chart.symptoms.map((x) => ({ name: x.name, ...(x.duration ? { duration: x.duration } : {}) })),
      vitals: chart.vitals.map((x) => ({ kind: x.kind, value: x.value })),
      medications: chart.medications.map((m) => ({
        name: m.name,
        ...(m.canonical ? { canonical: m.canonical } : {}),
        ...(m.dose ? { dose: m.dose } : {}),
        status: m.status,
        unchecked: m.unchecked,
      })),
    },
    warnings: selectWarnings(s).map((w) => ({ kind: w.kind, severity: w.severity, ruleId: w.ruleId, drugs: w.drugs })),
    note: {
      subjective: notes(note?.subjective),
      objective: notes(note?.objective),
      plan: notes(note?.plan),
      warnings: (note?.warnings ?? []).map((w) => ({ ruleId: w.ruleId, stillOnPlan: w.stillOnPlan ?? false })),
    },
  };
}

