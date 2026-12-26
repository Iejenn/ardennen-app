-- Ardennen App 004: "Deelt kamer met", per reis en ook tussen gezinnen.
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

CREATE TABLE public.trip_rooms (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id     uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  double_bed  boolean NOT NULL DEFAULT false,
  UNIQUE (trip_id, id)
);

-- Primaire sleutel: iemand slaapt per reis in hooguit één gedeelde kamer.
CREATE TABLE public.trip_room_members (
  trip_id    uuid NOT NULL,
  person_id  uuid NOT NULL REFERENCES public.persons(id) ON DELETE CASCADE,
  room_id    uuid NOT NULL,
  PRIMARY KEY (trip_id, person_id),
  FOREIGN KEY (trip_id, room_id) REFERENCES public.trip_rooms(trip_id, id) ON DELETE CASCADE
);
CREATE INDEX trip_room_members_room_idx   ON public.trip_room_members (trip_id, room_id);
CREATE INDEX trip_room_members_person_idx ON public.trip_room_members (person_id);

ALTER TABLE public.trip_rooms        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_room_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trip_rooms, public.trip_room_members FROM anon, authenticated;
GRANT SELECT ON public.trip_rooms, public.trip_room_members TO authenticated;
CREATE POLICY trip_rooms_select_member ON public.trip_rooms FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY trip_room_members_select_member ON public.trip_room_members FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- Iemand uit de gedeelde kamer halen. Blijft er één persoon over, dan vervalt de kamer.
CREATE FUNCTION public.leave_room(p_trip_id uuid, p_person_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_room uuid;
BEGIN
  IF NOT public.can_edit_household((SELECT household_id FROM public.persons WHERE id = p_person_id)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Slot op de reis: twee wijzigingen tegelijk kunnen elkaar niet in de war sturen
  PERFORM 1 FROM public.trips WHERE id = p_trip_id FOR UPDATE;
  DELETE FROM public.trip_room_members
   WHERE trip_id = p_trip_id AND person_id = p_person_id
  RETURNING room_id INTO v_room;
  IF (SELECT count(*) FROM public.trip_room_members WHERE room_id = v_room) < 2 THEN
    DELETE FROM public.trip_rooms WHERE id = v_room;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- p_person_id (eigen gezin) deelt een kamer met p_with_id (mag elk gezin zijn).
--  * Heeft de ander al een gedeelde kamer, dan schuift p_person_id daar aan.
--  * Heeft alleen p_person_id er een, dan komt de ander erbij.
CREATE FUNCTION public.share_room(
  p_trip_id    uuid,
  p_person_id  uuid,
  p_with_id    uuid,
  p_double_bed boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_own   uuid;
  v_other uuid;
BEGIN
  IF NOT public.can_edit_household((SELECT household_id FROM public.persons WHERE id = p_person_id)) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_with_id IS NULL OR p_person_id = p_with_id THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;
  PERFORM 1 FROM public.trips WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  SELECT room_id INTO v_own   FROM public.trip_room_members WHERE trip_id = p_trip_id AND person_id = p_person_id;
  SELECT room_id INTO v_other FROM public.trip_room_members WHERE trip_id = p_trip_id AND person_id = p_with_id;

  IF v_other IS NOT NULL THEN
    IF v_own IS DISTINCT FROM v_other THEN
      PERFORM public.leave_room(p_trip_id, p_person_id);
      INSERT INTO public.trip_room_members (trip_id, person_id, room_id) VALUES (p_trip_id, p_person_id, v_other);
    END IF;
  ELSE
    IF v_own IS NULL THEN
      INSERT INTO public.trip_rooms (trip_id, double_bed) VALUES (p_trip_id, p_double_bed) RETURNING id INTO v_own;
      INSERT INTO public.trip_room_members (trip_id, person_id, room_id) VALUES (p_trip_id, p_person_id, v_own);
    END IF;
    INSERT INTO public.trip_room_members (trip_id, person_id, room_id) VALUES (p_trip_id, p_with_id, v_own);
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Tweepersoonsbed of losse bedden. Mag iedereen die iemand in de kamer mag aanpassen.
CREATE FUNCTION public.set_room_bed(p_room_id uuid, p_double_bed boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.trip_room_members m JOIN public.persons p ON p.id = m.person_id
    WHERE m.room_id = p_room_id AND public.can_edit_household(p.household_id)
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  UPDATE public.trip_rooms SET double_bed = p_double_bed WHERE id = p_room_id;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.leave_room(uuid, uuid), public.share_room(uuid, uuid, uuid, boolean),
  public.set_room_bed(uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.leave_room(uuid, uuid), public.share_room(uuid, uuid, uuid, boolean),
  public.set_room_bed(uuid, boolean) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_3_zijn FROM pg_proc
WHERE pronamespace = 'public'::regnamespace AND proname IN ('share_room', 'leave_room', 'set_room_bed');
