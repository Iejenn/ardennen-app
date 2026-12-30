# Ardennen App

Familievakanties samen plannen: wie gaat mee, hoeveel kamers zijn er nodig, welk huis past het best
en wie betaalt wat. React + TypeScript + Vite, Supabase als database, GitHub Pages voor hosting.

**Link:** https://iejenn.github.io/ardennen-app/

> Deze repository is openbaar. Zet er nooit namen, familiecodes, chats of bonnetjes in.
> Alle familiegegevens staan in de database en zijn alleen zichtbaar na inloggen én de familiecode.

## Eenmalig opzetten

1. **Supabase:** maak een nieuw, leeg project op supabase.com.
2. **Authentication → Sign In / Providers → Email:** zet *Confirm email* **uit** (de app gebruikt
   gebruikersnamen, geen echte e-mailadressen) en laat registreren aan.
3. **SQL Editor:** plak `supabase/001_schema.sql` en draai het. Het bestand eindigt op `ROLLBACK;`, dus dit is
   een proefrun. Geen fouten? Verander de laatste regel in `COMMIT;` en draai het opnieuw.
   Draai daarna `supabase/002_reply_and_join.sql`, `003_claim_person.sql`, `004_share_room.sql`, `005_bathrooms.sql`, `006_house_photo.sql`, `007_read_house_page.sql`, `008_agenda.sql`, `009_rename_facility.sql`, `010_trip_photos.sql`, `011_former_members_and_quiz.sql`, `012_family_tree.sql`, `013_lists_and_house_info.sql`, `014_treasurer.sql`, `015_reset_password.sql`, `016_games.sql`, `017_house_nickname.sql`, `018_receipts.sql` en `019_house_votes_and_payments.sql` (slaan meteen op).
4. **`.github/workflows/pages.yml`:** vul de project-URL en de *publishable* key in (nooit de secret of
   service_role key).
5. **GitHub → Settings → Pages → Source: GitHub Actions.** Elke push naar `main` zet de app online.
6. Registreer jezelf in de app en maak jezelf beheerder via de SQL Editor (vervang `jouwnaam`):
   ```sql
   UPDATE public.profiles SET role = 'beheerder' WHERE username = 'jouwnaam';
   ```
7. In de app staat onder **Beheer** de familiecode. Stuur die met de link naar de familie.

## Hoe het werkt

- **Kamers:** per persoon kies je hoe die slaapt (samen, kinderkamer of eigen kamer). De app rekent per nacht
  uit wat er nodig is en toont de drukste nacht. Per reis kun je ook aangeven wie samen een kamer deelt, ook tussen gezinnen.
- **Huisscore:** iedereen stemt "moet" (3 punten) of "leuk" (1 punt) op faciliteiten. De score is het deel van
  de punten dat een huis binnenhaalt. Alleen stemmen van gezinnen die meegaan tellen; heeft daarvan nog niemand
  gestemd, dan tellen alle stemmen. Te weinig kamers, te weinig slaapplekken of geen huisdieren staat er apart bij.
- **Kosten:** elke uitgave wordt verdeeld in delen per gezin, ook halve. Voor het huis stelt de app 1 deel per
  persoon per nacht voor. Onder "Afrekenen" staat wie wat aan wie betaalt.
  Een uitgave of betaling telt pas mee als de penningmeester (of beheerder) die heeft goedgekeurd; na een wijziging opnieuw.
- **Familietakken:** een stel is een eigen gezin met eigen kosten en kamer, en kan met "Hoort bij" onder de ouders
  staan. De beheerder kan iemand naar een ander gezin verplaatsen; de oude reizen blijven bewaard.
- **Gaat niet meer mee:** zet je bij Gezinnen per persoon of gezin. Oude reizen en kosten blijven staan; bij nieuwe
  reizen tellen ze niet meer mee. De beheerder kan meteen de toegang tot de app stoppen.
- **Lijsten:** wie neemt wat mee, en de boodschappen. Wat je bij een maaltijd in de agenda invult, komt met de naam van die
  maaltijd op de boodschappenlijst. Dingen van eerdere reizen komen terug als snelknop.
- **Huisinfo:** adres, tijden en wifi van het gekozen huis. Zet er geen sleutelcodes in.
- **Terugblik:** na afloop maakt de app een pagina van de foto's, het huis, het eten en wie erbij was.
- **Foto's:** hooguit 15 per keer, zodat vooral de leukste erin komen.
- **Fotoquiz:** raad het jaar van een foto: goed is 3 punten, fout -1. De database kiest de foto en kijkt na. Elke foto
  telt één keer per persoon; daarna is het oefenen.

| Rol | Kan |
|---|---|
| Gast | Niets zien, tot de familiecode is ingevuld |
| Familielid | Alles zien, eigen gezin invullen, stemmen, faciliteiten, huizen en uitgaven toevoegen |
| Penningmeester | + uitgaven goedkeuren of afwijzen |
| Beheerder | + reizen, alle gezinnen, accounts, familiecode, huis kiezen |

Schrijven kan alleen via database-functies die de rol controleren.

## Lokaal draaien

```bash
cp .env.example .env.local   # vul VITE_SITE_URL, Supabase-URL en publishable key in
npm install
npm run dev
```

## Testen

`npm test` test de berekeningen. De beveiliging van de database test je op een lokale, lege Postgres
(**nooit in Supabase**):

```bash
createdb ardennen_test
psql -d ardennen_test -f tests/local-stub.sql
sed 's/^ROLLBACK;/COMMIT;/' supabase/001_schema.sql | psql -d ardennen_test
psql -d ardennen_test -f supabase/002_reply_and_join.sql
psql -d ardennen_test -f supabase/003_claim_person.sql -f supabase/004_share_room.sql -f supabase/005_bathrooms.sql
# 006 heeft lokaal de extensie pgsql-http nodig (op Supabase al aanwezig)
psql -d ardennen_test -f supabase/006_house_photo.sql -f supabase/007_read_house_page.sql -f supabase/008_agenda.sql -f supabase/009_rename_facility.sql -f supabase/010_trip_photos.sql -f supabase/011_former_members_and_quiz.sql -f supabase/012_family_tree.sql -f supabase/013_lists_and_house_info.sql -f supabase/014_treasurer.sql -f supabase/015_reset_password.sql -f supabase/016_games.sql -f supabase/017_house_nickname.sql -f supabase/018_receipts.sql -f supabase/019_house_votes_and_payments.sql
psql -d ardennen_test -f tests/database.sql   # eindigt met ALLES OK
```

## Wachtwoord vergeten

Er is geen e-mail, dus de beheerder zet een tijdelijk wachtwoord via de SQL Editor:

```sql
UPDATE auth.users
SET encrypted_password = extensions.crypt('TijdelijkWachtwoord123', extensions.gen_salt('bf'))
WHERE email = 'gebruikersnaam@users.ardennen.app';
```
