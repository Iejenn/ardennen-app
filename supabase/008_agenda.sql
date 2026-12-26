-- Ardennen App 008: lijst met activiteiten, stemmen per reis en een agenda voor eten en activiteiten.
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Vaste lijst met ideeën, voor alle reizen samen
CREATE TABLE public.activities (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  url         text CHECK (url ~* '^https?://' AND length(url) <= 1000),
  notes       text CHECK (length(notes) <= 300),
  added_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX activities_name_key ON public.activities (lower(name));
CREATE INDEX activities_added_by_idx ON public.activities (added_by);

-- Eén stem per persoon per activiteit, elke reis opnieuw
CREATE TABLE public.activity_votes (
  trip_id      uuid NOT NULL REFERENCES public.trips(id)      ON DELETE CASCADE,
  activity_id  uuid NOT NULL REFERENCES public.activities(id) ON DELETE CASCADE,
  profile_id   uuid NOT NULL REFERENCES public.profiles(id)   ON DELETE CASCADE,
  level        text NOT NULL CHECK (level IN ('nice', 'want', 'join')),
  PRIMARY KEY (trip_id, activity_id, profile_id)
);
CREATE INDEX activity_votes_activity_idx ON public.activity_votes (activity_id);
CREATE INDEX activity_votes_profile_idx  ON public.activity_votes (profile_id);

CREATE TABLE public.trip_plans (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id       uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  day           date NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('breakfast', 'lunch', 'dinner', 'activity')),
  title         text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  starts_at     time,  -- leeg = geen vaste tijd
  household_id  uuid REFERENCES public.households(id) ON DELETE SET NULL,  -- wie het regelt
  activity_id   uuid REFERENCES public.activities(id) ON DELETE SET NULL,  -- uit de lijst gekozen
  notes         text CHECK (length(notes) <= 300),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_plans_trip_day_idx  ON public.trip_plans (trip_id, day);
CREATE INDEX trip_plans_household_idx ON public.trip_plans (household_id);
CREATE INDEX trip_plans_activity_idx  ON public.trip_plans (activity_id);

ALTER TABLE public.trip_plans     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activities     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_plans, public.activities, public.activity_votes FROM anon, authenticated;
GRANT SELECT ON public.trip_plans, public.activities, public.activity_votes TO authenticated;
CREATE POLICY activities_select_member ON public.activities FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY activity_votes_select_member ON public.activity_votes FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY trip_plans_select_member ON public.trip_plans FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- De agenda is van iedereen samen: elk familielid mag alles toevoegen en aanpassen.
CREATE FUNCTION public.save_plan(
  p_id           uuid,
  p_trip_id      uuid,
  p_day          date,
  p_kind         text,
  p_title        text,
  p_starts_at    time DEFAULT NULL,
  p_household_id uuid DEFAULT NULL,
  p_notes        text DEFAULT NULL,
  p_activity_id  uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.trips WHERE id = p_trip_id AND p_day BETWEEN starts_on AND ends_on) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_dates');
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.trip_plans (trip_id, day, kind, title, starts_at, household_id, notes, activity_id)
    VALUES (p_trip_id, p_day, p_kind, trim(p_title), p_starts_at, p_household_id, nullif(trim(p_notes), ''), p_activity_id)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.trip_plans
       SET day = p_day, kind = p_kind, title = trim(p_title), starts_at = p_starts_at,
           household_id = p_household_id, notes = nullif(trim(p_notes), ''), activity_id = p_activity_id
     WHERE id = p_id AND trip_id = p_trip_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE FUNCTION public.delete_plan(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.trip_plans WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Toevoegen mag elk familielid, aanpassen en verwijderen alleen wie het toevoegde (of de beheerder).
CREATE FUNCTION public.save_activity(p_id uuid, p_name text, p_url text DEFAULT NULL, p_notes text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.activities (name, url, notes, added_by)
    VALUES (trim(p_name), nullif(trim(p_url), ''), nullif(trim(p_notes), ''), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.activities
       SET name = trim(p_name), url = nullif(trim(p_url), ''), notes = nullif(trim(p_notes), '')
     WHERE id = p_id AND (added_by = auth.uid() OR public.is_admin())
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  WHEN check_violation OR not_null_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE FUNCTION public.delete_activity(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  DELETE FROM public.activities
   WHERE id = p_id AND public.is_member() AND (added_by = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Eigen stem zetten; p_level NULL haalt hem weg.
CREATE FUNCTION public.set_activity_vote(p_trip_id uuid, p_activity_id uuid, p_level text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_level IS NULL THEN
    DELETE FROM public.activity_votes
     WHERE trip_id = p_trip_id AND activity_id = p_activity_id AND profile_id = auth.uid();
  ELSE
    INSERT INTO public.activity_votes (trip_id, activity_id, profile_id, level)
    VALUES (p_trip_id, p_activity_id, auth.uid(), p_level)
    ON CONFLICT (trip_id, activity_id, profile_id) DO UPDATE SET level = EXCLUDED.level;
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION
  public.save_plan(uuid, uuid, date, text, text, time, uuid, text, uuid), public.delete_plan(uuid),
  public.save_activity(uuid, text, text, text), public.delete_activity(uuid),
  public.set_activity_vote(uuid, uuid, text)
TO authenticated;
REVOKE EXECUTE ON FUNCTION
  public.save_plan(uuid, uuid, date, text, text, time, uuid, text, uuid), public.delete_plan(uuid),
  public.save_activity(uuid, text, text, text), public.delete_activity(uuid),
  public.set_activity_vote(uuid, uuid, text)
FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_5_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname IN ('save_plan', 'delete_plan', 'save_activity', 'delete_activity', 'set_activity_vote');
