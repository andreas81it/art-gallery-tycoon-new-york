import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl';
import type { Feature, LineString } from 'geojson';
import type { CityDestination, CityDistrictId, CityIndex } from '../../../shared/city';
import type { CityTransportRoutePoint } from '../../../shared/transport';
import { cityMapStyle } from '../../lib/city/map-style';
import { cx } from '../../lib/format';

export function CityStrategicMap({ index, districtId, destinations, selectedDestinationId, selectedDestinationDistrictId, routePoints, onDistrictSelect, onDestinationSelect }: {
  index: CityIndex;
  districtId: CityDistrictId | null;
  destinations: CityDestination[];
  selectedDestinationId: string | null;
  selectedDestinationDistrictId: CityDistrictId | null;
  routePoints: CityTransportRoutePoint[] | null;
  onDistrictSelect: (id: CityDistrictId) => void;
  onDestinationSelect: (id: string, districtId: CityDistrictId) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const districtMarkers = useRef(new Map<string, Marker>());
  const destinationMarkers = useRef(new Map<string, Marker>());
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!container.current) return;
    const map = new MapLibreMap({
      container: container.current,
      style: cityMapStyle,
      center: [-74.003, 40.732],
      zoom: 12.25,
      minZoom: 10,
      maxZoom: 17,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.on('load', () => setReady(true));
    map.on('error', () => setError('Alcuni elementi della mappa locale non sono disponibili. Il dataset 3D resta utilizzabile.'));
    return () => {
      districtMarkers.current.forEach((marker) => marker.remove());
      destinationMarkers.current.forEach((marker) => marker.remove());
      districtMarkers.current.clear();
      destinationMarkers.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    districtMarkers.current.forEach((marker) => marker.remove());
    districtMarkers.current.clear();
    index.districts.forEach((district) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = cx('city-district-marker', districtId === district.id && 'active');
      button.setAttribute('aria-label', `Seleziona quartiere ${district.name}`);
      const name = document.createElement('strong');
      name.textContent = district.name;
      const count = document.createElement('span');
      count.textContent = `${district.counts.buildings.toLocaleString('it-IT')} edifici`;
      button.append(name, count);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        onDistrictSelect(district.id);
        map.flyTo({ center: district.center, zoom: 13, duration: 650 });
      });
      const offset: [number, number] = district.id === 'soho' ? [-42, 18] : district.id === 'tribeca' ? [42, 24] : district.id === 'greenwich' ? [-38, -20] : [0, 0];
      const marker = new Marker({ element: button, anchor: 'center', offset }).setLngLat(district.center).addTo(map);
      districtMarkers.current.set(district.id, marker);
    });
  }, [index, ready, districtId, onDistrictSelect]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    destinationMarkers.current.forEach((marker) => marker.remove());
    destinationMarkers.current.clear();
    destinations.forEach((destination) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = cx('city-destination-marker', `kind-${destination.kind}`, selectedDestinationId === destination.id && selectedDestinationDistrictId === destination.districtId && 'active');
      button.setAttribute('aria-label', `${destination.name}, ${destination.kindLabel}`);
      const dot = document.createElement('span');
      dot.className = 'city-destination-dot';
      const label = document.createElement('span');
      label.className = 'city-destination-label';
      label.textContent = destination.name;
      button.append(dot, label);
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        onDestinationSelect(destination.id, destination.districtId);
        map.flyTo({ center: [destination.lon, destination.lat], zoom: Math.max(map.getZoom(), 14.5), duration: 550 });
      });
      const marker = new Marker({ element: button, anchor: 'center' }).setLngLat([destination.lon, destination.lat]).addTo(map);
      destinationMarkers.current.set(`${destination.districtId}:${destination.id}`, marker);
    });
  }, [destinations, ready, selectedDestinationId, selectedDestinationDistrictId, onDestinationSelect]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const sourceId = 'city-active-route';
    const layerId = 'city-active-route-line';
    if (map.getLayer(layerId)) map.removeLayer(layerId);
    if (map.getSource(sourceId)) map.removeSource(sourceId);
    if (!routePoints || routePoints.length < 2) return;
    const data: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: routePoints.map((point) => [point.lon, point.lat]) },
    };
    map.addSource(sourceId, { type: 'geojson', data });
    map.addLayer({
      id: layerId,
      type: 'line',
      source: sourceId,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#b79a67', 'line-width': 4, 'line-opacity': 0.9 },
    });
    return () => {
      if (mapRef.current !== map) return;
      if (map.getLayer(layerId)) map.removeLayer(layerId);
      if (map.getSource(sourceId)) map.removeSource(sourceId);
    };
  }, [routePoints, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !districtId) return;
    const district = index.districts.find((item) => item.id === districtId);
    if (!district) return;
    const [south, west, north, east] = district.bounds;
    map.fitBounds([[west, south], [east, north]], { padding: 70, duration: 650, maxZoom: 14 });
  }, [districtId, index, ready]);

  return (
    <div className="city-strategic-map">
      <div ref={container} className="city-strategic-map-canvas" aria-label="Mappa strategica offline di Chelsea, Greenwich Village, SoHo e Tribeca" />
      <div className="city-map-attribution">© OpenStreetMap contributors · ODbL 1.0 · overview locale</div>
      {error && <div className="city-map-error">{error}</div>}
    </div>
  );
}
