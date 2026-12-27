-- Beveiligingstest, alleen voor een LOKALE lege Postgres (nooit in Supabase draaien).
-- Zie README > Testen.
\set ON_ERROR_STOP on
CREATE FUNCTION pg_temp.act(u text) RETURNS void LANGUAGE sql AS
  $$ SELECT set_config('request.jwt.claim.sub', u, false) $$;
CREATE FUNCTION pg_temp.expect(label text, got jsonb, want text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(got->>'reason', 'ok') <> want THEN RAISE EXCEPTION '% -> % (verwacht %)', label, got, want; END IF;
END $$;

INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES
 ('00000000-0000-0000-0000-000000000001','a','{"username":"admin1","role":"beheerder"}'),
 ('00000000-0000-0000-0000-000000000002','b','{"username":"lid_a"}'),
 ('00000000-0000-0000-0000-000000000003','c','{"username":"lid_b"}'),
 ('00000000-0000-0000-0000-000000000004','d','{"username":"gast1"}');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.profiles WHERE role = 'gast') = 4, 'iedereen start als gast'; END $$;
UPDATE public.profiles SET role = 'beheerder' WHERE username = 'admin1';
SELECT invite_code AS code FROM public.family_settings \gset

SET ROLE authenticated;
-- Gast ziet en kan niets
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.profiles) = 1, 'gast ziet alleen zichzelf';
  ASSERT (SELECT count(*) FROM public.facilities) = 0, 'gast ziet geen faciliteiten';
END $$;
SELECT pg_temp.expect('foute code', public.join_family('FOUT'), 'wrong_code');
SELECT pg_temp.expect('lege code', public.join_family(NULL), 'wrong_code');
SELECT pg_temp.expect('gast plant', public.save_plan(NULL,gen_random_uuid(),'2027-01-01','dinner','X'), 'not_allowed');
SELECT pg_temp.expect('gast maakt gezin', public.save_household(NULL,'X'), 'not_allowed');
SELECT pg_temp.expect('gast voegt faciliteit toe', public.add_facility('X'), 'not_allowed');
SELECT pg_temp.expect('gast vraagt code', public.admin_invite_code(), 'not_allowed');
DO $$ BEGIN
  BEGIN PERFORM * FROM public.family_settings; RAISE EXCEPTION 'code leesbaar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.profiles SET role = 'beheerder'; RAISE EXCEPTION 'direct schrijven kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;

-- Beheerder maakt een reis
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT public.save_trip(NULL,'Test','2027-05-01','2027-05-08')->>'id' AS trip \gset
SELECT pg_temp.expect('zichzelf degraderen', public.admin_update_user(auth.uid(),'gast',false,NULL), 'cannot_change_self');

-- Lid A
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('join', public.join_family(lower(:'code')), 'ok');
SELECT public.save_household(NULL,'Gezin A')->>'id' AS ha \gset
SELECT pg_temp.expect('tweede gezin', public.save_household(NULL,'Nog een'), 'already_has_household');
SELECT public.save_person(NULL,:'ha','Persoon A',false,'shared')->>'id' AS pa \gset
SELECT pg_temp.expect('volwassene op kinderkamer', public.save_person(NULL,:'ha','Y',false,'kids'), 'invalid_input');
SELECT pg_temp.expect('meedoen', public.set_participation(:'trip',:'pa','yes','2027-05-03','2027-05-08'), 'ok');
SELECT pg_temp.expect('heel gezin', public.set_household_participation(:'trip',:'ha','yes'), 'ok');
SELECT pg_temp.expect('heel gezin, foute status', public.set_household_participation(:'trip',:'ha','x'), 'invalid_input');
DO $$ BEGIN ASSERT (SELECT arrives_on FROM public.participation) = '2027-05-03', 'eigen dagen blijven staan'; END $$;
SELECT pg_temp.expect('buiten reis', public.set_participation(:'trip',:'pa','yes','2027-04-01'), 'invalid_dates');
SELECT id AS fac FROM public.facilities WHERE name = 'Sauna' \gset
SELECT pg_temp.expect('stem', public.set_vote(:'fac','must'), 'ok');
SELECT pg_temp.expect('foute stem', public.set_vote(:'fac','super'), 'invalid_input');
SELECT pg_temp.expect('nieuwe faciliteit', public.add_facility('Biljart'), 'ok');
SELECT pg_temp.expect('dubbele faciliteit', public.add_facility('biljart'), 'already_exists');
SELECT pg_temp.expect('javascript-link', public.save_house(NULL,:'trip','H',5,10,false,'javascript:alert(1)'), 'invalid_input');
SELECT public.save_house(NULL,:'trip','Huis',5,10,false,'https://example.com',NULL,NULL,ARRAY[:'fac']::uuid[])->>'id' AS house \gset
SELECT public.save_expense(NULL,:'trip','groceries','Winkel',1000,:'ha',jsonb_build_object(:'ha',1.5))->>'id' AS cost \gset
SELECT pg_temp.expect('uitgave zonder verdeling', public.save_expense(NULL,:'trip','other','X',1000,:'ha','{}'), 'invalid_input');
SELECT pg_temp.expect('negatief deel', public.save_expense(NULL,:'trip','other','X',1000,:'ha',jsonb_build_object(:'ha',-1)), 'invalid_input');
SELECT pg_temp.expect('onzin-deel', public.save_expense(NULL,:'trip','other','X',1000,:'ha',jsonb_build_object(:'ha','abc')), 'invalid_input');
SELECT pg_temp.expect('NaN-deel', public.save_expense(NULL,:'trip','other','X',1000,:'ha',jsonb_build_object(:'ha','NaN')), 'invalid_input');
SELECT pg_temp.expect('badkamers', public.save_house(:'house',:'trip','Huis',5,10,false,'https://example.com',NULL,NULL,ARRAY[:'fac']::uuid[],3), 'ok');
SELECT pg_temp.expect('nul badkamers', public.save_house(:'house',:'trip','Huis',5,10,p_bathrooms => 0), 'invalid_input');
DO $$ BEGIN
  ASSERT (SELECT bathrooms FROM public.houses) = 3, 'badkamers bewaard';
  ASSERT (SELECT count(*) FROM public.house_facilities) = 1, 'fout laat faciliteiten staan';
END $$;
-- Foto's: eigen link bewaren, foute links en interne adressen weigeren
SELECT pg_temp.expect('foto-link', public.set_house_image(:'house','https://example.com/a.jpg'), 'ok');
SELECT pg_temp.expect('foto zonder https', public.set_house_image(:'house','javascript:alert(1)'), 'invalid_image');
DO $$ BEGIN ASSERT (SELECT image_url FROM public.houses) = 'https://example.com/a.jpg', 'foto bewaard'; END $$;
SELECT pg_temp.expect('intern adres in huis', public.save_house(:'house',:'trip','Huis',5,10,false,'http://127.0.0.1/x',NULL,NULL,ARRAY[:'fac']::uuid[],3), 'ok');
SELECT pg_temp.expect('intern adres', public.set_house_image(:'house'), 'no_image');
SELECT pg_temp.expect('foto onbekend huis', public.set_house_image(gen_random_uuid(),'https://example.com/a.jpg'), 'not_allowed');
SELECT pg_temp.expect('pagina intern adres', public.read_house_page('http://127.0.0.1/x'), 'unreachable');
SELECT pg_temp.expect('pagina met poort', public.read_house_page('https://example.com:5432/x'), 'unreachable');
DO $$ BEGIN
  BEGIN PERFORM public.fetch_house_page('https://example.com'); RAISE EXCEPTION 'ophaalfunctie is open'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Pagina met meerdere scripts: de tekst ertussen moet blijven staan
RESET ROLE;
CREATE OR REPLACE FUNCTION public.fetch_house_page(p_url text) RETURNS text LANGUAGE sql SET search_path = pg_catalog, public AS
  $$ SELECT '<title>Villa voor 14 personen</title><script>var a="<b>9 slaapkamers</b>"</script><style>p{}</style><p>6 slaapkamers</p><!-- x --><p>3&nbsp;badkamers</p><script type="application/ld+json">{"n":1}</script><p>einde</p>' $$;
SET ROLE authenticated;
DO $$ DECLARE r jsonb := public.read_house_page('https://x.nl'); BEGIN
  ASSERT trim(r->>'text') = 'Villa voor 14 personen 6 slaapkamers 3 badkamers einde', r->>'text';
  ASSERT trim(r->>'data') = '{"n":1}' AND trim(r->>'head') = 'Villa voor 14 personen', r::text;
END $$;
-- Agenda
SELECT starts_on AS d1, ends_on + 1 AS dx FROM public.trips WHERE id = :'trip' \gset
SELECT pg_temp.expect('eten', public.save_plan(NULL,:'trip',:'d1','dinner','Lasagne','18:00'), 'ok');
SELECT pg_temp.expect('buiten reis', public.save_plan(NULL,:'trip',:'dx','dinner','X'), 'invalid_dates');
SELECT pg_temp.expect('foute soort', public.save_plan(NULL,:'trip',:'d1','snack','X'), 'invalid_input');
SELECT pg_temp.expect('lege titel', public.save_plan(NULL,:'trip',:'d1','lunch',' '), 'invalid_input');
SELECT id AS plan FROM public.trip_plans \gset
SELECT pg_temp.expect('aanpassen', public.save_plan(:'plan',:'trip',:'d1','dinner','Pizza'), 'ok');
DO $$ BEGIN
  ASSERT (SELECT title FROM public.trip_plans) = 'Pizza', 'aangepast';
  BEGIN DELETE FROM public.trip_plans; RAISE EXCEPTION 'direct wissen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.expect('wissen', public.delete_plan(:'plan'), 'ok');
SELECT pg_temp.expect('lid hernoemt wens', public.rename_facility(:'fac','X'), 'not_allowed');
SELECT pg_temp.expect('lid kiest huis', public.choose_house(:'house',true), 'not_allowed');
SELECT pg_temp.expect('lid verwijdert reis', public.delete_trip(:'trip'), 'not_allowed');

-- Lid B mag niet aan de spullen van A komen
SELECT pg_temp.act('00000000-0000-0000-0000-000000000003');
SELECT pg_temp.expect('join', public.join_family(:'code'), 'ok');
-- Foto's: bestanden in Storage, daarna in het album
SELECT gen_random_uuid() AS ph \gset
SELECT pg_temp.expect('foto zonder bestand', public.add_photo(:'ph',:'trip'), 'not_found');
INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('trip-photos', :'trip' || '/' || :'ph' || '.jpg', auth.uid()::text), ('trip-photos', :'trip' || '/' || :'ph' || '_s.jpg', auth.uid()::text);
SELECT pg_temp.expect('foto', public.add_photo(:'ph',:'trip'), 'ok');
DO $$ BEGIN
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('trip-photos', 'rommel.jpg', auth.uid()::text); RAISE EXCEPTION 'foute naam mag'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('trip-photos', gen_random_uuid() || '/' || gen_random_uuid() || '.jpg', auth.uid()::text); RAISE EXCEPTION 'onbekende reis mag'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.trip_photos (id, trip_id) SELECT gen_random_uuid(), id FROM public.trips LIMIT 1; RAISE EXCEPTION 'direct in album mag'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT auth.uid() AS fotograaf \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects) + (SELECT count(*) FROM public.trip_photos) = 0, 'gast ziet geen fotos'; END $$;
SELECT pg_temp.act(CASE :'fotograaf' WHEN '00000000-0000-0000-0000-000000000002' THEN '00000000-0000-0000-0000-000000000003' ELSE '00000000-0000-0000-0000-000000000002' END);
SELECT pg_temp.expect('ander wist foto', public.delete_photo(:'ph'), 'not_allowed');
DELETE FROM storage.objects;
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects) = 2, 'ander lid ziet bestanden en kan ze niet wissen'; END $$;
SELECT pg_temp.act(:'fotograaf');
DELETE FROM storage.objects;
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects) = 0, 'eigen bestanden weg'; END $$;
SELECT pg_temp.expect('eigen foto wissen', public.delete_photo(:'ph'), 'ok');
-- Uitjes en stemmen
SELECT pg_temp.expect('uitje', public.save_activity(NULL,'Kajakken','https://example.com'), 'ok');
SELECT pg_temp.expect('dubbel uitje', public.save_activity(NULL,'kajakken'), 'already_exists');
SELECT pg_temp.expect('foute link', public.save_activity(NULL,'X','javascript:alert(1)'), 'invalid_input');
SELECT id AS act FROM public.activities \gset
SELECT pg_temp.expect('stem', public.set_activity_vote(:'trip',:'act','nice'), 'ok');
SELECT pg_temp.expect('andere stem', public.set_activity_vote(:'trip',:'act','join'), 'ok');
SELECT pg_temp.expect('foute stem', public.set_activity_vote(:'trip',:'act','x'), 'invalid_input');
SELECT pg_temp.expect('uitje inplannen', public.save_plan(NULL,:'trip',:'d1','activity','Kajakken',p_activity_id => :'act'), 'ok');
DO $$ BEGIN ASSERT (SELECT string_agg(level, ',') FROM public.activity_votes) = 'join', 'één stem per persoon'; END $$;
SELECT auth.uid() AS maker \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('gast stemt', public.set_activity_vote(:'trip',:'act','join'), 'not_allowed');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.activities) + (SELECT count(*) FROM public.activity_votes) + (SELECT count(*) FROM public.trip_plans) = 0, 'gast ziet geen agenda'; END $$;
SELECT CASE :'maker' WHEN '00000000-0000-0000-0000-000000000002' THEN '00000000-0000-0000-0000-000000000003' ELSE '00000000-0000-0000-0000-000000000002' END AS ander \gset
SELECT pg_temp.act(:'ander');
DO $$ BEGIN ASSERT public.is_member() AND NOT public.is_admin(), 'ander is gewoon lid'; END $$;
SELECT pg_temp.expect('ander wist uitje', public.delete_activity(:'act'), 'not_allowed');
SELECT pg_temp.act(:'maker');
SELECT pg_temp.expect('maker wist uitje', public.delete_activity(:'act'), 'ok');
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.activity_votes) = 0, 'stemmen mee weg';
  ASSERT (SELECT count(*) FROM public.trip_plans WHERE activity_id IS NULL) = 1, 'planning blijft staan';
END $$;
SELECT pg_temp.expect('gezin van ander', public.save_household(:'ha','Hack'), 'not_allowed');
SELECT pg_temp.expect('persoon van ander', public.delete_person(:'pa'), 'not_allowed');
SELECT pg_temp.expect('aanmelding van ander', public.set_participation(:'trip',:'pa','no'), 'not_allowed');
SELECT pg_temp.expect('huis van ander', public.save_house(:'house',:'trip','Hack',1,1), 'not_allowed');
SELECT pg_temp.expect('huis van ander weg', public.delete_house(:'house'), 'not_allowed');
SELECT pg_temp.expect('gezin aanmelden van ander', public.set_household_participation(:'trip',:'ha','no'), 'not_allowed');
SELECT pg_temp.expect('uitgave van ander', public.save_expense(:'cost',:'trip','other','Hack',1,:'ha',jsonb_build_object(:'ha',1)), 'not_allowed');
SELECT pg_temp.expect('uitgave van ander weg', public.delete_expense(:'cost'), 'not_allowed');
SELECT public.save_household(NULL,'Gezin B')->>'id' AS hb \gset
SELECT pg_temp.expect('wisselen van gezin', public.join_household(:'ha'), 'already_has_household');
SELECT public.save_person(NULL,:'hb','B1',false,'shared')->>'id' AS pb \gset
SELECT public.save_person(NULL,:'hb','B2',false,'shared')->>'id' AS pb2 \gset
SELECT public.save_person(NULL,:'hb','Kind',true,'kids')->>'id' AS kid \gset
SELECT pg_temp.expect('claim uit ander gezin', public.claim_person(:'pa'), 'already_linked');
SELECT pg_temp.expect('claim eigen gezin', public.claim_person(:'pb'), 'ok');
SELECT pg_temp.expect('persoon kapen', public.save_person(:'pa',:'hb','Hack',false,'own'), 'not_found');

-- Kamers delen: B deelt met A, A maakt het ongedaan
SELECT pg_temp.expect('ander indelen', public.share_room(:'trip',:'pa',:'pb'), 'not_allowed');
SELECT pg_temp.expect('met zichzelf', public.share_room(:'trip',:'pb',:'pb'), 'invalid_input');
SELECT pg_temp.expect('onbekend persoon', public.share_room(:'trip',:'pb',gen_random_uuid()), 'invalid_input');
SELECT pg_temp.expect('delen met ander gezin', public.share_room(:'trip',:'pb',:'pa'), 'ok');
SELECT pg_temp.expect('derde erbij', public.share_room(:'trip',:'pb',:'pb2'), 'ok');
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.trip_room_members) = 3, 'drie in de kamer';
  ASSERT (SELECT count(*) FROM public.trip_rooms) = 1, 'geen halve kamers over';
END $$;
SELECT id AS room FROM public.trip_rooms \gset
SELECT pg_temp.expect('bed', public.set_room_bed(:'room',true), 'ok');
SELECT pg_temp.expect('ander eruit halen', public.leave_room(:'trip',:'pa'), 'not_allowed');
SELECT pg_temp.expect('derde eruit', public.leave_room(:'trip',:'pb2'), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('A maakt ongedaan', public.leave_room(:'trip',:'pa'), 'ok');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.trip_rooms) = 0, 'kamer vervalt'; END $$;
SELECT pg_temp.expect('A deelt', public.share_room(:'trip',:'pa',:'pb'), 'ok');
SELECT id AS room FROM public.trip_rooms \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('gast en bed', public.set_room_bed(:'room',true), 'not_allowed');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.trip_rooms) = 0, 'gast ziet geen kamers'; END $$;

-- Beheerder kiest, verschuift de reis en blokkeert B
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('kies huis', public.choose_house(:'house',true), 'ok');
SELECT pg_temp.expect('nogmaals', public.choose_house(:'house',true), 'ok');
SELECT pg_temp.expect('gezin met uitgaven weg', public.delete_household(:'ha'), 'has_expenses');
SELECT pg_temp.expect('reageerdatum na start', public.save_trip(:'trip','Test','2027-06-01','2027-06-08',NULL,NULL,'2027-06-02'), 'invalid_input');
SELECT pg_temp.expect('verschuif', public.save_trip(:'trip','Test','2027-06-01','2027-06-08',NULL,NULL,'2027-04-01'), 'ok');
DO $$ BEGIN
  ASSERT (SELECT arrives_on IS NULL FROM public.participation), 'oude datums gewist';
  ASSERT (SELECT count(*) FROM public.houses WHERE chosen) = 1, 'huis gekozen';
END $$;
SELECT pg_temp.expect('reis weg', public.delete_trip(:'trip'), 'ok');
SELECT pg_temp.expect('gezin nu wel weg', public.delete_household(:'ha'), 'ok');
SELECT pg_temp.expect('blokkeer', public.admin_update_user('00000000-0000-0000-0000-000000000003','gast',true,:'hb'), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000003');
SELECT pg_temp.expect('geblokkeerd terug', public.join_family(:'code'), 'not_allowed');

-- Gast mag niet aansluiten, lid zonder gezin wel
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('gast claimt', public.claim_person(:'pb2'), 'not_allowed');
SELECT pg_temp.expect('gast sluit aan', public.join_household(:'hb'), 'not_allowed');
SELECT pg_temp.expect('join', public.join_family(:'code'), 'ok');
SELECT pg_temp.expect('onbekend gezin', public.join_household(gen_random_uuid()), 'not_found');
SELECT pg_temp.expect('onbekende persoon', public.claim_person(gen_random_uuid()), 'not_found');
SELECT pg_temp.expect('kind claimen', public.claim_person(:'kid'), 'not_allowed');
SELECT pg_temp.expect('al geclaimd', public.claim_person(:'pb'), 'already_claimed');
SELECT pg_temp.expect('claim', public.claim_person(:'pb2'), 'ok');
SELECT pg_temp.expect('tweede claim', public.claim_person(:'pb2'), 'already_linked');
DO $$ BEGIN ASSERT (SELECT household_id IS NOT NULL FROM public.profiles WHERE id = auth.uid()), 'claim zet gezin'; END $$;
-- Beheerder draait terug, daarna zelf bij een gezin aansluiten
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('hernoemen', public.rename_facility(:'fac','Zoutgrot'), 'ok');
SELECT pg_temp.expect('lege naam', public.rename_facility(:'fac',' '), 'invalid_input');
SELECT pg_temp.expect('dubbele naam', public.rename_facility(:'fac',(SELECT lower(name) FROM public.facilities WHERE id <> :'fac' LIMIT 1)), 'already_exists');
SELECT pg_temp.expect('zelfde gezin houdt persoon', public.admin_update_user('00000000-0000-0000-0000-000000000004','familielid',false,:'hb'), 'ok');
DO $$ BEGIN ASSERT (SELECT person_id IS NOT NULL FROM public.profiles WHERE username = 'gast1'), 'persoon blijft'; END $$;
SELECT pg_temp.expect('terugdraaien', public.admin_update_user('00000000-0000-0000-0000-000000000004','familielid',false,NULL), 'ok');
DO $$ BEGIN ASSERT (SELECT person_id IS NULL FROM public.profiles WHERE username = 'gast1'), 'persoon vrij'; END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('sluit aan', public.join_household(:'hb'), 'ok');

-- 011: gaat niet meer mee, en de fotoquiz
SELECT pg_temp.expect('eigen gezin zonder beheerder: toegang', public.set_persons_active(ARRAY[:'pb2']::uuid[], false, false), 'not_allowed');
SELECT pg_temp.expect('oud-lid', public.set_persons_active(ARRAY[:'pb2']::uuid[], false), 'ok');
SELECT pg_temp.expect('onbekende persoon', public.set_persons_active(ARRAY[gen_random_uuid()], false), 'not_found');
SELECT pg_temp.expect('quiz zonder persoon', public.start_quiz(), 'no_person');
SELECT pg_temp.expect('claim voor quiz', public.claim_person(:'pb2'), 'ok');
SELECT pg_temp.expect('quiz zonder foto', public.start_quiz(), 'no_photos');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT public.save_household(NULL,'Ander')->>'id' AS hc \gset
SELECT public.save_person(NULL,:'hc','C1',false,'shared')->>'id' AS pc \gset
SELECT public.save_trip(NULL,'Oud 1','2015-05-01','2015-05-08')->>'id' AS t1 \gset
SELECT public.save_trip(NULL,'Oud 2','2016-05-01','2016-05-08')->>'id' AS t2 \gset
SELECT public.save_trip(NULL,'Straks','2090-05-01','2090-05-08')->>'id' AS t3 \gset
SELECT pg_temp.expect('gezin aanmelden', public.set_household_participation(:'t1',:'hb','yes'), 'ok');
RESET ROLE;
DO $$ BEGIN ASSERT NOT EXISTS (SELECT 1 FROM public.participation x JOIN public.persons p ON p.id = x.person_id WHERE NOT p.active), 'oud-lid niet aangemeld'; END $$;
INSERT INTO public.trip_photos (id, trip_id) VALUES (gen_random_uuid(), :'t1'), (gen_random_uuid(), :'t2'), (gen_random_uuid(), :'t3');
SET ROLE authenticated;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('ander gezin uitzetten', public.set_persons_active(ARRAY[:'pc', :'pb2']::uuid[], false), 'not_allowed');
SELECT public.start_quiz()->>'round_id' AS r1 \gset
DO $$ DECLARE q jsonb; y int; first jsonb := public.start_quiz(); BEGIN
  BEGIN PERFORM * FROM public.quiz_rounds; RAISE EXCEPTION 'antwoorden leesbaar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  ASSERT first = public.start_quiz(), 'verversen geeft dezelfde vraag';
  SELECT extract(year FROM t.starts_on) INTO y FROM public.trip_photos f JOIN public.trips t ON t.id = f.trip_id WHERE f.id = (first->>'photo_id')::uuid;
  q := public.answer_quiz((first->>'round_id')::uuid, y);
  ASSERT (q->>'points')::int = 3 AND (q->>'correct')::boolean, 'goed = 3';
  ASSERT public.answer_quiz((first->>'round_id')::uuid, y)->>'reason' = 'not_found', 'niet twee keer';
  q := public.start_quiz();
  ASSERT q->>'photo_id' <> first->>'photo_id' AND (q->>'counts')::boolean, 'andere foto, niet van de toekomstige reis';
  ASSERT (public.answer_quiz((q->>'round_id')::uuid, 1900)->>'points')::int = -1, 'fout = -1';
  q := public.start_quiz((q->>'photo_id')::uuid);
  ASSERT NOT (q->>'counts')::boolean AND q->>'photo_id' = first->>'photo_id', 'daarna oefenen, niet dezelfde foto';
  ASSERT (public.answer_quiz((q->>'round_id')::uuid, y)->>'points')::int = 0, 'oefenen = 0';
  ASSERT public.quiz_scores()->'scores'->0->>'points' = '2' AND public.quiz_scores()->'scores'->0->>'played' = '2', 'stand 3-1';
END $$;
SELECT public.start_quiz()->>'round_id' AS r2 \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('andermans vraag', public.answer_quiz(:'r2', 2015), 'not_found');
SELECT pg_temp.expect('toegang stoppen', public.set_persons_active(ARRAY[:'pb2']::uuid[], false, false), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('geblokkeerd speelt', public.start_quiz(), 'not_allowed');
SELECT pg_temp.expect('geblokkeerd ziet stand', public.quiz_scores(), 'not_allowed');
SELECT pg_temp.expect('zet zichzelf terug', public.set_persons_active(ARRAY[:'pb2']::uuid[], true), 'not_allowed');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('weer mee', public.set_persons_active(ARRAY[:'pb2']::uuid[], true, true), 'ok');
DO $$ BEGIN ASSERT (SELECT NOT blocked AND role = 'familielid' FROM public.profiles WHERE username = 'gast1'), 'weer toegang'; END $$;

-- Familietakken en verplaatsen
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT public.save_household(NULL,'Ouders')->>'id' AS ho \gset
SELECT public.save_person(NULL,:'ho','Zoon',false,'own')->>'id' AS zoon \gset
SELECT public.save_person(NULL,:'ho','Partner',false,'own')->>'id' AS partner \gset
SELECT pg_temp.expect('zoon ging mee', public.set_participation(:'t1',:'zoon','yes'), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('lid verplaatst', public.move_persons(ARRAY[:'zoon']::uuid[], NULL, 'Stiekem'), 'not_allowed');
SELECT pg_temp.expect('ander gezin koppelen', public.set_household_parent(:'ho', :'hb'), 'not_allowed');
SELECT pg_temp.expect('eigen gezin koppelen', public.set_household_parent(:'hb', :'ho'), 'ok');
SELECT pg_temp.expect('eigen gezin los', public.set_household_parent(:'hb', NULL), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('zonder naam', public.move_persons(ARRAY[:'zoon']::uuid[]), 'invalid_input');
SELECT pg_temp.expect('uit twee gezinnen', public.move_persons(ARRAY[:'zoon', :'pb2']::uuid[], :'hb'), 'invalid_input');
SELECT pg_temp.expect('onbekend gezin', public.move_persons(ARRAY[:'zoon']::uuid[], gen_random_uuid()), 'not_found');
SELECT public.move_persons(ARRAY[:'zoon', :'partner']::uuid[], NULL, 'Stel')->>'id' AS hs \gset
SELECT pg_temp.expect('kringetje', public.set_household_parent(:'ho', :'hs'), 'circular');
SELECT pg_temp.expect('bij zichzelf', public.set_household_parent(:'ho', :'ho'), 'circular');
DO $$ BEGIN
  ASSERT (SELECT count(*) = 2 AND bool_and(p.sleep = 'shared') FROM public.persons p JOIN public.households h ON h.id = p.household_id
          JOIN public.households o ON o.id = h.parent_id WHERE h.name = 'Stel' AND o.name = 'Ouders'), 'stel samen onder de ouders';
  ASSERT (SELECT count(*) FROM public.participation x JOIN public.persons p ON p.id = x.person_id WHERE p.name = 'Zoon' AND x.status = 'yes') = 1, 'oude reis blijft';
END $$;
SELECT household_id AS thuis FROM public.persons WHERE id = :'pb2' \gset
SELECT pg_temp.expect('met account verplaatsen', public.move_persons(ARRAY[:'pb2']::uuid[], :'hs'), 'ok');
DO $$ BEGIN ASSERT (SELECT h.name = 'Stel' FROM public.profiles x JOIN public.households h ON h.id = x.household_id WHERE x.username = 'gast1'), 'account gaat mee'; END $$;
SELECT pg_temp.expect('terug', public.move_persons(ARRAY[:'pb2']::uuid[], :'thuis'), 'ok');
SELECT pg_temp.expect('ouders weg', public.delete_household(:'ho'), 'ok');
DO $$ BEGIN ASSERT (SELECT parent_id IS NULL FROM public.households WHERE name = 'Stel'), 'stel blijft bestaan'; END $$;

-- Lijsten, huisinfo en quizstand per reis
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT public.save_trip(NULL,'Lijstjes','2027-06-01','2027-06-08')->>'id' AS trip \gset
SELECT pg_temp.expect('spullen', public.add_trip_items(:'trip','pack',ARRAY['Waterkoker',' Bordspel ']), 'ok');
SELECT pg_temp.expect('dubbel', public.add_trip_items(:'trip','pack',ARRAY['waterkoker']), 'already_exists');
SELECT pg_temp.expect('deels nieuw', public.add_trip_items(:'trip','pack',ARRAY['WATERKOKER','Box']), 'ok');
SELECT pg_temp.expect('boodschap mag dubbel', public.add_trip_items(:'trip','shop',ARRAY['Uien','Uien']), 'ok');
SELECT pg_temp.expect('lege naam', public.add_trip_items(:'trip','shop',ARRAY[' ']), 'invalid_input');
SELECT pg_temp.expect('niets', public.add_trip_items(:'trip','shop',ARRAY[]::text[]), 'invalid_input');
SELECT pg_temp.expect('NULL', public.add_trip_items(:'trip','shop',NULL), 'invalid_input');
SELECT pg_temp.expect('foute lijst', public.add_trip_items(:'trip','x',ARRAY['A']), 'invalid_input');
SELECT pg_temp.expect('onbekende reis', public.add_trip_items(gen_random_uuid(),'shop',ARRAY['A']), 'invalid_input');
SELECT public.save_plan(NULL,:'t1',(SELECT starts_on FROM public.trips WHERE id = :'t1'),'dinner','Soep')->>'id' AS soep \gset
SELECT pg_temp.expect('maaltijd van andere reis', public.add_trip_items(:'trip','shop',ARRAY['A'],:'soep'), 'invalid_input');
SELECT pg_temp.expect('bij maaltijd', public.add_trip_items(:'t1','shop',ARRAY['Prei'],:'soep'), 'ok');
SELECT pg_temp.expect('maaltijd weg', public.delete_plan(:'soep'), 'ok');
DO $$ BEGIN
  ASSERT (SELECT plan_id IS NULL FROM public.trip_items WHERE name = 'Prei'), 'boodschap blijft staan';
  ASSERT (SELECT string_agg(name, ',' ORDER BY created_at) FROM public.trip_items WHERE list = 'pack') = 'Waterkoker,Bordspel,Box', 'volgorde en opgeschoond';
END $$;
SELECT id AS box FROM public.trip_items WHERE name = 'Box' \gset
SELECT id AS prei FROM public.trip_items WHERE name = 'Prei' \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('neem ik mee', public.set_trip_item(:'box', true), 'ok');
SELECT pg_temp.expect('aan of uit ontbreekt', public.set_trip_item(:'box', NULL), 'invalid_input');
SELECT pg_temp.expect('in de kar', public.set_trip_item(:'prei', true), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('al bezet', public.set_trip_item(:'box', true), 'already_taken');
SELECT pg_temp.expect('andermans keuze weghalen', public.set_trip_item(:'box', false), 'already_taken');
SELECT pg_temp.expect('boodschap terug mag iedereen', public.set_trip_item(:'prei', false), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('beheerder pakt af', public.set_trip_item(:'box', true), 'already_taken');
SELECT pg_temp.expect('beheerder maakt vrij', public.set_trip_item(:'box', false), 'ok');
SELECT pg_temp.expect('weg', public.delete_trip_item(:'box'), 'ok');
SELECT pg_temp.expect('bestaat niet', public.set_trip_item(:'box', true), 'not_found');
SELECT public.save_house(NULL,:'trip','Infohuis',5,10)->>'id' AS ih \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('huisinfo', public.save_house_info(:'ih','Dorpsstraat 1','16:00','10:00','wifi',' geheim ',''), 'ok');
SELECT pg_temp.expect('te lang', public.save_house_info(:'ih',repeat('x',201)), 'invalid_input');
SELECT pg_temp.expect('geen huis', public.save_house_info(gen_random_uuid()), 'not_found');
SELECT pg_temp.expect('bijnaam', public.set_house_nickname(:'ih',' Het kasteel '), 'ok');
SELECT pg_temp.expect('bijnaam te lang', public.set_house_nickname(:'ih',repeat('x',81)), 'invalid_input');
SELECT pg_temp.expect('bijnaam geen huis', public.set_house_nickname(gen_random_uuid(),'x'), 'not_found');
DO $$ BEGIN ASSERT (SELECT count(*) = 1 FROM public.houses WHERE nickname = 'Het kasteel'), 'bijnaam bewaard'; END $$;
SELECT pg_temp.expect('bijnaam weg', public.set_house_nickname(:'ih',' '), 'ok');
DO $$ BEGIN ASSERT NOT EXISTS (SELECT 1 FROM public.houses WHERE nickname IS NOT NULL), 'bijnaam gewist'; END $$;
DO $$ BEGIN
  ASSERT (SELECT wifi_password = 'geheim' AND info IS NULL AND check_in = '16:00' FROM public.houses WHERE name = 'Infohuis'), 'huisinfo bewaard';
  ASSERT (SELECT sum((public.trip_quiz_scores(id)->'scores'->0->>'played')::int) FROM public.trips) > 0, 'quizstand per reis';
  BEGIN INSERT INTO public.trip_items (trip_id, list, name) SELECT id, 'pack', 'x' FROM public.trips LIMIT 1; RAISE EXCEPTION 'direct schrijven kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN UPDATE public.houses SET wifi_password = 'x'; RAISE EXCEPTION 'direct aanpassen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
-- Penningmeester: 1 = beheerder, 2 = lid A, 4 = wordt penningmeester
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT :'hc' AS h2 \gset
SELECT public.save_expense(NULL,:'trip','groceries','Bonnetje',1000,:'h2',jsonb_build_object(:'h2',1))->>'id' AS bon \gset
SELECT changed_at AS gezien FROM public.expenses WHERE id = :'bon' \gset
SELECT pg_temp.expect('lid keurt goed', public.review_expense(:'bon',true,:'gezien'), 'not_allowed');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT household_id AS h4 FROM public.profiles WHERE username = 'gast1' \gset
SELECT pg_temp.expect('rol geven', public.admin_update_user('00000000-0000-0000-0000-000000000004','penningmeester',false,:'h4'), 'ok');
SELECT pg_temp.expect('onzinrol', public.admin_update_user('00000000-0000-0000-0000-000000000004','baas',false,:'h4'), 'invalid_input');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('eigen gezin blijft aanpasbaar', public.save_household(:'h4',(SELECT name FROM public.households WHERE id = :'h4')), 'ok');
SELECT pg_temp.expect('ander gezin niet', public.save_household(:'h2','Hack'), 'not_allowed');
SELECT pg_temp.expect('geen beheerder', public.admin_invite_code(), 'not_allowed');
SELECT pg_temp.expect('andermans bon aanpassen', public.save_expense(:'bon',:'trip','groceries','Hack',1,:'h2',jsonb_build_object(:'h2',1)), 'not_allowed');
SELECT pg_temp.expect('afwijzen', public.review_expense(:'bon',false,:'gezien',' Bon ontbreekt '), 'ok');
DO $$ BEGIN ASSERT (SELECT status = 'rejected' AND review_note = 'Bon ontbreekt' FROM public.expenses WHERE description = 'Bonnetje'), 'afgewezen met reden'; END $$;
SELECT pg_temp.expect('te lange reden', public.review_expense(:'bon',false,:'gezien',repeat('x',201)), 'invalid_input');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('aanpassen na afwijzing', public.save_expense(:'bon',:'trip','groceries','Bonnetje',9900,:'h2',jsonb_build_object(:'h2',1)), 'ok');
DO $$ BEGIN ASSERT (SELECT status = 'pending' AND review_note IS NULL FROM public.expenses WHERE description = 'Bonnetje'), 'weer in de wachtrij'; END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('oud scherm goedkeuren', public.review_expense(:'bon',true,:'gezien'), 'changed');
SELECT pg_temp.expect('zonder tijdstip', public.review_expense(:'bon',true,NULL), 'changed');
SELECT changed_at AS gezien FROM public.expenses WHERE id = :'bon' \gset
SELECT pg_temp.expect('goedkeuren', public.review_expense(:'bon',true,:'gezien'), 'ok');
SELECT pg_temp.expect('eigen uitgave', public.save_expense(NULL,:'trip','other','Van de kas',500,:'h4',jsonb_build_object(:'h4',1)), 'ok');
DO $$ BEGIN ASSERT (SELECT status FROM public.expenses WHERE description = 'Van de kas') = 'approved', 'eigen uitgave telt meteen'; END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('goedgekeurde bon wissen', public.delete_expense(:'bon'), 'already_approved');
SELECT pg_temp.expect('goedgekeurde bon ophogen', public.save_expense(:'bon',:'trip','groceries','Bonnetje',99000,:'h2',jsonb_build_object(:'h2',1)), 'ok');
DO $$ BEGIN
  ASSERT (SELECT status FROM public.expenses WHERE description = 'Bonnetje') = 'pending', 'ophogen moet opnieuw goedgekeurd';
  BEGIN UPDATE public.expenses SET status = 'approved'; RAISE EXCEPTION 'direct goedkeuren kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('beheerder verbetert wachtende bon', public.save_expense(:'bon',:'trip','groceries','Bonnetje',1000,:'h2',jsonb_build_object(:'h2',1)), 'ok');
DO $$ BEGIN ASSERT (SELECT status FROM public.expenses WHERE description = 'Bonnetje') = 'pending', 'verbeteren is niet goedkeuren'; END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('wachtende bon intrekken', public.delete_expense(:'bon'), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('rol terug', public.admin_update_user('00000000-0000-0000-0000-000000000004','familielid',false,:'h4'), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000004');
SELECT pg_temp.expect('keurt niet meer goed', public.review_expense(:'bon',true,now()), 'not_allowed');

-- Wachtwoord resetten: 1 = beheerder, 2 = lid A
RESET ROLE;
UPDATE auth.users SET encrypted_password = 'ongewijzigd';
INSERT INTO auth.sessions (user_id) SELECT id FROM auth.users;
SELECT id AS oude_sessie FROM auth.sessions WHERE user_id = '00000000-0000-0000-0000-000000000002' \gset
SET ROLE authenticated;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('lid reset', public.admin_reset_password('00000000-0000-0000-0000-000000000001'), 'not_allowed');
SELECT set_config('request.jwt.claims', json_build_object('session_id', :'oude_sessie')::text, false) IS NULL;
SELECT pg_temp.expect('kiezen zonder reset', public.choose_password('mijnwachtwoord'), 'not_allowed');
DO $$ BEGIN
  BEGIN UPDATE public.profiles SET must_change_password = false; RAISE EXCEPTION 'vlag zelf wissen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM encrypted_password FROM auth.users; RAISE EXCEPTION 'wachtwoorden leesbaar'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('eigen reset', public.admin_reset_password(auth.uid()), 'cannot_change_self');
SELECT pg_temp.expect('onbekend account', public.admin_reset_password(gen_random_uuid()), 'not_found');
SELECT public.admin_reset_password('00000000-0000-0000-0000-000000000002')->>'password' AS tijdelijk \gset
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('toestel van voor de reset', public.choose_password('mijnwachtwoord'), 'login_again');
RESET ROLE;
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM auth.users WHERE encrypted_password <> 'ongewijzigd') = 1, 'alleen dit account';
  ASSERT (SELECT count(*) FROM auth.sessions) = (SELECT count(*) - 1 FROM auth.users), 'alleen dit account uitgelogd';
END $$;
SELECT 1 / (encrypted_password = extensions.crypt(:'tijdelijk', encrypted_password))::int AS klopt FROM auth.users WHERE id = '00000000-0000-0000-0000-000000000002' \gset
INSERT INTO auth.sessions (user_id) VALUES ('00000000-0000-0000-0000-000000000002') RETURNING id AS nieuwe_sessie \gset
SET ROLE authenticated;
SELECT set_config('request.jwt.claims', json_build_object('session_id', :'nieuwe_sessie')::text, false) IS NULL;
SELECT pg_temp.expect('te kort', public.choose_password('kort'), 'bad_password');
SELECT pg_temp.expect('te lang', public.choose_password(repeat('x', 73)), 'bad_password');
SELECT pg_temp.expect('tijdelijke houden', public.choose_password(:'tijdelijk'), 'same_password');
SELECT pg_temp.expect('nieuw kiezen', public.choose_password('mijnwachtwoord'), 'ok');
SELECT pg_temp.expect('nog eens', public.choose_password('anderwachtwoord'), 'not_allowed');
SELECT set_config('request.jwt.claims', '', false) IS NULL;

-- Spellen: iedereen ziet ze, alleen de beheerder past ze aan
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
SELECT pg_temp.expect('lid voegt spel toe', public.save_game(NULL,'Spel','https://example.com'), 'not_allowed');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT public.save_game(NULL,' Spel ','https://example.com','Uitleg')->>'id' AS spel \gset
SELECT pg_temp.expect('dubbel spel', public.save_game(NULL,'spel','https://example.com'), 'already_exists');
SELECT pg_temp.expect('script-link', public.save_game(NULL,'X','javascript:alert(1)'), 'invalid_input');
SELECT pg_temp.expect('http-link', public.save_game(NULL,'X','http://example.com'), 'invalid_input');
SELECT pg_temp.expect('zonder naam', public.save_game(NULL,' ','https://example.com'), 'invalid_input');
SELECT pg_temp.expect('spel aanpassen', public.save_game(:'spel','Spel 2','https://example.com',NULL,false), 'ok');
SELECT pg_temp.act('00000000-0000-0000-0000-000000000002');
DO $$ BEGIN
  ASSERT (SELECT name = 'Spel 2' AND NOT in_app FROM public.games), 'lid ziet het spel';
  BEGIN INSERT INTO public.games (name, url) VALUES ('Hack', 'https://example.com'); RAISE EXCEPTION 'direct toevoegen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.expect('lid wist spel', public.delete_game(:'spel'), 'not_allowed');

-- Bonnetjes: hooguit 3 per uitgave, alleen bij je eigen uitgave, en na goedkeuring niet meer weg te halen
SELECT id AS bh FROM public.households LIMIT 1 \gset
SELECT public.save_expense(NULL,:'trip','groceries','Bonnetjestest',1000,:'bh',jsonb_build_object(:'bh',1))->>'id' AS be \gset
SELECT gen_random_uuid() AS r1, gen_random_uuid() AS r2, gen_random_uuid() AS r3, gen_random_uuid() AS r4 \gset
SELECT pg_temp.expect('bonnetje zonder bestand', public.add_receipt(:'r1',:'be'), 'not_found');
INSERT INTO storage.objects (bucket_id, name, owner_id) SELECT 'receipts', :'be' || '/' || x || '.jpg', auth.uid()::text FROM unnest(ARRAY[:'r1',:'r2',:'r3',:'r4']) x;
SELECT pg_temp.expect('bonnetje 1', public.add_receipt(:'r1',:'be'), 'ok');
SELECT pg_temp.expect('bonnetje dubbel', public.add_receipt(:'r1',:'be'), 'already_exists');
SELECT pg_temp.expect('bonnetje 2', public.add_receipt(:'r2',:'be'), 'ok');
SELECT pg_temp.expect('bonnetje 3', public.add_receipt(:'r3',:'be'), 'ok');
SELECT pg_temp.expect('bonnetje 4', public.add_receipt(:'r4',:'be'), 'receipts_full');
SELECT pg_temp.expect('bonnetje weg', public.delete_receipt(:'r3'), 'ok');
DELETE FROM storage.objects WHERE bucket_id = 'receipts';
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM storage.objects WHERE bucket_id = 'receipts') = 2, 'alleen losse bestanden zijn te wissen';
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('receipts', 'rommel.jpg', auth.uid()::text); RAISE EXCEPTION 'foute naam mag'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN INSERT INTO public.expense_receipts (id, expense_id) SELECT gen_random_uuid(), id FROM public.expenses LIMIT 1; RAISE EXCEPTION 'direct toevoegen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE; UPDATE public.expenses SET status = 'approved' WHERE id = :'be'; SET ROLE authenticated;
SELECT pg_temp.expect('bonnetje na goedkeuring', public.delete_receipt(:'r1'), 'not_allowed');
RESET ROLE; UPDATE public.expenses SET added_by = '00000000-0000-0000-0000-000000000001', status = 'pending' WHERE id = :'be'; SET ROLE authenticated;
SELECT pg_temp.expect('bonnetje bij ander', public.add_receipt(:'r4',:'be'), 'not_allowed');
SELECT pg_temp.expect('bonnetje van ander weg', public.delete_receipt(:'r1'), 'not_allowed');
SELECT set_config('test.be', :'be', false);
DO $$ BEGIN
  BEGIN INSERT INTO storage.objects (bucket_id, name, owner_id) VALUES ('receipts', current_setting('test.be') || '/' || gen_random_uuid() || '.jpg', auth.uid()::text); RAISE EXCEPTION 'upload bij ander mag'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect('uitgave met bonnetjes weg', public.delete_expense(:'be'), 'ok');
DELETE FROM storage.objects WHERE bucket_id = 'receipts';
DO $$ BEGIN ASSERT (SELECT count(*) FROM storage.objects WHERE bucket_id = 'receipts') + (SELECT count(*) FROM public.expense_receipts) = 0, 'alles opgeruimd'; END $$;

-- Hartjes en betalingen bij een huis. Nu is ...01 aan de beurt
SELECT set_config('test.ih', :'ih', false);
SELECT pg_temp.expect('hartje', public.set_house_vote(:'ih', true), 'ok');
SELECT pg_temp.expect('hartje dubbel', public.set_house_vote(:'ih', true), 'ok');
SELECT pg_temp.expect('hartje onbekend huis', public.set_house_vote(gen_random_uuid(), true), 'not_found');
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM public.house_votes) = 1, 'één hartje per persoon';
  BEGIN INSERT INTO public.house_votes SELECT id, auth.uid() FROM public.houses LIMIT 1; RAISE EXCEPTION 'direct stemmen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN DELETE FROM public.house_votes; RAISE EXCEPTION 'direct wissen kan'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT pg_temp.expect('hartje weg', public.set_house_vote(:'ih', false), 'ok');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.house_votes) = 0, 'hartje is weg'; END $$;
RESET ROLE;
SELECT id AS lid, role AS oude_rol FROM public.profiles WHERE id = '00000000-0000-0000-0000-000000000001' \gset
UPDATE public.profiles SET role = 'familielid' WHERE id = :'lid'; SET ROLE authenticated;
SELECT pg_temp.expect('lid betaling', public.save_house_payments(:'ih',100,NULL,false,NULL,NULL,false), 'not_allowed');
RESET ROLE; UPDATE public.profiles SET role = 'penningmeester' WHERE id = :'lid'; SET ROLE authenticated;
SELECT pg_temp.expect('betaling', public.save_house_payments(:'ih',109950,'2027-02-01',true,NULL,'2027-08-01',true), 'ok');
SELECT pg_temp.expect('betaling negatief', public.save_house_payments(:'ih',-5,NULL,false,NULL,NULL,false), 'invalid_input');
SELECT pg_temp.expect('betaling onbekend huis', public.save_house_payments(gen_random_uuid(),5,NULL,false,NULL,NULL,false), 'not_found');
DO $$ BEGIN ASSERT (SELECT deposit_cents = 109950 AND deposit_paid AND balance_due IS NULL AND NOT balance_paid FROM public.houses WHERE id = current_setting('test.ih')::uuid), 'betaling opgeslagen, zonder bedrag geen datum of vinkje'; END $$;
RESET ROLE; UPDATE public.profiles SET role = :'oude_rol' WHERE id = :'lid'; SET ROLE authenticated;

-- Een nieuw account zonder familiecode ziet en kan niets
RESET ROLE;
INSERT INTO auth.users (id, email, raw_user_meta_data) VALUES ('00000000-0000-0000-0000-000000000009','z','{"username":"vreemde"}');
SET ROLE authenticated;
SELECT pg_temp.act('00000000-0000-0000-0000-000000000009');
SELECT pg_temp.expect('gast lijst', public.add_trip_items(:'trip','shop',ARRAY['A']), 'not_allowed');
SELECT pg_temp.expect('gast vinkt', public.set_trip_item(:'prei', true), 'not_allowed');
SELECT pg_temp.expect('gast wist', public.delete_trip_item(:'prei'), 'not_allowed');
SELECT pg_temp.expect('gast huisinfo', public.save_house_info(:'ih'), 'not_allowed');
SELECT pg_temp.expect('gast bonnetje', public.add_receipt(gen_random_uuid(), gen_random_uuid()), 'not_allowed');
SELECT pg_temp.expect('gast bijnaam', public.set_house_nickname(:'ih','x'), 'not_allowed');
SELECT pg_temp.expect('gast hartje', public.set_house_vote(:'ih', true), 'not_allowed');
SELECT pg_temp.expect('gast betaling', public.save_house_payments(:'ih',5,NULL,false,NULL,NULL,false), 'not_allowed');
SELECT pg_temp.expect('gast quizstand', public.trip_quiz_scores(:'trip'), 'not_allowed');
DO $$ BEGIN ASSERT (SELECT count(*) FROM public.trip_items) + (SELECT count(*) FROM public.houses) + (SELECT count(*) FROM public.house_votes) = 0, 'gast ziet niets'; END $$;

-- Zonder account: helemaal niets
RESET ROLE; SET ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM * FROM public.trip_rooms; RAISE EXCEPTION 'anon leest kamers'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM * FROM public.persons; RAISE EXCEPTION 'anon leest'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM * FROM public.house_votes; RAISE EXCEPTION 'anon leest hartjes'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.set_house_vote(gen_random_uuid(), true); RAISE EXCEPTION 'anon stemt'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.join_family('x'); RAISE EXCEPTION 'anon voert uit'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
\echo ALLES OK
