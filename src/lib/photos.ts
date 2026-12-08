// A visit carries 4 photos taken before the work and 4 taken after it.
export type PhotoKind = "before" | "after";
export const PHOTO_KINDS: readonly PhotoKind[] = ["before", "after"];
export const PHOTO_SLOTS: readonly number[] = [1, 2, 3, 4];
export const PHOTOS_PER_VISIT = PHOTO_KINDS.length * PHOTO_SLOTS.length;
export const KIND_LABEL: Record<PhotoKind, string> = { before: "Before", after: "After" };

type Slotted = { kind: PhotoKind; slot: number | null };

/** How many of the 8 photo positions are filled. */
export function filledSlots(photos: readonly Slotted[]): number {
  const seen = new Set<string>();
  for (const p of photos) if (p.slot !== null && PHOTO_SLOTS.includes(p.slot)) seen.add(`${p.kind}-${p.slot}`);
  return seen.size;
}

/** A visit's photos are complete once all 4 before and all 4 after photos are saved. */
export function photosComplete(photos: readonly Slotted[]): boolean {
  return filledSlots(photos) === PHOTOS_PER_VISIT;
}
