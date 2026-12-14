'use client';

import dynamic from 'next/dynamic';

const DynamicMapExplorer = dynamic(
  () => import('#components/map-explorer').then(mod => mod.MapExplorer),
  {
    ssr: false,
    loading: () => (
      <div className="h-[520px] w-full animate-pulse rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]" />
    ),
  },
);

/**
 * @param {{
 *   locale: 'ar' | 'en',
 *   apiUrl: string,
 *   initialClusters: Array<import('@makani/api-client').GetSearchMapClusters200ClustersItem>,
 *   initialProperties: Array<import('@makani/api-client').SearchProperties200ItemsItem>,
 *   labels: Record<string, string>,
 * }} props
 */
export function MapExplorerClient(props) {
  return <DynamicMapExplorer {...props} />;
}
