import { describe, expect, it } from "vitest";
import { fitInside, notedPhotos, reportFileName } from "@/lib/visit-report";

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

  it("prints one after photo per note and leaves out before photos and photos without a note", () => {
    const photos = [
      { kind: "after" as const, slot: 3, note: "Screen cracked", id: "a3" },
      { kind: "before" as const, slot: 1, note: "Dusty", id: "b1" },
      { kind: "after" as const, slot: 1, note: "Keypad replaced", id: "a1" },
      { kind: "after" as const, slot: 2, note: "   ", id: "a2" },
      { kind: "after" as const, slot: 4, note: "", id: "a4" },
    ];
    expect(notedPhotos(photos).map((p) => p.id)).toEqual(["a1", "a3"]);
    expect(notedPhotos(photos.filter((p) => p.kind === "before"))).toEqual([]);
  });

  it("names the file after the visit and the machine", () => {
    expect(reportFileName({ visitId: "V-984140", serial: "ATM 00/12" })).toBe("visit-report-v-984140-atm-00-12.pdf");
  });
});
