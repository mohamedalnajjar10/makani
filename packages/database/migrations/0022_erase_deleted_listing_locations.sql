SET LOCAL lock_timeout = '3s';--> statement-breakpoint
UPDATE property_revisions r
SET public_location=NULL, content=(r.content #- '{location,pin}') #- '{location,address}'
FROM properties p JOIN users u ON u.id=p.owner_id
WHERE p.id=r.property_id AND u.status='DELETED' AND u.deleted_at IS NOT NULL
  AND (r.public_location IS NOT NULL OR r.content#>'{location,pin}' IS NOT NULL OR r.content#>'{location,address}' IS NOT NULL);
--> statement-breakpoint
UPDATE property_publication pp SET projection=NULL
FROM properties p JOIN users u ON u.id=p.owner_id
WHERE p.id=pp.property_id AND u.status='DELETED' AND u.deleted_at IS NOT NULL AND pp.projection IS NOT NULL;
--> statement-breakpoint
UPDATE outbox_events o SET payload=jsonb_set(jsonb_set(o.payload,
  '{projection,location,point}','null'),'{projection,location,precision}','"AREA_ONLY"')
FROM properties p JOIN users u ON u.id=p.owner_id
WHERE p.id=o.aggregate_id AND u.status='DELETED' AND u.deleted_at IS NOT NULL
  AND o.event IN ('property.published','property.updated')
  AND o.payload#>>'{projection,location,precision}'='EXACT';
