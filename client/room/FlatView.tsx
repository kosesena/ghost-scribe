// Flat fallback view (Req 11.12, 11.14): the same panels in a plain grid. Never imports three.
import { LobbyPanel, PanelSet, type PanelData } from "../panels";

export function FlatView(props: PanelData) {
  return (
    <div className="flat-view" data-view="flat" style={{ display: "grid", gap: 12, padding: 16, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
      {(props.onBegin || props.checkIn) && props.visit.state === "idle" && (
        <section aria-label="Reception">
          <LobbyPanel {...props} />
        </section>
      )}
      <PanelSet {...props} />
    </div>
  );
}
