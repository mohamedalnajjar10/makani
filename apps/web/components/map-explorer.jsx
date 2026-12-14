'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import * as maplibregl from 'maplibre-gl';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useCallback, useEffect, useRef, useState} from 'react';
import {buttonClasses} from '@makani/ui/components/button';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {formatEgp} from '#lib/seo';

const DEFAULT_BBOX = '28.5,29.5,32.2,31.4';
const DEFAULT_CENTER = /** @type {[number, number]} */ ([31.4905, 30.0081]);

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
 * Interactive MapLibre map explorer with clustering & synced listing panel (Screen 3.3).
 * Loaded dynamically with `{ssr: false}` to keep SSR bundle light.
 * @param {{
 *   locale: 'ar' | 'en',
 *   apiUrl: string,
 *   initialClusters: Array<import('@makani/api-client').GetSearchMapClusters200ClustersItem>,
 *   initialProperties: Array<import('@makani/api-client').SearchProperties200ItemsItem>,
 *   labels: Record<string, string>,
 * }} props
 */
export function MapExplorer({locale, apiUrl, initialClusters, initialProperties, labels}) {
  const router = useRouter();
  const containerRef = useRef(/** @type {HTMLDivElement | null} */ (null));
  const mapRef = useRef(/** @type {maplibregl.Map | null} */ (null));
  const markersRef = useRef(/** @type {maplibregl.Marker[]} */ ([]));
  const abortRef = useRef(/** @type {AbortController | null} */ (null));

  const [clusters, setClusters] = useState(initialClusters);
  const [properties, setProperties] = useState(initialProperties);
  const [purpose, setPurpose] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [mobileView, setMobileView] = useState(/** @type {'map' | 'list'} */ ('map'));
  const [bbox, setBbox] = useState(DEFAULT_BBOX);
  const [zoom, setZoom] = useState(10);

  const fetchArea = useCallback(async (/** @type {string} */ nextBbox, /** @type {number} */ nextZoom, /** @type {string} */ nextPurpose) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(false);
    try {
      const clusterParams = new URLSearchParams({bbox: nextBbox, zoom: String(Math.round(nextZoom))});
      const propParams = new URLSearchParams({bbox: nextBbox, limit: '20'});
      if (nextPurpose) {
        clusterParams.set('purpose', nextPurpose);
        propParams.set('purpose', nextPurpose);
      }
      if (apiUrl) {
        const [cRes, pRes] = await Promise.all([
          fetch(`${apiUrl}/v1/search/map-clusters?${clusterParams}`, {signal: controller.signal}),
          fetch(`${apiUrl}/v1/search/properties?${propParams}`, {signal: controller.signal}),
        ]);
        if (!cRes.ok || !pRes.ok) {
          setError(true);
          return;
        }
        const [cData, pData] = await Promise.all([cRes.json(), pRes.json()]);
        setClusters(cData.clusters || []);
        setProperties(pData.items || []);
      } else {
        const res = await fetch(`/api/map-search?${clusterParams}`, {signal: controller.signal});
        if (!res.ok) {
          setError(true);
          return;
        }
        const data = await res.json();
        setClusters(data.clusters || []);
        setProperties(data.items || []);
      }
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === 'AbortError') return;
      setError(true);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, [apiUrl]);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    maplibregl.setWorkerUrl(`${window.location.origin}/maplibre-gl-worker.mjs`);
    const style = process.env.NEXT_PUBLIC_MAP_STYLE_URL || DEFAULT_STYLE;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style,
      center: DEFAULT_CENTER,
      zoom: 10,
      maxBounds: [[24.5, 21.8], [37.2, 32.0]],
    });
    map.addControl(new maplibregl.NavigationControl(), 'top-right');
    map.on('moveend', () => {
      const b = map.getBounds();
      setBbox(`${b.getWest().toFixed(4)},${b.getSouth().toFixed(4)},${b.getEast().toFixed(4)},${b.getNorth().toFixed(4)}`);
      setZoom(map.getZoom());
    });
    mapRef.current = map;
    return () => {
      for (const m of markersRef.current) m.remove();
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const m of markersRef.current) m.remove();
    markersRef.current = [];

    for (const cluster of clusters) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = cluster.type === 'cluster'
        ? 'rounded-full border-2 border-white bg-[#193831] px-3 py-1.5 font-mono text-[12px] font-bold text-[#FDE07A] shadow-md cursor-pointer'
        : 'rounded-full border border-[#193831] bg-white px-2.5 py-1 font-mono text-[11px] font-bold text-[#193831] shadow cursor-pointer';
      el.textContent = cluster.type === 'cluster'
        ? `${cluster.count} • ${locale === 'ar' ? cluster.labelAr : cluster.labelEn}`
        : formatEgp(cluster.minPriceEgp, locale);
      el.onclick = () => {
        if (cluster.type === 'cluster') {
          map.flyTo({center: [cluster.lng, cluster.lat], zoom: Math.min(15, map.getZoom() + 2)});
          return;
        }
        const matched = properties.find(item => item.refCode === cluster.refCode || item.id === cluster.id);
        if (matched) {
          router.push(`/${locale}/property/${matched.refCode}/${matched.slug}`);
        } else if (cluster.refCode) {
          router.push(`/${locale}/property/${cluster.refCode}`);
        }
      };
      const marker = new maplibregl.Marker({element: el})
        .setLngLat([cluster.lng, cluster.lat])
        .addTo(map);
      markersRef.current.push(marker);
    }
  }, [clusters, locale, properties, router]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          {['', 'RENT', 'SALE'].map(p => (
            <button
              key={p || 'ALL'}
              type="button"
              onClick={() => {
                setPurpose(p);
                fetchArea(bbox, zoom, p);
              }}
              className={buttonClasses({
                variant: purpose === p ? 'primary' : 'outline',
                size: 'sm',
              })}
            >
              {p === '' ? labels.allPurposes : p === 'RENT' ? labels.purposeRent : labels.purposeSale}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => fetchArea(bbox, zoom, purpose)}
            disabled={loading}
            className={buttonClasses({variant: 'primary', size: 'sm'})}
          >
            {labels.searchThisArea}
          </button>
          <button
            type="button"
            onClick={() => setMobileView(v => (v === 'map' ? 'list' : 'map'))}
            className={`${buttonClasses({variant: 'outline', size: 'sm'})} lg:hidden`}
          >
            {mobileView === 'map' ? labels.showList : labels.showMap}
          </button>
        </div>
      </div>

      <p className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--accent)] px-3.5 py-2 text-[13px] text-[var(--primary)]">
        {labels.mapPrivacyNote}
      </p>

      {error && (
        <p role="alert" className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2 text-[13px] text-[var(--status-rejected-fg)]">
          {labels.errorMessage || (locale === 'ar' ? 'تعذّر تحديث نتائج الخريطة.' : 'Unable to refresh map listings.')}
        </p>
      )}

      <div className="grid gap-4 lg:grid-cols-[56%_44%]">
        <div className={`${mobileView === 'list' ? 'hidden lg:block' : 'block'} relative h-[520px] overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]`}>
          <div ref={containerRef} className="h-full w-full" data-testid="maplibre-canvas" />
          <div className="pointer-events-none absolute bottom-3 start-3 rounded-full bg-black/75 px-3 py-1 font-mono text-[12px] text-white">
            {labels.clustersCount.replace('{count}', String(clusters.length))}
          </div>
        </div>

        <div className={`${mobileView === 'map' ? 'hidden lg:flex' : 'flex'} max-h-[520px] flex-col gap-3 overflow-y-auto pe-1`}>
          {properties.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-6 text-center text-[14px] text-[var(--muted-foreground)]">
              {labels.emptyTitle}
            </div>
          ) : (
            properties.map(prop => (
              <Link
                key={prop.id}
                href={`/${locale}/property/${prop.refCode}/${prop.slug}`}
                className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-4 no-underline transition-colors hover:border-[var(--primary)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[17px] font-bold text-[var(--primary)]">
                    {formatEgp(prop.priceEgp, locale)}
                  </span>
                  <StatusBadge status={prop.purpose === 'SALE' ? 'brand' : 'featured'}>
                    {prop.purpose === 'SALE' ? labels.purposeSale : labels.purposeRent}
                  </StatusBadge>
                </div>
                <div className="text-[15px] font-semibold text-[var(--foreground)]">
                  {locale === 'ar' ? prop.titleAr : (prop.titleEn || prop.titleAr)}
                </div>
                <div className="flex items-center justify-between text-[12px] text-[var(--muted-foreground)]">
                  <span>{(locale === 'ar' ? prop.locationNamesAr : prop.locationNamesEn).slice(1).join(' • ')}</span>
                  <span className="font-mono">{prop.refCode}</span>
                </div>
              </Link>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
