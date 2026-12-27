-- Ardennen App 017: een huis een bijnaam geven.
-- Voegt alleen toe, verwijdert geen gegevens. Nog een keer draaien kan geen kwaad.
BEGIN;

ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS nickname text CHECK (length(nickname) BETWEEN 1 AND 80);

-- Elk familielid mag het, net als de huisinfo. Leeg = bijnaam weg.
CREATE OR REPLACE FUNCTION public.set_house_nickname(p_house_id uuid, p_nickname text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  UPDATE public.houses SET nickname = nullif(trim(p_nickname), '') WHERE id = p_house_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_house_nickname(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_house_nickname(uuid, text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_2_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = 'set_house_nickname'
  UNION ALL
  SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'houses' AND column_name = 'nickname'
) AS x;
