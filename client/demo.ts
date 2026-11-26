// Demo files for the browser (design 10; Req 8.2, 8.8). `GET /demos/visit-N.wav` and `.turns.json` are served by
// the dev server from data/demos (vite.config.ts). Nothing here touches the visit, chart or note.
import { DemoTurnsSchema } from "../shared/demo";
import type { IncomingTurn } from "../shared/turns";

export class DemoError extends Error {}

export async function fetchDemoAudio(id: string, doFetch: typeof fetch = (...a) => fetch(...a)): Promise<ArrayBuffer> {
  let res: Response;
  try {
    res = await doFetch(`/demos/${id}.wav`);
  } catch {
    throw new DemoError("Could not load the demo audio.");
  }
  if (!res.ok) throw new DemoError("The audio for this demo is not available yet. Use the transcript replay instead.");
  return res.arrayBuffer();
}

export async function fetchDemoTurns(id: string, doFetch: typeof fetch = (...a) => fetch(...a)): Promise<IncomingTurn[]> {
  try {
    const res = await doFetch(`/demos/${id}.turns.json`);
    if (res.ok) {
      const parsed = DemoTurnsSchema.safeParse(await res.json());
      if (parsed.success) return parsed.data;
    }
  } catch {
    /* fall through */
  }
  throw new DemoError("Could not load the stored transcript for this demo.");
}
