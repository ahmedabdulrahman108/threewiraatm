import { describe, expect, it } from "vitest";
import { photosComplete } from "@/lib/photos";

const before = (slots: number[]) => slots.map((slot) => ({ kind: "before" as const, slot, note: "" }));
const after = (notes: string[]) => notes.map((note) => ({ kind: "after" as const, slot: null, note }));

describe("visit photos", () => {
  it("is complete with 4 before photos and one note with its photo", () => {
    expect(photosComplete([...before([1, 2, 3, 4]), ...after(["Keypad replaced"])])).toBe(true);
  });

  it("takes as many after photos as there are notes", () => {
    expect(photosComplete([...before([1, 2, 3, 4]), ...after(["One", "Two", "Three", "Four", "Five", "Six"])])).toBe(true);
  });

  it("is not complete while a before photo is missing or no note is saved", () => {
    expect(photosComplete([...before([1, 2, 3]), ...after(["Keypad replaced"])])).toBe(false);
    expect(photosComplete(before([1, 2, 3, 4]))).toBe(false);
  });

  it("does not count an after photo that has no note", () => {
    expect(photosComplete([...before([1, 2, 3, 4]), ...after(["", "  "])])).toBe(false);
  });
});
