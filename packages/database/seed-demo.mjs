import {randomUUID} from 'node:crypto';
import {hash} from '@node-rs/argon2';
import pg from 'pg';

if (process.env.NODE_ENV === 'production') {
  throw new Error('Refusing to run local demo seed in production.');
}

const connectionString = process.env.DATABASE_URL
  || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev';

/**
 * Seeds realistic, idempotent demo Egyptian real-estate listings (6 SALE + 6 RENT)
 * and a local development ADMIN account into PostgreSQL so local development
 * immediately displays live published properties and supports Admin console sign-in.
 */
const DEMO_USER_ID = '01990000-0000-7000-8000-000000000100';
const DEMO_USER_EMAIL = 'demo-lister@makani.local';
const DEMO_ADMIN_ID = '01990000-0000-7000-8000-000000000001';
const DEMO_ADMIN_EMAIL = (process.env.DEMO_ADMIN_EMAIL || 'admin.demo@makani.local').trim().toLowerCase();
const DEMO_ADMIN_PASSWORD = process.env.DEMO_ADMIN_PASSWORD || 'MakaniAdmin!2026';
const ARGON_OPTIONS = {memoryCost: 19456, timeCost: 2, parallelism: 1};

/** @param {pg.PoolClient} client @param {string} govSlug @param {string} [citySlug] @param {string} [districtSlug] */
async function resolveArea(client, govSlug, citySlug, districtSlug) {
  const gov = await client.query('SELECT id, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM governorates WHERE slug = $1 LIMIT 1', [govSlug]);
  if (!gov.rowCount) return null;
  const govId = gov.rows[0].id;
  let cityId = null;
  let districtId = null;
  let lat = Number(gov.rows[0].lat) || 30.0444;
  let lng = Number(gov.rows[0].lng) || 31.2357;

  if (citySlug) {
    const city = await client.query(
      'SELECT id, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM cities WHERE governorate_id = $1 AND slug = $2 LIMIT 1',
      [govId, citySlug],
    );
    if (city.rowCount) {
      cityId = city.rows[0].id;
      if (city.rows[0].lat) lat = Number(city.rows[0].lat);
      if (city.rows[0].lng) lng = Number(city.rows[0].lng);
    }
  }
  if (!cityId) {
    const fallbackCity = await client.query(
      'SELECT id, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM cities WHERE governorate_id = $1 ORDER BY id LIMIT 1',
      [govId],
    );
    if (!fallbackCity.rowCount) return null;
    cityId = fallbackCity.rows[0].id;
    if (fallbackCity.rows[0].lat) lat = Number(fallbackCity.rows[0].lat);
    if (fallbackCity.rows[0].lng) lng = Number(fallbackCity.rows[0].lng);
  }
  if (districtSlug) {
    const dist = await client.query(
      'SELECT id, ST_Y(center::geometry) AS lat, ST_X(center::geometry) AS lng FROM districts WHERE city_id = $1 AND slug = $2 LIMIT 1',
      [cityId, districtSlug],
    );
    if (dist.rowCount) {
      districtId = dist.rows[0].id;
      if (dist.rows[0].lat) lat = Number(dist.rows[0].lat);
      if (dist.rows[0].lng) lng = Number(dist.rows[0].lng);
    }
  }
  const areaIds = districtId ? [govId, cityId, districtId] : [govId, cityId];
  return {govId, cityId, districtId, areaIds, lat, lng};
}

const DEMO_LISTINGS = [
  {
    n: 1, ref: 'EG-20001', purpose: 'SALE', catSlug: 'apartments',
    gov: 'cairo', city: 'new-cairo', district: 'fifth-settlement',
    title: 'شقة فاخرة للبيع في التجمع الخامس — 3 غرف نوم بتشطيب سوبر لوكس',
    description: 'شقة مميزة بمساحة 185 متر في قلب التجمع الخامس بالقرب من شارع التسعين والجامعة الأمريكية، 3 غرف نوم، 2 حمام، مطبخ مفتوح وتراس واسع.',
    priceEgp: '5800000', payment: 'INSTALLMENTS', areaSqm: 185, bedrooms: 3, bathrooms: 2, finishing: 'SUPER_LUX', furnishing: 'UNFURNISHED',
    lat: 30.0112, lng: 31.4918,
  },
  {
    n: 2, ref: 'EG-20002', purpose: 'SALE', catSlug: 'villas',
    gov: 'giza', city: 'sheikh-zayed', district: null,
    title: 'فيلا مستقلة للبيع في الشيخ زايد بحديقة خاصة وحمام سباحة',
    description: 'فيلا مستقلة بمساحة مباني 380 متر في موقع هادئ بالشيخ زايد، 5 غرف نوم، 4 حمامات، جراج خاص وتصميم معماري عصري.',
    priceEgp: '18500000', payment: 'CASH', areaSqm: 380, bedrooms: 5, bathrooms: 4, finishing: 'SUPER_LUX', furnishing: 'SEMI_FURNISHED',
    lat: 30.0448, lng: 30.9852,
  },
  {
    n: 3, ref: 'EG-20003', purpose: 'SALE', catSlug: 'duplexes',
    gov: 'cairo', city: 'maadi', district: null,
    title: 'دوبلكس واسع للبيع في المعادي الجديدة بمدخل خاص وحديقة',
    description: 'دوبلكس أرضي وأول بمساحة 260 متر في المعادي الجديدة، 4 غرف نوم، 3 حمامات، حديقة 70 متر، قريب من كافة الخدمات والمدارس الدولية.',
    priceEgp: '7900000', payment: 'CASH', areaSqm: 260, bedrooms: 4, bathrooms: 3, finishing: 'FULLY_FINISHED', furnishing: 'UNFURNISHED',
    lat: 29.9694, lng: 31.2791,
  },
  {
    n: 4, ref: 'EG-20004', purpose: 'SALE', catSlug: 'chalets',
    gov: 'matrouh', city: 'new-alamein', district: null,
    title: 'شاليه للبيع في الساحل الشمالي — العلمين الجديدة بإطلالة بحر',
    description: 'شاليه 135 متر بتشطيب كامل في العلمين الجديدة، غرفتان نوم، 2 حمام، تراس بإطلالة مفتوحة على اللاجون والبحر، استلام فوري.',
    priceEgp: '6400000', payment: 'INSTALLMENTS', areaSqm: 135, bedrooms: 2, bathrooms: 2, finishing: 'SUPER_LUX', furnishing: 'FURNISHED',
    lat: 30.8415, lng: 28.9482,
  },
  {
    n: 5, ref: 'EG-20005', purpose: 'SALE', catSlug: 'offices',
    gov: 'cairo', city: 'new-cairo', district: 'fifth-settlement',
    title: 'مكتب إداري للبيع في شارع التسعين الشمالي — التجمع الخامس',
    description: 'مقر إداري مرخص بمساحة 120 متر في مول إداري حديث على شارع التسعين الشمالي، تشطيب كامل بالتكييف المركزي وموقف سيارات.',
    priceEgp: '9200000', payment: 'INSTALLMENTS', areaSqm: 120, bedrooms: null, bathrooms: 2, finishing: 'FULLY_FINISHED', furnishing: 'UNFURNISHED',
    lat: 30.0258, lng: 31.4821,
  },
  {
    n: 6, ref: 'EG-20006', purpose: 'SALE', catSlug: 'apartments',
    gov: 'alexandria', city: 'smouha', district: null,
    title: 'شقة للبيع في سموحة الإسكندرية على شارع رئيسي — 160 متر',
    description: 'شقة مشمسة في سموحة بمساحة 160 متر، 3 غرف نوم، 2 حمام، ريسبشن 3 قطع، برج حديث بمدخل فندقي ومصعدين وأمن 24 ساعة.',
    priceEgp: '4200000', payment: 'CASH', areaSqm: 160, bedrooms: 3, bathrooms: 2, finishing: 'FULLY_FINISHED', furnishing: 'UNFURNISHED',
    lat: 31.2156, lng: 29.9421,
  },
  {
    n: 7, ref: 'EG-20007', purpose: 'RENT', catSlug: 'apartments',
    gov: 'cairo', city: 'new-cairo', district: 'fifth-settlement',
    title: 'شقة مفروشة بالكامل للإيجار الشهري في التجمع الخامس',
    description: 'شقة فاخرة مفروشة بأثاث عصري وأجهزة كاملة بالتجمع الخامس، 3 غرف نوم، 2 حمام، تكييفات بالكامل، قريبة من كايرو فيستيفال سيتي.',
    priceEgp: '28000', rentPeriod: 'MONTHLY', rentContract: 'NEW_LAW', areaSqm: 175, bedrooms: 3, bathrooms: 2, finishing: 'SUPER_LUX', furnishing: 'FURNISHED',
    lat: 30.0176, lng: 31.4485,
  },
  {
    n: 8, ref: 'EG-20008', purpose: 'RENT', catSlug: 'apartments',
    gov: 'giza', city: 'sheikh-zayed', district: null,
    title: 'شقة للإيجار الشهري في الشيخ زايد — كمبوند هادئ بحديقة',
    description: 'شقة نصف مفروشة بمساحة 155 متر في الشيخ زايد، 3 غرف نوم ومطبخ جاهز وتكييفات، أمن وحراسة 24 ساعة وموقف سيارات مغطى.',
    priceEgp: '22000', rentPeriod: 'MONTHLY', rentContract: 'NEW_LAW', areaSqm: 155, bedrooms: 3, bathrooms: 2, finishing: 'FULLY_FINISHED', furnishing: 'SEMI_FURNISHED',
    lat: 30.0361, lng: 30.9964,
  },
  {
    n: 9, ref: 'EG-20009', purpose: 'RENT', catSlug: 'chalets',
    gov: 'matrouh', city: 'new-alamein', district: null,
    title: 'شاليه مصيفي مفروش للإيجار اليومي في الساحل الشمالي',
    description: 'شاليه صيفي فاخر مفروش بالكامل للإيجار اليومي، غرفتان نوم، تكييف، شاطئ خاص وحمامات سباحة، مناسب للعائلات.',
    priceEgp: '3500', rentPeriod: 'DAILY', rentContract: 'NEW_LAW', isSeasonal: true, areaSqm: 115, bedrooms: 2, bathrooms: 2, finishing: 'SUPER_LUX', furnishing: 'FURNISHED',
    lat: 30.8352, lng: 28.9571,
  },
  {
    n: 10, ref: 'EG-20010', purpose: 'RENT', catSlug: 'apartments',
    gov: 'cairo', city: 'nasr-city', district: null,
    title: 'شقة واسعة للإيجار في مدينة نصر بالقرب من عباس العقاد',
    description: 'شقة بمساحة 150 متر غير مفروشة في موقع حيوي بمدينة نصر، 3 غرف نوم، 2 حمام، دور خامس بأسانسير وغاز طبيعي.',
    priceEgp: '14500', rentPeriod: 'MONTHLY', rentContract: 'NEW_LAW', areaSqm: 150, bedrooms: 3, bathrooms: 2, finishing: 'FULLY_FINISHED', furnishing: 'UNFURNISHED',
    lat: 30.0561, lng: 31.3392,
  },
  {
    n: 11, ref: 'EG-20011', purpose: 'RENT', catSlug: 'villas',
    gov: 'giza', city: '6th-of-october', district: null,
    title: 'فيلا توين هاوس للإيجار الشهري في 6 أكتوبر بتشطيب فاخر',
    description: 'توين هاوس بمساحة 290 متر في 6 أكتوبر، 4 غرف نوم، حديقة خاصة ومطبخ أمريكي مجهز، قريب من مول العرب والمدارس الدولية.',
    priceEgp: '48000', rentPeriod: 'MONTHLY', rentContract: 'NEW_LAW', areaSqm: 290, bedrooms: 4, bathrooms: 3, finishing: 'SUPER_LUX', furnishing: 'SEMI_FURNISHED',
    lat: 29.9721, lng: 30.9412,
  },
  {
    n: 12, ref: 'EG-20012', purpose: 'RENT', catSlug: 'shops',
    gov: 'cairo', city: 'heliopolis', district: null,
    title: 'محل تجاري للإيجار في مصر الجديدة على شارع تجاري رئيسي',
    description: 'محل تجاري بمساحة 85 متر بواجهة زجاجية عريضة في مصر الجديدة، مناسب لكافيه أو معرض أو صيدلية، عداد كهرباء تجاري.',
    priceEgp: '38000', rentPeriod: 'MONTHLY', rentContract: 'NEW_LAW', areaSqm: 85, bedrooms: null, bathrooms: 1, finishing: 'FULLY_FINISHED', furnishing: 'UNFURNISHED',
    lat: 30.0912, lng: 31.3245,
  },
];

const pool = new pg.Pool({connectionString, connectionTimeoutMillis: 5000});

try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Ensure demo verified lister exists
    await client.query(`
      INSERT INTO users (id, email, phone_e164, phone_verified_at, email_verified_at, full_name, role, status, lister_type, is_verified_badge, trusted_publisher)
      VALUES ($1, $2, '+201099990001', now(), now(), 'مكاني للعقارات المعتمدة', 'LISTER', 'ACTIVE', 'OWNER', true, true)
      ON CONFLICT (id) DO UPDATE SET status = 'ACTIVE', deleted_at = NULL, role = 'LISTER', is_verified_badge = true
    `, [DEMO_USER_ID, DEMO_USER_EMAIL]);

    // 2. Ensure local demo ADMIN account exists with a valid Argon2id hash and ACTIVE status
    const adminPasswordHash = await hash(DEMO_ADMIN_PASSWORD, ARGON_OPTIONS);
    const existingAdmin = await client.query(
      'SELECT id FROM users WHERE email = $1 AND deleted_at IS NULL LIMIT 1',
      [DEMO_ADMIN_EMAIL],
    );
    if (existingAdmin.rowCount) {
      await client.query(`
        UPDATE users
        SET password_hash = $2,
            role = 'ADMIN',
            status = 'ACTIVE',
            deleted_at = NULL,
            email_verified_at = COALESCE(email_verified_at, now()),
            updated_at = now()
        WHERE id = $1
      `, [existingAdmin.rows[0].id, adminPasswordHash]);
    } else {
      await client.query(`
        INSERT INTO users (id, email, password_hash, email_verified_at, full_name, role, status)
        VALUES ($1, $2, $3, now(), 'مدير المنصة التجريبي', 'ADMIN', 'ACTIVE')
      `, [DEMO_ADMIN_ID, DEMO_ADMIN_EMAIL, adminPasswordHash]);
    }

    const {rows: catRows} = await client.query('SELECT id, slug FROM categories');
    const catBySlug = new Map(catRows.map(r => [r.slug, r.id]));

    let seeded = 0;
    for (const item of DEMO_LISTINGS) {
      const catId = catBySlug.get(item.catSlug) ?? catBySlug.get('apartments');
      if (!catId) continue;
      const area = await resolveArea(client, item.gov, item.city ?? undefined, item.district ?? undefined);
      if (!area) continue;

      const pad = String(item.n).padStart(12, '0');
      const propId = `01990000-0000-7000-8000-${pad}`;
      const revId = `01990000-0000-7000-9000-${pad}`;
      const expiresAt = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();

      const publicLocation = {
        precision: 'APPROXIMATE',
        areaIds: area.areaIds,
        point: {lat: item.lat, lng: item.lng},
      };
      const content = {
        title: item.title,
        description: item.description,
        priceEgp: item.priceEgp,
        areaSqm: item.areaSqm,
        ...(item.payment ? {payment: item.payment} : {}),
        ...(item.rentPeriod ? {rentPeriod: item.rentPeriod} : {}),
        ...(item.rentContract ? {rentContract: item.rentContract} : {}),
        ...(item.isSeasonal ? {isSeasonal: true} : {}),
        location: {
          governorateId: area.govId,
          cityId: area.cityId,
          ...(area.districtId ? {districtId: area.districtId} : {}),
          precision: 'APPROXIMATE',
          pin: {lat: item.lat, lng: item.lng},
        },
        attributes: {
          ...(item.bedrooms !== null ? {bedrooms: item.bedrooms} : {}),
          ...(item.bathrooms !== null ? {bathrooms: item.bathrooms} : {}),
          ...(item.finishing ? {finishingType: item.finishing} : {}),
          ...(item.furnishing ? {furnishing: item.furnishing} : {}),
        },
        amenities: [1, 2],
      };

      const existing = await client.query('SELECT id, live_revision_id FROM properties WHERE id = $1 OR ref = $2', [propId, item.ref]);
      if (existing.rowCount) {
        await client.query(`
          UPDATE properties
          SET status = 'PUBLISHED', expires_at = $2
          WHERE id = $1
        `, [existing.rows[0].id, expiresAt]);
        if (existing.rows[0].live_revision_id) {
          await client.query(`
            UPDATE property_revisions
            SET content = $2::jsonb, public_location = $3::jsonb
            WHERE id = $1
          `, [existing.rows[0].live_revision_id, JSON.stringify(content), JSON.stringify(publicLocation)]);
        }
        seeded++;
        continue;
      }

      // Insert as DRAFT first, then revision, then publish cleanly so FK constraints are satisfied
      await client.query(`
        INSERT INTO properties (id, owner_id, ref, category_id, purpose, status, version)
        VALUES ($1, $2, $3, $4, $5, 'DRAFT', 2)
      `, [propId, DEMO_USER_ID, item.ref, catId, item.purpose]);

      await client.query(`
        INSERT INTO property_revisions (id, property_id, state, content, public_location, price_egp, rent_period, content_hash)
        VALUES ($1, $2, 'APPROVED', $3::jsonb, $4::jsonb, $5::bigint, $6, $7)
      `, [revId, propId, JSON.stringify(content), JSON.stringify(publicLocation), item.priceEgp, item.rentPeriod ?? null, `demo-seed-${item.ref}`]);

      await client.query(`
        UPDATE properties
        SET status = 'PUBLISHED', live_revision_id = $2, expires_at = $3
        WHERE id = $1
      `, [propId, revId, expiresAt]);

      const projection = {
        propertyId: propId,
        ref: item.ref,
        revisionId: revId,
        version: 2,
        purpose: item.purpose,
        categoryId: catId,
        title: item.title,
        description: item.description,
        location: publicLocation,
        priceEgp: item.priceEgp,
        ...(item.rentPeriod ? {rentPeriod: item.rentPeriod} : {}),
        images: [],
        canonicalPath: {ar: `/ar/property/${item.ref}`, en: `/en/property/${item.ref}`},
        expiresAt,
      };
      await client.query(`
        INSERT INTO property_publication (property_id, version, projection, expires_at)
        VALUES ($1, 2, $2::jsonb, $3)
        ON CONFLICT (property_id) DO UPDATE SET version = EXCLUDED.version, projection = EXCLUDED.projection, expires_at = EXCLUDED.expires_at
      `, [propId, JSON.stringify(projection), expiresAt]);

      const eventId = randomUUID();
      await client.query(`
        INSERT INTO outbox_events (id, event, aggregate_id, payload)
        VALUES ($1, 'property.published', $2, $3::jsonb)
      `, [eventId, propId, JSON.stringify({
        schemaVersion: 1,
        eventId,
        type: 'property.published',
        occurredAt: new Date().toISOString(),
        propertyId: propId,
        version: 2,
        projection,
      })]);

      seeded++;
    }

    await client.query('COMMIT');
    console.log(JSON.stringify({seededDemoListings: seeded, listerEmail: DEMO_USER_EMAIL, adminEmail: DEMO_ADMIN_EMAIL}));
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
