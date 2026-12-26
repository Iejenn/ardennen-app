-- Ardennen App 011: "Gaat niet meer mee" en de fotoquiz.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- ---------- Gaat niet meer mee ----------
-- Uitzetten in plaats van verwijderen: oude reizen en kosten blijven kloppen.
ALTER TABLE public.persons ADD COLUMN active boolean NOT NULL DEFAULT true;

-- p_access: NULL = toegang tot de app niet wijzigen, false = stoppen, true = weer geven (alleen beheerder).
CREATE FUNCTION public.set_persons_active(p_person_ids uuid[], p_active boolean, p_access boolean DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_households uuid[];
BEGIN
  SELECT array_agg(DISTINCT household_id) INTO v_households FROM public.persons WHERE id = ANY (p_person_ids);
  IF v_households IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', CASE WHEN public.is_member() THEN 'not_found' ELSE 'not_allowed' END);
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_households) AS h (id) WHERE NOT public.can_edit_household(h.id))
     OR (p_access IS NOT NULL AND NOT public.is_admin()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

  UPDATE public.persons SET active = p_active WHERE id = ANY (p_person_ids);

  -- Ook accounts zonder gekozen persoon, als van hun gezin niemand meer meegaat. Nooit jezelf.
  IF p_access IS NOT NULL THEN
    UPDATE public.profiles pr SET blocked = NOT p_access
     WHERE pr.id <> auth.uid()
       AND (pr.person_id = ANY (p_person_ids)
         OR (pr.person_id IS NULL AND NOT p_access AND pr.household_id = ANY (v_households)
             AND NOT EXISTS (SELECT 1 FROM public.persons p WHERE p.household_id = pr.household_id AND p.active)));
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Zelfde functie als in 002; nieuw is alleen "AND active", zodat "Iedereen gaat mee" geen oud-leden aanmeldt.
CREATE OR REPLACE FUNCTION public.set_household_participation(p_trip_id uuid, p_household_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.can_edit_household(p_household_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  INSERT INTO public.participation (trip_id, person_id, status)
  SELECT p_trip_id, id, p_status FROM public.persons WHERE household_id = p_household_id AND active
  ON CONFLICT (trip_id, person_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- ---------- Fotoquiz ----------
-- Eén rij per gestelde vraag. Gaat een foto weg, dan vervallen de punten ervan ook.
CREATE TABLE public.quiz_rounds (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_id    uuid NOT NULL REFERENCES public.persons(id) ON DELETE CASCADE,
  photo_id     uuid NOT NULL REFERENCES public.trip_photos(id) ON DELETE CASCADE,
  counts       boolean NOT NULL,  -- false = foto al eens gehad, dus oefenen zonder punten
  points       int,               -- NULL = nog niet beantwoord
  created_at   timestamptz NOT NULL DEFAULT now(),
  answered_at  timestamptz
);
-- Elke foto telt één keer per persoon, en er staat hooguit één vraag open:
-- verversen geeft dus geen makkelijkere foto.
CREATE UNIQUE INDEX quiz_rounds_counts_idx ON public.quiz_rounds (person_id, photo_id) WHERE counts;
CREATE UNIQUE INDEX quiz_rounds_open_idx   ON public.quiz_rounds (person_id) WHERE answered_at IS NULL;
CREATE INDEX quiz_rounds_photo_idx         ON public.quiz_rounds (photo_id);

-- Bewust zonder policy: lezen en schrijven kan alleen via de functies hieronder.
ALTER TABLE public.quiz_rounds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.quiz_rounds FROM anon, authenticated;

-- Volgende vraag, of de vraag die nog openstaat. p_previous: liever niet twee keer dezelfde foto na elkaar.
CREATE FUNCTION public.start_quiz(p_previous uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_person uuid;
  v_round  public.quiz_rounds;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  SELECT person_id INTO v_person FROM public.profiles WHERE id = auth.uid();
  IF v_person IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_person');
  END IF;

  SELECT * INTO v_round FROM public.quiz_rounds WHERE person_id = v_person AND answered_at IS NULL;
  IF v_round.id IS NULL THEN
    -- Met foto's uit maar één jaar valt er niets te raden
    IF (SELECT count(DISTINCT extract(year FROM t.starts_on)) FROM public.trip_photos f
          JOIN public.trips t ON t.id = f.trip_id WHERE t.starts_on <= current_date) < 2 THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'no_photos');
    END IF;
    INSERT INTO public.quiz_rounds (person_id, photo_id, counts)
    SELECT v_person, x.id, NOT x.seen
      FROM (SELECT f.id, EXISTS (SELECT 1 FROM public.quiz_rounds r
                                  WHERE r.person_id = v_person AND r.photo_id = f.id AND r.counts) AS seen
              FROM public.trip_photos f JOIN public.trips t ON t.id = f.trip_id
             WHERE t.starts_on <= current_date) AS x
     ORDER BY x.seen, x.id IS NOT DISTINCT FROM p_previous, random()
     LIMIT 1
    ON CONFLICT DO NOTHING;  -- twee keer tegelijk gevraagd: dan staat er al een open
    SELECT * INTO v_round FROM public.quiz_rounds WHERE person_id = v_person AND answered_at IS NULL;
  END IF;
  RETURN jsonb_build_object('ok', true, 'round_id', v_round.id, 'photo_id', v_round.photo_id, 'counts', v_round.counts);
END;
$$;

-- Kijkt het jaartal na: goed = 3 punten, fout = -1. Kan maar één keer per vraag.
CREATE FUNCTION public.answer_quiz(p_round_id uuid, p_year int)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_round  public.quiz_rounds;
  v_trip   public.trips;
  v_year   int;
  v_points int;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_year IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;
  -- FOR UPDATE: twee antwoorden tegelijk tellen niet dubbel
  SELECT r.* INTO v_round FROM public.quiz_rounds r
   WHERE r.id = p_round_id AND r.answered_at IS NULL
     AND r.person_id = (SELECT person_id FROM public.profiles WHERE id = auth.uid())
     FOR UPDATE;
  IF v_round.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  SELECT t.* INTO v_trip FROM public.trips t JOIN public.trip_photos f ON f.trip_id = t.id WHERE f.id = v_round.photo_id;
  v_year := extract(year FROM v_trip.starts_on);
  v_points := CASE WHEN NOT v_round.counts THEN 0 WHEN p_year = v_year THEN 3 ELSE -1 END;
  IF v_round.counts THEN
    UPDATE public.quiz_rounds SET points = v_points, answered_at = now() WHERE id = v_round.id;
  ELSE
    DELETE FROM public.quiz_rounds WHERE id = v_round.id;  -- oefenen hoeven we niet te bewaren
  END IF;
  RETURN jsonb_build_object('ok', true, 'correct', p_year = v_year, 'year', v_year, 'trip', v_trip.name, 'points', v_points);
END;
$$;

-- Tussenstand voor de ranglijst
CREATE FUNCTION public.quiz_scores()
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true, 'scores', coalesce((
    SELECT jsonb_agg(jsonb_build_object('person_id', s.person_id, 'points', s.points, 'correct', s.correct, 'played', s.played))
      FROM (SELECT person_id, sum(points) AS points, count(*) FILTER (WHERE points > 0) AS correct, count(*) AS played
              FROM public.quiz_rounds WHERE answered_at IS NOT NULL GROUP BY person_id) AS s), '[]'::jsonb));
END;
$$;

GRANT EXECUTE ON FUNCTION
  public.set_persons_active(uuid[], boolean, boolean), public.set_household_participation(uuid, uuid, text),
  public.start_quiz(uuid), public.answer_quiz(uuid, int), public.quiz_scores()
TO authenticated;
REVOKE EXECUTE ON FUNCTION
  public.set_persons_active(uuid[], boolean, boolean), public.set_household_participation(uuid, uuid, text),
  public.start_quiz(uuid), public.answer_quiz(uuid, int), public.quiz_scores()
FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_5_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
    AND proname IN ('set_persons_active', 'start_quiz', 'answer_quiz', 'quiz_scores')
  UNION ALL
  SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'persons' AND column_name = 'active'
) AS x;
