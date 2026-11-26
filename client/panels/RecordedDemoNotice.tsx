/** Small notice of the static hosted demo (Req 15.9). Text, fixed at the top left, out of the way of the room. */
export function RecordedDemoNotice() {
  return (
    <p
      role="note"
      className="recorded-demo-notice"
      style={{
        position: "fixed",
        top: 8,
        left: 8,
        zIndex: 50,
        margin: 0,
        padding: "4px 10px",
        maxWidth: "min(26rem, 60vw)",
        fontSize: "0.75rem",
        lineHeight: 1.3,
        color: "#1d2b2a",
        background: "rgba(255,255,255,0.88)",
        border: "1px solid #1d2b2a",
        borderRadius: 6,
      }}
    >
      Recorded demo: stored audio and transcripts of a synthetic visit. No microphone, no server, nothing is sent.
    </p>
  );
}
