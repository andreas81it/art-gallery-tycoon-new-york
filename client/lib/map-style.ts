import type { FilterSpecification, StyleSpecification } from 'maplibre-gl';

const roadFilter = (kind: string): FilterSpecification => ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'kind'], kind]];

export const nycMapStyle: StyleSpecification = {
  version: 8,
  sources: {
    'nyc-base': {
      type: 'geojson',
      data: '/data/nyc-osm-base.geojson',
      attribution: '© OpenStreetMap contributors',
    },
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#e7e4dc' } },
    {
      id: 'nyc-water-fill',
      type: 'fill',
      source: 'nyc-base',
      filter: ['all', ['==', ['geometry-type'], 'Polygon'], ['==', ['get', 'kind'], 'water']],
      paint: { 'fill-color': '#bfd1d3', 'fill-opacity': 0.95 },
    },
    {
      id: 'nyc-water-lines',
      type: 'line',
      source: 'nyc-base',
      filter: ['all', ['==', ['geometry-type'], 'LineString'], ['==', ['get', 'kind'], 'water']],
      paint: { 'line-color': '#a9c2c6', 'line-width': 1.4 },
    },
    {
      id: 'nyc-road-secondary',
      type: 'line',
      source: 'nyc-base',
      minzoom: 13,
      filter: roadFilter('secondary'),
      paint: {
        'line-color': '#fffef9',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.45, 13, 1.4, 16, 3],
      },
    },
    {
      id: 'nyc-road-primary',
      type: 'line',
      source: 'nyc-base',
      filter: roadFilter('primary'),
      paint: {
        'line-color': '#f7f3e8',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 0.8, 13, 2.2, 16, 4],
      },
    },
    {
      id: 'nyc-road-trunk',
      type: 'line',
      source: 'nyc-base',
      filter: roadFilter('trunk'),
      paint: {
        'line-color': '#dfcfab',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 13, 2.8, 16, 5],
      },
    },
    {
      id: 'nyc-road-motorway',
      type: 'line',
      source: 'nyc-base',
      filter: roadFilter('motorway'),
      paint: {
        'line-color': '#d5b87e',
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 13, 3.2, 16, 5.5],
      },
    },
    { id: 'osm', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 },
  ],
};
