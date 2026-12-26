-- Ardennen App 013: "Wie neemt wat mee?", boodschappen, huisinfo en de quizstand per reis (voor de terugblik).
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

CREATE TABLE public.trip_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  list        text NOT NULL CHECK (list IN ('pack', 'shop')),  -- meenemen of boodschappen
  name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  plan_id     uuid REFERENCES public.trip_plans(id) ON DELETE SET NULL,  -- boodschap voor deze maaltijd
  taken_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,    -- wie het meeneemt of in de kar legde
  done        boolean NOT NULL DEFAULT false,  -- boodschap: ligt in de kar
  added_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_items_trip_idx     ON public.trip_items (trip_id, list);
CREATE INDEX trip_items_plan_idx     ON public.trip_items (plan_id);
CREATE INDEX trip_items_taken_by_idx ON public.trip_items (taken_by);
CREATE INDEX trip_items_added_by_idx ON public.trip_items (added_by);
-- Meenemen: elk ding staat er één keer op, anders komen er toch vier waterkokers
CREATE UNIQUE INDEX trip_items_pack_key ON public.trip_items (trip_id, lower(name)) WHERE list = 'pack';

ALTER TABLE public.trip_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_items FROM anon, authenticated;
GRANT SELECT ON public.trip_items TO authenticated;
CREATE POLICY trip_items_select_member ON public.trip_items FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- Handig als je er bent. Alleen zichtbaar voor de familie, net als de rest van het huis.
ALTER TABLE public.houses
  ADD COLUMN address       text CHECK (length(address) <= 200),
  ADD COLUMN check_in      time,
  ADD COLUMN check_out     time,
  ADD COLUMN wifi_name     text CHECK (length(wifi_name) <= 64),
  ADD COLUMN wifi_password text CHECK (length(wifi_password) <= 64),
  ADD COLUMN info          text CHECK (length(info) <= 1000);

-- De lijsten zijn van iedereen samen, net als de agenda. Meer dingen tegelijk kan.
CREATE FUNCTION public.add_trip_items(p_trip_id uuid, p_list text, p_names text[], p_plan_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_added int;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF coalesce(cardinality(p_names), 0) NOT BETWEEN 1 AND 100
     OR (p_plan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.trip_plans WHERE id = p_plan_id AND trip_id = p_trip_id)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;
  IF (SELECT count(*) FROM public.trip_items WHERE trip_id = p_trip_id) + cardinality(p_names) > 500 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'list_full');
  END IF;
  -- clock_timestamp: zo blijft de volgorde zoals je hem intypte
  INSERT INTO public.trip_items (trip_id, list, name, plan_id, added_by, created_at)
  SELECT p_trip_id, p_list, trim(n.name), p_plan_id, auth.uid(), clock_timestamp()
    FROM unnest(p_names) WITH ORDINALITY AS n(name, place) ORDER BY n.place
  ON CONFLICT (trip_id, lower(name)) WHERE list = 'pack' DO NOTHING;
  GET DIAGNOSTICS v_added = ROW_COUNT;
  IF v_added = 0 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  END IF;
  RETURN jsonb_build_object('ok', true, 'added', v_added);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Meenemen: "neem ik mee" aan of uit, alleen voor jezelf (de beheerder kan iedereen vrijmaken).
-- Boodschappen: afvinken mag iedereen.
CREATE FUNCTION public.set_trip_item(p_id uuid, p_on boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_item public.trip_items;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  ELSIF p_on IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;
  -- FOR UPDATE: tikken er twee tegelijk, dan krijgt maar één het
  SELECT * INTO v_item FROM public.trip_items WHERE id = p_id FOR UPDATE;
  IF v_item.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF v_item.list = 'pack' AND v_item.taken_by <> auth.uid() AND (p_on OR NOT public.is_admin()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_taken');
  END IF;
  UPDATE public.trip_items
     SET taken_by = CASE WHEN p_on THEN auth.uid() END, done = p_on AND list = 'shop'
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE FUNCTION public.delete_trip_item(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.trip_items WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Losse functie: save_house blijft zoals hij is, en elk familielid mag dit aanvullen.
CREATE FUNCTION public.save_house_info(
  p_house_id      uuid,
  p_address       text DEFAULT NULL,
  p_check_in      time DEFAULT NULL,
  p_check_out     time DEFAULT NULL,
  p_wifi_name     text DEFAULT NULL,
  p_wifi_password text DEFAULT NULL,
  p_info          text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  UPDATE public.houses
     SET address = nullif(trim(p_address), ''), check_in = p_check_in, check_out = p_check_out,
         wifi_name = nullif(trim(p_wifi_name), ''), wifi_password = nullif(trim(p_wifi_password), ''),
         info = nullif(trim(p_info), '')
   WHERE id = p_house_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Wie kende de foto's van deze reis het best? Alleen vragen die al beantwoord zijn.
CREATE FUNCTION public.trip_quiz_scores(p_trip_id uuid)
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
      FROM (SELECT r.person_id, sum(r.points) AS points, count(*) FILTER (WHERE r.points > 0) AS correct, count(*) AS played
              FROM public.quiz_rounds r JOIN public.trip_photos f ON f.id = r.photo_id
             WHERE f.trip_id = p_trip_id AND r.answered_at IS NOT NULL GROUP BY r.person_id) AS s), '[]'::jsonb));
END;
$$;

GRANT EXECUTE ON FUNCTION
  public.add_trip_items(uuid, text, text[], uuid), public.set_trip_item(uuid, boolean), public.delete_trip_item(uuid),
  public.save_house_info(uuid, text, time, time, text, text, text), public.trip_quiz_scores(uuid)
TO authenticated;
REVOKE EXECUTE ON FUNCTION
  public.add_trip_items(uuid, text, text[], uuid), public.set_trip_item(uuid, boolean), public.delete_trip_item(uuid),
  public.save_house_info(uuid, text, time, time, text, text, text), public.trip_quiz_scores(uuid)
FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_7_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
    AND proname IN ('add_trip_items', 'set_trip_item', 'delete_trip_item', 'save_house_info', 'trip_quiz_scores')
  UNION ALL
  SELECT table_name || column_name FROM information_schema.columns WHERE table_schema = 'public'
    AND (table_name, column_name) IN (('trip_items', 'taken_by'), ('houses', 'wifi_password'))
) AS x;
