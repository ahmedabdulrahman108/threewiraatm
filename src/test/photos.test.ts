import { describe, expect, it } from "vitest";
import { photosComplete, type PhotoKind } from "@/lib/photos";

const set = (kind: PhotoKind, slots: number[]) => slots.map((slot) => ({ kind, slot }));

describe("visit photos", () => {
  it("is complete with 4 before photos and 4 after photos", () => {
    expect(photosComplete([...set("before", [1, 2, 3, 4]), ...set("after", [1, 2, 3, 4])])).toBe(true);
  });

  it("is not complete while any before or after photo is missing", () => {
    expect(photosComplete([...set("before", [1, 2, 3, 4]), ...set("after", [1, 2, 3])])).toBe(false);
    expect(photosComplete([...set("before", [1, 2, 3]), ...set("after", [1, 2, 3, 4])])).toBe(false);
    expect(photosComplete(set("before", [1, 2, 3, 4]))).toBe(false);
  });

  it("does not count older photos that have no position", () => {
    const loose = Array.from({ length: 8 }, () => ({ kind: "after" as const, slot: null }));
    expect(photosComplete(loose)).toBe(false);
  });
});
