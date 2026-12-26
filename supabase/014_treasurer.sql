-- Ardennen App 014: rol penningmeester, die uitgaven goedkeurt voordat ze meetellen.
-- Verwijdert geen gegevens: bestaande uitgaven gelden als goedgekeurd. De DROP hieronder vervangt alleen de
-- lijst met toegestane rollen. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('gast', 'familielid', 'penningmeester', 'beheerder'));

ALTER TABLE public.expenses
  -- Eerst 'approved', zodat alles wat er al staat blijft meetellen; daarna begint nieuw als 'pending'
  ADD COLUMN status      text NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
  ADD COLUMN review_note text CHECK (length(review_note) <= 200),  -- waarom afgewezen
  ADD COLUMN reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN changed_at  timestamptz NOT NULL DEFAULT now();       -- voor "is dit nog wat ik zag?"
ALTER TABLE public.expenses ALTER COLUMN status SET DEFAULT 'pending';
CREATE INDEX expenses_reviewed_by_idx ON public.expenses (reviewed_by);

-- Zelfde functies als eerst; de penningmeester is ook een gewoon familielid
CREATE OR REPLACE FUNCTION public.is_member()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked AND role IN ('familielid', 'penningmeester', 'beheerder'))
$$;

CREATE OR REPLACE FUNCTION public.can_edit_household(p_household_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked
      AND (role = 'beheerder' OR (role IN ('familielid', 'penningmeester') AND household_id = p_household_id)))
$$;

-- De beheerder kan het ook: anders ligt alles stil als er (nog) geen penningmeester is
CREATE FUNCTION public.can_approve_costs()
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND NOT blocked AND role IN ('penningmeester', 'beheerder'))
$$;

-- Zelfde functie als eerst, met de status erbij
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
  v_id       uuid;
  v_approver boolean := public.can_approve_costs();
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Zonder verdeling zou het geld nergens heen gaan
  IF p_shares IS NULL OR jsonb_typeof(p_shares) <> 'object' OR p_shares = '{}'::jsonb THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF p_id IS NULL THEN
    -- Wie mag goedkeuren, hoeft dat voor zijn eigen uitgaven niet nog eens te doen
    INSERT INTO public.expenses (trip_id, category, description, amount_cents, paid_by, added_by, status, reviewed_by)
    VALUES (p_trip_id, p_category, trim(p_description), p_amount_cents, p_paid_by, auth.uid(),
            CASE WHEN v_approver THEN 'approved' ELSE 'pending' END, CASE WHEN v_approver THEN auth.uid() END)
    RETURNING id INTO v_id;
  ELSE
    -- Een gewijzigde uitgave moet opnieuw langs de penningmeester
    UPDATE public.expenses
       SET category = p_category, description = trim(p_description),
           amount_cents = p_amount_cents, paid_by = p_paid_by, changed_at = clock_timestamp(), review_note = NULL,
           status      = CASE WHEN v_approver AND (status = 'approved' OR added_by = auth.uid()) THEN 'approved' ELSE 'pending' END,
           reviewed_by = CASE WHEN v_approver AND (status = 'approved' OR added_by = auth.uid()) THEN auth.uid() END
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

-- Zelfde functie als eerst, maar iets goedgekeurds haalt alleen de penningmeester of beheerder weg
CREATE OR REPLACE FUNCTION public.delete_expense(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  DELETE FROM public.expenses
   WHERE id = p_id AND (public.can_approve_costs() OR (added_by = auth.uid() AND status <> 'approved'));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason',
      CASE WHEN EXISTS (SELECT 1 FROM public.expenses WHERE id = p_id AND added_by = auth.uid()) THEN 'already_approved' ELSE 'not_allowed' END);
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- p_seen = changed_at van de uitgave zoals die op het scherm stond. Zo keur je nooit een bedrag goed
-- dat intussen is aangepast.
CREATE FUNCTION public.review_expense(p_id uuid, p_approve boolean, p_seen timestamptz, p_note text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_changed timestamptz;
BEGIN
  IF NOT public.can_approve_costs() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  ELSIF p_approve IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;
  SELECT changed_at INTO v_changed FROM public.expenses WHERE id = p_id FOR UPDATE;
  IF v_changed IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  ELSIF v_changed IS DISTINCT FROM p_seen THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'changed');
  END IF;
  UPDATE public.expenses
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END, reviewed_by = auth.uid(),
         review_note = CASE WHEN NOT p_approve THEN nullif(trim(p_note), '') END
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;

GRANT EXECUTE ON FUNCTION public.can_approve_costs(), public.review_expense(uuid, boolean, timestamptz, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.can_approve_costs(), public.review_expense(uuid, boolean, timestamptz, text) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

-- 6 functies (meer zou betekenen dat er per ongeluk een dubbele is ontstaan) + 2 kolommen
SELECT count(*) AS moet_8_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace
    AND proname IN ('is_member', 'can_edit_household', 'can_approve_costs', 'save_expense', 'delete_expense', 'review_expense')
  UNION ALL
  SELECT column_name FROM information_schema.columns
   WHERE table_schema = 'public' AND table_name = 'expenses' AND column_name IN ('status', 'changed_at')
) AS x;
