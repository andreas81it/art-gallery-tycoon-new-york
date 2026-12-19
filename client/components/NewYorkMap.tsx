import { useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl, Popup } from 'maplibre-gl';
import { LocateFixed } from 'lucide-react';
import type { Property } from '../../shared/types';
import { cx } from '../lib/format';
import { nycMapStyle } from '../lib/map-style';

export function NewYorkMap({ properties, selectedId, onSelect }: {
  properties: Property[];
  selectedId: string | null;
  onSelect: (property: Property) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  useEffect(() => {
    if (!container.current) return;
    const map = new MapLibreMap({
      container: container.current,
      style: nycMapStyle,
      center: [-73.965, 40.735],
      zoom: 11,
      minZoom: 9,
      maxZoom: 18,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    map.on('styledata', () => setReady(true));
    map.on('error', () => setTileWarning(true));
    return () => {
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    markers.current.forEach((marker) => marker.remove());
    markers.current = properties.map((property) => {
      const element = document.createElement('button');
      element.type = 'button';
      element.className = cx('property-marker', `marker-${property.status}`, selectedId === property.id && 'selected');
      element.setAttribute('aria-label', `${property.name}, ${property.address}`);
      element.title = `${property.name} · ${property.neighborhood}`;
      element.addEventListener('click', () => {
        onSelect(property);
        map.flyTo({ center: [property.longitude, property.latitude], zoom: Math.max(map.getZoom(), 13), duration: 650 });
      });
      const marker = new Marker({ element, anchor: 'center' })
        .setLngLat([property.longitude, property.latitude])
        .setPopup(new Popup({ closeButton: false, offset: 18 }).setText(`${property.name} · ${property.neighborhood}`))
        .addTo(map);
      return marker;
    });
    return () => {
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
    };
  }, [properties, selectedId, ready, onSelect]);

  return (
    <div className="map-canvas-wrap">
      <div ref={container} className="map-canvas" aria-label="Mappa interattiva reale di New York" />
      <div className="map-source-badge"><span className="status-dot" /> OSM · VETTORE LOCALE + TILE LIVE</div>
      <button className="map-locate button" onClick={() => mapRef.current?.flyTo({ center: [-73.965, 40.735], zoom: 11, duration: 700 })}><LocateFixed size={16} /> New York</button>
      <div className="map-legend"><span><i className="legend-available" /> Disponibile</span><span><i className="legend-owned" /> Tua sede</span></div>
      {tileWarning && <div className="map-warning">Le tile live non sono raggiungibili: è visibile l’estratto vettoriale OSM locale, con geografia reale e marker interattivi.</div>}
    </div>
  );
}
