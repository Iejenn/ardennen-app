-- Ardennen App 010: foto's per reis, alleen te zien voor ingelogde familie.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Afgeschermde opslag. De app verkleint foto's zelf; 3 MB is dus ruim genoeg.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('trip-photos', 'trip-photos', false, 3145728, ARRAY['image/jpeg']);

-- Bestanden: <reis>/<foto>.jpg en <reis>/<foto>_s.jpg (klein, voor het overzicht)
CREATE POLICY trip_photos_files_select_member ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'trip-photos' AND (select public.is_member()));
CREATE POLICY trip_photos_files_insert_member ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'trip-photos' AND (select public.is_member())
    AND objects.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}(_s)?\.jpg$'
    AND EXISTS (SELECT 1 FROM public.trips t WHERE t.id::text = split_part(objects.name, '/', 1)));  -- voluit: trips heeft ook een "name"
-- Weghalen: wie de foto plaatste, of de beheerder
CREATE POLICY trip_photos_files_delete_own ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'trip-photos' AND (select public.is_member())
    AND (owner_id = (select auth.uid())::text OR (select public.is_admin())));

CREATE TABLE public.trip_photos (
  id          uuid PRIMARY KEY,  -- ook de bestandsnaam
  trip_id     uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  added_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX trip_photos_trip_idx     ON public.trip_photos (trip_id);
CREATE INDEX trip_photos_added_by_idx ON public.trip_photos (added_by);

ALTER TABLE public.trip_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_photos FROM anon, authenticated;
GRANT SELECT ON public.trip_photos TO authenticated;
CREATE POLICY trip_photos_select_member ON public.trip_photos FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- Zet een net geüploade foto in het album. Beide bestanden moeten er staan en van jou zijn.
CREATE FUNCTION public.add_photo(p_id uuid, p_trip_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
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

-- Haalt de foto uit het album; de app wist de bestanden zelf via Storage (dat kan niet met SQL).
CREATE FUNCTION public.delete_photo(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  DELETE FROM public.trip_photos
   WHERE id = p_id AND public.is_member() AND (added_by = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_photo(uuid, uuid), public.delete_photo(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.add_photo(uuid, uuid), public.delete_photo(uuid) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_5_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('add_photo', 'delete_photo')
  UNION ALL
  SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND policyname LIKE 'trip_photos_files_%'
) AS x;
