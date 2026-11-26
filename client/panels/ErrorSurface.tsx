// Error surfaces (Req 2.3, 2.11, 2.12, 9.6): one place that turns the store's connection state and error line
// into a clear message and, where there is a way on, an action.
export type ErrorKind = "mic" | "model" | "token" | "lost" | "other";

export function classifyError(message: string): ErrorKind {
  if (/microphone/i.test(message)) return "mic";
  if (/not "assemblyai/i.test(message) || /used model/i.test(message)) return "model";
  if (/streaming token/i.test(message)) return "token";
  if (/could not be restored/i.test(message)) return "lost";
  return "other";
}

const TITLE: Record<ErrorKind, string | undefined> = {
  mic: "Microphone unavailable",
  model: "Wrong speech model",
  token: "Streaming token failed",
  lost: "Connection lost",
  other: undefined,
};

/** Kiro's line above each failure (Sena, from a Kiroween judge: "an error message that makes me laugh, and I
 * still know what to tap"). A small, kind joke first; the plain message and the way on stay right below it. */
export const KIRO_QUIP: Record<ErrorKind | "reconnecting", string> = {
  mic: "Kiro: I'm all ears, but the browser is covering yours.",
  model: "Kiro: Someone sent the wrong ghost to take the notes.",
  token: "Kiro: The spirits didn't answer the door. Let's knock again.",
  lost: "Kiro: Boo, the line went quiet. Nothing you said has vanished.",
  other: "Kiro: Even ghosts trip over a cable now and then.",
  reconnecting: "Kiro: Hold on, I'm floating back to the line.",
};
const quip = (text: string) => <span className="gs-quip" style={{ display: "block", fontStyle: "italic", opacity: 0.85 }}>{text}</span>;

export function ErrorSurface({
  message, connection, onUseDemo,
}: {
  message?: string | undefined;
  connection?: string | undefined;
  /** Switch the next Begin to a demo visit (mic problems, Req 2.12). */
  onUseDemo?: () => void;
}) {
  const reconnecting = connection === "reconnecting";
  if (!message && !reconnecting) return null;
  const kind = message ? classifyError(message) : "other";
  return (
    <>
      {reconnecting && (
        <p role="status">{quip(KIRO_QUIP.reconnecting)}Reconnecting. The transcript so far is kept. Safety checks keep working.</p>
      )}
      {message && (
        <div role="alert" data-error={kind}>
          {quip(KIRO_QUIP[kind])}
          {TITLE[kind] && <strong>{TITLE[kind]}. </strong>}
          {message}
          {kind === "mic" && onUseDemo && (
            <>
              {" "}
              <button type="button" onClick={onUseDemo}>
                Use a demo visit
              </button>
            </>
          )}
          {kind === "lost" && " The visit and its data are kept; end the visit when you are ready."}
        </div>
      )}
    </>
  );
}
