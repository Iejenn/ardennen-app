-- Ardennen App 012: hooguit 15 foto's per persoon per reis, zodat alleen de leukste erin komen.
-- Verwijdert niets: foto's die er al staan blijven staan.
BEGIN;

-- Zelfde functie als in 010, met de grens erbij (MAX_PHOTOS in src/lib/photos.ts is hetzelfde getal)
CREATE OR REPLACE FUNCTION public.add_photo(p_id uuid, p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Om de beurt: anders kom je met twee telefoons tegelijk over de grens
  PERFORM pg_advisory_xact_lock(hashtextextended('add_photo:' || auth.uid() || p_trip_id, 0));
  IF (SELECT count(*) FROM public.trip_photos WHERE trip_id = p_trip_id AND added_by = auth.uid()) >= 15 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'photo_limit');
  END IF;
  IF (SELECT count(*) FROM storage.objects
       WHERE bucket_id = 'trip-photos' AND owner_id = auth.uid()::text
         AND name IN (p_trip_id || '/' || p_id || '.jpg', p_trip_id || '/' || p_id || '_s.jpg')) <> 2 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  INSERT INTO public.trip_photos (id, trip_id, added_by) VALUES (p_id, p_trip_id, auth.uid());
  RETURN jsonb_build_object('ok', true);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  WHEN foreign_key_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_photo(uuid, uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.add_photo(uuid, uuid) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';
COMMIT;

SELECT count(*) AS moet_1_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname = 'add_photo' AND prosrc LIKE '%photo_limit%';
