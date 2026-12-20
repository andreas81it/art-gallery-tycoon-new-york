import { useCallback, useEffect, useRef, useState } from 'react';
import { Map as MapLibreMap, Marker, NavigationControl } from 'maplibre-gl';
import { LocateFixed } from 'lucide-react';
import type { Property } from '../../shared/types';
import { cx } from '../lib/format';
import { nycMapStyle } from '../lib/map-style';

interface MarkerEntry {
  marker: Marker;
  button: HTMLButtonElement;
}

export function NewYorkMap({ properties, selectedId, onSelect }: {
  properties: Property[];
  selectedId: string | null;
  onSelect: (property: Property) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markers = useRef(new Map<string, MarkerEntry>());
  const [ready, setReady] = useState(false);
  const [tileWarning, setTileWarning] = useState(false);

  const layoutMarkers = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    const width = map.getContainer().clientWidth;
    const height = map.getContainer().clientHeight;
    if (!width || !height) return;
    const candidates: [number, number][] = [[0, 0]];
    for (let radius = 1; radius <= 5; radius += 1) {
      [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(([x, y]) => candidates.push([x * radius * 40, y * radius * 40]));
    }
    const placed: { x: number; y: number }[] = [];
    markers.current.forEach(({ marker }) => {
      const point = map.project(marker.getLngLat());
      const offset: [number, number] = candidates.find(([dx, dy]) => {
        const x = point.x + dx;
        const y = point.y + dy;
        if (x < 20 || x > width - 20 || y < 20 || y > height - 20) return false;
        return placed.every((other) => Math.abs(other.x - x) >= 38 || Math.abs(other.y - y) >= 38);
      }) ?? [0, 0];
      marker.setOffset(offset);
      placed.push({ x: point.x + offset[0], y: point.y + offset[1] });
    });
  }, []);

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
    map.on('moveend', layoutMarkers);
    return () => {
      map.off('moveend', layoutMarkers);
      markers.current.forEach(({ marker }) => marker.remove());
      markers.current.clear();
      map.remove();
      mapRef.current = null;
    };
  }, [layoutMarkers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    markers.current.forEach(({ marker }) => marker.remove());
    markers.current.clear();

    properties.forEach((property) => {
      const anchor = document.createElement('div');
      anchor.className = 'property-marker-anchor';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = cx('property-marker', `marker-${property.status}`, selectedId === property.id && 'selected');
      button.setAttribute('aria-label', `${property.name}, ${property.address}`);
      button.setAttribute('aria-pressed', String(selectedId === property.id));
      const pin = document.createElement('span');
      pin.className = 'property-marker-pin';
      pin.setAttribute('aria-hidden', 'true');
      const label = document.createElement('span');
      label.className = 'property-marker-label';
      label.textContent = `${property.name} · ${property.neighborhood}`;
      button.append(pin, label);
      anchor.append(button);
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('mousedown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelect(property);
        map.flyTo({ center: [property.longitude, property.latitude], zoom: Math.max(map.getZoom(), 13), duration: 650 });
      });
      const marker = new Marker({ element: anchor, anchor: 'center' })
        .setLngLat([property.longitude, property.latitude])
        .addTo(map);
      anchor.removeAttribute('role');
      anchor.removeAttribute('aria-label');
      anchor.removeAttribute('tabindex');
      markers.current.set(property.id, { marker, button });
    });
    layoutMarkers();

    return () => {
      markers.current.forEach(({ marker }) => marker.remove());
      markers.current.clear();
    };
  }, [properties, ready, onSelect, layoutMarkers]);

  useEffect(() => {
    markers.current.forEach(({ marker, button }, propertyId) => {
      const selected = propertyId === selectedId;
      marker.getElement().style.zIndex = selected ? '10' : '';
      button.classList.toggle('selected', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }, [selectedId, properties, ready]);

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
