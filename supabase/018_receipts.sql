-- Ardennen App 018: hooguit 3 foto's van bonnetjes per uitgave, alleen te zien voor ingelogde familie.
-- Voegt alleen toe, verwijdert geen gegevens. Gaat er iets mis, dan wordt alles teruggedraaid.
BEGIN;

CREATE TABLE public.expense_receipts (
  id          uuid PRIMARY KEY,  -- ook de bestandsnaam
  expense_id  uuid NOT NULL REFERENCES public.expenses(id) ON DELETE CASCADE,
  added_by    uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expense_receipts_expense_idx  ON public.expense_receipts (expense_id);
CREATE INDEX expense_receipts_added_by_idx ON public.expense_receipts (added_by);

ALTER TABLE public.expense_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.expense_receipts FROM anon, authenticated;
GRANT SELECT ON public.expense_receipts TO authenticated;
CREATE POLICY expense_receipts_select_member ON public.expense_receipts FOR SELECT TO authenticated
  USING ((select public.is_member()));

-- Afgeschermde opslag, los van het fotoalbum. Bestanden: <uitgave>/<bonnetje>.jpg
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('receipts', 'receipts', false, 3145728, ARRAY['image/jpeg']);

CREATE POLICY receipts_files_select_member ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'receipts' AND (select public.is_member()));
-- Alleen bij je eigen uitgave; de beheerder mag bij alles
CREATE POLICY receipts_files_insert_own ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'receipts' AND (select public.is_member())
    AND objects.name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    AND EXISTS (SELECT 1 FROM public.expenses e WHERE e.id::text = split_part(objects.name, '/', 1)
                   AND (e.added_by = (select auth.uid()) OR (select public.is_admin()))));
-- Pas te wissen als het bonnetje niet meer bij een uitgave hoort. Anders kon je de regels
-- van delete_receipt omzeilen door alleen het bestand weg te gooien.
CREATE POLICY receipts_files_delete_unused ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'receipts' AND (select public.is_member())
    AND (owner_id = (select auth.uid())::text OR (select public.can_approve_costs()))
    AND NOT EXISTS (SELECT 1 FROM public.expense_receipts r WHERE r.id::text || '.jpg' = split_part(objects.name, '/', 2)));

-- Hangt een net geüpload bonnetje aan de uitgave
CREATE FUNCTION public.add_receipt(p_id uuid, p_expense_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF NOT public.is_member() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  -- FOR UPDATE: twee uploads tegelijk komen zo niet samen boven de 3 uit
  PERFORM 1 FROM public.expenses
    WHERE id = p_expense_id AND (added_by = auth.uid() OR public.is_admin()) FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  IF (SELECT count(*) FROM public.expense_receipts WHERE expense_id = p_expense_id) >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'receipts_full');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM storage.objects
                  WHERE bucket_id = 'receipts' AND owner_id = auth.uid()::text AND name = p_expense_id || '/' || p_id || '.jpg') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  INSERT INTO public.expense_receipts (id, expense_id, added_by) VALUES (p_id, p_expense_id, auth.uid());
  RETURN jsonb_build_object('ok', true);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'reason', 'already_exists');
END;
$$;

-- Zelfde regel als bij uitgaven: is die goedgekeurd, dan haalt alleen de penningmeester of beheerder iets weg.
-- De app wist het bestand daarna zelf via Storage (dat kan niet met SQL).
CREATE FUNCTION public.delete_receipt(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  DELETE FROM public.expense_receipts r USING public.expenses e
   WHERE r.id = p_id AND e.id = r.expense_id AND public.is_member()
     AND (public.can_approve_costs() OR (e.added_by = auth.uid() AND e.status <> 'approved'));
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_allowed');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

GRANT EXECUTE ON FUNCTION public.add_receipt(uuid, uuid), public.delete_receipt(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.add_receipt(uuid, uuid), public.delete_receipt(uuid) FROM PUBLIC, anon;

NOTIFY pgrst, 'reload schema';  -- de app ziet de wijziging meteen
COMMIT;

SELECT count(*) AS moet_5_zijn FROM (
  SELECT proname FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ('add_receipt', 'delete_receipt')
  UNION ALL
  SELECT policyname FROM pg_policies WHERE schemaname = 'storage' AND policyname LIKE 'receipts_files_%'
) AS x;
