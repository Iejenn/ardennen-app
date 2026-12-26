-- Ardennen App 006: foto bij een huis, automatisch opgehaald via de link.
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Blijft geïnstalleerd: de app haalt hiermee de pagina van het huis op.
CREATE EXTENSION IF NOT EXISTS http WITH SCHEMA extensions;

ALTER TABLE public.houses ADD COLUMN image_url text
  CONSTRAINT houses_image_url_check CHECK (image_url ~ '^https://[^[:space:]"''<>]+$' AND length(image_url) <= 2000);

-- Zonder p_image_url zoekt de database de voorbeeldfoto (og:image) op de pagina van het huis,
-- dezelfde die WhatsApp toont. Met p_image_url wordt die link bewaard.
CREATE FUNCTION public.set_house_image(p_house_id uuid, p_image_url text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url   text;
  v_html  text;
  v_image text := nullif(trim(p_image_url), '');
BEGIN
  SELECT url INTO v_url FROM public.houses
   WHERE id = p_house_id AND public.is_member() AND (added_by = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

  IF v_image IS NULL THEN
    v_url := regexp_replace(v_url, '^https?://', 'https://', 'i');
    -- Alleen gewone openbare sites: geen IP-adres, poort, inlognaam of intern adres
    IF v_url ~* '^https://([a-z0-9-]+\.)+[a-z]{2,}([/?#]|$)' AND v_url !~* '^https://[^/?#]+\.(local|internal|localhost)([/?#]|$)' THEN
      BEGIN
        SELECT left(r.content, 1000000) INTO v_html
          FROM extensions.http(ROW('GET', v_url,
                 ARRAY[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; ArdennenApp/1.0; link preview)')],
                 NULL, NULL)::extensions.http_request) AS r
         WHERE r.status = 200;
      EXCEPTION WHEN OTHERS THEN
        v_html := NULL;  -- site onbereikbaar of te traag: gewoon geen foto
      END;
    END IF;

    SELECT (regexp_match(tag, 'content\s*=\s*["'']([^"'']+)["'']', 'i'))[1] INTO v_image
      FROM (SELECT m[1] AS tag, n FROM regexp_matches(v_html, '<meta\s[^>]*>', 'gi') WITH ORDINALITY AS x(m, n)) AS t
     WHERE tag ~* '(property|name)\s*=\s*["'']?(og:image|og:image:url|og:image:secure_url|twitter:image|twitter:image:src)["''\s]'
     ORDER BY n LIMIT 1;
    v_image := regexp_replace(replace(trim(v_image), '&amp;', '&'), '^(http:)?//', 'https://', 'i');
    IF v_image !~ '^https://[^[:space:]"''<>]+$' OR length(v_image) > 2000 THEN
      v_image := NULL;
    END IF;
  END IF;

  -- Ook leegmaken als er niets gevonden is: anders blijft de foto van een oude link staan
  UPDATE public.houses SET image_url = v_image WHERE id = p_house_id;
  IF v_image IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'no_image');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_image');
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_house_image(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_house_image(uuid, text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_1_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname = 'set_house_image';
