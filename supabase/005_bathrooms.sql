-- Ardennen App 005: aantal badkamers per huis.
-- Verwijdert geen gegevens. De DROP hieronder vervangt alleen de functie save_house.
-- Gaat er iets mis, dan wordt alles automatisch teruggedraaid.
BEGIN;

-- Leeg = nog niet ingevuld
ALTER TABLE public.houses ADD COLUMN bathrooms int
  CONSTRAINT houses_bathrooms_check CHECK (bathrooms BETWEEN 1 AND 50);

-- Eerst de oude versie weg, anders ontstaan er twee naast elkaar.
DROP FUNCTION public.save_house(uuid, uuid, text, int, int, boolean, text, int, text, uuid[]);
CREATE FUNCTION public.save_house(
  p_id           uuid,
  p_trip_id      uuid,
  p_name         text,
  p_bedrooms     int,
  p_sleeps       int,
  p_pets_allowed boolean DEFAULT false,
  p_url          text DEFAULT NULL,
  p_price        int DEFAULT NULL,
  p_notes        text DEFAULT NULL,
  p_facility_ids uuid[] DEFAULT '{}',
  p_bathrooms    int DEFAULT NULL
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
  IF p_id IS NULL THEN
    INSERT INTO public.houses (trip_id, name, bedrooms, sleeps, pets_allowed, url, price, notes, added_by, bathrooms)
    VALUES (p_trip_id, trim(p_name), p_bedrooms, p_sleeps, p_pets_allowed,
            nullif(trim(p_url), ''), p_price, nullif(trim(p_notes), ''), auth.uid(), p_bathrooms)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.houses
       SET name = trim(p_name), bedrooms = p_bedrooms, sleeps = p_sleeps,
           pets_allowed = p_pets_allowed, url = nullif(trim(p_url), ''),
           price = p_price, notes = nullif(trim(p_notes), ''), bathrooms = p_bathrooms
     WHERE id = p_id AND (added_by = auth.uid() OR public.is_admin())
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
    END IF;
    DELETE FROM public.house_facilities WHERE house_id = v_id;
  END IF;
  INSERT INTO public.house_facilities (house_id, facility_id)
  SELECT DISTINCT v_id, f FROM unnest(p_facility_ids) AS f;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.save_house(uuid, uuid, text, int, int, boolean, text, int, text, uuid[], int) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.save_house(uuid, uuid, text, int, int, boolean, text, int, text, uuid[], int) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_1_zijn FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'houses' AND column_name = 'bathrooms';
