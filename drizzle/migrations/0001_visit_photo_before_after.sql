ALTER TABLE public.visit_photos
  ADD COLUMN kind text NOT NULL DEFAULT 'after' CHECK (kind IN ('before', 'after')),
  ADD COLUMN slot smallint CHECK (slot BETWEEN 1 AND 4);
CREATE UNIQUE INDEX visit_photos_slot_key ON public.visit_photos (visit_id, kind, slot) WHERE slot IS NOT NULL;