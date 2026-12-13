export const publicPropertyEligibility = `p.status = 'PUBLISHED' AND p.expires_at > statement_timestamp()
  AND r.state = 'APPROVED' AND u.status = 'ACTIVE' AND u.deleted_at IS NULL`;

export const listingProjection = `
      SELECT
        jsonb_build_object('id',g.id,'slug',g.slug,'name_ar',g.name_ar,'name_en',g.name_en) AS gov, jsonb_build_object('id',ct.id,'slug',ct.slug,'name_ar',ct.name_ar,'name_en',ct.name_en) AS city, jsonb_build_object('id',d.id,'slug',d.slug,'name_ar',d.name_ar,'name_en',d.name_en) AS district, jsonb_build_object('id',co.id,'slug',co.slug,'name_ar',co.name_ar,'name_en',co.name_en) AS compound,
        ARRAY(SELECT DISTINCT alias FROM location_aliases la WHERE la.governorate_id=g.id OR la.city_id=ct.id
          OR la.district_id=d.id OR la.compound_id=co.id) AS aliases,
        p.id, p.ref AS "refCode", p.live_revision_id AS "revisionId",
        p.version AS "stateVersion", p.status, p.purpose, p.category_id AS "categoryId",
        c.slug AS "categorySlug", c.name_ar AS "categoryNameAr", c.name_en AS "categoryNameEn",
        r.content, r.public_location AS "publicLocation", r.price_egp AS "priceEgp",
        r.rent_period AS "rentPeriod",
        (${publicPropertyEligibility}) AS "isEligible",
        (u.status <> 'ACTIVE' OR u.deleted_at IS NOT NULL) AS "ownerUnavailable",
        COALESCE(a.images, '[]'::jsonb) AS images,
        EXTRACT(EPOCH FROM p.created_at)::bigint AS "publishedAt",
        u.lister_type AS "listerType",
        (u.is_verified_badge OR EXISTS (
          SELECT 1 FROM user_plan_assignments active_plan WHERE active_plan.user_id=u.id
            AND active_plan.status='ACTIVE' AND active_plan.ends_at>statement_timestamp()
            AND (active_plan.plan_snapshot->>'includesVerifiedBadge')::boolean
        )) AS "isVerifiedLister",
        EXISTS (
          SELECT 1 FROM feature_placements feature WHERE feature.property_id=p.id AND feature.status='ACTIVE'
            AND feature.starts_at<=statement_timestamp() AND feature.ends_at>statement_timestamp()
        ) AS "isFeatured"
      FROM properties p
      JOIN users u ON u.id = p.owner_id
      LEFT JOIN property_revisions r ON r.id = p.live_revision_id AND r.property_id = p.id
      JOIN categories c ON c.id = p.category_id
      LEFT JOIN governorates g ON g.id=(r.public_location#>>'{areaIds,0}')::int
      LEFT JOIN cities ct ON ct.id=(r.public_location#>>'{areaIds,1}')::int
      LEFT JOIN compounds co ON co.id=(r.content#>>'{location,compoundId}')::int AND co.city_id=ct.id
      LEFT JOIN districts d ON d.id=COALESCE((r.content#>>'{location,districtId}')::int,co.district_id,
        CASE WHEN co.id IS NULL THEN (r.public_location#>>'{areaIds,2}')::int END) AND d.city_id=ct.id
      LEFT JOIN LATERAL (
        SELECT COALESCE(jsonb_agg(jsonb_build_object('id', m.id, 'blurhash', m.blurhash)
          ORDER BY rm.sort_order), '[]'::jsonb) AS images
        FROM revision_media rm JOIN media_assets m ON m.id = rm.media_id
        WHERE rm.revision_id = r.id AND m.property_id = p.id AND m.status = 'READY' AND m.revoked_at IS NULL
      ) a ON true
`;
