-- Ardennen App 019: hartjes bij huizen, en wanneer de aanbetaling en het restbedrag betaald moeten zijn.
-- Voegt alleen toe, verwijdert geen gegevens. Nog een keer draaien kan geen kwaad.
BEGIN;

-- ---------- Hartjes: één per persoon per huis ----------
CREATE TABLE IF NOT EXISTS public.house_votes (
  house_id    uuid NOT NULL REFERENCES public.houses(id)   ON DELETE CASCADE,
  profile_id  uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (house_id, profile_id)
);
CREATE INDEX IF NOT EXISTS house_votes_profile_idx ON public.house_votes (profile_id);

-- De app mag alleen lezen; stemmen gaat via de functie hieronder, zodat je alleen voor jezelf stemt
ALTER TABLE public.house_votes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.house_votes FROM anon, authenticated;
GRANT SELECT ON public.house_votes TO authenticated;
DROP POLICY IF EXISTS house_votes_select_family ON public.house_votes;
CREATE POLICY house_votes_select_family ON public.house_votes FOR SELECT TO authenticated USING ((SELECT public.is_member()));

CREATE OR REPLACE FUNCTION public.set_house_vote(p_house_id uuid, p_liked boolean)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF p_liked THEN
    INSERT INTO public.house_votes (house_id, profile_id) VALUES (p_house_id, auth.uid()) ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM public.house_votes WHERE house_id = p_house_id AND profile_id = auth.uid();
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN foreign_key_violation OR not_null_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'not_found');  -- huis is intussen weg
END;
$$;
GRANT EXECUTE ON FUNCTION public.set_house_vote(uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.set_house_vote(uuid, boolean) FROM PUBLIC, anon;

-- ---------- Betalingen aan de verhuurder ----------
ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS deposit_cents int CHECK (deposit_cents BETWEEN 1 AND 10000000),
  ADD COLUMN IF NOT EXISTS deposit_due   date,
  ADD COLUMN IF NOT EXISTS deposit_paid  boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS balance_cents int CHECK (balance_cents BETWEEN 1 AND 10000000),
  ADD COLUMN IF NOT EXISTS balance_due   date,
  ADD COLUMN IF NOT EXISTS balance_paid  boolean NOT NULL DEFAULT false;

-- Alleen de penningmeester en de beheerder, net als bij het goedkeuren van uitgaven
CREATE OR REPLACE FUNCTION public.save_house_payments(
  p_house_id uuid,
  p_deposit_cents int, p_deposit_due date, p_deposit_paid boolean,
  p_balance_cents int, p_balance_due date, p_balance_paid boolean
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.can_approve_costs() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- Zonder bedrag valt er niets te betalen, dus dan ook geen datum of vinkje
  UPDATE public.houses SET
    deposit_cents = p_deposit_cents,
    deposit_due   = CASE WHEN p_deposit_cents IS NOT NULL THEN p_deposit_due END,
    deposit_paid  = p_deposit_cents IS NOT NULL AND coalesce(p_deposit_paid, false),
    balance_cents = p_balance_cents,
    balance_due   = CASE WHEN p_balance_cents IS NOT NULL THEN p_balance_due END,
    balance_paid  = p_balance_cents IS NOT NULL AND coalesce(p_balance_paid, false)
  WHERE id = p_house_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN check_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
END;
$$;
GRANT EXECUTE ON FUNCTION public.save_house_payments(uuid, int, date, boolean, int, date, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.save_house_payments(uuid, int, date, boolean, int, date, boolean) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

-- 2 functies + 6 kolommen + 1 leesregel
SELECT count(*) AS moet_9_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('set_house_vote', 'save_house_payments')
  UNION ALL
  SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'houses' AND column_name ~ '^(deposit|balance)_'
  UNION ALL
  SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'house_votes'
) AS x;
