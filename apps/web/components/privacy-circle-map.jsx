'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import {useEffect, useRef} from 'react';
import {configureMapLibreWorker} from '@makani/ui/lib/maplibre-worker';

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
 * Generates a 32-point GeoJSON polygon representing an approximate ~300m privacy circle.
 * @param {number} lng @param {number} lat @param {number} [radiusMeters]
 */
function createCircleGeoJson(lng, lat, radiusMeters = 300) {
  const coords = [];
  const latRad = (lat * Math.PI) / 180;
  const dLat = radiusMeters / 111320;
  const dLng = radiusMeters / (111320 * Math.cos(latRad));
  for (let i = 0; i <= 32; i++) {
    const angle = (i / 32) * Math.PI * 2;
    coords.push([lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)]);
  }
  return {
    type: /** @type {const} */ ('Feature'),
    properties: {},
    geometry: {
      type: /** @type {const} */ ('Polygon'),
      coordinates: [coords],
    },
  };
}

/**
 * Approximate ~300m privacy circle map for property detail pages (NEVER shows exact pin).
 * @param {{lat: number, lng: number}} props
 */
export function PrivacyCircleMap({lat, lng}) {
  const containerRef = useRef(/** @type {HTMLDivElement | null} */ (null));

  useEffect(() => {
    if (!containerRef.current) return;
    configureMapLibreWorker(maplibregl);
    const style = process.env.NEXT_PUBLIC_MAP_STYLE_URL || DEFAULT_STYLE;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: [lng, lat],
      zoom: 14,
      interactive: true,
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('load', () => {
      map.addSource('privacy-circle', {
        type: 'geojson',
        data: createCircleGeoJson(lng, lat, 300),
      });
      map.addLayer({
        id: 'privacy-circle-fill',
        type: 'fill',
        source: 'privacy-circle',
        paint: {'fill-color': '#115E59', 'fill-opacity': 0.25},
      });
      map.addLayer({
        id: 'privacy-circle-outline',
        type: 'line',
        source: 'privacy-circle',
        paint: {'line-color': '#193831', 'line-width': 2},
      });
    });
    return () => map.remove();
  }, [lat, lng]);

  return (
    <div
      ref={containerRef}
      className="h-72 w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]"
      data-testid="privacy-circle-map"
    />
  );
}
