ALTER TABLE public.visits ADD COLUMN notes text NOT NULL DEFAULT '';
ALTER TABLE public.visits ADD CONSTRAINT visits_notes_length CHECK (char_length(notes) <= 2000);