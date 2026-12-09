# Phase 3 public property contract v1

The source of truth is PostgreSQL. A document is eligible for discovery when the listing is `PUBLISHED`, its owner is active, its publication has not expired, and its live revision is `APPROVED`. Pending edits, rejected revisions and private media never replace the live revision. An expired listing is ineligible immediately, even before the maintenance worker records the transition. Consumers must enforce `expiresAt` when serving results. Rebuild from currently eligible projections.

`propertyId` is the permanent UUID and consumer document key. `ref` is the public, permanent short reference. `revisionId` identifies the approved content snapshot, and `version` is the listing's monotonically increasing state version. Versions can have gaps and a renewal may reuse the approved revision ID. Use the version for ordering, never timestamps or revision IDs.

Public detail endpoints return 410 with a status code and no projection for previously approved listings that were sold, rented, withdrawn, expired or removed because the owner is inactive. Unapproved or suspended listings return 404. Once a photo becomes ineligible, its public path returns 404 independently of the detail response.

Only the allowlisted location fields in the schema are public. Use the existing numeric reference IDs in governorate, city, optional district, optional compound order. For a compound without a district, the last ID is the compound. IDs for districts and compounds are distinct in the reference data. `AREA_ONLY` exposes the selected reference area's centroid if present. `APPROXIMATE` exposes a deterministic cell center (0.003° grid), and `EXACT` exposes the pin only by explicit opt-in. Coordinates are latitude/longitude in WGS 84 and may be null for an area with no centroid. Never include a private pin, street address, contact fields, uploader metadata or original files. Phase 3 must use this projection for maps, filtering and relevance.

`priceEgp` is a base-10 string of whole Egyptian pounds, up to signed bigint max. Sort numerically without losing precision. A sale has a null rent period. A rental has one of `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`. Filter by period before comparing rental prices.

Images contain ordered public WebP paths and a blurhash only for ready assets attached to the live revision. The first image is the cover. Resolve paths against the API origin and use them as opaque URLs. A path can stop serving immediately when no eligible live revision references it. An eligible document can contain zero images after a revocation. Public access must still check live eligibility.

Use `canonicalPath[locale]` against the public web origin. The stable path is `/{ar|en}/property/{ref}`; optional descriptive slug aliases resolve to that reference and canonicalize to the stable path. Canonical paths contain no filters or tracking parameters.

| Event type | Action |
| --- | --- |
| `property.published` | Upsert the complete projection when a property first becomes public or returns to public visibility. |
| `property.updated` | Replace the complete projection when a new revision, expiry or public image set changes while eligible. |
| `property.hidden` | Delete the document, keeping a tombstone and version watermark for that ID. The payload is null. |

An event has a stable UUID for delivery deduplication. Evaluate and store the version watermark atomically with each consumer mutation, including deletes. Ignore every event whose version is less than or equal to the persisted watermark. If processing is retried after a partial failure, repeat the same idempotent mutation with the same version. Keep tombstones across replays or rebuild against a consistent snapshot and resume from a compatible checkpoint. A stale event must never restore hidden content.

Run `node specs/003-property-lifecycle/contracts/verify.mjs` after `pnpm install`.

The Phase 2 relay claims only its own event types and persists the projection or tombstone in property_publication. Phase 3 can read delivered envelopes from outbox_events independently of processed_at. Record a Phase 3 checkpoint independently of the Phase 2 relay.
