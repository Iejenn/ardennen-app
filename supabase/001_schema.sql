-- =====================================================================
-- Ardennen App: schema v1
-- Draai dit in een NIEUW, leeg Supabase-project (SQL Editor).
-- NIET in een bestaand project van een andere app draaien!
--
-- Dry-run: de laatste regel staat op ROLLBACK, er wordt dan niets opgeslagen.
--   Geen fouten? Verander ROLLBACK in COMMIT en draai opnieuw.
--
-- Beveiliging:
--   * Alles is privé: zonder account of zonder familiecode zie je niets.
--   * Clients mogen alleen LEZEN (SELECT-policies).
--   * Schrijven kan alleen via SECURITY DEFINER-functies die de rol controleren.
--
-- Rollen:
--   gast       = net geregistreerd, ziet niets tot de familiecode is ingevuld
--   familielid = ziet alles, past het eigen gezin aan, stemt en voegt huizen toe
--   beheerder  = alles: reizen, gezinnen, accounts en familiecode
-- =====================================================================

BEGIN;

-- ---------------------------------------------------------------------
-- Tabellen
-- ---------------------------------------------------------------------

-- Een gezin, stel of alleenstaande. Los van accounts: niet iedereen hoeft
-- zelf een account te hebben.
CREATE TABLE public.households (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  pets        int  NOT NULL DEFAULT 0 CHECK (pets BETWEEN 0 AND 10),
  notes       text CHECK (char_length(notes) <= 500),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.profiles (
  id            uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username      text NOT NULL CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  role          text NOT NULL DEFAULT 'gast' CHECK (role IN ('gast','familielid','beheerder')),
  blocked       boolean NOT NULL DEFAULT false,
  household_id  uuid REFERENCES public.households(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX profiles_household_idx ON public.profiles (household_id);

-- sleep bepaalt de kamerberekening:
--   shared = in de gezinskamer (stel samen, of kind bij de ouders)
--   kids   = samen met de andere kinderen op de kinderkamer
--   own    = eigen kamer
CREATE TABLE public.persons (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  household_id  uuid NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  is_child      boolean NOT NULL DEFAULT false,
  sleep         text NOT NULL DEFAULT 'shared' CHECK (sleep IN ('shared','kids','own')),
  needs_cot     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (is_child OR (sleep <> 'kids' AND NOT needs_cot))
);
CREATE INDEX persons_household_idx ON public.persons (household_id);

CREATE TABLE public.facilities (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name      text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  position  int  NOT NULL DEFAULT 100
);
-- "sauna" en "Sauna" zijn dezelfde faciliteit
CREATE UNIQUE INDEX facilities_name_idx ON public.facilities (lower(name));

-- Stem per account op een faciliteit. Geen rij = "maakt niet uit".
CREATE TABLE public.votes (
  profile_id    uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  facility_id   uuid NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  level         text NOT NULL CHECK (level IN ('must','nice')),
  PRIMARY KEY (profile_id, facility_id)
);
CREATE INDEX votes_facility_idx ON public.votes (facility_id);

CREATE TABLE public.trips (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  destination  text CHECK (char_length(destination) <= 100),
  starts_on    date NOT NULL,
  ends_on      date NOT NULL,
  notes        text CHECK (char_length(notes) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on > starts_on AND ends_on - starts_on <= 60)
);

-- Datums leeg = de hele reis mee.
CREATE TABLE public.participation (
  trip_id     uuid NOT NULL REFERENCES public.trips(id)   ON DELETE CASCADE,
  person_id   uuid NOT NULL REFERENCES public.persons(id) ON DELETE CASCADE,
  status      text NOT NULL CHECK (status IN ('yes','maybe','no')),
  arrives_on  date,
  leaves_on   date,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (trip_id, person_id)
);
CREATE INDEX participation_person_idx ON public.participation (person_id);

-- Kandidaat-huizen per reis. De score berekent de app uit house_facilities + votes.
CREATE TABLE public.houses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id       uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  url           text CHECK (url ~* '^https?://' AND char_length(url) <= 1000),
  bedrooms      int  NOT NULL CHECK (bedrooms BETWEEN 1 AND 50),
  sleeps        int  NOT NULL CHECK (sleeps BETWEEN 1 AND 100),
  pets_allowed  boolean NOT NULL DEFAULT false,
  price         int  CHECK (price BETWEEN 0 AND 100000),   -- hele euro's, hele verblijf
  notes         text CHECK (char_length(notes) <= 500),
  chosen        boolean NOT NULL DEFAULT false,
  added_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX houses_trip_idx ON public.houses (trip_id);
CREATE INDEX houses_added_by_idx ON public.houses (added_by);
-- Hooguit één gekozen huis per reis
CREATE UNIQUE INDEX houses_one_chosen_idx ON public.houses (trip_id) WHERE chosen;

CREATE TABLE public.house_facilities (
  house_id     uuid NOT NULL REFERENCES public.houses(id)     ON DELETE CASCADE,
  facility_id  uuid NOT NULL REFERENCES public.facilities(id) ON DELETE CASCADE,
  PRIMARY KEY (house_id, facility_id)
);
CREATE INDEX house_facilities_facility_idx ON public.house_facilities (facility_id);

-- Uitgaven per reis. Een terugbetaling van A aan B is ook een regel:
-- A betaalt, en B is de enige met een deel. Geld terug (bijv. borg) = negatief bedrag.
CREATE TABLE public.expenses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id       uuid NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
  category      text NOT NULL CHECK (category IN ('house','groceries','activity','other','repayment')),
  description   text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 80),
  amount_cents  int  NOT NULL CHECK (amount_cents <> 0 AND abs(amount_cents) <= 10000000),
  -- RESTRICT: een gezin met uitgaven kan niet weg, anders klopt de afrekening niet meer
  paid_by       uuid NOT NULL REFERENCES public.households(id) ON DELETE RESTRICT,
  added_by      uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (category <> 'repayment' OR amount_cents > 0)
);
CREATE INDEX expenses_trip_idx ON public.expenses (trip_id);
CREATE INDEX expenses_paid_by_idx ON public.expenses (paid_by);
CREATE INDEX expenses_added_by_idx ON public.expenses (added_by);

-- Verdeling: aantal delen per gezin, ook halve (bijv. 6,5 voor een kind dat half telt)
CREATE TABLE public.expense_shares (
  expense_id    uuid NOT NULL REFERENCES public.expenses(id)   ON DELETE CASCADE,
  household_id  uuid NOT NULL REFERENCES public.households(id) ON DELETE RESTRICT,
  shares        numeric(6,2) NOT NULL CHECK (shares > 0 AND shares <= 1000),  -- <= 1000 weert ook NaN
  PRIMARY KEY (expense_id, household_id)
);
CREATE INDEX expense_shares_household_idx ON public.expense_shares (household_id);

-- De familiecode. Bewust RLS aan ZONDER policy: alleen de functies hieronder
-- kunnen erbij (de Supabase-waarschuwing "RLS Enabled No Policy" klopt dus).
CREATE TABLE public.family_settings (
  id           boolean PRIMARY KEY DEFAULT true CHECK (id),
  invite_code  text NOT NULL DEFAULT upper(left(replace(gen_random_uuid()::text, '-', ''), 10))
);
INSERT INTO public.family_settings DEFAULT VALUES;

INSERT INTO public.facilities (name, position) VALUES
  ('Sauna', 1), ('Jacuzzi', 2), ('Zwembad', 3), ('Open haard', 4),
  ('Omheinde tuin', 5), ('Barbecue', 6), ('Speeltuin of speelkamer', 7),
  ('Slaapkamer beneden', 8), ('Meerdere badkamers', 9), ('Vaatwasser', 10),
  ('Goede wifi', 11), ('Laadpaal', 12), ('Wandelen vanaf het huis', 13);

-- ---------------------------------------------------------------------
-- Hulpfuncties voor rolchecks
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_member()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked AND role IN ('familielid','beheerder'))
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked AND role = 'beheerder')
$$;

-- Mag ik dit gezin aanpassen? Eigen gezin, of beheerder.
CREATE OR REPLACE FUNCTION public.can_edit_household(p_household_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked
      AND (role = 'beheerder' OR (role = 'familielid' AND household_id = p_household_id)))
$$;

-- ---------------------------------------------------------------------
-- RLS en leesrechten
-- ---------------------------------------------------------------------
ALTER TABLE public.households      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.persons         ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.facilities      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.votes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.houses          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.house_facilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_shares  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participation   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.households, public.profiles, public.persons, public.facilities,
  public.votes, public.houses, public.house_facilities, public.expenses, public.expense_shares, public.trips, public.participation, public.family_settings
  FROM anon, authenticated;
GRANT SELECT ON public.households, public.profiles, public.persons, public.facilities,
  public.votes, public.houses, public.house_facilities, public.expenses, public.expense_shares, public.trips, public.participation TO authenticated;

-- Eigen profiel altijd zichtbaar, zodat de app om de familiecode kan vragen.
CREATE POLICY profiles_select_visible ON public.profiles FOR SELECT TO authenticated
  USING (id = (select auth.uid()) OR (select public.is_member()));
CREATE POLICY households_select_member ON public.households FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY persons_select_member ON public.persons FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY facilities_select_member ON public.facilities FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY votes_select_member ON public.votes FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY houses_select_member ON public.houses FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY house_facilities_select_member ON public.house_facilities FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY expenses_select_member ON public.expenses FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY expense_shares_select_member ON public.expense_shares FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY trips_select_member ON public.trips FOR SELECT TO authenticated
  USING ((select public.is_member()));
CREATE POLICY participation_select_member ON public.participation FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- ---------------------------------------------------------------------
-- Registratie: iedereen start als gast, ongeacht wat de client meestuurt.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_username text := lower(trim(NEW.raw_user_meta_data->>'username'));
  v_display  text := nullif(trim(NEW.raw_user_meta_data->>'display_name'), '');
BEGIN
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (NEW.id, v_username, left(coalesce(v_display, v_username), 40));
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---------------------------------------------------------------------
-- RPC's voor familieleden. Allemaal: jsonb {ok, reason, ...}
-- ---------------------------------------------------------------------

-- Gast wordt familielid met de juiste code.
CREATE OR REPLACE FUNCTION public.join_family(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.family_settings WHERE invite_code = upper(trim(p_code))) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'wrong_code');
  END IF;
  UPDATE public.profiles SET role = 'familielid'
   WHERE id = auth.uid() AND role = 'gast' AND NOT blocked;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Gezin aanmaken (p_id NULL) of bijwerken. Een familielid zonder gezin wordt
-- meteen aan het nieuwe gezin gekoppeld; meer dan één aanmaken kan alleen de beheerder.
CREATE OR REPLACE FUNCTION public.save_household(
  p_id    uuid,
  p_name  text,
  p_pets  int  DEFAULT 0,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id  uuid;
  v_own uuid;
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;

  IF p_id IS NULL THEN
    -- FOR UPDATE: dubbel klikken maakt zo geen twee gezinnen aan
    SELECT household_id INTO v_own FROM public.profiles WHERE id = auth.uid() FOR UPDATE;
    IF v_own IS NOT NULL AND NOT public.is_admin() THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'already_has_household');
    END IF;
    INSERT INTO public.households (name, pets, notes)
    VALUES (trim(p_name), p_pets, nullif(trim(p_notes), ''))
    RETURNING id INTO v_id;
    IF v_own IS NULL THEN
      UPDATE public.profiles SET household_id = v_id WHERE id = auth.uid();
    END IF;
  ELSE
    IF NOT public.can_edit_household(p_id) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
    END IF;
    UPDATE public.households
       SET name = trim(p_name), pets = p_pets, notes = nullif(trim(p_notes), '')
     WHERE id = p_id RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE OR REPLACE FUNCTION public.save_person(
  p_id           uuid,
  p_household_id uuid,
  p_name         text,
  p_is_child     boolean,
  p_sleep        text,
  p_needs_cot    boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF NOT public.can_edit_household(p_household_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_id IS NULL THEN
    INSERT INTO public.persons (household_id, name, is_child, sleep, needs_cot)
    VALUES (p_household_id, trim(p_name), p_is_child, p_sleep, p_needs_cot)
    RETURNING id INTO v_id;
  ELSE
    -- household_id in de WHERE: je kunt niet iemand uit een ander gezin aanpassen
    UPDATE public.persons
       SET name = trim(p_name), is_child = p_is_child, sleep = p_sleep, needs_cot = p_needs_cot
     WHERE id = p_id AND household_id = p_household_id
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
    END IF;
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_person(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_household uuid;
BEGIN
  SELECT household_id INTO v_household FROM public.persons WHERE id = p_id;
  IF NOT public.can_edit_household(v_household) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.persons WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Iedereen in de familie mag een faciliteit toevoegen; verwijderen doet de beheerder.
CREATE OR REPLACE FUNCTION public.add_facility(p_name text)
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
  INSERT INTO public.facilities (name) VALUES (trim(p_name)) RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION
  WHEN unique_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
  WHEN check_violation OR not_null_violation THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Eigen stem. p_level NULL = "maakt niet uit"
CREATE OR REPLACE FUNCTION public.set_vote(p_facility_id uuid, p_level text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_level IS NULL THEN
    DELETE FROM public.votes WHERE profile_id = auth.uid() AND facility_id = p_facility_id;
  ELSE
    INSERT INTO public.votes (profile_id, facility_id, level)
    VALUES (auth.uid(), p_facility_id, p_level)
    ON CONFLICT (profile_id, facility_id) DO UPDATE SET level = EXCLUDED.level;
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Huis toevoegen (iedereen) of aanpassen (wie het toevoegde, of de beheerder).
CREATE OR REPLACE FUNCTION public.save_house(
  p_id           uuid,
  p_trip_id      uuid,
  p_name         text,
  p_bedrooms     int,
  p_sleeps       int,
  p_pets_allowed boolean DEFAULT false,
  p_url          text DEFAULT NULL,
  p_price        int DEFAULT NULL,
  p_notes        text DEFAULT NULL,
  p_facility_ids uuid[] DEFAULT '{}'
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
    INSERT INTO public.houses (trip_id, name, bedrooms, sleeps, pets_allowed, url, price, notes, added_by)
    VALUES (p_trip_id, trim(p_name), p_bedrooms, p_sleeps, p_pets_allowed,
            nullif(trim(p_url), ''), p_price, nullif(trim(p_notes), ''), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.houses
       SET name = trim(p_name), bedrooms = p_bedrooms, sleeps = p_sleeps,
           pets_allowed = p_pets_allowed, url = nullif(trim(p_url), ''),
           price = p_price, notes = nullif(trim(p_notes), '')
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

CREATE OR REPLACE FUNCTION public.delete_house(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.houses WHERE id = p_id AND (added_by = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_participation(
  p_trip_id    uuid,
  p_person_id  uuid,
  p_status     text,
  p_arrives_on date DEFAULT NULL,
  p_leaves_on  date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_household uuid;
  v_trip      public.trips;
BEGIN
  SELECT household_id INTO v_household FROM public.persons WHERE id = p_person_id;
  IF NOT public.can_edit_household(v_household) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- FOR SHARE: de reisdatums kunnen niet tegelijk veranderen
  SELECT * INTO v_trip FROM public.trips WHERE id = p_trip_id FOR SHARE;
  IF v_trip.id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF coalesce(p_arrives_on, v_trip.starts_on) < v_trip.starts_on
     OR coalesce(p_leaves_on, v_trip.ends_on) > v_trip.ends_on
     OR coalesce(p_arrives_on, v_trip.starts_on) >= coalesce(p_leaves_on, v_trip.ends_on) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_dates');
  END IF;

  INSERT INTO public.participation (trip_id, person_id, status, arrives_on, leaves_on)
  VALUES (p_trip_id, p_person_id, p_status,
          nullif(p_arrives_on, v_trip.starts_on), nullif(p_leaves_on, v_trip.ends_on))
  ON CONFLICT (trip_id, person_id) DO UPDATE
    SET status = EXCLUDED.status, arrives_on = EXCLUDED.arrives_on,
        leaves_on = EXCLUDED.leaves_on, updated_at = now();
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Uitgave toevoegen (iedereen) of aanpassen (wie hem toevoegde, of de beheerder).
-- p_shares: {"<gezin-id>": 2, "<gezin-id>": 1.5}
CREATE OR REPLACE FUNCTION public.save_expense(
  p_id           uuid,
  p_trip_id      uuid,
  p_category     text,
  p_description  text,
  p_amount_cents int,
  p_paid_by      uuid,
  p_shares       jsonb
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
  -- Zonder verdeling zou het geld nergens heen gaan
  IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'object' OR p_shares = '{}'::jsonb THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.expenses (trip_id, category, description, amount_cents, paid_by, added_by)
    VALUES (p_trip_id, p_category, trim(p_description), p_amount_cents, p_paid_by, auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.expenses
       SET category = p_category, description = trim(p_description),
           amount_cents = p_amount_cents, paid_by = p_paid_by
     WHERE id = p_id AND (added_by = auth.uid() OR public.is_admin())
    RETURNING id INTO v_id;
    IF v_id IS NULL THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
    END IF;
    DELETE FROM public.expense_shares WHERE expense_id = v_id;
  END IF;
  INSERT INTO public.expense_shares (expense_id, household_id, shares)
  SELECT v_id, key::uuid, value::numeric FROM jsonb_each_text(p_shares);
  RETURN jsonb_build_object('ok', true, 'id', v_id);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation OR data_exception THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_expense(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.expenses WHERE id = p_id AND (added_by = auth.uid() OR public.is_admin());
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ---------------------------------------------------------------------
-- RPC's voor de beheerder
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_trip(
  p_id          uuid,
  p_name        text,
  p_starts_on   date,
  p_ends_on     date,
  p_destination text DEFAULT NULL,
  p_notes       text DEFAULT NULL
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
    INSERT INTO public.trips (name, destination, starts_on, ends_on, notes)
    VALUES (trim(p_name), nullif(trim(p_destination), ''), p_starts_on, p_ends_on,
            nullif(trim(p_notes), ''))
    RETURNING id INTO v_id;
  ELSE
    UPDATE public.trips
       SET name = trim(p_name), destination = nullif(trim(p_destination), ''),
           starts_on = p_starts_on, ends_on = p_ends_on,
           notes = nullif(trim(p_notes), '')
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

CREATE OR REPLACE FUNCTION public.delete_trip(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.trips WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_household(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.households WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN foreign_key_violation OR restrict_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'has_expenses');
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_facility(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.facilities WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Huis kiezen of de keuze weer intrekken (beheerder).
CREATE OR REPLACE FUNCTION public.choose_house(p_id uuid, p_chosen boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_trip uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  SELECT trip_id INTO v_trip FROM public.houses WHERE id = p_id;
  IF v_trip IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  UPDATE public.houses SET chosen = false WHERE trip_id = v_trip AND chosen;
  UPDATE public.houses SET chosen = true WHERE id = p_id AND p_chosen;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Rol, blokkade en gezin van een account in één keer. Je eigen rol en blokkade
-- kun je niet wijzigen, zodat je jezelf niet buitensluit.
CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_user_id      uuid,
  p_role         text,
  p_blocked      boolean,
  p_household_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_user_id = auth.uid() AND (p_role IS DISTINCT FROM 'beheerder' OR p_blocked IS DISTINCT FROM false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_change_self');
  END IF;
  UPDATE public.profiles
     SET role = p_role, blocked = p_blocked, household_id = p_household_id
   WHERE id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation OR not_null_violation OR foreign_key_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

-- Familiecode bekijken, of met p_renew een nieuwe maken (de oude werkt dan niet meer).
CREATE OR REPLACE FUNCTION public.admin_invite_code(p_renew boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_code text;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_renew THEN
    UPDATE public.family_settings
       SET invite_code = upper(left(replace(gen_random_uuid()::text, '-', ''), 10))
     WHERE id;
  END IF;
  SELECT invite_code INTO v_code FROM public.family_settings;
  RETURN jsonb_build_object('ok', true, 'code', v_code);
END;
$$;

-- ---------------------------------------------------------------------
-- Rechten: alleen ingelogde gebruikers, nooit anon
-- ---------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION
  public.is_member(), public.is_admin(), public.can_edit_household(uuid),
  public.join_family(text),
  public.save_household(uuid, text, int, text),
  public.save_person(uuid, uuid, text, boolean, text, boolean),
  public.delete_person(uuid),
  public.set_vote(uuid, text),
  public.save_house(uuid, uuid, text, int, int, boolean, text, int, text, uuid[]),
  public.delete_house(uuid), public.choose_house(uuid, boolean),
  public.save_expense(uuid, uuid, text, text, int, uuid, jsonb), public.delete_expense(uuid),
  public.set_participation(uuid, uuid, text, date, date),
  public.save_trip(uuid, text, date, date, text, text),
  public.delete_trip(uuid), public.delete_household(uuid),
  public.add_facility(text), public.delete_facility(uuid),
  public.admin_update_user(uuid, text, boolean, uuid),
  public.admin_invite_code(boolean)
TO authenticated;

REVOKE EXECUTE ON FUNCTION
  public.is_member(), public.is_admin(), public.can_edit_household(uuid),
  public.join_family(text),
  public.save_household(uuid, text, int, text),
  public.save_person(uuid, uuid, text, boolean, text, boolean),
  public.delete_person(uuid),
  public.set_vote(uuid, text),
  public.save_house(uuid, uuid, text, int, int, boolean, text, int, text, uuid[]),
  public.delete_house(uuid), public.choose_house(uuid, boolean),
  public.save_expense(uuid, uuid, text, text, int, uuid, jsonb), public.delete_expense(uuid),
  public.set_participation(uuid, uuid, text, date, date),
  public.save_trip(uuid, text, date, date, text, text),
  public.delete_trip(uuid), public.delete_household(uuid),
  public.add_facility(text), public.delete_facility(uuid),
  public.admin_update_user(uuid, text, boolean, uuid),
  public.admin_invite_code(boolean)
FROM PUBLIC, anon;

REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- Dry-run: ROLLBACK. Geen fouten? Verander in COMMIT en draai opnieuw.
ROLLBACK;
