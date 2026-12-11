import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { deleteVisitPhoto, getVisit, updateVisits, uploadVisitPhoto, visitPhotos, type Photo } from "@/lib/db";
import { categoryLabel } from "@/lib/nav";
import { can } from "@/lib/permissions";
import { filledSlots, KIND_LABEL, PHOTO_KINDS, PHOTO_SLOTS, PHOTOS_PER_VISIT, photosComplete, type PhotoKind } from "@/lib/photos";
import { errorText, Modal, statusBadge, useAccount, useToast } from "./ui";
import { NOTES_MAX, ReportButton } from "./VisitViews";

type Pick = { file: File; url: string };
const key = (kind: PhotoKind, slot: number) => `${kind}-${slot}`;

/** The page a visit opens on when it is started: 4 photos before the work and 4 after it. */
export function VisitPhotosView({ visitId }: { visitId: number }) {
  const account = useAccount();
  const toast = useToast();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const canUpload = can(account.role, "upload_photos");
  const canDelete = can(account.role, "delete_records");

  const visit = useQuery({ queryKey: ["visit", visitId], queryFn: () => getVisit(visitId), enabled: canUpload });
  const photos = useQuery({ queryKey: ["visit-photos", visitId], queryFn: () => visitPhotos(visitId), enabled: canUpload });
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const picksRef = useRef(picks);
  picksRef.current = picks;
  useEffect(() => () => Object.values(picksRef.current).forEach((p) => URL.revokeObjectURL(p.url)), []);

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
  const savedAt = (kind: PhotoKind, slot: number) => saved.find((p) => p.kind === kind && p.slot === slot);
  const pending = Object.keys(picks).length;
  const done = filledSlots(saved);
  const notes = draft ?? v.notes;
  const notesChanged = notes.trim() !== v.notes;

  const choose = (kind: PhotoKind, slot: number, file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) return toast("Only image files can be uploaded.");
    if (file.size > 10 * 1024 * 1024) return toast("Each photo must be under 10 MB.");
    setPicks((prev) => {
      const old = prev[key(kind, slot)];
      if (old) URL.revokeObjectURL(old.url);
      return { ...prev, [key(kind, slot)]: { file, url: URL.createObjectURL(file) } };
    });
  };

  const unpick = (k: string) => setPicks((prev) => {
    const { [k]: old, ...rest } = prev;
    if (old) URL.revokeObjectURL(old.url);
    return rest;
  });

  const removeSaved = async (p: Photo) => {
    if (!window.confirm("Delete this photo?")) return;
    try {
      await deleteVisitPhoto(p);
      await qc.invalidateQueries();
    } catch (e) {
      toast(errorText(e));
    }
  };

  const save = async () => {
    if (pending === 0 && !notesChanged) return toast("Choose a photo or write a note first");
    setBusy(true);
    try {
      if (notesChanged) {
        await updateVisits([visitId], { notes: notes.trim() });
        setDraft(null);
        if (pending === 0) {
          await qc.invalidateQueries();
          toast(`Saved the notes for ${v.visitId}`);
          return;
        }
      }
      for (const kind of PHOTO_KINDS) {
        for (const slot of PHOTO_SLOTS) {
          const pick = picks[key(kind, slot)];
          if (!pick) continue;
          await uploadVisitPhoto(visitId, pick.file, account.userId, kind, slot);
          unpick(key(kind, slot));
        }
      }
      const now = await visitPhotos(visitId);
      if (photosComplete(now)) {
        if (v.status !== "Completed") await updateVisits([visitId], { confirmed: true });
        await qc.invalidateQueries();
        toast(`Saved all ${PHOTOS_PER_VISIT} photos for ${v.visitId}`);
        void navigate({ to: "/app/$page", params: { page: `control-${v.category}` } });
        return;
      }
      await qc.invalidateQueries();
      toast(`Saved ${filledSlots(now)} of ${PHOTOS_PER_VISIT} photos. Add the rest to complete the visit.`);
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
            <span className="table-meta"><strong className="tabular-nums">{done}</strong> of {PHOTOS_PER_VISIT} saved</span>
          </div>
        </div>

        {PHOTO_KINDS.map((kind) => (
          <div key={kind} className="photo-slot-group">
            <h3 className="photo-slot-title">{KIND_LABEL[kind]} Photos</h3>
            <div className="photo-slots">
              {PHOTO_SLOTS.map((slot) => {
                const k = key(kind, slot);
                const existing = savedAt(kind, slot);
                const pick = picks[k];
                const name = `${KIND_LABEL[kind]} photo ${slot}`;
                if (existing) {
                  return (
                    <div key={k} className="photo-slot is-filled">
                      <button type="button" className="photo-slot-view" onClick={() => setOpen(existing.url)} aria-label={`Open ${name}`}>
                        <img src={existing.url} alt={name} />
                      </button>
                      <span className="photo-slot-tag is-saved">Saved</span>
                      {canDelete ? <button type="button" className="photo-remove" aria-label={`Delete ${name}`} onClick={() => void removeSaved(existing)}>×</button> : null}
                    </div>
                  );
                }
                return (
                  <div key={k} className={`photo-slot ${pick ? "is-filled" : ""}`}>
                    <label className="photo-slot-pick">
                      {pick ? <img src={pick.url} alt={`${name} (not saved yet)`} /> : (
                        <>
                          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" />
                          </svg>
                          <span>{KIND_LABEL[kind]} {slot}</span>
                        </>
                      )}
                      <input type="file" accept="image/*" hidden disabled={busy} aria-label={name} onChange={(e) => { choose(kind, slot, e.target.files?.[0]); e.target.value = ""; }} />
                    </label>
                    {pick ? <span className="photo-slot-tag">Not saved</span> : null}
                    {pick && !busy ? <button type="button" className="photo-remove" aria-label={`Remove ${name}`} onClick={() => unpick(k)}>×</button> : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}

        <div className="field" style={{ marginBottom: 16 }}>
          <label className="field-label" htmlFor="visitNotes">Visit Notes</label>
          <textarea id="visitNotes" className="control tw-textarea" dir="auto" maxLength={NOTES_MAX} disabled={busy} placeholder="Anything noticed during the visit or the upload. The team leader and the bank read these notes." value={notes} onChange={(e) => setDraft(e.target.value)} />
          <span className="table-meta">Saved with the photos and printed in the visit report.</span>
        </div>

        <div className="form-footer">
          <span className="table-meta">The visit moves to Control Visits - {categoryLabel(v.category)} once all {PHOTOS_PER_VISIT} photos are saved. The bank reviews them from there.</span>
          <div className="btn-row">
            <Link to="/app/$page" params={{ page: `create-${v.category}` }} className="btn btn-secondary" style={{ textDecoration: "none" }}>Back</Link>
            {photosComplete(saved) ? <ReportButton visit={v} className="btn btn-secondary" /> : null}
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : pending ? `Save Photos (${pending})` : notesChanged ? "Save Notes" : "Save Photos"}</button>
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
