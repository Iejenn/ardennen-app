import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl'

// Onze eigen rustige kaart: vlakke kleuren en weinig namen. Gegevens: OpenFreeMap (gratis, geen sleutel).
const LIGHT = { land: '#f5efdc', wood: '#cfe3b4', town: '#e9dfc6', water: '#4fb4ec', road: '#fff', major: '#e9b565', border: '#9a8f78', text: '#33443b', halo: '#fffaf0' }
const DARK = { land: '#1a2720', wood: '#24482f', town: '#26332c', water: '#2f7ea8', road: '#33443b', major: '#7d7446', border: '#7d8f85', text: '#d5e2da', halo: '#101814' }

const isClass = (...names: string[]): ExpressionSpecification => ['match', ['get', 'class'], names, true, false]
const byZoom = (...stops: number[]): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], ...stops] as unknown as ExpressionSpecification
const name: ExpressionSpecification = ['coalesce', ['get', 'name:nl'], ['get', 'name']] // Luik in plaats van Liège

export function mapStyle(dark: boolean): StyleSpecification {
  const c = dark ? DARK : LIGHT
  const base = { source: 'map' } as const
  const label = (id: string, minzoom: number, size: ExpressionSpecification, bold = false) => ({
    ...base, id: `label-${id}`, type: 'symbol' as const, 'source-layer': 'place', minzoom, filter: isClass(id),
    layout: { 'text-field': name, 'text-font': [bold ? 'Noto Sans Bold' : 'Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, 'text-padding': 12, 'symbol-sort-key': ['get', 'rank'] as ExpressionSpecification },
    paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.4 },
  })
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { map: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    // Volgorde = van onder naar boven
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': c.land } },
      { ...base, id: 'wood', type: 'fill', 'source-layer': 'landcover', filter: isClass('wood'), paint: { 'fill-color': c.wood, 'fill-antialias': false } },
      { ...base, id: 'town', type: 'fill', 'source-layer': 'landuse', minzoom: 8, filter: isClass('residential'), paint: { 'fill-color': c.town } },
      { ...base, id: 'water', type: 'fill', 'source-layer': 'water', paint: { 'fill-color': c.water } },
      { ...base, id: 'river', type: 'line', 'source-layer': 'waterway', filter: isClass('river'), paint: { 'line-color': c.water, 'line-width': byZoom(6, 1.2, 10, 3.5, 14, 7) } },
      { ...base, id: 'road-minor', type: 'line', 'source-layer': 'transportation', minzoom: 12, filter: isClass('minor', 'service', 'tertiary'), paint: { 'line-color': c.road, 'line-width': byZoom(12, 0.6, 16, 5) } },
      { ...base, id: 'road-main', type: 'line', 'source-layer': 'transportation', minzoom: 9, filter: isClass('trunk', 'primary', 'secondary'), paint: { 'line-color': c.road, 'line-width': byZoom(9, 0.8, 12, 2.5, 16, 8) } },
      { ...base, id: 'road-motorway', type: 'line', 'source-layer': 'transportation', minzoom: 6, filter: isClass('motorway'), paint: { 'line-color': c.major, 'line-width': byZoom(6, 1, 10, 2.6, 16, 9) } },
      { ...base, id: 'border', type: 'line', 'source-layer': 'boundary', filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]], paint: { 'line-color': c.border, 'line-width': 1.4, 'line-dasharray': [3, 2] } },
      label('village', 10, byZoom(10, 12, 14, 15)),
      label('town', 7.5, byZoom(7, 11.5, 12, 16)),
      label('city', 4, byZoom(5, 12, 10, 17), true),
      { ...label('country', 2, byZoom(3, 11, 7, 15), true), maxzoom: 7 },
    ],
  }
}
