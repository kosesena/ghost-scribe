// What the rule table found, said in words on the wall screen (Claude Code, Sena 4 Dec: "when it shows the drug
// interactions it should say something; like this it is not understood"). One line per warning: the two drugs,
// the risk from the rule, the rule id and its severity. Derived only from the warnings, which the rule table
// produced; it decides nothing. Visual only (aria-hidden): the warning card carries the same text for assistive tech.
import type { PanelData } from "./types";

export function Interactions({ warnings }: { warnings: PanelData["warnings"] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="chart-ix" aria-hidden="true">
      {warnings.map((w) => (
        <div key={w.id} className={`chart-ix-row chart-ix-${w.severity}`}>
          <div className="chart-ix-head">
            <span className="chart-ix-badge">{w.severity === "high" ? "HIGH" : "MODERATE"}</span>
            <span className="chart-ix-rule">{w.ruleId}</span>
          </div>
          <div className="chart-ix-drugs">{w.drugs.join(" + ")}</div>
          <div className="chart-ix-risk">{w.risk}</div>
        </div>
      ))}
    </div>
  );
}
