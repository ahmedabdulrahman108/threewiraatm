import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { deleteVisitPhoto, getVisit, savePhotoNote, updateVisits, uploadVisitPhoto, visitPhotos, type Photo } from "@/lib/db";
import { categoryLabel } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { beforeFilled, MIN_NOTES, notesSaved, PHOTO_NOTE_MAX, PHOTO_SLOTS, photosComplete } from "@/lib/photos";
import { errorText, Modal, statusBadge, useAccount, useToast } from "./ui";
import { ReportButton, VisitNotes } from "./VisitViews";

type Pick = { file: File; url: string };
/** A note being added: its text and the after photo that goes with it. */
type Entry = { id: number; pick: Pick | null; note: string };

const CameraIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" />
  </svg>
);

/** The page a visit opens on when it is started: 4 photos before the work, then one after photo for each note. */
export function VisitPhotosView({ visitId }: { visitId: number }) {
  const account = useAccount();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const canUpload = can(account.role, "upload_photos");
  const canDelete = can(account.role, "delete_records");

  const visit = useQuery({ queryKey: ["visit", visitId], queryFn: () => getVisit(visitId), enabled: canUpload });
  const photos = useQuery({ queryKey: ["visit-photos", visitId], queryFn: () => visitPhotos(visitId), enabled: canUpload });
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const [entries, setEntries] = useState<Entry[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const nextId = useRef(1);
  const urlsRef = useRef<string[]>([]);
  urlsRef.current = [...Object.values(picks), ...entries.flatMap((e) => e.pick ?? [])].map((p) => p.url);
  useEffect(() => () => urlsRef.current.forEach((u) => URL.revokeObjectURL(u)), []);

  if (!canUpload) {
    return (
      <section className="surface-card">
        <div className="empty-state">
          <h4>You don't have access to this page</h4>
          <p>Your account type cannot upload visit photos.</p>
        </div>
      </section>
    );
  }
  if (visit.isPending || photos.isPending) return <section className="surface-card"><div className="row-loading">Loading…</div></section>;
  const v = visit.data;
  if (!v) {
    return (
      <section className="surface-card">
        <div className="empty-state">
          <h4>Visit not found</h4>
          <p>This visit does not exist or is outside your locations.</p>
          <Link to="/app/$page" params={{ page: "create-cleaning" }} className="btn btn-primary" style={{ marginTop: 12, textDecoration: "none" }}>Back to visits</Link>
        </div>
      </section>
    );
  }

  const saved = photos.data ?? [];
  const savedBefore = (slot: number) => saved.find((p) => p.kind === "before" && p.slot === slot);
  const savedAfter = saved.filter((p) => p.kind === "after");
  const changedNotes = savedAfter.filter((p) => edits[p.id] !== undefined && edits[p.id]?.trim() !== p.note);
  const filledEntries = entries.filter((e) => e.pick || e.note.trim());
  const pending = Object.keys(picks).length + filledEntries.length + changedNotes.length;

  const accept = (file: File | undefined): Pick | null => {
    if (!file) return null;
    if (!file.type.startsWith("image/")) { toast("Only image files can be uploaded."); return null; }
    if (file.size > 10 * 1024 * 1024) { toast("Each photo must be under 10 MB."); return null; }
    return { file, url: URL.createObjectURL(file) };
  };

  const chooseBefore = (slot: number, file: File | undefined) => {
    const pick = accept(file);
    if (!pick) return;
    setPicks((prev) => {
      const old = prev[slot];
      if (old) URL.revokeObjectURL(old.url);
      return { ...prev, [slot]: pick };
    });
  };

  const unpick = (slot: number) => setPicks((prev) => {
    const { [slot]: old, ...rest } = prev;
    if (old) URL.revokeObjectURL(old.url);
    return rest;
  });

  const addEntry = () => setEntries((prev) => [...prev, { id: nextId.current++, pick: null, note: "" }]);
  const patchEntry = (id: number, patch: Partial<Entry>) => setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  const chooseEntry = (entry: Entry, file: File | undefined) => {
    const pick = accept(file);
    if (!pick) return;
    if (entry.pick) URL.revokeObjectURL(entry.pick.url);
    patchEntry(entry.id, { pick });
  };
  const dropEntry = (entry: Entry) => {
    if (entry.pick) URL.revokeObjectURL(entry.pick.url);
    setEntries((prev) => prev.filter((e) => e.id !== entry.id));
  };

  const removeSaved = async (p: Photo) => {
    if (!window.confirm(p.kind === "after" ? "Delete this note and its photo?" : "Delete this photo?")) return;
    try {
      await deleteVisitPhoto(p);
      await qc.invalidateQueries();
    } catch (e) {
      toast(errorText(e));
    }
  };

  const save = async () => {
    if (pending === 0) return toast("Choose a photo or add a note first");
    if (filledEntries.some((e) => !e.pick)) return toast("Add the photo for each new note");
    if (filledEntries.some((e) => !e.note.trim())) return toast("Write the note for each new after photo");
    if (changedNotes.some((p) => !edits[p.id]?.trim())) return toast("A saved photo needs its note. Write it before saving.");
    setBusy(true);
    try {
      for (const slot of PHOTO_SLOTS) {
        const pick = picks[slot];
        if (!pick) continue;
        await uploadVisitPhoto(visitId, pick.file, account.userId, "before", slot);
        unpick(slot);
      }
      for (const entry of filledEntries) {
        if (!entry.pick) continue;
        await uploadVisitPhoto(visitId, entry.pick.file, account.userId, "after", null, entry.note);
        dropEntry(entry);
      }
      for (const p of changedNotes) await savePhotoNote(p.id, edits[p.id] ?? p.note);
      setEdits({});
      setEntries([]);
      const now = await visitPhotos(visitId);
      if (photosComplete(now)) {
        if (v.status !== "Completed") await updateVisits([visitId], { confirmed: true });
        await qc.invalidateQueries();
        toast(`Saved the photos and notes for ${v.visitId}`);
        void navigate({ to: "/app/$page", params: { page: `control-${v.category}` } });
        return;
      }
      await qc.invalidateQueries();
      toast(beforeFilled(now) < PHOTO_SLOTS.length
        ? `Saved. ${beforeFilled(now)} of ${PHOTO_SLOTS.length} before photos so far — add the rest to complete the visit.`
        : "Saved. Add a note with its photo to complete the visit.");
    } catch (e) {
      await qc.invalidateQueries({ queryKey: ["visit-photos", visitId] });
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-layout">
      <section className="surface-card">
        <div className="card-head">
          <div>
            <h2 className="card-title">Visit Photos - {v.visitId}</h2>
            <p className="card-subtitle"><span className="mono-code">{v.serial}</span> <span dir="auto">{v.machine}</span> • {v.location} • {v.date} • Inspector: {v.inspector || "—"}</p>
          </div>
          <div className="btn-row" style={{ alignItems: "center" }}>
            <span className={`badge ${statusBadge(v.status)}`}>{v.status}</span>
            <span className="table-meta"><strong className="tabular-nums">{beforeFilled(saved)}</strong> of {PHOTO_SLOTS.length} before • <strong className="tabular-nums">{notesSaved(saved)}</strong> notes saved</span>
          </div>
        </div>

        <div className="photo-slot-group">
          <h3 className="photo-slot-title">Before Photos</h3>
          <div className="photo-slots">
            {PHOTO_SLOTS.map((slot) => {
              const existing = savedBefore(slot);
              const pick = picks[slot];
              const name = `Before photo ${slot}`;
              if (existing) {
                return (
                  <div key={slot} className="photo-slot is-filled">
                    <button type="button" className="photo-slot-view" onClick={() => setOpen(existing.url)} aria-label={`Open ${name}`}>
                      <img src={existing.url} alt={name} />
                    </button>
                    <span className="photo-slot-tag is-saved">Saved</span>
                    {canDelete ? <button type="button" className="photo-remove" aria-label={`Delete ${name}`} onClick={() => void removeSaved(existing)}>×</button> : null}
                  </div>
                );
              }
              return (
                <div key={slot} className={`photo-slot ${pick ? "is-filled" : ""}`}>
                  <label className="photo-slot-pick">
                    {pick ? <img src={pick.url} alt={`${name} (not saved yet)`} /> : <><CameraIcon /><span>Before {slot}</span></>}
                    <input type="file" accept="image/*" hidden disabled={busy} aria-label={name} onChange={(e) => { chooseBefore(slot, e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {pick ? <span className="photo-slot-tag">Not saved</span> : null}
                  {pick && !busy ? <button type="button" className="photo-remove" aria-label={`Remove ${name}`} onClick={() => unpick(slot)}>×</button> : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="photo-slot-group">
          <h3 className="photo-slot-title">Notes &amp; After Photos</h3>
          <p className="table-meta" style={{ margin: "0 0 10px" }}>Add each note with its own after photo. The team leader and the bank read them, and the visit report prints them together.</p>
          <VisitNotes notes={v.notes} />
          {savedAfter.length + entries.length === 0 ? <p className="table-meta" style={{ margin: "0 0 10px" }}>No notes yet.</p> : (
            <div className="note-entries">
              {savedAfter.map((p, i) => {
                const name = `Note ${i + 1}`;
                return (
                  <div key={p.id} className="note-entry">
                    <div className="photo-slot is-filled">
                      <button type="button" className="photo-slot-view" onClick={() => setOpen(p.url)} aria-label={`Open the photo of ${name}`}>
                        <img src={p.url} alt={`Photo of ${name}`} />
                      </button>
                      <span className="photo-slot-tag is-saved">Saved</span>
                      {canDelete ? <button type="button" className="photo-remove" aria-label={`Delete ${name}`} onClick={() => void removeSaved(p)}>×</button> : null}
                    </div>
                    <div className="note-entry-text">
                      <label className="field-label" htmlFor={`note-${p.id}`}>{name}</label>
                      <textarea id={`note-${p.id}`} className="control tw-textarea" dir="auto" maxLength={PHOTO_NOTE_MAX} disabled={busy} placeholder="Write the note for this photo" value={edits[p.id] ?? p.note} onChange={(e) => setEdits((prev) => ({ ...prev, [p.id]: e.target.value }))} />
                    </div>
                  </div>
                );
              })}
              {entries.map((entry, i) => {
                const name = `Note ${savedAfter.length + i + 1}`;
                return (
                  <div key={`new-${entry.id}`} className="note-entry">
                    <div className={`photo-slot ${entry.pick ? "is-filled" : ""}`}>
                      <label className="photo-slot-pick">
                        {entry.pick ? <img src={entry.pick.url} alt={`Photo of ${name} (not saved yet)`} /> : <><CameraIcon /><span>After photo</span></>}
                        <input type="file" accept="image/*" hidden disabled={busy} aria-label={`Photo of ${name}`} onChange={(e) => { chooseEntry(entry, e.target.files?.[0]); e.target.value = ""; }} />
                      </label>
                      <span className="photo-slot-tag">Not saved</span>
                      {!busy ? <button type="button" className="photo-remove" aria-label={`Remove ${name}`} onClick={() => dropEntry(entry)}>×</button> : null}
                    </div>
                    <div className="note-entry-text">
                      <label className="field-label" htmlFor={`new-note-${entry.id}`}>{name}</label>
                      <textarea id={`new-note-${entry.id}`} className="control tw-textarea" dir="auto" maxLength={PHOTO_NOTE_MAX} disabled={busy} placeholder="Write the note for this photo" value={entry.note} onChange={(e) => patchEntry(entry.id, { note: e.target.value })} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={addEntry}>+ Add Note</button>
        </div>

        <div className="form-footer">
          <span className="table-meta">The visit moves to Control Visits - {categoryLabel(v.category)} once the {PHOTO_SLOTS.length} before photos and at least {MIN_NOTES} note with its photo are saved. The bank reviews them from there.</span>
          <div className="btn-row">
            <Link to="/app/$page" params={{ page: `create-${v.category}` }} className="btn btn-secondary" style={{ textDecoration: "none" }}>Back</Link>
            {photosComplete(saved) ? <ReportButton visit={v} className="btn btn-secondary" /> : null}
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : pending ? `Save (${pending})` : "Save"}</button>
          </div>
        </div>
      </section>

      {open ? (
        <Modal title="Visit Photo" wide onClose={() => setOpen(null)}>
          <img className="lightbox-img" src={open} alt="Visit photo enlarged" />
        </Modal>
      ) : null}
    </div>
  );
}
