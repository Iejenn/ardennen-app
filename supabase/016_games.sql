-- Ardennen App 016: lijst met spellen (links) die in de app openen.
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

CREATE TABLE public.games (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  url         text NOT NULL CHECK (url ~* '^https://[^/\s]+' AND length(url) <= 1000),  -- http werkt niet binnen een https-app
  notes       text CHECK (length(notes) <= 200),
  in_app      boolean NOT NULL DEFAULT true,  -- false: de site staat niet toe dat hij in de app wordt getoond
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX games_name_key ON public.games (lower(name));

ALTER TABLE public.games ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.games FROM anon, authenticated;
GRANT SELECT ON public.games TO authenticated;
CREATE POLICY games_select_member ON public.games FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- Alleen de beheerder: hiermee komt een andere site binnen de app
CREATE FUNCTION public.save_game(p_id uuid, p_name text, p_url text, p_notes text DEFAULT NULL, p_in_app boolean DEFAULT true)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.games (name, url, notes, in_app)
    VALUES (trim(p_name), trim(p_url), nullif(trim(p_notes), ''), p_in_app)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.games SET name = trim(p_name), url = trim(p_url), notes = nullif(trim(p_notes), ''), in_app = p_in_app
     WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION
  WHEN unique_violation THEN RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  WHEN check_violation OR not_null_violation THEN RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE FUNCTION public.delete_game(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.games WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_game(uuid, text, text, text, boolean), public.delete_game(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.save_game(uuid, text, text, text, boolean), public.delete_game(uuid) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_3_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('save_game', 'delete_game')
  UNION ALL
  SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = 'games'
) AS x;
