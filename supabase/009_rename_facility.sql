-- Ardennen App 009: de beheerder kan een wens hernoemen; stemmen en huizen blijven eraan gekoppeld.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

CREATE FUNCTION public.rename_facility(p_id uuid, p_name text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  UPDATE public.facilities SET name = trim(p_name) WHERE id = p_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  WHEN check_violation OR not_null_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.rename_facility(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.rename_facility(uuid, text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_1_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname = 'rename_facility';
