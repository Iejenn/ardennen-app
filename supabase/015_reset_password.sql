-- Ardennen App 015: de beheerder geeft een tijdelijk wachtwoord, de gebruiker kiest daarna zelf een nieuw.
-- Verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

-- Liever nu stoppen dan straks een knop die niet werkt
DO $$ BEGIN
  IF to_regprocedure('extensions.crypt(text, text)') IS NULL
     OR NOT has_table_privilege('auth.users', 'UPDATE') OR NOT has_table_privilege('auth.sessions', 'DELETE') THEN
    RAISE EXCEPTION 'STOP: pgcrypto of rechten op auth ontbreken';
  END IF;
END $$;

ALTER TABLE public.profiles ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;

-- Het tijdelijke wachtwoord komt één keer terug; opgeslagen wordt alleen de versleutelde versie
CREATE FUNCTION public.admin_reset_password(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_password text := 'bos' || left(replace(gen_random_uuid()::text, '-', ''), 8);
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  ELSIF p_user_id = auth.uid() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_change_self');
  END IF;
  UPDATE auth.users
     SET encrypted_password = extensions.crypt(v_password, extensions.gen_salt('bf', 10)), updated_at = now()
   WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  UPDATE public.profiles SET must_change_password = true WHERE id = p_user_id;
  -- Overal uitloggen: een oud of kwijtgeraakt toestel mag niet ingelogd blijven
  DELETE FROM auth.sessions WHERE user_id = p_user_id;
  RETURN jsonb_build_object('ok', true, 'password', v_password);
END;
$$;

-- Alleen na een reset. Gewoon wijzigen zou eerst om het oude wachtwoord moeten vragen.
CREATE FUNCTION public.choose_password(p_password text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_session uuid := nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id', '')::uuid;
  v_old     text;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = auth.uid() AND must_change_password AND NOT blocked FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Een toestel van vóór de reset heeft nog even een geldig toegangsbewijs, maar geen sessie meer.
  -- Zo kiest alleen wie met het tijdelijke wachtwoord inlogde het nieuwe.
  IF NOT EXISTS (SELECT 1 FROM auth.sessions WHERE id = v_session AND user_id = auth.uid()) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'login_again');
  END IF;
  -- Boven 72 bytes telt de rest bij deze versleuteling niet mee
  IF p_password IS NULL OR length(p_password) < 8 OR octet_length(p_password) > 72 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'bad_password');
  END IF;
  SELECT encrypted_password INTO v_old FROM auth.users WHERE id = auth.uid();
  IF extensions.crypt(p_password, v_old) = v_old THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'same_password');
  END IF;
  UPDATE auth.users
     SET encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf', 10)), updated_at = now()
   WHERE id = auth.uid();
  UPDATE public.profiles SET must_change_password = false WHERE id = auth.uid();
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_reset_password(uuid), public.choose_password(text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_reset_password(uuid), public.choose_password(text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_3_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('admin_reset_password', 'choose_password')
  UNION ALL
  SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'must_change_password'
) AS x;
