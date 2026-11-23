// Proves: the [PBT] traceability script (task 0.3)
import { describe, expect, it } from "vitest";
import { citedIds, missingIds, pbtRequirementIds } from "../scripts/check-pbt";

const reqs = `## A
2.8 If x, then y. **[PBT]** (turn
reducer is idempotent)
2.9 Plain criterion.
2.10 Another one
that ends later **[PBT]**
`;

describe("check-pbt", () => {
  it("finds PBT criteria across continuation lines", () => {
    expect(pbtRequirementIds(reqs)).toEqual(["2.8", "2.10"]);
  });
  it("reads ids from the leading comment only", () => {
    expect(citedIds("// Req 2.8, 2.10\nconst a = '9.9';")).toEqual(["2.8", "2.10"]);
  });
  it("reports uncited ids", () => {
    expect(missingIds(reqs, ["// Req 2.8\n"])).toEqual(["2.10"]);
    expect(missingIds(reqs, ["// Req 2.8, 2.10\n"])).toEqual([]);
  });
});
