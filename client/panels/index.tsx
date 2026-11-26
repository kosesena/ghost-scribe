import { Chart } from "./Chart";
import { DemoPicker, ProfileCard } from "./Lobby";
import { NoteEditor } from "./NoteEditor";
import { RecordPanel } from "./RecordPanel";
import { Transcript } from "./Transcript";
import type { PanelData } from "./types";
import { WarningBanner } from "./WarningBanner";

export { Chart, NoteEditor, RecordPanel, Transcript, WarningBanner, DemoPicker, ProfileCard };
export { CheckIn, kiroLineFor } from "./CheckIn";
export { LobbyPanel } from "./Lobby";
export { ErrorSurface } from "./ErrorSurface";
export { RecordedDemoNotice } from "./RecordedDemoNotice";
export { ProvenanceProvider } from "./provenance";
export type { PanelData } from "./types";

/** Panels in DOM reading order (design 12.5): transcript, chart, record, profile card, warning, note. */
export function PanelSet(props: PanelData) {
  return (
    <>
      <DemoPicker {...props} />
      <Transcript {...props} />
      <Chart {...props} />
      <RecordPanel {...props} />
      <ProfileCard {...props} />
      {props.warnings.length > 0 && <WarningBanner {...props} />}
      <NoteEditor {...props} />
    </>
  );
}
