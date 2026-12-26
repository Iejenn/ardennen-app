-- Ardennen App 003: een account koppelen aan een persoon ("Wie ben jij?").
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles automatisch teruggedraaid.
BEGIN;

-- UNIQUE: elke persoon hoort bij hooguit één account.
-- Wordt de persoon verwijderd, dan blijft het account gewoon bestaan.
ALTER TABLE public.profiles
  ADD COLUMN person_id uuid UNIQUE REFERENCES public.persons(id) ON DELETE SET NULL;

-- Persoon claimen: één keer, alleen volwassenen. Hoor je al bij een gezin,
-- dan alleen iemand uit dat gezin. Terugdraaien doet de beheerder.
CREATE FUNCTION public.claim_person(p_person_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_person public.persons;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  SELECT * INTO v_person FROM public.persons WHERE id = p_person_id;
  IF v_person.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF v_person.is_child THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

  UPDATE public.profiles
     SET person_id = v_person.id, household_id = v_person.household_id
   WHERE id = auth.uid() AND person_id IS NULL
     AND (household_id IS NULL OR household_id = v_person.household_id);
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_linked');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'already_claimed');
END;
$$;

-- Zelfde functie als eerst, met één toevoeging: verandert het gezin van een account,
-- dan vervalt de gekozen persoon. Zo draait de beheerder een verkeerde keuze terug.
CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_user_id      uuid,
  p_role         text,
  p_blocked      boolean,
  p_household_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_user_id = auth.uid() AND (p_role IS DISTINCT FROM 'beheerder' OR p_blocked IS DISTINCT FROM false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_change_self');
  END IF;
  UPDATE public.profiles
     SET role = p_role, blocked = p_blocked, household_id = p_household_id,
         person_id = CASE WHEN household_id = p_household_id THEN person_id END
   WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.claim_person(uuid), public.admin_update_user(uuid, text, boolean, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_person(uuid), public.admin_update_user(uuid, text, boolean, uuid) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_1_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname = 'claim_person';
