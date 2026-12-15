'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import {useEffect, useRef} from 'react';

const DEFAULT_STYLE = /** @type {import('maplibre-gl').StyleSpecification} */ ({
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{id: 'osm', type: 'raster', source: 'osm'}],
});

/**
 * Interactive MapLibre pin picker bounded to Egypt (`lat: 21..32, lng: 24..37`).
 * @param {{
 *   lat: number,
 *   lng: number,
 *   approximate?: boolean,
 *   onSelect: (coords: {lat: number, lng: number}) => void,
 * }} props
 */
export function LocationPinMap({lat, lng, approximate = false, onSelect}) {
  const containerRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const mapRef = useRef(/** @type {maplibregl.Map | null} */ (null));
  const markerRef = useRef(/** @type {maplibregl.Marker | null} */ (null));
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.mjs`);
    const style = process.env.NEXT_PUBLIC_MAP_STYLE_URL || DEFAULT_STYLE;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: [lng, lat],
      zoom: 12,
      maxBounds: [[24.2, 21.2], [36.9, 31.9]],
    });
    map.addControl(new maplibregl.NavigationControl({showCompass: false}), 'top-right');

    const marker = new maplibregl.Marker({color: '#193831', draggable: true})
      .setLngLat([lng, lat])
      .addTo(map);

    /** @param {number} nextLat @param {number} nextLng */
    const emit = (nextLat, nextLng) => {
      const clampedLat = Math.min(32, Math.max(21, Number(nextLat.toFixed(5))));
      const clampedLng = Math.min(37, Math.max(24, Number(nextLng.toFixed(5))));
      onSelectRef.current({lat: clampedLat, lng: clampedLng});
    };

    marker.on('dragend', () => {
      const pos = marker.getLngLat();
      emit(pos.lat, pos.lng);
    });

    map.on('click', event => {
      marker.setLngLat(event.lngLat);
      emit(event.lngLat.lat, event.lngLat.lng);
    });

    mapRef.current = map;
    markerRef.current = marker;

    return () => {
      marker.remove();
      map.remove();
      markerRef.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!markerRef.current || !mapRef.current) return;
    markerRef.current.setLngLat([lng, lat]);
    mapRef.current.easeTo({center: [lng, lat], duration: 250});
  }, [lat, lng]);

  return (
    <div className="relative h-60 w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]">
      <div ref={containerRef} className="h-full w-full" />
      {approximate && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
        >
          <span className="h-24 w-24 rounded-full border-2 border-[var(--primary)]/70 bg-[var(--primary)]/15" />
        </div>
      )}
    </div>
  );
}
