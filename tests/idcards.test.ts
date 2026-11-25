import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { matchIdCard } from "../shared/checkin";
import { IdCardLoadError, loadAllIdCards, loadIdCard } from "../server/idcards";
import { loadAllRecords } from "../server/records";

const cardsDir = path.resolve(__dirname, "../data/idcards");
const patientsDir = path.resolve(__dirname, "../data/patients");

describe("synthetic ID cards", () => {
  it("Proves 12.4: every shipped card is synthetic and has a SYN- number", async () => {
    const cards = await loadAllIdCards(cardsDir);
    expect(cards.length).toBeGreaterThanOrEqual(6);
    for (const c of cards) {
      expect(c.synthetic).toBe(true);
      expect(c.idNumber.startsWith("SYN-")).toBe(true);
    }
  });

  it("Proves 12.4: every shipped record has a SYN- number and an appointment", async () => {
    for (const r of await loadAllRecords(patientsDir)) {
      expect(r.idNumber.startsWith("SYN-")).toBe(true);
      expect(r.appointment.doctor).not.toBe("");
      expect(r.appointment.room).not.toBe("");
    }
  });

  it("Proves 12.4: a broken card is refused, naming file and field", async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), "card-"));
    const file = path.join(tmp, "broken.json");
    await writeFile(file, JSON.stringify({ synthetic: true, label: "x", idNumber: "12345", fullName: "A B", birthDate: "1980-01-01" }));
    const err = await loadIdCard(file).catch((e) => e);
    expect(err).toBeInstanceOf(IdCardLoadError);
    expect(err.message).toContain("broken.json");
    expect(err.message).toContain("idNumber");
  });

  it("Proves 12.4: invalid JSON and a missing file are reported by name", async () => {
    const tmp = await mkdtemp(path.join(tmpdir(), "card-"));
    const file = path.join(tmp, "bad.json");
    await writeFile(file, "{nope");
    await expect(loadIdCard(file)).rejects.toThrow(/bad\.json/);
    await expect(loadIdCard(path.join(tmp, "gone.json"))).rejects.toThrow(/gone\.json/);
  });

  it("Proves 12.4: the shipped set covers match by ID for every patient, fallback and none", async () => {
    const cards = await loadAllIdCards(cardsDir);
    const records = await loadAllRecords(patientsDir);
    const byId = cards.filter((c) => records.some((r) => r.idNumber === c.idNumber));
    expect(new Set(byId.map((c) => c.idNumber))).toEqual(new Set(records.map((r) => r.idNumber)));
    const kinds = cards.map((c) => matchIdCard(c, records).kind);
    expect(kinds.filter((k) => k === "match")).toHaveLength(5);
    expect(kinds).toContain("none");
    expect(kinds).not.toContain("ambiguous");
    const fallback = cards.filter((c) => !records.some((r) => r.idNumber === c.idNumber) && matchIdCard(c, records).kind === "match");
    expect(fallback).toHaveLength(1);
  });
});
