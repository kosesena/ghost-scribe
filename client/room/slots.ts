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
.room-wall>div{min-width:0;overflow:hidden} /* no scrolling on the wall screen: columns zoom to fit (panels3d) */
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
.room-wall>div:last-child{opacity:0;transform:translateY(10px) scale(.98);filter:blur(3px);transition:opacity .6s ease,transform .6s cubic-bezier(.2,.9,.3,1.1),filter .6s ease}
.room-wall.is-seated.is-named>div:last-child{opacity:1;transform:none;filter:none}
@media (prefers-reduced-motion: reduce){.room-wall>div:last-child{transition:none}}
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
/* One icon, not two: Kiro's severity shape (▲ high, ◆ moderate) sits inside the beating circle. */
.room-view .panel-warning [role=alert] p::before{display:none}
.room-view .panel-warning [role=alert] p>span[aria-hidden]:first-child{position:absolute;left:0;top:-1px;width:20px;height:20px;border-radius:50%;background:#d93636;color:#fff!important;font-size:10px;line-height:20px;text-align:center;animation:gs-beat 1.4s ease-in-out infinite}
@keyframes gs-warn{50%{box-shadow:0 10px 30px rgba(200,40,40,.22),0 0 0 8px rgba(220,60,60,0)}}
@keyframes gs-beat{50%{transform:scale(1.15)}}
/* Premium pass (Sena: "no background, like a beating heart and its lines; the type more premium"):
   no cards and no frame, the words sit on the wall in its own colour; thin type; an ECG trace runs
   across the top; the heart beats; pills are hairline outlines. */
.room-wall{background:#f3eee7!important;border:0!important;box-shadow:none!important;border-radius:0!important;padding:30px 22px 10px!important;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;color:#2b2a33}
.room-wall::before{content:"";position:absolute;left:22px;right:22px;top:6px;height:24px;clip-path:polygon(0.00% 14.0px, 7.50% 14.0px, 8.50% 14.0px, 9.25% 10.0px, 10.00% 14.0px, 11.25% 14.0px, 11.75% 18.0px, 12.75% 1.0px, 13.75% 22.0px, 14.50% 14.0px, 16.50% 14.0px, 17.50% 11.0px, 19.00% 14.0px, 25.00% 14.0px, 32.50% 14.0px, 33.50% 14.0px, 34.25% 10.0px, 35.00% 14.0px, 36.25% 14.0px, 36.75% 18.0px, 37.75% 1.0px, 38.75% 22.0px, 39.50% 14.0px, 41.50% 14.0px, 42.50% 11.0px, 44.00% 14.0px, 50.00% 14.0px, 57.50% 14.0px, 58.50% 14.0px, 59.25% 10.0px, 60.00% 14.0px, 61.25% 14.0px, 61.75% 18.0px, 62.75% 1.0px, 63.75% 22.0px, 64.50% 14.0px, 66.50% 14.0px, 67.50% 11.0px, 69.00% 14.0px, 75.00% 14.0px, 82.50% 14.0px, 83.50% 14.0px, 84.25% 10.0px, 85.00% 14.0px, 86.25% 14.0px, 86.75% 18.0px, 87.75% 1.0px, 88.75% 22.0px, 89.50% 14.0px, 91.50% 14.0px, 92.50% 11.0px, 94.00% 14.0px, 100.00% 14.0px, 100.00% 15.6px, 94.00% 15.6px, 92.50% 12.6px, 91.50% 15.6px, 89.50% 15.6px, 88.75% 23.6px, 87.75% 2.6px, 86.75% 19.6px, 86.25% 15.6px, 85.00% 15.6px, 84.25% 11.6px, 83.50% 15.6px, 82.50% 15.6px, 75.00% 15.6px, 69.00% 15.6px, 67.50% 12.6px, 66.50% 15.6px, 64.50% 15.6px, 63.75% 23.6px, 62.75% 2.6px, 61.75% 19.6px, 61.25% 15.6px, 60.00% 15.6px, 59.25% 11.6px, 58.50% 15.6px, 57.50% 15.6px, 50.00% 15.6px, 44.00% 15.6px, 42.50% 12.6px, 41.50% 15.6px, 39.50% 15.6px, 38.75% 23.6px, 37.75% 2.6px, 36.75% 19.6px, 36.25% 15.6px, 35.00% 15.6px, 34.25% 11.6px, 33.50% 15.6px, 32.50% 15.6px, 25.00% 15.6px, 19.00% 15.6px, 17.50% 12.6px, 16.50% 15.6px, 14.50% 15.6px, 13.75% 23.6px, 12.75% 2.6px, 11.75% 19.6px, 11.25% 15.6px, 10.00% 15.6px, 9.25% 11.6px, 8.50% 15.6px, 7.50% 15.6px, 0.00% 15.6px);background:linear-gradient(90deg,rgba(14,107,99,.3) 0%,rgba(14,107,99,.3) 40%,#13a594 50%,rgba(14,107,99,.3) 60%,rgba(14,107,99,.3) 100%) 0 0/300% 100%;filter:drop-shadow(0 0 3px rgba(19,165,148,.6));animation:gs-ecg 2.6s linear infinite}
.room-wall::after{content:"";position:absolute;left:22px;right:22px;top:30px;height:1px;background:linear-gradient(90deg,transparent,rgba(14,107,99,.35),transparent)}
@keyframes gs-ecg{from{background-position:100% 0}to{background-position:-50% 0}}
.room-wall>div:nth-child(2),.room-wall>div:last-child>*{background:transparent!important;border:0!important;box-shadow:none!important;padding:4px 4px!important;border-radius:0!important}
.room-wall>div:last-child>*+*{border-top:1px solid rgba(43,42,51,.1)!important;padding-top:10px!important}
.room-wall>div:last-child{border-left:1px solid rgba(43,42,51,.12)!important;padding-left:18px!important}
.room-wall h2{font-size:11px!important;font-weight:600;letter-spacing:.28em!important;color:#8a7fb0!important}
.room-wall h2::before{width:6px;height:6px;box-shadow:0 0 8px rgba(124,92,214,.6)}
.room-wall .panel-chart>p{font-size:1.15em;font-weight:300;letter-spacing:-.005em;color:#1f1d26}
.room-wall .panel-record p{font-weight:400}
.room-wall ul[aria-label] li{background:transparent!important;border:1px solid rgba(43,42,51,.22);color:#2b2a33!important;font-weight:400;letter-spacing:.01em}
.room-wall ul[aria-label=Symptoms] li{border-color:rgba(124,92,214,.45)}
.room-wall ul[aria-label=Vitals] li{border-color:rgba(14,107,99,.45);font-size:1.05em;font-weight:500}
.room-wall ul[aria-label=Vitals] li::before{display:inline-block;animation:gs-heart 1.05s ease-in-out infinite}
@keyframes gs-heart{0%,40%,100%{transform:scale(1)}15%{transform:scale(1.3)}28%{transform:scale(1.12)}}
.room-wall .panel-record p:nth-of-type(4){background:transparent!important;border:1px solid rgba(201,52,52,.45);color:#a12626!important}
@media (prefers-reduced-motion: reduce){.room-wall *,.room-wall::before,.panel-warning,.panel-warning *{animation:none!important}}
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
.room-note{padding:20px 26px;background:#fff;font-size:${NOTE_FONT_PX}px;overflow:hidden!important}
.room-warning{overflow:hidden!important}
.room-note h2{color:${TEAL};font-size:${NOTE_FONT_PX}px}
/* Note sheet as a clean clinical document (Sena, 4 Dec: "its design is awful"): no boxed fields, section titles
   as small caps with a rule, each line a quiet editable row that shows a frame only when focused. */
.room-note{background:#fbfaf7!important;border-radius:10px;box-shadow:0 20px 50px rgba(20,20,40,.25);font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;color:#1f1d26}
.room-note h2{letter-spacing:.24em;text-transform:uppercase;font-size:.8em!important;margin:0 0 4px}
.room-note h3{font-size:.62em!important;letter-spacing:.2em;text-transform:uppercase;color:#6b6780;margin:18px 0 6px;padding-bottom:4px;border-bottom:1px solid rgba(31,29,38,.12);font-weight:700}
.room-note textarea{border:0!important;background:transparent!important;resize:none;padding:2px 4px!important;margin:0!important;line-height:1.35;color:#1f1d26;border-radius:4px;min-height:0!important;field-sizing:content}
.room-note textarea:focus{outline:2px solid rgba(14,107,99,.45);background:#fff!important}
.room-note textarea.note-addendum{display:block;box-sizing:border-box;border:1px solid #cfc9bf!important;background:#fff!important;padding:6px 10px!important;margin:10px 0 6px!important;min-height:2.8em!important;border-radius:8px}
.room-panel button:disabled{opacity:.45;cursor:default}
.room-panel button.note-signed:disabled{opacity:1;background:#e3f4ee;border-color:#9fd5c4;color:#0f6b5c;font-weight:600}
.room-note p{font-size:.7em;color:#6b6780}
.room-door-button{position:absolute;left:0;top:0;z-index:3;padding:10px 20px 10px 34px;border:1px solid rgba(255,255,255,0.7);border-radius:999px;background:linear-gradient(135deg,rgba(124,92,214,0.92),rgba(31,122,110,0.92));color:#fff;font:600 15px/1 system-ui,sans-serif;letter-spacing:0.02em;cursor:pointer;box-shadow:0 8px 24px rgba(40,30,80,0.35);white-space:nowrap}
.room-door-button::before{content:"";position:absolute;left:14px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:50%;background:#fff;box-shadow:0 0 0 0 rgba(255,255,255,0.8);animation:room-door-pulse 1.6s ease-out infinite}
.room-door-button:hover{filter:brightness(1.08)}
.room-door-button:focus-visible{outline:3px solid #fff;outline-offset:3px}
@keyframes room-door-pulse{to{box-shadow:0 0 0 10px rgba(255,255,255,0)}}
@media (prefers-reduced-motion: reduce){.room-door-button::before{animation:none}}
.room-rule-button{position:absolute;right:18px;bottom:18px;z-index:4;padding:10px 18px 10px 32px;border:1px solid rgba(255,179,71,.7);border-radius:999px;background:rgba(255,255,255,.9);color:#1c2629;font:600 14px system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(60,40,10,.18)}
.room-rule-button::before{content:"";position:absolute;left:13px;top:50%;width:10px;height:10px;margin-top:-5px;border-radius:3px;background:#ffb347;box-shadow:0 0 10px #ffb347}
.room-bubble{display:none!important}
.room-nav{position:absolute;left:50%;top:14px;transform:translateX(-50%);z-index:4;display:flex;gap:4px;padding:4px;border-radius:999px;background:rgba(20,18,30,.55);backdrop-filter:blur(8px)}
.room-nav button{border:0;background:transparent;color:#fff;font:600 13px system-ui,sans-serif;padding:7px 14px;border-radius:999px;cursor:pointer}
.room-nav button:hover{background:rgba(255,255,255,.14)}
.room-nav button[data-on="1"]{background:#fff;color:#1f1d26}
.room-nav button:focus-visible{outline:2px solid #7fe8d6;outline-offset:2px}
.room-rule-card{position:absolute;left:24px;top:50%;transform:translateY(-50%);z-index:4;width:min(380px,40%);padding:18px 20px;border-radius:16px;background:rgba(15,21,40,.92);color:#eef2fa;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;box-shadow:0 20px 50px rgba(10,10,30,.35);border:1px solid rgba(255,179,71,.45);animation:gs-pop .45s ease both}
.room-rule-card .rc-top{display:flex;gap:8px;align-items:center;margin-bottom:10px}
.room-rule-card .rc-id{font-size:22px;font-weight:800;letter-spacing:.08em;color:#ffcf6b}
.room-rule-card .rc-sev{font-size:11px;font-weight:800;letter-spacing:.16em;padding:3px 8px;border-radius:5px;background:#ff4d57;color:#fff}
.room-rule-card .rc-moderate{background:#ffb347;color:#2a1700}
.room-rule-card .rc-pair{font-size:19px;font-weight:700;line-height:1.3}
.room-rule-card .rc-pair span{color:#ff8a8c;margin:0 4px}
.room-rule-card .rc-risk{font-size:17px;color:#ffb3b5;margin:6px 0 12px;font-weight:600}
.room-rule-card .rc-src{font-size:12px;color:#aab6cc;line-height:1.4}
.room-rule-card .rc-foot{font-size:12px;color:#7fe8d6;margin-top:12px;padding-top:10px;border-top:1px solid rgba(160,190,255,.2)}
.room-subtitle{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);z-index:3;width:min(900px,86%);text-align:center;pointer-events:none;font-family:system-ui,sans-serif;text-shadow:0 2px 6px rgba(0,0,0,.75),0 0 2px rgba(0,0,0,.9)}
.room-subtitle-who{display:inline-block;margin-bottom:4px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:#fff;opacity:.85}
.room-subtitle[data-who=doctor] .room-subtitle-who{color:#9fe3d6}
.room-subtitle p{margin:0;font-size:26px;line-height:1.35;font-weight:600}
.room-subtitle span.said{color:#fff}
.room-subtitle span.now{color:#ffd400}
.room-subtitle span.next{color:rgba(255,255,255,.55)}
/* Kiro's check-in line reads as Kiro speaking, not a footnote (Claude Code). */
.room-lobby-overlay [role=status]{font-size:19px;line-height:1.35;color:#2b2140;font-weight:400;margin:6px 0 10px;text-shadow:0 0 14px rgba(167,139,250,.45)}
/* Visit picker as pills (Sena: "what is Audio for Begin, and it looks bad"). Styling only: the radio
   inputs stay (keyboard and screen readers), the legend stays for assistive tech, a short caption shows. */
.room-lobby-overlay .panel-demo{margin:6px 0 10px}
.room-lobby-overlay .panel-demo>h2{display:none}
.room-lobby-overlay .panel-demo fieldset{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px;max-width:560px}
.room-lobby-overlay .panel-demo legend{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.room-lobby-overlay .panel-demo fieldset::before{content:"Choose the visit";flex-basis:100%;font:600 11px system-ui,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#7c5cd6;margin-bottom:2px}
.room-lobby-overlay .panel-demo label{display:inline-flex!important;align-items:center;gap:6px;padding:8px 14px;border-radius:999px;background:rgba(255,255,255,.78);border:1px solid rgba(124,92,214,.25);font:500 13px system-ui,sans-serif;color:#2b2140;cursor:pointer;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);text-shadow:none;transition:background .2s,color .2s}
.room-lobby-overlay .panel-demo label:first-of-type::before{content:"🎙"}
.room-lobby-overlay .panel-demo label:has(input:checked){background:linear-gradient(135deg,#7c5cd6,#1f7a6e);color:#fff;border-color:transparent;box-shadow:0 6px 18px rgba(80,50,160,.3)}
.room-lobby-overlay .panel-demo label:has(input:focus-visible){outline:3px solid #7c5cd6;outline-offset:2px}
.room-lobby-overlay .panel-demo input[type=radio]{position:absolute;opacity:0;width:1px;height:1px;margin:0}
.room-lobby-overlay .panel-demo button{background:none!important;border:0!important;box-shadow:none!important;padding:6px 2px!important;margin-top:4px;color:#5b4a8f!important;font:500 13px system-ui,sans-serif!important;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.room-patient-tag{position:absolute;left:0;top:0;z-index:3;display:flex;flex-direction:column;align-items:center;gap:0;padding:2px 6px;border:0;background:none;cursor:pointer;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;white-space:nowrap;text-shadow:0 1px 2px rgba(0,0,0,.7),0 0 10px rgba(0,0,0,.45);transition:transform .15s}
.room-patient-tag b{font-size:12.5px;font-weight:700;color:#fff}
.room-patient-tag span{font-size:9.5px;letter-spacing:.08em;color:#fff;font-weight:600;text-transform:uppercase}
.room-drawer-hit{position:absolute;z-index:2;padding:0;border:2px solid transparent;border-radius:6px;background:transparent;cursor:pointer}.room-drawer-hit:hover{border-color:rgba(255,196,107,.9);background:rgba(255,196,107,.12)}.room-drawer-hit:focus-visible{outline:3px solid #ffc46b}
.room-view[data-room="Exam room"] .kiro-dialogue,.room-view[data-room="Rule Room"] .kiro-dialogue{display:none}
.room-exam-start{position:absolute;left:50%;bottom:28px;transform:translateX(-50%);z-index:3;display:flex;flex-direction:column;align-items:center;gap:6px;padding:14px 26px;border-radius:16px;border:0;background:rgba(20,28,46,.9);color:#fff;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;cursor:pointer;box-shadow:0 10px 28px rgba(0,0,0,.25)}.room-exam-start b{font-size:13px;font-weight:500;color:#9fb3d9;letter-spacing:.04em}.room-exam-start span{padding:8px 18px;border-radius:999px;background:#0f6b5c;font-size:16px;font-weight:600}.room-exam-start:hover span{background:#138571}
.room-kiro-say{position:absolute;left:50%;top:104px;transform:translateX(-50%);z-index:3;width:min(640px,calc(100% - 36px));text-align:center;color:#fff;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;text-shadow:0 1px 3px rgba(0,0,0,.85),0 0 14px rgba(0,0,0,.55);pointer-events:none}.room-kiro-say i{display:inline-block;font-style:normal;font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;color:#d9c8ff}.room-kiro-say p{margin:4px 0 0;font-size:17px;line-height:1.45;font-weight:600}.room-kiro-say .said{color:#fff}.room-kiro-say .now{color:#ffd23f}.room-kiro-say .next{color:rgba(255,255,255,.62)}
.room-curtain{inset:0!important;left:0!important;bottom:0!important;display:flex!important;align-items:center;justify-content:center;border-radius:0!important;background:radial-gradient(circle at 50% 45%,#2b1a4a,#120c22)!important;color:#ffd27a!important;font:600 20px "Avenir Next","Helvetica Neue",system-ui,sans-serif!important;letter-spacing:.04em;z-index:6!important}
.note-origin{margin:2px 0 8px;font-size:12.5px;line-height:1.4;color:#7a6a52;font-style:italic}
.room-story{position:absolute;left:18px;top:120px;z-index:3;max-width:330px;padding:14px 18px;border-radius:14px;background:rgba(20,28,46,.86);color:#fff;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;box-shadow:0 10px 28px rgba(0,0,0,.25);pointer-events:none}.room-story small{display:block;font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:#9fb3d9}.room-story p{margin:5px 0 8px;font-size:13.5px;line-height:1.45}.room-story b{display:block;font-size:14px;line-height:1.4;color:#ffd27a}.room-story ol{margin:8px 0 0;padding-left:20px;font-size:13px;line-height:1.6}
.room-patient-tag i{margin-top:3px;padding:2px 8px;border-radius:999px;background:#0f6b5c;color:#fff;font-style:normal;font-size:10.5px;font-weight:600;letter-spacing:.02em;text-shadow:none}
.room-patient-tag:hover{filter:brightness(1.12)}
.room-patient-tag:focus-visible{outline:3px solid #7c5cd6;outline-offset:2px}
/* In the room the waiting patients are the demo picker, so the list leaves the greeting (Sena). */
.room-lobby-overlay .panel-demo{display:none}
.kiro-dialogue{position:absolute;left:50%;bottom:4%;transform:translateX(-50%);z-index:4;width:min(820px,92%);padding:0;background:none;border:0;color:#fff;font-family:"Avenir Next","Helvetica Neue",system-ui,sans-serif;text-align:center;text-shadow:0 1px 2px rgba(0,0,0,.95),0 0 10px rgba(0,0,0,.85),0 0 24px rgba(0,0,0,.6)}
.kiro-dialogue-name{display:inline-block;margin-bottom:4px;color:#d9ccff;font:700 12px system-ui,sans-serif;letter-spacing:.18em;text-transform:uppercase}
.kiro-dialogue-line{margin:0;font-size:18px;line-height:1.45;font-weight:500;cursor:pointer}
.kiro-dialogue-line .said{color:#fff}.kiro-dialogue-line .now{color:#ffd23f}.kiro-dialogue-line .next{color:rgba(255,255,255,.62)}
.kiro-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.kiro-caret{display:inline-block;width:9px;height:18px;margin-left:3px;vertical-align:-2px;background:#a78bfa;animation:kiro-blink .8s steps(1) infinite}
@keyframes kiro-blink{50%{opacity:0}}
.kiro-dialogue-choices{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.kiro-dialogue-choices button{display:flex;align-items:center;gap:10px;text-align:left;padding:8px 14px;border-radius:999px;border:1px solid rgba(167,139,250,.5);background:rgba(28,22,48,.72);color:#f3efff;font:500 14px "Avenir Next","Helvetica Neue",system-ui,sans-serif;text-shadow:none;cursor:pointer;transition:background .15s,border-color .15s}
.kiro-dialogue-choices button:hover,.kiro-dialogue-choices button:focus-visible{background:rgba(167,139,250,.22);border-color:#a78bfa;transform:translateX(4px);outline:none}
.kiro-dialogue-choices kbd{display:inline-grid;place-items:center;width:22px;height:22px;border-radius:6px;background:rgba(167,139,250,.3);color:#fff;font:700 12px system-ui,sans-serif}
@media (prefers-reduced-motion: reduce){.kiro-caret{animation:none}.kiro-dialogue-choices button{transition:none}}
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

/* Visit view pass (Sena, 26 Nov: "let's improve how this looks"). Wall: the same words-on-the-wall style,
   but readable on video: larger, heavier, darker type and stronger outlines. */
.room-wall{font-size:17px}
.room-wall .panel-chart>p{font-weight:500;color:#141219;font-size:1.2em}
.room-wall .panel-record p{color:#1f1d26;font-weight:450}
.room-wall h2{color:#5b4a8f!important;font-weight:700}
.room-wall ul[aria-label] li{border-width:1.5px;border-color:rgba(43,42,51,.4);color:#141219!important;font-weight:500}
.room-wall ul[aria-label=Symptoms] li{border-color:rgba(124,92,214,.7)}
.room-wall ul[aria-label=Vitals] li{border-color:rgba(14,107,99,.7)}
.room-wall ul[aria-label=Medications] li{border-color:rgba(43,42,51,.5)}
/* Warning card: a dark red glass card that glows, the severity as a solid badge, nothing cut off. */
.room-view .room-warning,.room-view .panel-warning{background:linear-gradient(150deg,rgba(64,10,16,.94),rgba(110,16,28,.92))!important;border:1px solid rgba(255,120,120,.55)!important;border-left:6px solid #ff4d4f!important;border-radius:18px!important;color:#fff;box-shadow:0 18px 50px rgba(120,10,20,.45),0 0 0 0 rgba(255,77,79,.5)!important;animation:gs-warn2 2s ease-in-out infinite;padding:10px 14px!important;font-size:13.5px;line-height:1.3}
.room-view .panel-warning [role=alert] p{color:#ffe9ea;padding-left:0!important;margin:0 0 6px}
.room-view .panel-warning [role=alert] p>span[aria-hidden]:first-child{display:none}
.room-view .panel-warning [role=alert] p strong{display:inline-block;margin-right:6px;padding:2px 9px;border-radius:999px;font-size:12px;letter-spacing:.12em;color:#fff!important;background:#e5484d;box-shadow:0 0 12px rgba(255,77,79,.7)}
.room-view .panel-warning [role=alert] p[data-severity=moderate] strong{background:#c77800;box-shadow:0 0 10px rgba(255,170,0,.55)}
.room-view .panel-warning [data-caught]{display:block;margin-top:1px;font-size:11px;color:#ffb3b5;letter-spacing:.02em}
.room-view .panel-warning [data-caught]::before{content:"⏱ "}
.room-view .panel-warning mark{background:#ffd400;color:#3a0a10;border-radius:6px;padding:0 5px;font-weight:700;font-size:11px;margin-left:4px}
.room-view .panel-warning button{background:rgba(255,255,255,.1)!important;color:#fff!important;border:1px solid rgba(255,255,255,.35)!important}
@keyframes gs-warn2{50%{box-shadow:0 18px 50px rgba(120,10,20,.45),0 0 0 10px rgba(255,77,79,0)}}
/* Subtitle: a drug the rule table warned about turns red as it is said. */
.room-subtitle span.warned{color:#ff6b6e!important;text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:5px}

/* Dark monitor (Sena, 26 Nov: "yes, dark monitor"): the wall screen becomes a lit clinical display, navy
   glass with light type, so it reads on video and in night mode. The ECG trace and the pills keep their
   meaning; only the surface and the colours change. */
.room-wall{background:radial-gradient(120% 140% at 30% 0%,#1b2440 0%,#0f1528 55%,#0a0f1e 100%)!important;border:1px solid rgba(120,150,255,.22)!important;border-radius:14px!important;box-shadow:0 0 0 6px #1d1f26,0 0 0 7px rgba(255,255,255,.06),0 22px 60px rgba(0,0,0,.45),inset 0 0 40px rgba(60,120,255,.08)!important;color:#e6ecf7}
.room-wall::before{background:linear-gradient(90deg,rgba(46,230,200,.25) 0%,rgba(46,230,200,.25) 40%,#3dffd8 50%,rgba(46,230,200,.25) 60%,rgba(46,230,200,.25) 100%) 0 0/300% 100%!important;filter:drop-shadow(0 0 4px rgba(61,255,216,.8))!important}
.room-wall::after{background:linear-gradient(90deg,transparent,rgba(61,255,216,.35),transparent)!important}
.room-wall>div:last-child{border-left:1px solid rgba(160,190,255,.18)!important}
.room-wall>div:last-child>*+*{border-top:1px solid rgba(160,190,255,.14)!important}
.room-wall h2{color:#7fe8d6!important}
.room-wall h2::before{background:#3dffd8!important;box-shadow:0 0 10px rgba(61,255,216,.9)!important}
.room-wall .panel-chart>p{color:#ffffff!important}
.room-wall .panel-record p,.room-wall .panel-profile,.room-wall [class*=profile] *{color:#d6deee!important}
.room-wall .panel-record p:nth-of-type(4){background:rgba(255,77,79,.18)!important;color:#ff9a9c!important;border:1px solid rgba(255,77,79,.5)}
.room-wall ul[aria-label] li{background:rgba(255,255,255,.04)!important;color:#f2f5fb!important;border-color:rgba(200,215,255,.35)!important}
.room-wall ul[aria-label=Symptoms] li{border-color:rgba(167,139,250,.8)!important;box-shadow:0 0 10px rgba(167,139,250,.25)}
.room-wall ul[aria-label=Vitals] li{border-color:rgba(61,255,216,.75)!important;box-shadow:0 0 10px rgba(61,255,216,.22)}
.room-wall ul[aria-label=Vitals] li::before{color:#ff5d73!important}
.room-wall ul[aria-label=Medications] li{border-color:rgba(255,196,94,.75)!important;box-shadow:0 0 10px rgba(255,196,94,.2)}
.room-wall button{background:rgba(255,255,255,.08)!important;color:#e6ecf7!important;border:1px solid rgba(200,215,255,.3)!important;border-radius:999px!important}
.room-wall mark{background:#ffd400;color:#1a1300}
.room-warning,.room-bubble{transition:opacity .35s ease}
/* Wall chart, 4 Dec (Sena: "B, but like A"): three columns in large type, the medicines as a drug web with a
   red link for each warning. The medication list stays in the DOM for assistive tech, off screen. */
/* Four equal boxes (Sena, 4 Dec): patient | complaint | vitals | medicines and interactions. The record column
   is the first box; the chart's three columns are the other three. */
.room-wall{grid-template-columns:minmax(0,1fr) minmax(0,3.05fr)!important;gap:0!important}
.room-wall>div:last-child{order:-1;border-left:0!important;padding-left:0!important;border-right:1px solid rgba(160,190,255,.22);padding-right:14px}
.room-wall>div:nth-child(2){padding-left:14px!important}
.room-wall .panel-chart>h2{display:none}
.room-wall .chart-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:0;height:100%}
.room-wall .chart-col{padding:0 14px;border-left:1px solid rgba(160,190,255,.22);min-width:0}
.room-wall .chart-col:first-child{border-left:0;padding-left:0}
.room-wall .chart-col-h{font-size:11px!important;letter-spacing:.22em!important;color:#7fe8d6!important;opacity:1;margin:0 0 6px!important;font-weight:700}
.room-wall .chart-col>p{font-size:1.15em!important;font-weight:600!important;color:#fff!important;margin:0 0 6px!important;line-height:1.25}
.room-wall .chart-col ul[aria-label]{flex-direction:column;flex-wrap:nowrap;gap:3px;margin:0}
.room-wall .chart-col ul[aria-label] li{border:0!important;box-shadow:none!important;background:transparent!important;padding:0!important;font-size:1em;animation:gs-pop .5s ease both}
.room-wall .chart-col ul[aria-label] li button{background:transparent!important;border:0!important;padding:0!important;text-align:left}
.room-wall .chart-col ul[aria-label=Symptoms] li::before{content:"•";color:#a78bfa;margin-right:6px}
.room-wall .chart-col ul[aria-label=Vitals] li{font-size:1.45em!important;font-weight:600;line-height:1.2}
.room-wall .chart-col ul[aria-label=Medications] li::before{content:"";display:inline-block;width:7px;height:7px;border-radius:50%;background:#ffc45e;margin-right:7px;vertical-align:1px}
.room-wall .chart-ix{display:block;margin-top:8px}
.room-wall .chart-ix-row{border-radius:8px;padding:5px 8px;margin-top:5px;background:rgba(255,77,87,.16);border:1px solid rgba(255,77,87,.65);animation:gs-pop .5s ease both}
.room-wall .chart-ix-moderate{background:rgba(255,179,71,.12);border-color:rgba(255,179,71,.6)}
.room-wall .chart-ix-head{display:flex;gap:6px;align-items:center;font-size:10px;letter-spacing:.14em;font-weight:800}
.room-wall .chart-ix-badge{background:#ff4d57;color:#fff;border-radius:4px;padding:1px 5px}
.room-wall .chart-ix-moderate .chart-ix-badge{background:#ffb347;color:#2a1700}
.room-wall .chart-ix-rule{color:#ffb3b5}
.room-wall .chart-ix-drugs{font-weight:700;color:#fff;text-transform:capitalize;margin-top:2px}
.room-wall .chart-ix-risk{color:#ffd0d1;font-size:.92em}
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
