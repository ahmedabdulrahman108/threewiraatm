import { describe, expect, it } from "vitest";
import { fitInside, photosByPosition, reportFileName } from "@/lib/visit-report";

describe("visit report", () => {
  it("fits a photo inside its box without stretching it", () => {
    const wide = fitInside(4000, 3000, 90, 58);
    expect(wide.w).toBeCloseTo(77.33, 2);
    expect(wide.h).toBeCloseTo(58, 5);
    const tall = fitInside(3000, 4000, 90, 58);
    expect(tall.w).toBeCloseTo(43.5, 5);
    expect(tall.h).toBeCloseTo(58, 5);
    expect(fitInside(0, 0, 90, 58)).toEqual({ w: 0, h: 0 });
  });

  it("puts each photo at its own position and leaves missing ones empty", () => {
    const photos = [
      { kind: "before" as const, slot: 3, id: "b3" },
      { kind: "after" as const, slot: 1, id: "a1" },
      { kind: "before" as const, slot: 1, id: "b1" },
    ];
    expect(photosByPosition(photos, "before").map((p) => p?.id ?? null)).toEqual(["b1", null, "b3", null]);
    expect(photosByPosition(photos, "after").map((p) => p?.id ?? null)).toEqual(["a1", null, null, null]);
  });

  it("names the file after the visit and the machine", () => {
    expect(reportFileName({ visitId: "V-984140", serial: "ATM 00/12" })).toBe("visit-report-v-984140-atm-00-12.pdf");
  });
});
