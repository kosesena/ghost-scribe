// Panel slots, sizes and styles for the room (design 12.1, 12.3, 12.4, 12.5). Pure: no three import.
// A slot is a container div that lives on a CSS3D object; React portals a panel into it.
import { BAR_HEIGHT, PANEL_FONT_PX } from "./layout";
import type { ShotName } from "./viewModel";

export interface PanelSlots {
  lobby: HTMLElement;
  transcript: HTMLElement;
  chart: HTMLElement;
  record: HTMLElement;
  warning: HTMLElement;
  note: HTMLElement;
}
export type SlotName = keyof PanelSlots;

/** Shot that shows each slot. The live shot already frames every panel but the lobby and the note sheet. */
export const SLOT_SHOT: Record<SlotName, ShotName> = {
  lobby: "lobby",
  transcript: "live",
  chart: "live",
  record: "live",
  warning: "live",
  note: "note",
};

/** The shot for the panel that holds `target`, if any (keyboard focus moves the camera there). */
export function shotForTarget(slots: PanelSlots, target: EventTarget | null): ShotName | undefined {
  if (!target || typeof (target as Node).nodeType !== "number") return undefined;
  for (const name of Object.keys(slots) as SlotName[]) {
    if (slots[name].contains(target as Node)) return SLOT_SHOT[name];
  }
  return undefined;
}

const TEAL = "#0e6b63";
const INK = "#1f2a2e";

export const ROOM_CSS = `
.gs-bar{position:fixed;top:0;left:0;right:0;height:${BAR_HEIGHT}px;box-sizing:border-box;z-index:1000;display:flex;align-items:center;gap:10px;padding:0 16px;background:#fafbfa;border-bottom:1px solid #d5dbd7;color:${INK};font:14px/1.2 system-ui,sans-serif;white-space:nowrap;overflow-x:auto}
.gs-bar h1{font-size:16px;margin:0 6px 0 0}
.gs-bar button{font:inherit;color:${INK};background:#fff;border:1px solid #b9c2bd;border-radius:999px;padding:7px 14px;cursor:pointer}
.gs-bar button:hover:not(:disabled){background:#eef3f1}
.gs-bar button:disabled{opacity:.5;cursor:default}
.gs-bar button.gs-primary{background:${TEAL};border-color:${TEAL};color:#fff}
.gs-bar .gs-tag{border:1px solid ${TEAL};color:${TEAL};border-radius:4px;padding:2px 6px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;font-size:12px}
.gs-bar .gs-grow{flex:1}
.gs-bar .gs-note{opacity:.8}
.gs-page{padding-top:${BAR_HEIGHT}px}
.gs-notice{margin:0;padding:6px 16px;background:#fff8e5;color:${INK};font:14px system-ui,sans-serif}
:is(button,a,input,textarea,select,[tabindex]):focus-visible{outline:3px solid ${TEAL};outline-offset:2px}
.room-view{position:relative;height:calc(100vh - ${BAR_HEIGHT}px);min-height:400px;overflow:hidden}
.room-panel{box-sizing:border-box;overflow:auto;background:#fff;color:${INK};font:${PANEL_FONT_PX}px/1.35 system-ui,sans-serif;border-radius:12px;box-shadow:0 2px 14px rgba(20,40,40,.18);pointer-events:auto}
.room-panel h2{font-size:18px;margin:0 0 6px;color:${TEAL}}
.room-panel p,.room-panel ul,.room-panel ol{margin:0 0 6px}
.room-panel ul,.room-panel ol{padding-left:20px}
.room-wall{display:grid;grid-template-columns:1.15fr 1fr;gap:14px;padding:14px;background:#f6f8f6;border-radius:6px;box-shadow:none}
.room-wall>div{min-width:0;overflow:auto}
.room-second{padding:12px;border-radius:6px}
.room-warning{padding:10px 14px;background:#fff3f1;border:3px solid #c0392b;font-weight:500}
.room-bubble{box-sizing:border-box;padding:10px 14px;background:#fff;color:${INK};font:${PANEL_FONT_PX}px/1.3 system-ui,sans-serif;border-radius:16px;box-shadow:0 2px 10px rgba(20,40,40,.2);pointer-events:none;overflow:hidden;transition:opacity .2s}
.room-bubble[data-who=doctor]{border:2px solid ${TEAL}}
.room-bubble[data-who=patient]{border:2px solid #6d7d84}
.room-bubble[data-partial=true]{font-style:italic}
.room-note{padding:16px;background:#fff;border:1px solid #cfd5d0}
.room-lobby{padding:18px;background:#fff;text-align:center}
.room-lobby button{font:inherit;color:#fff;background:${TEAL};border:0;border-radius:999px;padding:10px 22px;cursor:pointer}
.room-hidden{display:none!important}
.room-panel[data-motion=off],.room-bubble[data-motion=off]{transition:none}
@media (prefers-reduced-motion: reduce){
  .gs-bar *,.room-panel,.room-panel *,.room-bubble{transition:none!important;animation:none!important}
}
`;
