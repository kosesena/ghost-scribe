// Proves: 9.33 (portrait: data URL from a mocked renderer, cached per patient, a throw leaves it undefined, look from the id)
import { describe, expect, it, vi } from "vitest";
import { PORTRAIT_SIZE, createPortraitMaker, lookFor, type PortraitRenderer } from "../client/room/portrait";

const fake = (over: Partial<PortraitRenderer> = {}) => {
  const calls = { made: 0, rendered: 0, disposed: 0 };
  const make = (): PortraitRenderer => {
    calls.made++;
    return {
      render: () => void calls.rendered++,
      toDataURL: () => "data:image/png;base64,AAAA",
      dispose: () => void calls.disposed++,
      ...over,
    };
  };
  return { make, calls };
};

describe("portrait", () => {
  it("is 256 x 256", () => expect(PORTRAIT_SIZE).toBe(256));

  it("returns a PNG data URL, renders once per patient and caches it", () => {
    const { make, calls } = fake();
    const maker = createPortraitMaker(make);
    const a = maker.portraitFor("p1");
    expect(a).toMatch(/^data:image\/png;base64,/);
    expect(maker.portraitFor("p1")).toBe(a);
    expect(calls).toEqual({ made: 1, rendered: 1, disposed: 1 }); // the renderer is freed after the draw
    maker.portraitFor("p2");
    expect(calls.rendered).toBe(2);
  });

  it("a thrown render error leaves the portrait undefined, frees the renderer, and does not cache the failure", () => {
    let fail = true;
    const { make, calls } = fake({
      render: () => {
        if (fail) throw new Error("no webgl");
      },
    });
    const maker = createPortraitMaker(make);
    expect(maker.portraitFor("p1")).toBeUndefined();
    expect(calls.disposed).toBe(1);
    fail = false;
    expect(maker.portraitFor("p1")).toMatch(/^data:image\/png/);
  });

  it("a renderer that cannot be created, or returns something other than an image, leaves it undefined", () => {
    expect(createPortraitMaker(() => { throw new Error("no context"); }).portraitFor("p1")).toBeUndefined();
    expect(createPortraitMaker(fake({ toDataURL: () => "" }).make).portraitFor("p1")).toBeUndefined();
  });

  it("does not call a loader or the network", () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    createPortraitMaker(fake().make).portraitFor("p1");
    expect(f).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("the look comes from the id alone: stable per id, and the four demo patients differ", () => {
    expect(lookFor("p1-maria-lindqvist")).toEqual(lookFor("p1-maria-lindqvist"));
    const ids = ["p1-maria-lindqvist", "p2-tomas-okafor", "p3-priya-nandakumar", "p4-henrik-vance"];
    const keys = new Set(ids.map((id) => JSON.stringify(lookFor(id))));
    expect(keys.size).toBe(4);
  });
});
