import {createHash, randomBytes, randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';
import pg from 'pg';

const api = 'http://127.0.0.1:3102/v1';
const adminUrl = 'http://127.0.0.1:3101';
const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  allowExitOnIdle: true,
});

/** @param {import('@playwright/test').APIRequestContext} request @param {'LISTER' | 'ADMIN' | 'MODERATOR'} role */
async function createStaffOrLister(request, role) {
  const email = `mod-test-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const address = 'fd00::' + randomBytes(2).toString('hex') + ':' + randomBytes(2).toString('hex');
  const headers = {'x-forwarded-for': address, 'idempotency-key': randomUUID()};
  const register = await request.post(`${api}/auth/register`, {
    headers,
    data: {email, password, fullName: `اختبار ${role}`},
  });
  expect(register.status()).toBe(201);
  const {id} = await register.json();
  await db.query(
    "UPDATE users SET role=$2::user_role, phone_verified_at=CASE WHEN $2::user_role='LISTER' THEN now() END WHERE id=$1",
    [id, role],
  );
  const login = await request.post(`${api}/auth/login`, {headers, data: {email, password}});
  expect(login.status()).toBe(200);
  const tokens = await login.json();
  return {id, email, password, ...tokens};
}

/**
 * Seeds a realistic submitted listing (`PENDING_REVIEW`, READY photo) directly in PostgreSQL
 * for isolated moderation review UI testing.
 * @param {string} ownerId
 */
async function createSubmittedProperty(ownerId) {
  const {rows: [cat]} = await db.query("SELECT id FROM categories WHERE slug = 'apartments' AND is_active LIMIT 1");
  const {rows: [city]} = await db.query(
    "SELECT c.id AS city_id, g.id AS gov_id FROM cities c JOIN governorates g ON g.id = c.governorate_id WHERE g.slug = 'cairo' AND c.is_active LIMIT 1",
  );
  const ref = `EG-${Math.floor(800000 + Math.random() * 190000)}`;
  const propId = randomUUID();
  const revId = randomUUID();
  const mediaId = randomUUID();
  const content = {
    title: 'شقة اختبار المراجعة في القاهرة الجديدة',
    description: 'شقة تجريبية للتحقق من تدفق حجز المراجعة والاعتماد الآمن في لوحة الإدارة.',
    priceEgp: '3500000',
    areaSqm: 140,
    payment: 'CASH',
    rentPeriod: null,
    location: {
      governorateId: city.gov_id,
      cityId: city.city_id,
      precision: 'APPROXIMATE',
      pin: {lat: 30.02, lng: 31.48},
    },
    attributes: {bedrooms: 3, floor: 3},
    amenities: [],
  };
  const publicLocation = {
    precision: 'APPROXIMATE',
    areaIds: [city.gov_id, city.city_id],
    point: {lat: 30.02, lng: 31.48},
  };
  const contentHash = createHash('sha256').update(JSON.stringify([content, [mediaId]])).digest('hex');

  await db.query(
    "INSERT INTO properties (id, owner_id, ref, category_id, purpose, status, version) VALUES ($1, $2, $3, $4, 'SALE', 'DRAFT', 2)",
    [propId, ownerId, ref, cat.id],
  );
  await db.query(
    "INSERT INTO property_revisions (id, property_id, state, content, public_location, price_egp, rent_period, content_hash) VALUES ($1, $2, 'SUBMITTED', $3::jsonb, $4::jsonb, 3500000, NULL, $5)",
    [revId, propId, JSON.stringify(content), JSON.stringify(publicLocation), contentHash],
  );
  await db.query(
    "INSERT INTO media_assets (id, property_id, owner_id, uploaded_for, sha256, mime, bytes, status, blurhash) VALUES ($1, $2, $3, $4, $5, 'image/jpeg', 12000, 'READY', 'L6PZfSi_.AyE_3t7t7R**0o#DgR4')",
    [mediaId, propId, ownerId, revId, randomBytes(32).toString('hex')],
  );
  await db.query(
    'INSERT INTO revision_media (revision_id, media_id, sort_order) VALUES ($1, $2, 0)',
    [revId, mediaId],
  );
  await db.query(
    "UPDATE properties SET status = 'PENDING_REVIEW', editor_id = $2 WHERE id = $1",
    [propId, revId],
  );
  return {propId, revId, ref};
}

test('moderation review enforces REASON_REQUIRED, respects REVIEW_LOCKED, and safely auto-locks on approval', async ({page, request}) => {
  test.setTimeout(60_000);
  /** @type {string[]} */
  const consoleErrors = [];
  /** @type {string[]} */
  const pageErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => pageErrors.push(String(err)));

  const owner = await createStaffOrLister(request, 'LISTER');
  const reviewer = await createStaffOrLister(request, 'ADMIN');
  const otherModerator = await createStaffOrLister(request, 'MODERATOR');
  const {propId, revId} = await createSubmittedProperty(owner.id);

  try {
    await page.context().addCookies([
      {name: 'makani_staff_access', value: reviewer.accessToken, url: adminUrl, httpOnly: true, sameSite: 'Lax'},
      {name: 'makani_staff_refresh', value: reviewer.refreshToken, url: adminUrl, httpOnly: true, sameSite: 'Lax'},
    ]);

    const reviewPath = `${adminUrl}/ar/moderation/${propId}`;
    await page.goto(reviewPath);
    await expect(page.getByRole('button', {name: 'اعتمد'})).toBeVisible();

    // 1. Rejecting without a reason shows specific REASON_REQUIRED message
    await page.getByRole('button', {name: 'ارفض'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/moderation/${propId}\\?error=REASON_REQUIRED$`));
    await expect(page.locator('main').getByRole('alert')).toHaveText(
      'يرجى كتابة سبب واضح أو اختيار سبب جاهز قبل رفض الإعلان أو طلب التعديل.',
    );

    // 2. Requesting changes without a reason also shows REASON_REQUIRED
    await page.getByRole('button', {name: 'اطلب تعديلًا'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/moderation/${propId}\\?error=REASON_REQUIRED$`));

    // 3. Manual lock button shows clear lease status banner (?leased=1)
    await page.getByRole('button', {name: 'احجز المراجعة لعشر دقائق'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/moderation/${propId}\\?leased=1$`));
    await expect(page.locator('main').getByRole('status')).toHaveText('المراجعة محجوزة لك لمدة 10 دقائق ويمكنك اتخاذ القرار الآن.');

    // 4. Replace lock with another moderator's active 10-minute lock -> Approve must fail cleanly with REVIEW_LOCKED
    await db.query('DELETE FROM moderation_locks WHERE revision_id = $1', [revId]);
    const otherLock = await request.post(`${api}/admin/properties/${propId}/revisions/${revId}/lock`, {
      headers: {authorization: `Bearer ${otherModerator.accessToken}`},
      data: {version: 2},
    });
    expect(otherLock.status()).toBe(201);

    await page.getByRole('button', {name: 'اعتمد'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/moderation/${propId}\\?error=REVIEW_LOCKED$`));
    await expect(page.locator('main').getByRole('alert')).toHaveText(
      'هذا الإعلان محجوز حالياً للمراجعة من قِبل مشرف آخر. يرجى المحاولة بعد انتهاء الحجز.',
    );

    // Confirm listing was NOT approved while locked by another moderator
    const {rows: [stillPending]} = await db.query('SELECT status FROM properties WHERE id = $1', [propId]);
    expect(stillPending.status).toBe('PENDING_REVIEW');

    // 4. Release the other moderator's lock so NO lock exists -> clicking Approve safely auto-locks and publishes
    await db.query('DELETE FROM moderation_locks WHERE revision_id = $1', [revId]);

    await page.getByRole('button', {name: 'اعتمد'}).click();
    await expect(page).toHaveURL(`${adminUrl}/ar/moderation`);

    const {rows: [published]} = await db.query('SELECT status, live_revision_id FROM properties WHERE id = $1', [propId]);
    expect(published.status).toBe('PUBLISHED');
    expect(published.live_revision_id).toBe(revId);

    // Ensure zero React 19 form/hydration/worker console errors
    expect(consoleErrors.filter(e => /hydration|encType|method|worker/i.test(e))).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await db.query('DELETE FROM moderation_locks WHERE revision_id = $1', [revId]).catch(() => {});
    await db.query('DELETE FROM moderation_decisions WHERE property_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM property_publication WHERE property_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM outbox_events WHERE aggregate_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM property_status_history WHERE property_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM revision_media WHERE revision_id = $1', [revId]).catch(() => {});
    await db.query('UPDATE properties SET editor_id = NULL, live_revision_id = NULL WHERE id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM media_assets WHERE property_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM property_revisions WHERE property_id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM properties WHERE id = $1', [propId]).catch(() => {});
    await db.query('DELETE FROM audit_logs WHERE actor_id = ANY($1::uuid[])', [[owner.id, reviewer.id, otherModerator.id]]).catch(() => {});
    await db.query('DELETE FROM sessions WHERE user_id = ANY($1::uuid[])', [[owner.id, reviewer.id, otherModerator.id]]).catch(() => {});
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[owner.id, reviewer.id, otherModerator.id]]).catch(() => {});
  }
});
