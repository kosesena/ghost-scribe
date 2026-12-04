// Room view (design 12). Mounts the 3D scene after a WebGL check; never imports three statically.
// The panels are the same React components as in the flat view. They render through portals into
// containers that live on the 3D screens, so the store above ViewHost is untouched by a view switch.
import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from "react";
import { createPortal } from "react-dom";
import { Chart, LobbyPanel, NoteEditor, ProfileCard, RecordPanel, Transcript, WarningBanner, type PanelData } from "../panels";
import { createFpsMonitor, loadScene, watchContext, type FallbackReason } from "./capability";
import type { RoomScene } from "./scene";
import { shotForTarget, snapTranscript, type PanelSlots } from "./slots";
import type { PoseName, CameraView, Approach } from "./shots";
import type { RoomViewModel } from "./viewModel";
import { KiroDialogue, type WaitingId } from "./KiroDialogue";
import { Subtitle } from "./Subtitle";

export interface RoomViewProps extends PanelData {
  model: RoomViewModel;
  /** A click on a view button: the scene glides there. The id changes on every click, so Live can be asked twice. */
  cameraRequest?: { view: CameraView | Approach; id: number };
  /** Called once the visitor is inside the villa (door button, zoom in, or "Enter the clinic"): check-in stage. */
  onEnterClinic?: () => void;
  /** Kiro's dialogue (Claude Code): a waiting patient was picked; the app checks them in with their card. */
  onPatientChosen?: (id: WaitingId, start?: boolean) => void;
  /** The patient picked from the waiting line, once checked in; Begin then plays their recorded visit. */
  chosenPatient?: WaitingId;
  onBeginChosen?: () => void;
  /** Night mode in the 3D scene only. */
  night?: boolean;
  onFallback: (reason: FallbackReason) => void;
  /** Test seam: replaces the dynamic scene import. */
  load?: typeof loadScene;
}

export const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function RoomView({ model, cameraRequest, night = false, onFallback, onEnterClinic, onPatientChosen, chosenPatient, onBeginChosen, load = loadScene, ...data }: RoomViewProps) {
  const pickRef = useRef(onPatientChosen);
  pickRef.current = onPatientChosen;
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<RoomScene | null>(null);
  const [slots, setSlots] = useState<PanelSlots | null>(null);
  const [portraitUrl, setPortraitUrl] = useState<string>();
  // Kiro greets only inside (Sena, 24 Nov): the greeting shows after "Enter the clinic", not on the garden view.
  const [inside, setInside] = useState(false);
  const [touring, setTouring] = useState(false); // Kiro's tour card replaces the greeting while it runs
  // After the tour Kiro does not introduce itself again: the greeting reopens at the menu (Sena, 4 Dec).
  const [greeted, setGreeted] = useState(false);
  useEffect(() => { if (touring) setGreeted(true); }, [touring]);
  useEffect(() => {
    if (model.shot === "lobby") setInside(false); // back to the lobby starts outside again
  }, [model.shot]);
  useEffect(() => {
    if (cameraRequest) setInside(cameraRequest.view === "enter");
  }, [cameraRequest]);
  // Walking in is the check-in "enter" step (Req 12.2): without it the pipeline refuses Begin.
  const enterRef = useRef(onEnterClinic);
  enterRef.current = onEnterClinic;
  useEffect(() => {
    if (inside) enterRef.current?.();
  }, [inside]);
  const modelRef = useRef(model);
  modelRef.current = model;
  const nightRef = useRef(night);
  nightRef.current = night;
  useEffect(() => {
    sceneRef.current?.setNight?.(night);
  }, [night]);
  /** The shot the camera is on or moving to: the model's shot, or the one keyboard focus asked for. */
  const cameraShot = useRef<PoseName>(model.shot);
  const fallbackRef = useRef(onFallback);
  fallbackRef.current = onFallback;
  const loadRef = useRef(load);

  useEffect(() => {
    let cancelled = false;
    let stopContext: (() => void) | undefined;
    void (async () => {
      const loaded = await loadRef.current();
      if (cancelled) return;
      if (!loaded.ok) return fallbackRef.current(loaded.reason);
      try {
        const fps = createFpsMonitor(() => fallbackRef.current("low-fps"));
        const reduced = prefersReducedMotion();
        const scene = loaded.scene.start(hostRef.current!, {
          shot: modelRef.current.shot,
          reducedMotion: reduced,
          onFrame: (t) => fps.frame(t),
          onPause: () => fps.reset(),
          onEnter: () => setInside(true),
          onTour: (active) => setTouring(active),
          ...(pickRef.current ? { onPatientChosen: (id: WaitingId, start?: boolean) => pickRef.current?.(id, start) } : {}),
        });
        sceneRef.current = scene;
        scene.setModel(modelRef.current, reduced);
        scene.setNight?.(nightRef.current);
        stopContext = watchContext(scene.canvas, () => fallbackRef.current("context-lost"));
        setSlots(scene.slots);
      } catch {
        fallbackRef.current("scene-error");
      }
    })();
    return () => {
      cancelled = true;
      stopContext?.();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  useEffect(() => {
    const reduced = prefersReducedMotion();
    sceneRef.current?.setModel(model, reduced);
  }, [model]);

  useEffect(() => {
    cameraShot.current = model.shot;
    sceneRef.current?.setShot(model.shot, prefersReducedMotion());
  }, [model.shot]);

  // A view button asks the scene to glide to that view; focus then compares against it (12.5, 12.12).
  useEffect(() => {
    if (!cameraRequest) return;
    cameraShot.current = cameraRequest.view;
    sceneRef.current?.setView(cameraRequest.view, prefersReducedMotion());
  }, [cameraRequest]);

  // The portrait follows the open record: drawn by the scene when a record opens, dropped when it goes.
  const recordId = data.visit.record?.id;
  // The record projects when the patient says their name (Sena, 26 Nov: "when the patient says her name it
  // should appear on the screen behind"), or after a few turns if the name never comes up.
  const fullName = data.visit.record?.fullName ?? "";
  const nameSaid =
    fullName !== "" &&
    (data.visit.turns.some((t) => fullName.toLowerCase().split(/\s+/).some((part) => part.length > 2 && t.text.toLowerCase().includes(part))) ||
      data.visit.turns.length >= 4);
  useEffect(() => {
    const wall = slots?.record.parentElement?.parentElement;
    wall?.classList.toggle("is-named", nameSaid);
  }, [slots, nameSaid]);
  const showCard = recordId !== undefined && data.visit.state !== "idle";
  useEffect(() => {
    setPortraitUrl(showCard && slots ? sceneRef.current?.portrait(recordId) : undefined);
  }, [slots, showCard, recordId]);

  // The wall card is small, so keep the newest turn in view: scroll the list to its end by whole lines.
  useLayoutEffect(() => {
    if (slots) snapTranscript(slots.transcript);
  }, [slots, data.visit.turns]);

  // Keyboard focus in a panel moves the camera to the shot that shows it (12.5).
  const onFocus = (e: FocusEvent) => {
    if (!slots) return;
    const shot = shotForTarget(slots, e.target);
    if (shot && shot !== cameraShot.current) {
      cameraShot.current = shot;
      sceneRef.current?.setShot(shot, prefersReducedMotion());
    }
  };

  return (
    <div className="room-view" data-view="room" onFocusCapture={onFocus}>
      <div ref={hostRef} style={{ position: "absolute", inset: 0, overflow: "hidden" }} />
      {/* Kiro's greeting floats over the scene in 2D (Claude Code, Sena 24 Nov): no card, no white box. */}
      <Subtitle model={model} reducedMotion={prefersReducedMotion()} warnedDrugs={data.warnings.filter((w) => !w.acknowledgedAt).flatMap((w) => w.drugs)} speakerOf={(raw) => data.visit.turns.find((t) => t.rawSpeakerLabel === raw)?.speaker} />
      {model.shot === "lobby" && inside && !touring && (
        data.checkIn ? (
          <KiroDialogue
            checkIn={data.checkIn}
            {...(data.onBegin && !data.recordedDemo ? { onBeginLive: data.onBegin } : {})}
            {...(onBeginChosen ? { onBeginChosen } : {})}
            {...(chosenPatient ? { chosen: chosenPatient } : {})}
            onMeetPatients={() => sceneRef.current?.lookAtPatients()}
            onTour={() => sceneRef.current?.startTour()}
            startAt={greeted ? "menu" : "hello"}
            onTalking={(on) => sceneRef.current?.setKiroTalking?.(on)}
            onGesture={(g) => sceneRef.current?.kiroGesture?.(g)}
            onLevel={(l) => sceneRef.current?.setKiroLevel?.(l)}
            reducedMotion={prefersReducedMotion()}
          />
        ) : (
          <div className="room-lobby room-lobby-overlay">
            <LobbyPanel {...data} />
          </div>
        )
      )}
      {slots && (
        <>

          {createPortal(<Transcript {...data} />, slots.transcript)}
          {createPortal(<Chart {...data} interactions />, slots.chart)}
          {createPortal(<RecordPanel {...data} />, slots.record)}
          {createPortal(<ProfileCard {...data} portraitUrl={portraitUrl} />, slots.profile)}
          {data.warnings.length > 0 && createPortal(<WarningBanner {...data} />, slots.warning)}
          {createPortal(<NoteEditor {...data} />, slots.note)}
        </>
      )}
    </div>
  );
}
