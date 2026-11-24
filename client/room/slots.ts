// Panel slots, sizes and styles for the room (design 12.1, 12.3, 12.4, 12.5). Pure: no three import.
// A slot is a container div that lives on a CSS3D object; React portals a panel into it.
import { BAR_HEIGHT, PANEL_FONT_PX } from "./layout";
import type { ShotName } from "./viewModel";

export interface PanelSlots {
  lobby: HTMLElement;
  transcript: HTMLElement;
  chart: HTMLElement;
  record: HTMLElement;
  /** Patient profile card, after the record in DOM order (tab order: record, card, warning). */
  profile: HTMLElement;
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
  profile: "live",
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

/** Transcript line height. The card scrolls in whole multiples of it, so no line is ever cut. */
export const TRANSCRIPT_LINE_PX = 21;
/** Note sheet text size in CSS pixels; the note shot shows it at about 0.94 screen px per CSS px. */
export const NOTE_FONT_PX = 20;

const TEAL = "#0e6b63";
const INK = "#1f2a2e";
const MUTED = "#5f6b6e";
const RED = "#b42318";

export const ROOM_CSS = `
.gs-bar{position:fixed;top:0;left:0;right:0;height:${BAR_HEIGHT}px;box-sizing:border-box;z-index:1000;display:flex;align-items:center;gap:10px;padding:0 16px;background:#fafbfa;border-bottom:1px solid #d5dbd7;color:${INK};font:14px/1.2 system-ui,sans-serif;white-space:nowrap;overflow-x:auto}
.gs-bar h1{font-size:16px;margin:0 6px 0 0}
.gs-bar button{font:inherit;color:${INK};background:#fff;border:1px solid #b9c2bd;border-radius:999px;padding:6px 11px;cursor:pointer}
.gs-bar{gap:8px;font-size:13px}
.gs-bar [aria-label="Camera view"]{flex:none;gap:0!important;border:1px solid #b9c2bd;border-radius:999px;overflow:hidden}
.gs-bar [aria-label="Camera view"] button{border:0;border-radius:0;padding:6px 10px}
.gs-bar [aria-label="Camera view"] button+button{border-left:1px solid #d5dbd7}
.gs-bar .gs-note{font-size:12px;color:#5f6b6e}
.gs-bar button:hover:not(:disabled){background:#eef3f1}
.gs-bar button:disabled{opacity:.5;cursor:default}
.gs-bar button.gs-primary{background:${TEAL};border-color:${TEAL};color:#fff}
.gs-bar .gs-tag{border:1px solid ${TEAL};color:${TEAL};border-radius:4px;padding:2px 6px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;font-size:12px}
.gs-bar .gs-grow{flex:1}
.gs-bar .gs-note{opacity:.8}
.gs-bar{overflow:visible}
.gs-bar .gs-visit{display:flex;gap:6px}
.gs-bar .gs-visit button:disabled{border-color:transparent;background:transparent;opacity:.38}
.gs-menu{position:relative}
.gs-menu summary{list-style:none;cursor:pointer;border:1px solid #b9c2bd;border-radius:999px;padding:6px 14px;background:#fff;user-select:none}
.gs-menu summary::-webkit-details-marker{display:none}
.gs-menu summary::after{content:"";display:inline-block;margin-left:8px;width:6px;height:6px;border-right:1.5px solid currentColor;border-bottom:1.5px solid currentColor;transform:translateY(-2px) rotate(45deg)}
.gs-menu[open] summary{background:#eef3f1}
.gs-menu-panel{position:absolute;right:0;top:calc(100% + 8px);min-width:210px;padding:8px;display:flex;flex-direction:column;gap:6px;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border:1px solid #d5dbd7;border-radius:14px;box-shadow:0 12px 32px rgba(30,40,40,.16)}
.gs-menu-panel [role=group]{display:flex;flex-direction:column;gap:2px!important;border:0!important;border-radius:0!important;overflow:visible!important}
.gs-menu-panel [role=group]+[role=group]{border-top:1px solid #e3e7e4!important;padding-top:6px}
.gs-menu-panel button{text-align:left;border:0!important;border-radius:8px!important;background:transparent!important;padding:7px 10px!important}
.gs-menu-panel button:hover{background:#eef3f1!important}
.gs-bar .gs-status{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:${MUTED};max-width:180px;overflow:hidden;text-overflow:ellipsis}
.gs-bar .gs-dot{width:7px;height:7px;border-radius:50%;background:#3ba776;flex:none}
.gs-bar .gs-note{font-size:11px}
.gs-page{padding-top:${BAR_HEIGHT}px}
.gs-notice{margin:0;padding:6px 16px;background:#fff8e5;color:${INK};font:14px system-ui,sans-serif}
:is(button,a,input,textarea,select,[tabindex]):focus-visible{outline:3px solid ${TEAL};outline-offset:2px}
.room-view{position:relative;height:calc(100vh - ${BAR_HEIGHT}px);min-height:400px;overflow:hidden}
.room-panel{box-sizing:border-box;overflow:auto;color:${INK};font:${PANEL_FONT_PX}px/1.3 system-ui,sans-serif;pointer-events:auto;background:rgba(251,249,245,.8);-webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15);border:1px solid rgba(255,255,255,.75);border-radius:14px;box-shadow:0 10px 30px rgba(70,50,30,.16),inset 0 1px 0 rgba(255,255,255,.6)}
.room-lobby{background:transparent;border:0;box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;will-change:transform}
.room-panel h2{font-size:${PANEL_FONT_PX}px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;margin:0 0 6px;color:${MUTED}}
.room-panel p,.room-panel ul,.room-panel ol{margin:0 0 4px}
.room-panel ul,.room-panel ol{list-style:none;padding:0}
.room-panel li{margin:0 0 3px}
.room-panel button{font:inherit;color:${INK};background:#fff;border:1px solid #d6d2ca;border-radius:8px;padding:4px 12px;cursor:pointer}
.room-wall{display:grid;grid-template-columns:1.1fr .85fr 1.25fr;grid-template-rows:minmax(0,1fr);gap:14px;padding:12px 16px;background:rgba(251,249,245,.95)}
.room-wall>div{min-width:0;overflow:auto}
.room-wall>div:first-child{overflow:hidden;display:flex;flex-direction:column}
.room-wall .panel-transcript{display:flex;flex-direction:column;flex:1;min-height:0}
.room-wall .panel-transcript h2{flex:none}
.room-wall .panel-transcript ol{flex:1;min-height:0;overflow:hidden;margin:0;padding:0 0 ${TRANSCRIPT_LINE_PX}px;line-height:${TRANSCRIPT_LINE_PX}px}
.room-wall .panel-transcript li{margin:0;line-height:${TRANSCRIPT_LINE_PX}px}
.room-wall>div+div{border-left:1px solid rgba(60,50,40,.12);padding-left:14px}
.room-wall li strong{color:${TEAL}}
/* Sena, 24 Nov: the spoken words are subtitles now, so the wall shows chart and record only. The
   transcript stays in the DOM, visually hidden, for screen readers (the subtitle is aria-hidden). */
.room-wall{grid-template-columns:.9fr 1.2fr}
.room-wall>div:first-child{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap;border:0}
.room-wall>div:nth-child(2){border-left:0;padding-left:0}
/* Wall screen look (Claude Code, Sena 24 Nov: "animated, shapely, beautiful"): frosted glass, each
   section a card, list items as pills that slide in one after another. CSS only: panel content and its
   accessible names stay exactly as the panels render them. */
.room-wall{background:linear-gradient(140deg,rgba(255,255,255,.92),rgba(240,236,250,.9));border:1px solid rgba(124,92,214,.18);box-shadow:0 18px 50px rgba(60,40,90,.16),inset 0 1px 0 #fff;gap:16px;padding:16px}
.room-wall>div:nth-child(2),.room-wall>div:last-child>*{background:rgba(255,255,255,.78);border:1px solid rgba(124,92,214,.12)!important;border-radius:16px;padding:12px 14px!important;box-shadow:0 6px 18px rgba(60,40,90,.07)}
.room-wall>div:last-child{border-left:0!important;padding-left:0!important}
.room-wall h2{display:flex;align-items:center;gap:8px;color:#5b4a8f!important;letter-spacing:.12em}
.room-wall h2::before{content:"";width:8px;height:8px;border-radius:50%;background:linear-gradient(135deg,#7c5cd6,${TEAL});box-shadow:0 0 0 4px rgba(124,92,214,.12)}
.room-wall ul[aria-label]{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 8px}
.room-wall ul[aria-label] li{margin:0;padding:4px 11px;border-radius:999px;font-size:.92em;animation:gs-pop .5s cubic-bezier(.2,.9,.3,1.2) both}
.room-wall ul[aria-label=Symptoms] li{background:#efe9fb;color:#4b3a85}
.room-wall ul[aria-label=Vitals] li{background:#e3f3ef;color:#155e54}
.room-wall ul[aria-label=Vitals] li::before{content:"♥";margin-right:6px;color:#e0525b}
.room-wall ul[aria-label=Medications] li{background:#fff;border:1px solid #d9d2ee;color:${INK}}
.room-wall ul[aria-label=Medications] li::before{content:"";display:inline-block;width:8px;height:8px;margin-right:7px;border-radius:50%;background:linear-gradient(90deg,#7c5cd6 50%,#ffb347 50%);vertical-align:0}
.room-wall ul[aria-label] li:nth-child(2){animation-delay:.08s}
.room-wall ul[aria-label] li:nth-child(3){animation-delay:.16s}
.room-wall ul[aria-label] li:nth-child(4){animation-delay:.24s}
.room-wall .panel-chart>p{font-weight:600;animation:gs-pop .5s ease both}
.room-wall .panel-record p{animation:gs-pop .5s ease both}
.room-wall .panel-record p:nth-of-type(2){animation-delay:.08s}
.room-wall .panel-record p:nth-of-type(3){animation-delay:.16s}
.room-wall .panel-record p:nth-of-type(4){animation-delay:.24s;display:inline-block;padding:3px 10px;border-radius:999px;background:#fde8e8;color:#9b1c1c}
.room-wall .panel-record p:nth-of-type(3){display:none} /* same medicines as the profile card above it */
.room-wall .panel-record p{margin:0 0 5px}
@keyframes gs-pop{from{opacity:0;transform:translateY(8px) scale(.96)}to{opacity:1;transform:none}}
.panel-warning{background:linear-gradient(135deg,rgba(255,244,244,.96),rgba(255,232,232,.94))!important;border:1px solid rgba(220,60,60,.35)!important;box-shadow:0 10px 30px rgba(200,40,40,.22),0 0 0 0 rgba(220,60,60,.4)!important;animation:gs-warn 2.2s ease-in-out infinite;border-radius:16px!important}
.panel-warning [role=alert] p{position:relative;padding-left:30px}
.panel-warning [role=alert] p::before{content:"!";position:absolute;left:0;top:-1px;width:20px;height:20px;border-radius:50%;background:#d93636;color:#fff;font-weight:800;text-align:center;line-height:20px;animation:gs-beat 1.4s ease-in-out infinite}
.panel-warning button{border-radius:999px!important;border-color:rgba(217,54,54,.4)!important;color:#9b1c1c!important}
@keyframes gs-warn{50%{box-shadow:0 10px 30px rgba(200,40,40,.22),0 0 0 8px rgba(220,60,60,0)}}
@keyframes gs-beat{50%{transform:scale(1.15)}}
@media (prefers-reduced-motion: reduce){.room-wall *,.panel-warning,.panel-warning *{animation:none!important}}
.room-wall>div:last-child{display:flex;flex-direction:column;gap:8px}
.room-wall>div:last-child>:nth-child(2){order:-1}
.gs-profile{display:flex;gap:10px;align-items:flex-start;margin:0}
.gs-profile .gs-portrait{flex:none;width:56px;height:56px;border-radius:50%;background:#e6eeeb;border:1px solid rgba(60,50,40,.15);object-fit:cover;overflow:hidden;position:relative}
.gs-profile .gs-silhouette::before{content:"";position:absolute;left:19px;top:9px;width:18px;height:20px;border-radius:50%;background:#9db3ad}
.gs-profile .gs-silhouette::after{content:"";position:absolute;left:8px;top:32px;width:40px;height:34px;border-radius:50% 50% 0 0;background:#9db3ad}
.gs-profile h2{margin:0 0 2px}
.gs-profile p{margin:0 0 2px}
.room-warning{padding:10px 14px 10px 16px;background:rgba(253,241,240,.92);border:1px solid #f3c9c4;border-left:5px solid ${RED};box-shadow:0 10px 30px rgba(180,35,24,.18)}
.room-warning strong{color:${RED};text-transform:uppercase;letter-spacing:.04em}
.room-warning p{margin:0 0 6px}
.room-bubble{box-sizing:border-box;padding:8px 14px;color:${INK};font:${PANEL_FONT_PX}px/1.3 system-ui,sans-serif;background:rgba(251,249,245,.84);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.75);border-radius:14px;box-shadow:0 8px 24px rgba(70,50,30,.16);pointer-events:none;overflow:hidden;transition:opacity .2s}
.room-bubble::before{display:block;font-size:${PANEL_FONT_PX}px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;font-style:normal}
.room-bubble[data-who=doctor]::before{content:"Doctor";color:${TEAL}}
.room-bubble[data-who=patient]::before{content:"Patient";color:${MUTED}}
.room-bubble[data-partial=true]{font-style:italic}
.room-bubble[data-partial=true]::after{content:"";display:inline-block;width:2px;height:1em;margin-left:2px;vertical-align:-2px;background:${MUTED}}
.room-note{padding:20px 26px;background:#fff;font-size:${NOTE_FONT_PX}px}
.room-note h2{color:${TEAL};font-size:${NOTE_FONT_PX}px}
.room-door-button{position:absolute;left:0;top:0;z-index:3;padding:10px 20px 10px 34px;border:1px solid rgba(255,255,255,0.7);border-radius:999px;background:linear-gradient(135deg,rgba(124,92,214,0.92),rgba(31,122,110,0.92));color:#fff;font:600 15px/1 system-ui,sans-serif;letter-spacing:0.02em;cursor:pointer;box-shadow:0 8px 24px rgba(40,30,80,0.35);white-space:nowrap}
.room-door-button::before{content:"";position:absolute;left:14px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:#fff;box-shadow:0 0 0 0 rgba(255,255,255,0.8);animation:room-door-pulse 1.6s ease-out infinite}
.room-door-button:hover{filter:brightness(1.08)}
.room-door-button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@keyframes room-door-pulse{to{box-shadow:0 0 0 10px rgba(255,255,255,0)}}
@media (prefers-reduced-motion: reduce){.room-door-button::before{animation:none}}
.room-rule-button{position:absolute;right:18px;bottom:18px;z-index:4;padding:10px 18px 10px 32px;border:1px solid rgba(255,179,71,.7);border-radius:999px;background:rgba(255,255,255,.9);color:#1c2629;font:600 14px system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(60,40,10,.18)}
.room-rule-button::before{content:"";position:absolute;left:13px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:3px;background:#ffb347;box-shadow:0 0 10px #ffb347}
.room-bubble{display:none!important}
.room-subtitle{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);z-index:3;width:min(900px,86%);text-align:center;pointer-events:none;font-family:system-ui,sans-serif;text-shadow:0 2px 6px rgba(0,0,0,.75),0 0 2px rgba(0,0,0,.9)}
.room-subtitle-who{display:inline-block;margin-bottom:4px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#fff;opacity:.85}
.room-subtitle[data-who=doctor] .room-subtitle-who{color:#9fe3d6}
.room-subtitle p{margin:0;font-size:26px;line-height:1.35;font-weight:600}
.room-subtitle span.said{color:#fff}
.room-subtitle span.now{color:#ffd400}
.room-subtitle span.next{color:rgba(255,255,255,.55)}
.room-tour{position:absolute;left:50%;bottom:6%;transform:translateX(-50%);z-index:4;width:min(560px,92%);padding:18px 22px;border-radius:20px;background:rgba(255,255,255,0.82);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 12px 40px rgba(40,30,80,0.25);border:1px solid rgba(124,92,214,0.25);font-family:system-ui,sans-serif}
.room-tour-step{margin:0 0 6px;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;color:#7c5cd6;font-weight:600}
.room-tour-say{margin:0 0 14px;font-size:18px;line-height:1.4;color:#1c2629}
.room-tour-actions{display:flex;justify-content:flex-end;gap:10px}
.room-tour-actions button{padding:9px 18px;border-radius:999px;font:600 14px system-ui,sans-serif;cursor:pointer}
.room-tour-end{background:transparent;border:1px solid rgba(28,38,41,0.25);color:#1c2629}
.room-tour-next{border:0;color:#fff;background:linear-gradient(135deg,#7c5cd6,#1f7a6e)}
.room-tour-actions button:focus-visible{outline:3px solid #7c5cd6;outline-offset:2px}
.room-lobby-overlay{position:absolute;left:5%;bottom:9%;max-width:560px;z-index:3;pointer-events:auto}
.room-lobby{padding:6px 10px;text-align:left;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;color:#2b2140;text-shadow:0 0 18px rgba(167,139,250,.55),0 1px 0 rgba(255,255,255,.7)}
.room-lobby .lobby-eyebrow{margin:0 0 6px;font-size:13px;font-weight:600;letter-spacing:.32em;text-transform:uppercase;color:#7c5cd6}
.room-lobby .lobby-line{margin:4px 0 10px;font-size:17px;font-weight:400;color:#4a3f5e}
.room-lobby section{margin:0 0 12px}
.room-lobby section h2{display:none}
.room-lobby section p{margin:0;font-size:14px;color:#6b6280}
.room-lobby h2{margin:0;font-size:30px;font-weight:300;letter-spacing:-.01em;text-transform:none;color:#2b2140}
.room-lobby section h2{color:${MUTED}}
.room-lobby button{color:#fff;background:linear-gradient(135deg,#7c5cd6,#0e6b63);border:0;border-radius:999px;padding:9px 22px;letter-spacing:.04em;box-shadow:0 6px 22px rgba(124,92,214,.35)}
.room-hidden{display:none!important}
.room-panel[data-motion=off],.room-bubble[data-motion=off]{transition:none}
@media (prefers-reduced-motion: reduce){
  .gs-bar *,.room-panel,.room-panel *,.room-bubble{transition:none!important;animation:none!important}
}
`;

/**
 * Scroll the transcript to the end, landing on the start of a turn: the scroll offset is the top of
 * the `li` nearest to the end offset, so no turn is cut at the top edge.
 */
export function snapTranscript(slot: HTMLElement): void {
  const list = slot.querySelector("ol");
  if (!list) return;
  const max = Math.max(0, list.scrollHeight - list.clientHeight);
  const base = list.getBoundingClientRect().top - list.scrollTop;
  const tops = Array.from(list.querySelectorAll("li")).map((li) => li.getBoundingClientRect().top - base);
  if (tops.length === 0) {
    list.scrollTop = max;
    return;
  }
  list.scrollTop = Math.min(max, tops.reduce((best, t) => (Math.abs(t - max) <= Math.abs(best - max) ? t : best)));
}
