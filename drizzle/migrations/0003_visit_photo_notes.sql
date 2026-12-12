ALTER TABLE public.visit_photos ADD COLUMN note text NOT NULL DEFAULT '';
ALTER TABLE public.visit_photos ADD CONSTRAINT visit_photos_note_length CHECK (char_length(note) <= 500);

REVOKE UPDATE ON public.visit_photos FROM authenticated;
GRANT UPDATE (note) ON public.visit_photos TO authenticated;

CREATE POLICY "Staff edit photo notes" ON public.visit_photos FOR UPDATE TO authenticated
  USING (public.is_staff(auth.uid()) AND public.can_view_visit(auth.uid(), visit_id))
  WITH CHECK (public.is_staff(auth.uid()) AND public.can_view_visit(auth.uid(), visit_id));