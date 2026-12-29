# Projectrichtlijnen

## Project
- Dit is een Nederlandstalige React 19-app met TypeScript, Vite en Supabase; houd nieuwe UI-teksten in het Nederlands.
- Volg de bestaande structuur: pagina's in `src/pages/`, herbruikbare UI in `src/components/`, domeinlogica en integraties in `src/lib/`.
- Houd domeinberekeningen zo veel mogelijk zuiver en los van React in `src/lib/`; voeg regressietests toe in `tests/logic.test.ts`.

## Werkwijze
- Volg bestaande patronen voor hooks, functionele componenten, imports en styling. Globale stijlen staan in `src/styles.css`.
- Behandel design als onderdeel van elke nieuwe feature: gebruik een duidelijke typografische hiërarchie en voeg waar passend subtiele micro-interacties toe voor hover, focus, selectie en actie-feedback. Hergebruik de gedeelde stijlen en tokens; voeg geen losse, inconsistente patronen toe.
- Houd nieuwe vormgeving bij het Ardennen-bos palet: dennengroen `#1f4d3a`, accentgroen `#1c6b4c`, eikelgoud `#d9a441` (token `--acorn` voor gele accenten) en wit (`--acorn-text`) voor tekst op eikelgouden vlakken, lichte achtergrond `#f1f4f1`, tekst `#1b2a23`, gedempt groen `#586860` en rand `#d3dcd6`. Voor bosillustraties loopt de diepte van ver naar dichtbij via `#dbe8de` / `#b0c9b5` / `#72977a`, met lichte accenten `#e9f0e9` / `#c8d9cb` / `#8eaa93`; gebruik hiervoor de `--forest-*` tokens uit `src/styles.css` en behoud de bijbehorende donkere themavarianten. Gebruik `--acorn` in plaats van nieuwe, afwijkende gele accenten en `--acorn-text` voor tekst op die vlakken; vermijd felle of bruine tinten voor nieuwe bosdecoratie.
- **Knoppen en bediening:** gebruik `.btn` als neutrale secundaire actie; `.btn-primary` voor de belangrijkste bevestiging/toevoeging van een sectie of formulier; `.btn-danger` uitsluitend voor verwijderen of een andere destructieve actie; `.btn-link` voor een subtiele actie met lage nadruk. Voeg `.btn-small` toe voor compacte contextacties en `.btn-block` als de actie de beschikbare breedte moet vullen. Gebruik `.btn-sun` alleen voor een prominente quiz-/spelactie; die is eikelgoud met tekst via `--acorn-text`.
- Gebruik `.segmented` voor een kleine set onderling uitsluitende keuzes, met `aria-pressed` voor de selectie; de waarden `yes`, `maybe` en `no` houden hun vaste statuskleuren. Gebruik `.chip` voor compacte personen-, status- of keuze-items; `.chip-add` voor toevoegen/snelkeuzes en `is-yes`, `is-maybe`, `is-no` of `is-open` voor status. Gebruik `.heart` voor stemmen/likes (`.heart-like` voor een like), `.plan` voor een selecteerbare agenda-afspraak, `.idea-name` voor een uitklapbare kaarttitel en `.year` voor een jaar in de jaarselector.
- Contextspecifieke bediening: `.map-preview button` opent de grote kaart; `.map-pin`/`.map-dot` selecteren een locatie; `.photos button` opent een foto en `.polaroid-photo` vergroot die. Sluitknoppen zoals `.viewer-close` blijven gewone `.btn btn-small`-knoppen.
- Gebruik navigatielinks voor routewissels, niet als actieknoppen: de actieve link in de bovenbalk is volledig eikelgoud met `--acorn-text`; de vaste `.bottombar` is de primaire mobiele routekeuze. Gebruik echte `<button>`-elementen voor acties en `<a>`/`Link` voor navigatie, met een zichtbare focusstaat en passende `aria-pressed`, `aria-expanded` en `disabled`-status.
- Houd interacties toegankelijk op toetsenbord en touch, behoud duidelijke focus- en statusfeedback en respecteer `prefers-reduced-motion`. Animatie mag bediening of leesbaarheid nooit hinderen.
- De types in `src/lib/types.ts` spiegelen grotendeels de Supabase-tabellen; gebruik de bestaande snake_case-velden waar die databasevelden voorstellen.
- Vertrouw voor autorisatie nooit alleen op UI- of routecontroles. De databasefuncties en -policies zijn leidend; behoud bestaande controles en voeg geen rechtstreekse schrijfroute toe die ze omzeilt.
- Schemawijzigingen horen in een nieuwe, genummerde SQL-migratie onder `supabase/`; pas zo nodig lokale database-tests en de migratie-instructies in `README.md` aan.
- Deze repository is openbaar: commit geen familiegegevens, persoonsgegevens, familiecodes, bonnetjes, wachtwoorden of geheime Supabase-sleutels. Gebruik alleen de publishable/anon key aan de clientzijde.
- Voer SQL-tests uitsluitend uit op een lokale, lege testdatabase, nooit op Supabase. Zie `README.md` voor installatie, database-inrichting en teststappen.

## Controleren
- `npm test` — logica-tests.
- `npm run lint` — Oxlint.
- `npm run build` — TypeScript-controle en productiebuild.
- Voer na wijzigingen de relevante controles uit; voer bij voorkeur alle drie uit voor wijzigingen aan applicatiecode.
