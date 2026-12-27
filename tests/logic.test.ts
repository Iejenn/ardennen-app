import { dueSoon, paymentsOf } from '../src/lib/payments.ts'
import { shopRows, splitItems, suggestions } from '../src/lib/lists.ts'
import { isFormer, tripHouseholds, tripPersons, familyBranches, withDescendants } from '../src/lib/members.ts'
import { quizYears, ranking, rollPath } from '../src/lib/quiz.ts'
import { limit, zoomAt } from '../src/lib/zoom.ts'
import type { Expense, Household, Participation, Person, Plan, Trip } from '../src/lib/types.ts'
import { weatherPlace } from '../src/lib/weather.ts'
import { countdown, replyTime, listNames } from '../src/lib/format.ts'
import { groupSpots, mapItems } from '../src/lib/mapSpots.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { balances, isApproved, parseCents, settle } from '../src/lib/costs.ts'
import { isBotCheck, parseHouse, parsePage } from '../src/lib/houseImport.ts'
import { shuffled, pickOther } from '../src/lib/pick.ts'
import { facilityScores, rateHouse } from '../src/lib/rating.ts'
import { householdNeeds, needsFor, nightsOf, peakNeeds, tripNights } from '../src/lib/rooms.ts'

const trip = { id: 't', name: 'T', destination: null, starts_on: '2027-03-26', ends_on: '2027-03-30', notes: null }
const person = (id: string, household_id: string, extra = {}) =>
  ({ id, household_id, name: id, is_child: false, sleep: 'shared' as const, needs_cot: false, ...extra })
const joins = (person_id: string, extra = {}) =>
  ({ trip_id: 't', person_id, status: 'yes' as const, arrives_on: null, leaves_on: null, ...extra })

test('stel met baby op de kamer en twee kinderen samen: 2 kamers', () => {
  const n = householdNeeds([
    person('a', 'h'), person('b', 'h'),
    person('baby', 'h', { is_child: true, needs_cot: true }),
    person('k1', 'h', { is_child: true, sleep: 'kids' }), person('k2', 'h', { is_child: true, sleep: 'kids' }),
  ])
  assert.deepEqual(n, { people: 5, rooms: 2, doubleBeds: 1, singleBeds: 2, cots: 1 })
})

test('alleenstaande krijgt 1 kamer, eigen kamers tellen apart', () => {
  assert.equal(householdNeeds([person('a', 'h')]).rooms, 1)
  assert.equal(householdNeeds([person('a', 'h', { sleep: 'own' }), person('b', 'h', { sleep: 'own' })]).rooms, 2)
})

test('nachten kloppen rond de zomertijd', () => {
  assert.deepEqual(tripNights(trip), ['2027-03-26', '2027-03-27', '2027-03-28', '2027-03-29'])
})

test('gezinnen die elkaar afwisselen delen een kamer; misschien telt apart', () => {
  const persons = [person('a', 'h1'), person('b', 'h2'), person('c', 'h3')]
  const p = [joins('a', { leaves_on: '2027-03-28' }), joins('b', { arrives_on: '2027-03-28' }), joins('c', { status: 'maybe' })]
  assert.equal(peakNeeds(trip, persons, p, false, [], []).rooms, 1)
  assert.equal(peakNeeds(trip, persons, p, true, [], []).rooms, 2)
})

test('huisscore: moet telt 3x, en te klein is een apart probleem', () => {
  const f = [{ id: 's', name: 'Sauna', position: 1 }, { id: 'b', name: 'Bbq', position: 2 }]
  const scores = facilityScores(f, [
    { profile_id: '1', facility_id: 's', level: 'must' }, { profile_id: '1', facility_id: 'b', level: 'nice' },
  ])
  const house = { id: 'x', trip_id: 't', name: 'X', url: null, bedrooms: 2, sleeps: 4, pets_allowed: false, price: null, notes: null, chosen: false, added_by: null }
  const needs = { people: 5, rooms: 3, doubleBeds: 2, singleBeds: 0, cots: 1 }
  const r = rateHouse(house, scores, [{ house_id: 'x', facility_id: 's' }], needs, 1)
  assert.equal(r.score, 75)
  assert.deepEqual(r.problems, ['1 slaapkamer te weinig', 'huisdieren niet toegestaan'])
  assert.equal(rateHouse(house, facilityScores(f, []), [], needs, 0).score, null)
})

const expense = (id: string, paid_by: string, amount_cents: number, category = 'groceries' as 'groceries' | 'repayment') =>
  ({ id, trip_id: 't', category, description: id, amount_cents, paid_by, added_by: null })
const share = (expense_id: string, household_id: string, shares: number) => ({ expense_id, household_id, shares })

test('kosten: halve delen, saldo is samen nul en terugbetalen maakt schoon', () => {
  const expenses = [expense('1', 'a', 10000), expense('2', 'b', 1000)]
  const shares = [share('1', 'a', 1), share('1', 'b', 1.5), share('1', 'c', 0.5), share('2', 'a', 1), share('2', 'b', 1), share('2', 'c', 1)]
  const list = balances(expenses, shares)
  assert.equal(list.reduce((s, b) => s + b.balance, 0), 0)
  // a: 110 totaal; eigen deel 33,33 + 3,33 = 36,67; betaald 100
  assert.equal(list[0].balance, 6333)
  const transfers = settle(list)
  assert.equal(transfers.length, 2)

  const back = transfers.map((t, i) => expense(`r${i}`, t.from, t.cents, 'repayment'))
  const after = balances([...expenses, ...back], [...shares, ...transfers.map((t, i) => share(`r${i}`, t.to, 1))])
  assert.ok(after.every((b) => b.balance === 0))
  assert.equal(after.reduce((s, b) => s + b.paid, 0), 11000) // terugbetaling is geen kostenpost
})

test('bedragen lezen zoals Nederlanders ze typen', () => {
  assert.deepEqual(['12,5', '€ 1.234,50', '12.50', '1.234', '0,29'].map(parseCents), [1250, 123450, 1250, 123400, 29])
  assert.deepEqual(['', 'abc', '-5', '1,234'].map(parseCents), [null, null, null, null])
})

test('overnachtingen: korter blijven telt minder, misschien telt niet', () => {
  const p = [joins('a'), joins('b', { arrives_on: '2027-03-28' }), joins('c', { status: 'maybe' })]
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => nightsOf(trip, id, p)), [4, 2, 0, 0])
})

test('huis uit link of tekst halen', () => {
  const f = ['Sauna', 'Jacuzzi', 'Zwembad', 'Bar'].map((name, i) => ({ id: name, name, position: i }))
  const link = 'https://www.ardennes-etape.nl/vakantiehuizen-ardennen/La-Roche-En-Ardenne/Luxe-villa-Sauna-Jacuzzi-123456-01/Week-0_9-20271016.html'
  const a = parseHouse(link, f)
  assert.deepEqual([a.url, a.name, a.facilityIds, a.sleeps], [link, 'Luxe villa La Roche En Ardenne', ['Sauna', 'Jacuzzi'], ''])

  const b = parseHouse('Vakantiehuis Test voor 20 personen, 7 slaapkamers, 4 badkamers, barbecue, sauna, geen jacuzzi. Huisdieren toegestaan https://voorbeeld.nl/x', f)
  assert.deepEqual([b.name, b.sleeps, b.bedrooms, b.bathrooms, b.petsAllowed, b.facilityIds], ['Vakantiehuis Test voor 20 personen', '20', '7', '4', true, ['Sauna']])
  assert.equal(parseHouse('huisdieren niet toegestaan', f).petsAllowed, false)
  assert.equal(parseHouse('https://x.nl/%E0%A4%A', f).url, 'https://x.nl/%E0%A4%A') // kapotte link crasht niet
})

test('kamer delen: twee stellen, nichtjes uit twee gezinnen en een baby', () => {
  const rooms = [{ id: 'r1', trip_id: 't', double_bed: true }, { id: 'r2', trip_id: 't', double_bed: true }, { id: 'r3', trip_id: 't', double_bed: false }]
  const m = (person_id: string, room_id: string) => ({ trip_id: 't', person_id, room_id })
  const members = [m('pa', 'r1'), m('ma', 'r1'), m('kind', 'r2'), m('vriend', 'r2'), m('n1', 'r3'), m('n2', 'r3')]
  const [pa, ma, kind, vriend] = ['pa', 'ma', 'kind', 'vriend'].map((id) => person(id, 'h1'))
  const baby = person('baby', 'h1', { is_child: true, needs_cot: true })
  const nieces = [person('n1', 'h1', { sleep: 'own' }), person('n2', 'h2', { sleep: 'own' })]

  // Eén van elk stel gaat mee: twee kamers, niet één
  assert.equal(needsFor([pa, kind], rooms, members).rooms, 2)
  assert.deepEqual(needsFor([pa, ma, kind, vriend, baby], rooms, members), { people: 5, rooms: 2, doubleBeds: 2, singleBeds: 0, cots: 1 })
  assert.deepEqual(needsFor(nieces, rooms, members), { people: 2, rooms: 1, doubleBeds: 0, singleBeds: 2, cots: 0 })
  assert.equal(needsFor(nieces, [], []).rooms, 2)
  // Overgebleven kamer met één persoon: gewoon de gezinsregels
  assert.equal(needsFor([pa, ma], rooms, [m('pa', 'r1')]).rooms, 1)
})

test('aftellen tot en tijdens de reis', () => {
  const at = (now: string) => countdown('2027-10-16', '2027-10-24', now)
  assert.equal(at('2026-12-26'), 'Nog 294 nachtjes slapen')
  assert.equal(at('2027-10-15'), 'Nog 1 nachtje slapen, morgen gaan we!')
  assert.equal(at('2027-10-16'), 'Vandaag gaan we!')
  assert.equal(at('2027-10-17'), 'Dag 2 van 9')
  assert.equal(at('2027-10-24'), 'Vandaag weer naar huis')
  assert.equal(at('2027-10-25'), null)
  assert.equal(replyTime('2027-02-01', '2027-01-31'), 'nog 1 dag de tijd')
  assert.equal(replyTime('2027-02-01', '2027-02-01'), 'vandaag is de laatste dag')
  assert.equal(replyTime('2027-02-01', '2027-02-02'), 'de reageerdatum is voorbij')
})

test('kamers van een huizenpagina lezen', () => {
  const layout = 'Niveau 0 Badkamer Niveau 1 Slaapkamer 1 - 2p Privébadkamer Slaapkamer 2 - 4p Slaapkamer 6 - 2p'
  const all = (bedrooms: string, bathrooms: string, sleeps: string) => ({ bedrooms, bathrooms, sleeps })
  assert.deepEqual(parsePage({ head: 'Luxevilla voor 12/14 personen', text: `Menu 2 personen Slaapkamer(s) en badkamer(s) 6 slaapkamer(s) 3 badkamer(s) ${layout}` }), all('6', '3', '14'))
  assert.deepEqual(parsePage({ text: `24 Personen - 6 Kamers Slaapkamers: 6 Badkamers: 5 ${layout}` }), all('6', '5', '24'))
  assert.deepEqual(parsePage({ text: 'Slaapkamers 6 Badkamers 3' }), all('6', '3', ''))
  assert.deepEqual(parsePage({ data: '{"numberOfBedrooms": 7, "numberOfBathroomsTotal": "4"}' }), all('7', '4', ''))
  // Alleen de indeling: hoogste nummer telt, badkamers blijven onbekend
  assert.deepEqual(parsePage({ text: layout }), all('6', '', ''))
  assert.deepEqual(parsePage({}), all('', '', ''))
})

test('hele pagina geplakt: alleen aantallen, geen wensen uit het menu', () => {
  const page = `Zoeken 2 personen Sauna Zwembad ${'menu '.repeat(90)} 24 Personen - 6 Kamers Slaapkamers: 6 Badkamers: 5`
  const found = parseHouse(page, [{ id: 's', name: 'Sauna', position: 1 }])
  assert.deepEqual([found.name, found.bedrooms, found.bathrooms, found.sleeps, found.facilityIds], ['', '6', '5', '24', []])
})

test('controlepagina tegen bots wordt herkend', () => {
  assert.equal(isBotCheck({ head: 'Bot Detection Please wait while we check if you are a Human' }), true)
  assert.equal(isBotCheck({ head: 'Luxevilla voor 14 personen in Durbuy' }), false)
})

test('terugblikfoto: nooit twee keer dezelfde achter elkaar, tenzij er maar één is', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
  assert.deepEqual([0, 0.5, 0.99].map((r) => pickOther(list, 'a', () => r)?.id), ['b', 'c', 'c'])
  assert.equal(pickOther([{ id: 'a' }], 'a')?.id, 'a')
  assert.equal(pickOther([], null), undefined)
})

test('plaats voor het weer: huis, dan bestemming, dan het midden van de Ardennen', () => {
  assert.equal(weatherPlace('https://www.ardennes-etape.nl/vakantiehuizen-ardennen/La-Roche-En-Ardenne/Luxe-villa-1-01/', 'Durbuy'), 'La Roche En Ardenne')
  assert.equal(weatherPlace('https://voorbeeld.nl/x', 'Durbuy'), 'Durbuy')
  assert.equal(weatherPlace(null, 'Belgische Ardennen'), '')
  assert.equal(weatherPlace(null, null), '')
})

test('kaart: huizen in dezelfde plaats delen een speld, onbekende plaatsen vallen weg', () => {
  const t = (id: string, year: number, destination: string | null = null) => ({ ...trip, id, name: id, destination, starts_on: `${year}-03-01`, ends_on: `${year}-03-05` })
  const h = (id: string, trip_id: string, chosen: boolean, place?: string) => ({
    id, trip_id, name: id, chosen, url: place ? `https://www.ardennes-etape.nl/vakantiehuizen-ardennen/${place}/Villa-1/` : null,
    bedrooms: 1, sleeps: 2, pets_allowed: false, price: null, notes: null, added_by: null,
  })
  const items = mapItems(
    [t('oud', 2022, 'Durbuy'), t('vorig', 2025), t('straks', 2027), t('open', 2028), t('vaag', 2020, 'Ardennen')],
    [h('a', 'vorig', true, 'Stavelot'), h('b', 'vorig', false, 'Durbuy'), h('c', 'straks', true, 'Stavelot'), h('d', 'open', false, 'Spa')],
    '2026-12-26',
  )
  const at = (latitude: number) => ({ latitude, longitude: 5, name: 'x' })
  const spots = groupSpots(items, new Map([['Stavelot', at(1)], ['Durbuy', at(2)], ['Spa', at(3)]]))
  assert.deepEqual(spots.map((s) => [s.place.latitude, s.kind, s.year, s.items.length]).sort(), [[1, 'next', '2027', 2], [2, 'been', '2022', 2], [3, 'option', '2028', 1]])
  assert.equal(items.filter((i) => !i.placeName).length, 1) // 'Ardennen' is geen plaats
})

test('oud-leden: niet bij nieuwe reizen, wel bij de oude reis waar ze bij waren', () => {
  const p = (id: string, household_id: string, active?: boolean) => ({ id, household_id, name: id, is_child: false, sleep: 'shared', needs_cot: false, active }) as Person
  const persons = [p('blijft', 'g1', true), p('ex', 'g1', false), p('oud', 'g2', false), p('zonder-kolom', 'g3')]
  const t = (id: string, ends_on: string) => ({ id, name: id, starts_on: '2020-01-01', ends_on }) as Trip
  const went = (trip_id: string, person_id: string, status = 'yes') => ({ trip_id, person_id, status }) as Participation
  const part = [went('toen', 'ex'), went('toen', 'oud', 'no'), went('straks', 'ex')]
  const names = (trip: Trip) => tripPersons(trip, persons, part, '2026-01-01').map((x) => x.id)
  assert.deepEqual(names(t('toen', '2020-01-08')), ['blijft', 'ex', 'zonder-kolom'])
  assert.deepEqual(names(t('straks', '2027-01-08')), ['blijft', 'zonder-kolom'])

  const households = ['g1', 'g2', 'g3', 'leeg'].map((id) => ({ id, name: id }) as Household)
  assert.deepEqual(households.filter((h) => isFormer(h, persons)).map((h) => h.id), ['g2'])
  assert.deepEqual(tripHouseholds(households, persons, []).map((h) => h.id), ['g1', 'g3', 'leeg'])
  assert.equal(tripHouseholds(households, persons, [], ['g2']).length, 4)
})

test('fotoquiz: jaren op volgorde en gedeelde plekken', () => {
  const t = (starts_on: string) => ({ starts_on }) as Trip
  assert.deepEqual(quizYears([t('2019-10-18'), t('2014-10-17'), t('2019-05-01'), t('2027-10-01')], '2026-12-26'), [2014, 2019])
  const persons = ['A', 'B', 'C', 'D'].map((name) => ({ id: name, name }) as Person)
  const s = (person_id: string, points: number) => ({ person_id, points, correct: 1, played: 1 })
  assert.deepEqual(ranking([s('A', -1), s('C', 3), s('weg', 9), s('B', 3), s('D', 6)], persons).map((x) => `${x.rank}${x.name}`), ['1D', '2B', '2C', '4A'])
})

test('de tijdlijn rolt van je keuze naar het goede jaar', () => {
  for (let last = 1; last <= 12; last++)
    for (let from = 0; from <= last; from++)
      for (let to = 0; to <= last; to++) {
        const path = rollPath(from, to, last)
        assert.equal(path(0), from)
        assert.ok(Math.abs(path(1) - to) < 1e-9, `${from} naar ${to} van ${last}: ${path(1)}`)
        for (let p = 0; p <= 1; p += 0.05) assert.ok(path(p) >= 0 && path(p) <= last)
      }
  assert.equal(rollPath(0, 0, 0)(0.5), 0)
})

test('familietakken: kinderen onder hun ouders, eigen tak eerst', () => {
  const h = (id: string, parent_id: string | null = null) => ({ id, name: id, pets: 0, notes: null, parent_id })
  const all = [h('los'), h('oma'), h('eik', 'oma'), h('kim', 'eik'), h('beuk', 'oma'), h('berk'), h('sam', 'berk'), h('wees', 'weg')]
  const show = (own: string | null) => familyBranches(all, own).map((b) => b.map((x) => x.household.id + x.depth).join(' '))
  assert.deepEqual(show('sam'), ['berk0 sam1', 'oma0 eik1 kim2 beuk1', 'los0', 'wees0'])
  assert.deepEqual(show(null), ['oma0 eik1 kim2 beuk1', 'berk0 sam1', 'los0', 'wees0'])
  assert.deepEqual([...withDescendants('oma', all)].sort(), ['beuk', 'eik', 'kim', 'oma'])
  // Zonder 012 bestaat parent_id niet: gewoon allemaal los
  assert.equal(familyBranches([{ id: 'a', name: 'a', pets: 0, notes: null }], 'a').length, 1)
})

test('lijsten: splitsen, samenvoegen en snelknoppen', () => {
  assert.deepEqual(splitItems('Kaas, 1,5 liter melk\n- Brood; kaas,, '), ['Kaas', '1,5 liter melk', 'Brood'])
  assert.deepEqual(splitItems(' ,\n'), [])
  assert.deepEqual(splitItems('gehakt,2 uien'), ['gehakt', '2 uien'])
  const item = (id: string, name: string, plan_id: string | null = null, trip_id = 't', list: 'pack' | 'shop' = 'shop') =>
    ({ id, name, plan_id, trip_id, list, taken_by: null, done: false, added_by: null })
  const plans = [{ id: 'p1', title: 'Soep' }, { id: 'p2', title: 'Lasagne' }] as Plan[]
  const rows = shopRows([item('1', 'Uien', 'p1'), item('2', 'Brood'), item('3', 'uien', 'p2')], plans)
  assert.deepEqual(rows.map((r) => [r.name, r.items.length, r.meals.join()]), [['Uien', 2, 'Soep,Lasagne'], ['Brood', 1, '']])
  const all = [item('1', 'Brood'), item('2', 'brood', null, 'a'), item('3', 'Melk', null, 'a'), item('4', 'Kaas', null, 'a'), item('5', 'kaas', null, 'b'), item('6', 'Box', null, 'a', 'pack')]
  assert.deepEqual(suggestions(all, 't', 'shop', ''), ['Kaas', 'Melk'])
  assert.deepEqual(suggestions(all, 't', 'shop', 'me'), ['Melk'])
})

test('alleen goedgekeurde uitgaven tellen; zonder status (oude database) alles', () => {
  assert.deepEqual([undefined, 'approved', 'pending', 'rejected'].map((status) => isApproved({ status } as Pick<Expense, 'status'>)), [true, true, false, false])
})

test('inzoomen houdt het punt onder je vingers vast en laat de foto niet weglopen', () => {
  const view = zoomAt({ scale: 1, x: 0, y: 0 }, 2, { x: 50, y: -20 })
  assert.deepEqual(view, { scale: 2, x: -50, y: 20 })
  assert.equal(zoomAt(view, 99, { x: 0, y: 0 }).scale, 6)
  // Liggende foto op een staand scherm: op 2x is hij nog steeds lager dan het scherm, dus niet verticaal schuiven
  assert.deepEqual(limit({ scale: 2, x: 999, y: 999 }, { width: 400, height: 800 }, { width: 800, height: 400 }), { scale: 2, x: 200, y: 0 })
  assert.deepEqual(limit({ scale: 1, x: 30, y: 30 }, { width: 400, height: 800 }, { width: 800, height: 400 }), { scale: 1, x: 0, y: 0 })
})

test('door elkaar: alles precies één keer, vaste volgorde per seed', () => {
  const items = Array.from({ length: 30 }, (_, i) => ({ id: `foto-${i}` }))
  const order = (seed: number) => shuffled(items, seed).map((x) => x.id)
  assert.deepEqual([...order(0.3)].sort(), items.map((x) => x.id).sort())
  assert.deepEqual(order(0.3), order(0.3))
  assert.notDeepEqual(order(0.3), order(0.7))
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => order(i / 40)[0])).size > 10) // de eerste wisselt echt
})

test('slaapplekken: ook sites die over gasten praten', () => {
  const sleeps = (text: string) => parsePage({ text }).sleeps
  assert.equal(sleeps('16 gasten Zoeken Vakantiehuis max. 18 gasten 7 slaapkamers'), '18') // eigen zoekopdracht telt niet
  assert.equal(sleeps('Vakantiehuis 18 gasten · 7 slaapkamers · 4 badkamers'), '18')
  assert.equal(sleeps('16 gasten Vakantiehuis voor 20 personen'), '20')
  assert.equal(sleeps('Al 1200 gasten gingen je voor'), '')
  assert.equal(sleeps('Max. aantal: 14 • 6 slaapkamers. Maximaal 297 gasten per boeking toegestaan'), '14')
  assert.equal(parsePage({ data: '"occupancy":{"@type":"QuantitativeValue","maxValue":20}', text: 'voor 2 personen' }).sleeps, '20')
  assert.equal(parsePage({ text: 'Vakantiehuis voor 22 personen. Bekijk ook: 2 slaapkamers' }).bedrooms, '')
  assert.equal(parsePage({ text: 'Vakantiehuis voor 22 personen. Slaapkamer 1 en Slaapkamer 2' }).bedrooms, '') // liever leeg dan fout
})

test('huis betalen: herinneren vanaf 30 dagen, tot het betaald is', () => {
  const house = { deposit_cents: 5000, deposit_due: '2027-02-01', deposit_paid: false, balance_cents: 9000, balance_due: null } as never
  assert.equal(paymentsOf({} as never).length, 0) // 019 nog niet gedraaid
  assert.equal(dueSoon(house, '2027-01-01').length, 0)
  assert.equal(dueSoon(house, '2027-01-02')[0].label, 'Aanbetaling')
  assert.equal(dueSoon(house, '2027-03-01').length, 1) // te laat blijft staan; zonder datum geen herinnering
  assert.equal(dueSoon({ ...(house as object), deposit_paid: true } as never, '2027-01-20').length, 0)
})

test('namen opsommen', () => {
  assert.deepEqual([[], ['A'], ['A', 'B'], ['A', 'B', 'C']].map(listNames), ['', 'A', 'A en B', 'A, B en C'])
})
