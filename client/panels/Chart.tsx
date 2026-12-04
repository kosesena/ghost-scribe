import { useRef, type ReactNode } from "react";
import { CHIEF_COMPLAINT_KEY, medicationKey, symptomKey, vitalKey } from "../../shared/chart";
import { Interactions } from "./DrugWeb";
import { GuardPills } from "./GuardPills";
import { plainButton, toggle, useProvenance } from "./provenance";
import type { PanelData } from "./types";

// Light entry animation for items that arrive after the first render. Switched off by reduced motion.
const ENTER_CSS = `@keyframes gs-enter{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.gs-enter{animation:gs-enter .35s ease-out both}
@media (prefers-reduced-motion: reduce){.gs-enter{animation:none}}
.chart-ix{display:none}
.chart-col-h{font-size:.75em;letter-spacing:.12em;text-transform:uppercase;margin:8px 0 2px;opacity:.7}`;

/**
 * The chart view is derived only from the merged chart (Req 5.10). The only state is which keys were there at
 * the first render, so later arrivals can animate; it never feeds back into the chart.
 */
export function Chart({ visit, onRemoveItem, dropped, warnings, interactions = false }: PanelData & { interactions?: boolean }) {
  const c = visit.chart;
  const { selection, select } = useProvenance();
  const initial = useRef<Set<string> | null>(null);
  const late = useRef(new Set<string>());
  const keys = [
    ...(c.chiefComplaint ? [CHIEF_COMPLAINT_KEY] : []),
    ...c.symptoms.map(symptomKey),
    ...c.vitals.map(vitalKey),
    ...c.medications.map(medicationKey),
  ];
  if (!initial.current) initial.current = new Set(keys);
  for (const k of keys) if (!initial.current.has(k)) late.current.add(k);

  const cites = (turnIds: readonly string[]) => selection?.kind === "turn" && turnIds.includes(selection.id);
  const item = (key: string, turnIds: readonly string[], label: string, body: ReactNode, extra?: ReactNode) => {
    const selected = selection?.kind === "item" && selection.key === key;
    return (
      <>
        <button
          type="button"
          style={plainButton}
          aria-pressed={selected}
          aria-label={`${label}. Show source in transcript`}
          onClick={() => select(toggle(selection, { kind: "item", key, turnIds }))}
        >
          {body}
        </button>
        {extra}
        {onRemoveItem && (
          <button
            type="button"
            style={{ ...plainButton, marginLeft: 6, opacity: 0.7 }}
            aria-label={`Remove ${label} from chart`}
            onClick={() => onRemoveItem(key)}
          >
            ×
          </button>
        )}
      </>
    );
  };
  const rowProps = (key: string, turnIds: readonly string[]) => ({
    "data-cited": cites(turnIds) ? "true" : undefined,
    className: late.current.has(key) ? "gs-enter" : undefined,
    style: cites(turnIds) ? { background: "#fff3c4" } : undefined,
  });

  const cc = c.chiefComplaint;
  return (
    <section aria-label="Chart" className="panel panel-chart">
      <style>{ENTER_CSS}</style>
      <h2>Chart</h2>
      <GuardPills dropped={dropped} />
      {/* Four boxes on the wall (Sena, 4 Dec: "split the board in four, the most important in each"): the record
          is the first, then complaint, vitals, and medicines with what the rule table found. */}
      <div className="chart-cols">
      <div className="chart-col">
      <h3 className="chart-col-h">Complaint</h3>
      {cc ? (
        <p {...rowProps(CHIEF_COMPLAINT_KEY, cc.sourceTurnIds)}>
          {item(CHIEF_COMPLAINT_KEY, cc.sourceTurnIds, `Chief complaint ${cc.text}`, <>Chief complaint: {cc.text}</>)}
        </p>
      ) : (
        <p>Chief complaint: none yet</p>
      )}
      <ul aria-label="Symptoms">
        {c.symptoms.map((s) => {
          const key = symptomKey(s);
          return (
            <li key={key} {...rowProps(key, s.sourceTurnIds)}>
              {item(key, s.sourceTurnIds, `Symptom ${s.name}`, <>{s.name}{s.duration ? `, ${s.duration}` : ""}</>)}
            </li>
          );
        })}
      </ul>
      </div>
      <div className="chart-col">
      <h3 className="chart-col-h">Vitals</h3>
      <ul aria-label="Vitals">
        {c.vitals.map((v) => {
          const key = vitalKey(v);
          return (
            <li key={key} {...rowProps(key, v.sourceTurnIds)}>
              {item(key, v.sourceTurnIds, `Vital ${v.kind} ${v.value}`, <>{v.kind}: {v.value}</>)}
            </li>
          );
        })}
      </ul>
      </div>
      <div className="chart-col chart-col-meds">
      <h3 className="chart-col-h">Medicines</h3>
      <ul aria-label="Medications">
        {c.medications.map((m) => {
          const key = medicationKey(m);
          return (
            <li key={key} {...rowProps(key, m.sourceTurnIds)}>
              {item(
                key,
                m.sourceTurnIds,
                `Medication ${m.name}`,
                <>{m.name}{m.dose ? ` ${m.dose}` : ""} ({m.status})</>,
                m.unchecked ? (
                  <span data-badge="unchecked" title="Not in the drug dictionary, so not checked for interactions" style={{ marginLeft: 6, fontSize: "0.85em", fontWeight: 600 }}>
                    {" "}unchecked
                  </span>
                ) : undefined,
              )}
            </li>
          );
        })}
      </ul>
      {interactions && <Interactions warnings={warnings} />}
      </div>
      </div>
    </section>
  );
}
