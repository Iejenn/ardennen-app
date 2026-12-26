-- Ardennen App 002: reageerdatum, heel gezin in één keer aanmelden, zelf bij een gezin aansluiten.
-- Verwijdert geen gegevens. De DROP hieronder vervangt alleen de functie save_trip.
-- Gaat er iets mis, dan wordt alles automatisch teruggedraaid.
BEGIN;

-- Datum waarop iedereen gereageerd moet hebben. Alleen een herinnering, blokkeert niets.
ALTER TABLE public.trips ADD COLUMN reply_by date
  CONSTRAINT trips_reply_by_check CHECK (reply_by <= starts_on);

-- save_trip krijgt een parameter erbij. Eerst weg, anders ontstaan er twee versies naast elkaar.
DROP FUNCTION public.save_trip(uuid, text, date, date, text, text);
CREATE FUNCTION public.save_trip(
  p_id          uuid,
  p_name        text,
  p_starts_on   date,
  p_ends_on     date,
  p_destination text DEFAULT NULL,
  p_notes       text DEFAULT NULL,
  p_reply_by    date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.trips (name, destination, starts_on, ends_on, notes, reply_by)
    VALUES (trim(p_name), nullif(trim(p_destination), ''), p_starts_on, p_ends_on,
            nullif(trim(p_notes), ''), p_reply_by)
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.trips
       SET name = trim(p_name), destination = nullif(trim(p_destination), ''),
           starts_on = p_starts_on, ends_on = p_ends_on,
           notes = nullif(trim(p_notes), ''), reply_by = p_reply_by
     WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;
    -- Reis verschoven: eigen aankomst/vertrek die niet meer past gaat terug naar "hele reis"
    UPDATE public.participation SET arrives_on = NULL, leaves_on = NULL
     WHERE trip_id = p_id
       AND (coalesce(arrives_on, p_starts_on) < p_starts_on
         OR coalesce(leaves_on, p_ends_on) > p_ends_on
         OR coalesce(arrives_on, p_starts_on) >= coalesce(leaves_on, p_ends_on));
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Heel gezin in één keer aanmelden. Al ingevulde aankomst- en vertrekdagen blijven staan.
CREATE FUNCTION public.set_household_participation(p_trip_id uuid, p_household_id uuid, p_status text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.can_edit_household(p_household_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  INSERT INTO public.participation (trip_id, person_id, status)
  SELECT p_trip_id, id, p_status FROM public.persons WHERE household_id = p_household_id
  ON CONFLICT (trip_id, person_id) DO UPDATE SET status = EXCLUDED.status, updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Zelf aansluiten bij een bestaand gezin. Kan alleen zolang je nog geen gezin hebt;
-- wisselen of ontkoppelen doet de beheerder.
CREATE FUNCTION public.join_household(p_household_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.households WHERE id = p_household_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  UPDATE public.profiles SET household_id = p_household_id
   WHERE id = auth.uid() AND household_id IS NULL;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_has_household');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION
  public.save_trip(uuid, text, date, date, text, text, date),
  public.set_household_participation(uuid, uuid, text),
  public.join_household(uuid)
TO authenticated;
REVOKE EXECUTE ON FUNCTION
  public.save_trip(uuid, text, date, date, text, text, date),
  public.set_household_participation(uuid, uuid, text),
  public.join_household(uuid)
FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de nieuwe functies meteen
COMMIT;

SELECT count(*) AS moet_3_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace
  AND proname IN ('save_trip', 'set_household_participation', 'join_household');
