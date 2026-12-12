// A visit carries 4 photos taken before the work, then one after photo for each note written on it.
export type PhotoKind = "before" | "after";
export const PHOTO_KINDS: readonly PhotoKind[] = ["before", "after"];
/** The positions of the before photos. */
export const PHOTO_SLOTS: readonly number[] = [1, 2, 3, 4];
export const KIND_LABEL: Record<PhotoKind, string> = { before: "Before", after: "After" };
/** Longest note that can be written on one photo. */
export const PHOTO_NOTE_MAX = 500;
/** Notes (each with its after photo) a visit needs before it counts as complete. */
export const MIN_NOTES = 1;

type Placed = { kind: PhotoKind; slot: number | null; note: string };

/** How many of the 4 before positions are filled. */
export function beforeFilled(photos: readonly Placed[]): number {
  const seen = new Set<number>();
  for (const p of photos) if (p.kind === "before" && p.slot !== null && PHOTO_SLOTS.includes(p.slot)) seen.add(p.slot);
  return seen.size;
}

/** How many notes are saved with their after photo. */
export function notesSaved(photos: readonly Placed[]): number {
  return photos.filter((p) => p.kind === "after" && p.note.trim() !== "").length;
}

/** A visit's photos are complete once all 4 before photos and at least one note with its photo are saved. */
export function photosComplete(photos: readonly Placed[]): boolean {
  return beforeFilled(photos) === PHOTO_SLOTS.length && notesSaved(photos) >= MIN_NOTES;
}
