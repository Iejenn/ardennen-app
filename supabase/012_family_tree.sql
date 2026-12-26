-- Ardennen App 012: "Hoort bij" (stel onder de ouders) en iemand naar een ander gezin verplaatsen.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Alleen voor het overzicht: kosten en kamers blijven per gezin.
-- Wordt het oudergezin verwijderd, dan komen de kinderen gewoon los te staan.
ALTER TABLE public.households
  ADD COLUMN parent_id uuid REFERENCES public.households(id) ON DELETE SET NULL,
  ADD CONSTRAINT households_parent_not_self CHECK (parent_id <> id);
CREATE INDEX households_parent_idx ON public.households (parent_id);

-- p_parent_id NULL = hoort nergens bij
CREATE FUNCTION public.set_household_parent(p_household_id uuid, p_parent_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.can_edit_household(p_household_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Geen kringetje: je ouders kunnen niet onder jezelf hangen
  IF EXISTS (
    WITH RECURSIVE up AS (
      SELECT id, parent_id FROM public.households WHERE id = p_parent_id
      UNION
      SELECT h.id, h.parent_id FROM public.households h JOIN up ON h.id = up.parent_id
    ) SELECT 1 FROM up WHERE id = p_household_id
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'circular');
  END IF;
  UPDATE public.households SET parent_id = p_parent_id WHERE id = p_household_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
END;
$$;

-- Personen (uit één gezin) verplaatsen, met behoud van hun oude reizen. Alleen de beheerder.
-- Zonder p_household_id komt er een nieuw gezin met p_new_name, dat onder het oude gezin hangt.
CREATE FUNCTION public.move_persons(p_person_ids uuid[], p_household_id uuid DEFAULT NULL, p_new_name text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_from uuid[];
  v_to   uuid := p_household_id;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  SELECT array_agg(DISTINCT household_id) INTO v_from FROM public.persons WHERE id = ANY (p_person_ids);
  IF v_from IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  ELSIF cardinality(v_from) > 1 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF v_to IS NULL THEN
    INSERT INTO public.households (name, parent_id) VALUES (trim(p_new_name), v_from[1]) RETURNING id INTO v_to;
    -- Een stel slaapt samen; "eigen kamer" gold bij de ouders
    UPDATE public.persons SET sleep = 'shared' WHERE id = ANY (p_person_ids) AND NOT is_child;
  END IF;
  UPDATE public.persons SET household_id = v_to WHERE id = ANY (p_person_ids);
  -- Het account gaat mee, anders kan diegene het eigen gezin niet aanmelden
  UPDATE public.profiles SET household_id = v_to WHERE person_id = ANY (p_person_ids);
  RETURN jsonb_build_object('ok', true, 'id', v_to);
EXCEPTION
  WHEN check_violation OR not_null_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_household_parent(uuid, uuid), public.move_persons(uuid[], uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_household_parent(uuid, uuid), public.move_persons(uuid[], uuid, text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_3_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('set_household_parent', 'move_persons')
  UNION ALL
  SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'households' AND column_name = 'parent_id'
) AS x;
