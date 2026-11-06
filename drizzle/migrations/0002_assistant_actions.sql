CREATE TABLE public.assistant_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  instruction text NOT NULL DEFAULT '',
  reply text NOT NULL DEFAULT '',
  ops jsonb NOT NULL DEFAULT '[]'::jsonb,
  undo jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'applied',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.assistant_actions TO authenticated;
GRANT ALL ON public.assistant_actions TO service_role;
ALTER TABLE public.assistant_actions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own assistant actions" ON public.assistant_actions FOR ALL TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());
CREATE INDEX assistant_actions_course_idx ON public.assistant_actions(course_id, created_at DESC);