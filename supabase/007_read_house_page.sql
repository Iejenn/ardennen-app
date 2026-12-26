-- Ardennen App 007: gegevens (slaapkamers, badkamers) lezen van de pagina van een huis.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Haalt een pagina op. Alleen voor de functies hieronder, niet aan te roepen vanuit de app.
CREATE FUNCTION public.fetch_house_page(p_url text)
RETURNS text
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_url  text := regexp_replace(trim(p_url), '^https?://', 'https://', 'i');
  v_html text;
BEGIN
  -- Alleen gewone openbare sites: geen IP-adres, poort, inlognaam of intern adres
  IF v_url IS NULL OR length(v_url) > 1000
     OR v_url !~* '^https://([a-z0-9-]+\.)+[a-z]{2,}([/?#]|$)'
     OR v_url ~* '^https://[^/?#]+\.(local|internal|localhost)([/?#]|$)' THEN
    RETURN NULL;
  END IF;
  SELECT left(r.content, 1000000) INTO v_html
    FROM extensions.http(ROW('GET', v_url,
           ARRAY[extensions.http_header('User-Agent', 'Mozilla/5.0 (compatible; ArdennenApp/1.0; link preview)')],
           NULL, NULL)::extensions.http_request) AS r
   WHERE r.status = 200;
  RETURN v_html;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL;  -- site onbereikbaar of te traag
END;
$$;
REVOKE EXECUTE ON FUNCTION public.fetch_house_page(text) FROM PUBLIC, anon, authenticated;

-- Geeft de leesbare tekst van de pagina; de app zoekt daarin de aantallen op.
CREATE FUNCTION public.read_house_page(p_url text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_html text;
  v_data text;
  v_head text;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  v_html := public.fetch_house_page(p_url);
  IF v_html IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unreachable');
  END IF;

  -- Titel en omschrijving
  SELECT concat_ws(' ', (regexp_match(v_html, '<title[^>]*>([^<]*)', 'i'))[1],
           (SELECT string_agg((regexp_match(m[1], 'content\s*=\s*"([^"]*)"', 'i'))[1], ' ')
              FROM regexp_matches(v_html, '<meta\s[^>]*>', 'gi') AS m
             WHERE m[1] ~* '(name|property)\s*=\s*"(description|og:title|og:description)"'))
    INTO v_head;
  -- Gegevens die sites voor zoekmachines meegeven
  SELECT string_agg(split_part(part, '</script>', 1), ' ') INTO v_data
    FROM unnest((regexp_split_to_array(v_html, '<script[^>]*application/ld\+json[^>]*>', 'i'))[2:]) AS part;

  -- Scripts en opmaak weg, dan alle tags
  -- Los van elkaar: samen in één patroon pakt Postgres alles tussen het eerste en laatste script
  v_html := regexp_replace(v_html, '<script.*?</script>', ' ', 'gi');
  v_html := regexp_replace(v_html, '<style.*?</style>', ' ', 'gi');
  v_html := regexp_replace(v_html, '<!--.*?-->', ' ', 'g');
  v_html := regexp_replace(v_html, '<[^>]*>', ' ', 'g');
  v_html := regexp_replace(replace(v_html, '&nbsp;', ' '), '\s+', ' ', 'g');
  RETURN jsonb_build_object('ok', true, 'head', left(v_head, 3000), 'data', left(v_data, 50000), 'text', left(v_html, 200000));
END;
$$;
GRANT EXECUTE ON FUNCTION public.read_house_page(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.read_house_page(text) FROM PUBLIC, anon;

-- Zelfde functie als in 006, maar nu met de gedeelde ophaalfunctie. Rechten blijven staan.
CREATE OR REPLACE FUNCTION public.set_house_image(p_house_id uuid, p_image_url text DEFAULT NULL)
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
    v_html := public.fetch_house_page(v_url);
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

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_2_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname IN ('fetch_house_page', 'read_house_page');
