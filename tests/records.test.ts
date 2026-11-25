import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadAllRecords, loadRecord, RecordLoadError } from "../server/records";

const dir = path.resolve(__dirname, "../data/patients");

describe("record loader", () => {
  it("Proves 3.1: ships 4 valid patients with two past notes each", async () => {
    const recs = await loadAllRecords(dir);
    expect(recs).toHaveLength(4);
    for (const r of recs) expect(r.pastNotes).toHaveLength(2);
  });

  it("Proves 3.1: demo patient is on warfarin and allergic to penicillin", async () => {
    const recs = await loadAllRecords(dir);
    expect(recs.some((r) => r.medications.some((m) => m.name === "warfarin") && r.allergies.some((a) => a.substance === "penicillin"))).toBe(true);
  });

  it("Proves 3.1: set covers an SSRI patient and a no-interaction patient", async () => {
    const recs = await loadAllRecords(dir);
    expect(recs.some((r) => r.medications.some((m) => m.name === "sertraline"))).toBe(true);
    expect(recs.some((r) => r.medications.length === 1 && r.allergies.length === 0 && r.medications[0]!.name === "loratadine")).toBe(true);
  });

  it("Proves 3.2: a broken file is refused, naming file and field", async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), "rec-"));
    const file = path.join(tmp, "broken.json");
    await writeFile(file, JSON.stringify({ synthetic: true, id: "b", fullName: "Test Person", birthDate: "1980-01-01", idNumber: "SYN-0001", appointment: { doctor: "Dr. A", room: "Room 1" }, age: "old", conditions: [], medications: [], allergies: [], pastNotes: [] }));
    const err = await loadRecord(file).catch((e) => e);
    expect(err).toBeInstanceOf(RecordLoadError);
    expect(err.message).toContain("broken.json");
    expect(err.message).toContain("age");
  });

  it("Proves 3.2: invalid JSON is refused, naming the file", async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), "rec-"));
    const file = path.join(tmp, "bad.json");
    await writeFile(file, "{nope");
    await expect(loadRecord(file)).rejects.toThrow(/bad\.json/);
  });

  it("Proves 3.10: a missing file is reported by name", async () => {
    await expect(loadRecord(path.join(dir, "missing.json"))).rejects.toThrow(/missing\.json/);
  });
});
