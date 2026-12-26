import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import 'maplibre-gl/dist/maplibre-gl.css'
import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { useEffect, useRef } from 'react'
import type { Spot } from '../lib/mapSpots'
import { mapStyle } from '../lib/mapStyle'

const label = { next: 'hier gaan we heen', been: 'hier zijn we geweest', option: 'hier bekeken we een huis' }

// Alleen getallen in de HTML: namen die iemand intypt horen hier niet in
function icon(spot: Spot, selected: boolean) {
  const n = spot.items.length
  if (spot.kind === 'option') {
    return L.divIcon({ className: `map-dot ${selected ? 'is-selected' : ''}`, html: `<span>${n > 1 ? n : ''}</span>`, iconSize: [32, 32] })
  }
  return L.divIcon({
    className: `map-pin is-${spot.kind} ${selected ? 'is-selected' : ''}`,
    html: `<span>${Number(spot.year)}${n > 1 ? `<b>${n}</b>` : ''}</span>`,
    iconSize: [52, 36], iconAnchor: [26, 36],
  })
}

type Props = { spots: Spot[]; interactive?: boolean; selected?: string; onSelect?: (key?: string) => void }

const link = (url: string, text: string) => `<a href="${url}" target="_blank" rel="noreferrer">${text}</a>`
const OSM = `© ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap')}` // bronvermelding is verplicht

// Tekent onze eigen stijl; geeft een functie terug die opruimt
function addBaseMap(m: L.Map) {
  // Heel oud toestel zonder WebGL: dan de gewone kaartplaatjes
  if (!document.createElement('canvas').getContext('webgl2')) {
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: OSM }).addTo(m)
    return () => {}
  }
  const dark = matchMedia('(prefers-color-scheme: dark)')
  const layer = maplibreGL({ style: mapStyle(dark.matches), attributionControl: false }).addTo(m)
  m.attributionControl.addAttribution(`${link('https://openfreemap.org', 'OpenFreeMap')} ${link('https://www.openmaptiles.org', '© OpenMapTiles')} ${OSM}`)
  const recolor = () => { layer.getMaplibreMap().setStyle(mapStyle(dark.matches)) }
  dark.addEventListener('change', recolor)
  return () => dark.removeEventListener('change', recolor)
}

// De kaart zelf (Leaflet + OpenStreetMap). Los bestand, zodat het pas geladen wordt als er iets te tonen is
export default function MapCanvas({ spots, interactive = false, selected, onSelect }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map>(null)
  const start = useRef(spots) // beeld alleen de eerste keer bepalen, niet bij elk filter

  useEffect(() => {
    const m = L.map(box.current!, {
      zoomControl: false, zoomSnap: 0.5, maxZoom: 14, // spelden staan op het dorp, dichterbij klopt niet
      dragging: interactive, touchZoom: interactive, scrollWheelZoom: interactive,
      doubleClickZoom: interactive, boxZoom: interactive, keyboard: interactive,
    })
    m.attributionControl.setPrefix(false)
    const points = start.current.map((s) => L.latLng(s.place.latitude, s.place.longitude))
    m.fitBounds(L.latLngBounds(points), { paddingTopLeft: [34, interactive ? 110 : 46], paddingBottomRight: [34, interactive ? 60 : 22], maxZoom: 10 })
    const stop = addBaseMap(m) // pas na het kiezen van het beeld, anders laadt hij eerst een verkeerd stuk
    map.current = m
    return () => { stop(); m.remove(); map.current = null }
  }, [interactive])

  useEffect(() => {
    const layer = L.layerGroup(spots.map((spot) => {
      const marker = L.marker([spot.place.latitude, spot.place.longitude], {
        icon: icon(spot, spot.key === selected), interactive, keyboard: interactive,
        title: interactive ? `${spot.place.name}: ${label[spot.kind]}` : undefined,
        zIndexOffset: spot.key === selected ? 10_000 : spot.kind === 'option' ? -10_000 : 0,
      })
      return marker.on('click', () => onSelect?.(spot.key))
    })).addTo(map.current!)
    return () => { layer.remove() }
  }, [spots, selected, interactive, onSelect])

  useEffect(() => {
    const m = map.current!
    const clear = () => onSelect?.()
    m.on('click', clear)
    return () => { m.off('click', clear) }
  }, [onSelect, interactive])

  // Gekozen speld in beeld houden, boven het kaartje onderin
  useEffect(() => {
    const spot = start.current.find((s) => s.key === selected)
    if (spot) map.current!.panInside([spot.place.latitude, spot.place.longitude], { paddingTopLeft: [50, 130], paddingBottomRight: [50, box.current!.clientHeight * 0.55] })
  }, [selected])

  return <div className="map-canvas" ref={box} />
}
