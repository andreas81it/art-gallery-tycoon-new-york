import type { FilterSpecification, StyleSpecification } from 'maplibre-gl';

const feature = (kind: string): FilterSpecification => ['==', ['get', 'kind'], kind];
const majorRoads = ['all', feature('road'), ['any',
  ['==', ['get', 'highway'], 'motorway'],
  ['==', ['get', 'highway'], 'trunk'],
  ['==', ['get', 'highway'], 'primary'],
]] as FilterSpecification;

export const cityMapStyle: StyleSpecification = {
  version: 8,
  sources: {
    'city-overview': {
      type: 'geojson',
      data: '/data/city/overview.geojson',
      attribution: '© OpenStreetMap contributors · ODbL 1.0',
    },
  },
  layers: [
    { id: 'city-background', type: 'background', paint: { 'background-color': '#d9d7ce' } },
    { id: 'city-water', type: 'fill', source: 'city-overview', filter: feature('water'), paint: { 'fill-color': '#9dbbc2', 'fill-opacity': 0.95 } },
    { id: 'city-parks', type: 'fill', source: 'city-overview', filter: feature('park'), paint: { 'fill-color': '#a7b79a', 'fill-opacity': 0.9 } },
    { id: 'city-grass', type: 'fill', source: 'city-overview', filter: feature('grass'), paint: { 'fill-color': '#b5bea4', 'fill-opacity': 0.82 } },
    { id: 'city-pitch', type: 'fill', source: 'city-overview', filter: feature('pitch'), paint: { 'fill-color': '#9fb59a', 'fill-opacity': 0.85 } },
    { id: 'city-district-fill', type: 'fill', source: 'city-overview', filter: feature('district'), paint: { 'fill-color': '#c7b78f', 'fill-opacity': 0.08 } },
    {
      id: 'city-buildings', type: 'fill', source: 'city-overview', filter: feature('building'), minzoom: 11,
      paint: { 'fill-color': '#aaa79e', 'fill-outline-color': '#8f8d85', 'fill-opacity': 0.82 },
    },
    {
      id: 'city-roads', type: 'line', source: 'city-overview', filter: feature('road'),
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f7f3e9',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.45, 13, 1.5, 16, 4.5],
        'line-opacity': 0.92,
      },
    },
    {
      id: 'city-major-roads', type: 'line', source: 'city-overview', filter: majorRoads,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#d9c28e',
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.8, 13, 2.5, 16, 6],
        'line-opacity': 0.9,
      },
    },
    {
      id: 'city-district-lines', type: 'line', source: 'city-overview', filter: feature('district'),
      paint: { 'line-color': '#9b804d', 'line-width': 1.5, 'line-dasharray': [3, 2], 'line-opacity': 0.85 },
    },
    {
      id: 'city-poi-dots', type: 'circle', source: 'city-overview', filter: feature('poi'), minzoom: 13,
      paint: { 'circle-color': '#8b6d3e', 'circle-radius': 2.2, 'circle-opacity': 0.75, 'circle-stroke-color': '#f7f0df', 'circle-stroke-width': 1 },
    },
  ],
};
