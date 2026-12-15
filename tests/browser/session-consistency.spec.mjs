import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';
import pg from 'pg';

const api = 'http://127.0.0.1:3102/v1';
const web = 'http://127.0.0.1:3100';
const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  allowExitOnIdle: true,
});

/** @param {import('@playwright/test').APIRequestContext} request @param {'SEEKER' | 'LISTER'} role */
async function createVerifiedUser(request, role) {
  const email = `session-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const phone = `+2010${randomInt(10000000, 99999999)}`;
  const ip = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
  const res = await request.post(`${api}/auth/register`, {
    headers: {'x-forwarded-for': ip, 'idempotency-key': randomUUID()},
    data: {email, password, fullName: `مستخدم جلسة ${role}`},
  });
  expect(res.status()).toBe(201);
  const {id} = await res.json();
  await db.query(
    `UPDATE users
     SET role = $2::user_role,
         phone_e164 = $3,
         phone_verified_at = now(),
         lister_type = CASE WHEN $2::user_role = 'LISTER' THEN 'OWNER'::lister_type ELSE lister_type END
     WHERE id = $1`,
    [id, role, phone],
  );
  return {id, email, password, phone};
}

/** @param {string} ownerId @param {string} suffix */
async function seedPublishedListing(ownerId, suffix) {
  const propId = randomUUID();
  const revId = randomUUID();
  const ref = `EG-${randomInt(500000, 899999)}${suffix}`;
  const {rows: [area]} = await db.query(
    `SELECT g.id AS gov_id, c.id AS city_id
     FROM governorates g JOIN cities c ON c.governorate_id = g.id
     WHERE g.slug = 'cairo' ORDER BY c.id LIMIT 1`,
  );
  const {rows: [cat]} = await db.query("SELECT id FROM categories WHERE slug = 'apartments' LIMIT 1");
  const expiresAt = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
  const publicLocation = {
    precision: 'APPROXIMATE',
    areaIds: [area.gov_id, area.city_id],
    point: {lat: 30.02, lng: 31.48},
  };
  const content = {
    title: `شقة اختبار ثبات الجلسة ${ref}`,
    description: 'شقة منشورة لاختبار ثبات حالة المصادقة والتواصل وطلب المعاينة عبر صفحات العقارات.',
    priceEgp: '3500000',
    areaSqm: 140,
    payment: 'CASH',
    location: {
      governorateId: area.gov_id,
      cityId: area.city_id,
      precision: 'APPROXIMATE',
      pin: {lat: 30.02, lng: 31.48},
    },
    attributes: {bedrooms: 3, bathrooms: 2, finishingType: 'SUPER_LUX', furnishing: 'UNFURNISHED'},
    amenities: [1],
  };

  await db.query(
    "INSERT INTO properties (id, owner_id, ref, category_id, purpose, status, version) VALUES ($1, $2, $3, $4, 'SALE', 'DRAFT', 2)",
    [propId, ownerId, ref, cat.id],
  );
  await db.query(
    `INSERT INTO property_revisions (id, property_id, state, content, public_location, price_egp, content_hash)
     VALUES ($1, $2, 'APPROVED', $3::jsonb, $4::jsonb, 3500000, $5)`,
    [revId, propId, JSON.stringify(content), JSON.stringify(publicLocation), `session-test-${ref}`],
  );
  await db.query(
    "UPDATE properties SET status = 'PUBLISHED', live_revision_id = $2, expires_at = $3 WHERE id = $1",
    [propId, revId, expiresAt],
  );
  return {id: propId, ref};
}

test('session persists across Home, Search, Listings, Add Property, and Account with consistent listing auth state', async ({page, request}) => {
  test.setTimeout(90_000);
  const owner = await createVerifiedUser(request, 'LISTER');
  const seeker = await createVerifiedUser(request, 'LISTER');
  const listingA = await seedPublishedListing(owner.id, '1');
  const listingB = await seedPublishedListing(owner.id, '2');

  try {
    // 1. Visit Home, Search, and both listings while logged out to warm Router Cache
    await page.goto(`${web}/ar`);
    await expect(page.getByRole('link', {name: 'الدخول أو الترقية إلى مُعلن'})).toBeVisible();

    await page.goto(`${web}/ar/property/${listingA.ref}`);
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toBeVisible();
    await expect(page.getByRole('button', {name: 'أظهر رقم التواصل'})).toHaveCount(0);

    await page.goto(`${web}/ar/property/${listingB.ref}`);
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toBeVisible();

    // 2. Click login CTA from Listing A -> returns directly to Listing A after sign-in
    await page.goto(`${web}/ar/property/${listingA.ref}`);
    await page.getByRole('link', {name: 'سجّل الدخول للتواصل'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/account\\?returnUrl=.*${listingA.ref}`));

    const loginForm = page.locator('form').filter({has: page.getByRole('button', {name: 'تسجيل الدخول'})});
    await loginForm.getByLabel('البريد الإلكتروني').fill(seeker.email);
    await loginForm.getByLabel('كلمة المرور').fill(seeker.password);
    await loginForm.getByRole('button', {name: 'تسجيل الدخول'}).click();

    await expect(page).toHaveURL(`${web}/ar/property/${listingA.ref}`);
    await expect(page.getByRole('button', {name: 'أظهر رقم التواصل'})).toBeVisible();
    await expect(page.locator('summary', {hasText: 'اطلب معاينة'})).toBeVisible();
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toHaveCount(0);

    // Reveal advertiser phone on Listing A works consistently
    await page.getByRole('button', {name: 'أظهر رقم التواصل'}).click();
    await expect(page.getByRole('link', {name: owner.phone})).toBeVisible();

    // 3. Navigate across Listing B (previously cached while logged out), Home, Search, Add Property, Account
    await page.goto(`${web}/ar/property/${listingB.ref}`);
    await expect(page.getByRole('button', {name: 'أظهر رقم التواصل'})).toBeVisible();
    await expect(page.locator('summary', {hasText: 'اطلب معاينة'})).toBeVisible();
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toHaveCount(0);

    await page.getByRole('button', {name: 'أظهر رقم التواصل'}).click();
    await expect(page.getByRole('link', {name: owner.phone})).toBeVisible();

    // Even on an isolated test-only fixture ref, never display a false login CTA while signed in
    await page.goto(`${web}/ar/property/EG-10492`);
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toHaveCount(0);

    // Home reflects authenticated lister state (no login prompt, "أضف عقارك" routes to new property)
    await page.goto(`${web}/ar`);
    await expect(page.getByRole('link', {name: 'الدخول أو الترقية إلى مُعلن'})).toHaveCount(0);
    await expect(page.getByRole('link', {name: 'أضف عقارك'}).first()).toHaveAttribute('href', '/ar/lister/properties/new');

    // Search shows authenticated Save Search form controls instead of login link
    await page.goto(`${web}/ar/search?purpose=SALE`);
    await expect(page.locator('summary', {hasText: 'احفظ هذا البحث'})).toBeVisible();

    // Add Property is accessible without asking to sign in again
    await page.goto(`${web}/ar/lister/properties/new`);
    await expect(page.getByRole('heading', {name: 'إضافة إعلان'})).toBeVisible();

    // 4. Simulate expired access cookie (leaving only makani_refresh) and fire concurrent GETs:
    //    single-flight refresh must keep the session alive without triggering family revocation.
    const allCookies = await page.context().cookies();
    const refreshCookie = allCookies.find(c => c.name === 'makani_refresh');
    if (!refreshCookie) throw new Error('Expected makani_refresh cookie');
    await page.context().clearCookies();
    await page.context().addCookies([{
      name: 'makani_refresh',
      value: refreshCookie.value,
      url: web,
      httpOnly: true,
      sameSite: 'Lax',
    }]);

    // Trigger concurrent requests carrying the exact same makani_refresh cookie
    const concurrentStatuses = await page.evaluate(async ([refA, refB]) => {
      const responses = await Promise.all([
        fetch(`/ar/property/${refA}`, {credentials: 'include'}),
        fetch(`/ar/property/${refB}`, {credentials: 'include'}),
        fetch('/ar/search?purpose=SALE', {credentials: 'include'}),
      ]);
      return responses.map(r => r.status);
    }, [listingA.ref, listingB.ref]);
    expect(concurrentStatuses).toEqual([200, 200, 200]);

    // Session MUST still be active after concurrent refreshes!
    await page.goto(`${web}/ar/property/${listingA.ref}`);
    await expect(page.getByRole('button', {name: 'أظهر رقم التواصل'})).toBeVisible();
    await expect(page.locator('summary', {hasText: 'اطلب معاينة'})).toBeVisible();
    await expect(page.getByRole('link', {name: 'سجّل الدخول للتواصل'})).toHaveCount(0);

    await page.goto(`${web}/ar/account`);
    await expect(page.getByText(`مستخدم جلسة LISTER`)).toBeVisible();
    await expect(page.getByRole('button', {name: 'تسجيل الخروج'})).toBeVisible();
  } finally {
    await db.query('DELETE FROM contact_reveals WHERE property_id = ANY($1::uuid[])', [[listingA.id, listingB.id]]).catch(() => {});
    await db.query('DELETE FROM lead_events WHERE property_id = ANY($1::uuid[])', [[listingA.id, listingB.id]]).catch(() => {});
    await db.query('DELETE FROM outbox_events WHERE aggregate_id = ANY($1::uuid[])', [[listingA.id, listingB.id]]).catch(() => {});
    await db.query("UPDATE properties SET status = 'DRAFT', live_revision_id = NULL, expires_at = NULL WHERE id = ANY($1::uuid[])", [[listingA.id, listingB.id]]).catch(() => {});
    await db.query('DELETE FROM property_revisions WHERE property_id = ANY($1::uuid[])', [[listingA.id, listingB.id]]).catch(() => {});
    await db.query('DELETE FROM properties WHERE id = ANY($1::uuid[])', [[listingA.id, listingB.id]]).catch(() => {});
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[owner.id, seeker.id]]).catch(() => {});
  }
});
