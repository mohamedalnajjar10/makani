import {propertyEventV1, savedSearchFilters} from '@makani/validation';
import {buildMeilisearchDocument, discoveryMatcher, PropertySearchSource} from '../search/index.mjs';
import {sharedPool as propertyPool, transaction} from '../../database.mjs';

const search = new PropertySearchSource({pool: propertyPool, mode: 'postgres'});

/** @param {string} propertyId @param {import('pg').Pool | import('pg').PoolClient} [client] */
export async function readDiscoveryDoc(propertyId, client) {
  const current = await search.getLivePropertyState(propertyId, client);
  return current?.status === 'PUBLISHED' ? buildMeilisearchDocument(current) : null;
}

/** @param {string} price @param {string} previous */
export function qualifiesPriceDrop(price, previous) {
  return BigInt(price) * 100n <= BigInt(previous) * 95n;
}

/** @param {string} [propertyId] */
export function consumePublication(propertyId) {
  return transaction(async db => {
    const {rows: [row]} = await db.query(`
      SELECT o.id, o.payload, o.created_at, o.match_cursor FROM outbox_events o
      WHERE o.event IN ('property.published', 'property.updated', 'property.hidden')
        AND ($1::uuid IS NULL OR o.aggregate_id = $1)
        AND o.created_at >= (SELECT min(created_at) FROM saved_searches)
        AND NOT EXISTS (SELECT 1 FROM saved_search_publication_receipts seen WHERE seen.event_id = o.id)
      ORDER BY o.created_at, o.id LIMIT 1 FOR UPDATE OF o SKIP LOCKED
    `, [propertyId ?? null]);
    if (!row) return false;
    const parsed = propertyEventV1.safeParse(row.payload);
    if (parsed.success && parsed.data.projection) {
      const {projection, type} = parsed.data;
      // A worker may have received a stale publication after an edit or a withdrawal.
      const doc = await readDiscoveryDoc(projection.propertyId, db);
      if (doc && doc.stateVersion >= projection.version &&
          (type === 'property.published' || doc.revisionId === projection.revisionId)) {
        const {rows: [revision]} = await db.query(`
          SELECT r.price_egp, r.rent_period, previous.price_egp AS previous_revision_price
          FROM properties p
          JOIN property_revisions r ON r.id=p.live_revision_id AND r.property_id=p.id
          LEFT JOIN LATERAL (
            SELECT prior.payload #>> '{projection,priceEgp}' AS price_egp
            FROM outbox_events prior
            WHERE prior.aggregate_id=p.id AND prior.event IN ('property.published','property.updated')
              AND jsonb_typeof(prior.payload->'version')='number'
              AND (prior.payload->>'version')::numeric < $2
            ORDER BY (prior.payload->>'version')::numeric DESC LIMIT 1
          ) previous ON true
          WHERE p.id=$1 AND p.version=$2 AND p.status='PUBLISHED' AND p.expires_at>statement_timestamp()
        `, [projection.propertyId, doc.stateVersion]);
        if (revision) {
          const next=await enqueueMatches(db,{propertyId:projection.propertyId,doc,revision,type,createdAt:row.created_at,cursor:row.match_cursor});
          if(next) {
            await db.query('UPDATE outbox_events SET match_cursor=$2 WHERE id=$1',[row.id,next]);
            return true;
          }
        }
      }
    }
    await db.query('INSERT INTO saved_search_publication_receipts (event_id) VALUES ($1)', [row.id]);
    return true;
  });
}

/**
 * @param {import('pg').PoolClient} db
 * @param {{propertyId: string, doc: NonNullable<Awaited<ReturnType<typeof readDiscoveryDoc>>>,
 *   revision: import('pg').QueryResultRow, type: string, createdAt: Date,cursor:string|null}} input
 */
async function enqueueMatches(db, {propertyId, doc, revision, type, createdAt,cursor}) {
    /** @type {import('pg').QueryResult} */
    const page = await db.query(`
      SELECT s.id, s.user_id, s.filters, s.filters_hash, s.frequency, s.notify_price_drops,
        baseline.price_at_send AS previous_price, baseline.rent_period AS previous_period
      FROM saved_searches s JOIN users u ON u.id=s.user_id
      LEFT JOIN LATERAL (
        SELECT d.price_at_send, d.rent_period FROM saved_search_deliveries d
        WHERE d.saved_search_id=s.id AND d.property_id=$1 AND d.status='SENT'
        ORDER BY d.sent_at DESC, d.id DESC LIMIT 1
      ) baseline ON true
      WHERE s.is_active AND s.created_at <= $2 AND u.status='ACTIVE' AND u.deleted_at IS NULL AND u.email IS NOT NULL
        AND ($3::uuid IS NULL OR s.id > $3) AND u.id<>(SELECT owner_id FROM properties WHERE id=$1)
      AND (s.filters->>'purpose' IS NULL OR s.filters->>'purpose'=$4)
        AND (s.filters->>'category' IS NULL OR s.filters->>'category'=$5)
      ORDER BY s.id LIMIT 200 FOR UPDATE OF s
    `, [propertyId, createdAt, cursor,doc.purpose,doc.categorySlug]);
    const matches=[],eligible=[];
    for (const candidate of page.rows) {
      const filters = savedSearchFilters.safeParse(candidate.filters);
      if (!filters.success || !discoveryMatcher(filters.data)(doc)) continue;
      matches.push(candidate.id);
      const decreasedOnThisRevision = revision.previous_revision_price == null ||
        BigInt(revision.price_egp) < BigInt(revision.previous_revision_price);
      const priceDrop = decreasedOnThisRevision && candidate.notify_price_drops && candidate.previous_price != null &&
        candidate.previous_period === revision.rent_period && qualifiesPriceDrop(revision.price_egp, candidate.previous_price);
      if (type !== 'property.published' && !priceDrop) continue;
      eligible.push(candidate.id);
    }
    if(type==='property.updated' && matches.length) await db.query(`
      UPDATE saved_search_deliveries d SET revision_id=$3, price_at_send=$4, rent_period=$5
      FROM saved_search_mail m,saved_searches s WHERE d.saved_search_id=ANY($1::uuid[]) AND d.property_id=$2 AND m.id=d.mail_id
        AND s.id=d.saved_search_id AND m.status='QUEUED' AND d.filters_hash=s.filters_hash AND (
          d.trigger='NEW_MATCH' OR (d.price_at_send=$4 AND d.rent_period IS NOT DISTINCT FROM $5::text))
    `,[matches,propertyId,doc.revisionId,revision.price_egp,revision.rent_period]);
    const trigger=type==='property.published'?'NEW_MATCH':'PRICE_DROP';
    const key=trigger==='NEW_MATCH'?propertyId:propertyId+':'+doc.revisionId;
    if(eligible.length) await db.query(`
      WITH candidates AS MATERIALIZED (
        SELECT s.* FROM saved_searches s WHERE s.id=ANY($1::uuid[]) AND NOT EXISTS (
          SELECT 1 FROM saved_search_deliveries d WHERE d.saved_search_id=s.id AND d.trigger=$2
            AND d.dedupe_key=$3 AND d.channel='EMAIL')
      ), mail AS (
        INSERT INTO saved_search_mail (saved_search_id,group_key,available_at)
        SELECT id,CASE WHEN frequency='DAILY' THEN 'daily:'||(statement_timestamp() AT TIME ZONE 'Africa/Cairo')::date::text ELSE $4 END,
          CASE WHEN frequency='DAILY' THEN (((statement_timestamp() AT TIME ZONE 'Africa/Cairo')::date+1)+time '08:00') AT TIME ZONE 'Africa/Cairo'
          ELSE statement_timestamp() END FROM candidates ORDER BY id
        ON CONFLICT(saved_search_id,group_key) DO UPDATE SET group_key=EXCLUDED.group_key
        RETURNING id,saved_search_id,status
      ), deliveries AS (
        INSERT INTO saved_search_deliveries(saved_search_id,user_id,property_id,revision_id,mail_id,trigger,dedupe_key,price_at_send,rent_period,filters_hash)
        SELECT s.id,s.user_id,$5,$6,m.id,$2,$3,$7,$8,s.filters_hash FROM candidates s JOIN mail m ON m.saved_search_id=s.id
        WHERE m.status='QUEUED' RETURNING mail_id,saved_search_id
      )
      INSERT INTO outbox_events(id,event,aggregate_id,payload)
      SELECT mail_id,'saved_search.delivery_requested',saved_search_id,jsonb_build_object('schemaVersion',1,'mailId',mail_id)
      FROM deliveries ON CONFLICT(id) DO NOTHING
    `,[eligible,trigger,key,trigger+':'+key,propertyId,doc.revisionId,revision.price_egp,revision.rent_period]);
    return page.rows.length===200?page.rows.at(-1)?.id:null;
}
