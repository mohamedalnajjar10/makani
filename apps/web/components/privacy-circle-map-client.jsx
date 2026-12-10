'use client';

import dynamic from 'next/dynamic';

const DynamicPrivacyCircleMap = dynamic(
  () => import('#components/privacy-circle-map').then(mod => mod.PrivacyCircleMap),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 w-full animate-pulse rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--muted)]" />
    ),
  },
);

/** @param {{lat: number, lng: number}} props */
export function PrivacyCircleMapClient(props) {
  return <DynamicPrivacyCircleMap {...props} />;
}
