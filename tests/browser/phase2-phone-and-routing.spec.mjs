import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';
import pg from 'pg';

const api = 'http://127.0.0.1:3102/v1';
const web = 'http://127.0.0.1:3100';
const db = new pg.Pool({
  connectionString: process.env.DATABASE_URL || 'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',
  allowExitOnIdle: true,
});

/**
 * @param {import('@playwright/test').APIRequestContext} request
 * @param {{role: 'SEEKER' | 'LISTER', verifiedPhone: boolean}} opts
 */
async function createUser(request, {role, verifiedPhone}) {
  const email = `p2-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const phone = `+2010${randomInt(10000000, 99999999)}`;
  const ip = `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
  const res = await request.post(`${api}/auth/register`, {
    headers: {'x-forwarded-for': ip, 'idempotency-key': randomUUID()},
    data: {email, password, fullName: `اختبار مرحلة 2 ${role}`},
  });
  expect(res.status()).toBe(201);
  const {id} = await res.json();
  if (role === 'LISTER' || verifiedPhone) {
    await db.query(
      `UPDATE users
       SET role = $2::user_role,
           phone_e164 = CASE WHEN $3::boolean THEN $4 ELSE phone_e164 END,
           phone_verified_at = CASE WHEN $3::boolean THEN now() ELSE NULL END,
           lister_type = CASE WHEN $2::user_role = 'LISTER' THEN 'OWNER'::lister_type ELSE lister_type END
       WHERE id = $1`,
      [id, role, verifiedPhone, phone],
    );
  }
  return {id, email, password, phone};
}

/** @param {string} ownerId */
async function seedPublishedListing(ownerId) {
  const propId = randomUUID();
  const revId = randomUUID();
  const ref = `EG-${randomInt(500000, 899999)}7`;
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
    title: `شقة اختبار معاينة ${ref}`,
    description: 'شقة منشورة لاختبار نموذج طلب المعاينة وتطبيع أرقام الهواتف المصرية بدون +20.',
    priceEgp: '3200000',
    areaSqm: 135,
    payment: 'CASH',
    location: {governorateId: area.gov_id, cityId: area.city_id, precision: 'APPROXIMATE', pin: {lat: 30.02, lng: 31.48}},
    attributes: {bedrooms: 3, bathrooms: 2, finishingType: 'SUPER_LUX', furnishing: 'UNFURNISHED'},
    amenities: [1],
  };

  await db.query(
    "INSERT INTO properties (id, owner_id, ref, category_id, purpose, status, version) VALUES ($1, $2, $3, $4, 'SALE', 'DRAFT', 2)",
    [propId, ownerId, ref, cat.id],
  );
  await db.query(
    `INSERT INTO property_revisions (id, property_id, state, content, public_location, price_egp, content_hash)
     VALUES ($1, $2, 'APPROVED', $3::jsonb, $4::jsonb, 3200000, $5)`,
    [revId, propId, JSON.stringify(content), JSON.stringify(publicLocation), `p2-test-${ref}`],
  );
  await db.query(
    "UPDATE properties SET status = 'PUBLISHED', live_revision_id = $2, expires_at = $3 WHERE id = $1",
    [propId, revId, expiresAt],
  );
  return {id: propId, ref};
}

/** @param {import('@playwright/test').Page} page @param {string} email @param {string} password */
async function signInOnAccountPage(page, email, password) {
  const loginForm = page.locator('form').filter({has: page.getByRole('button', {name: 'تسجيل الدخول'})});
  await loginForm.getByLabel('البريد الإلكتروني').fill(email);
  await loginForm.getByLabel('كلمة المرور').fill(password);
  await loginForm.getByRole('button', {name: 'تسجيل الدخول'}).click();
}

/** Returns a unique synthetic IPv6 address for rate-limit isolation across parallel tests. */
function testIp() {
  return `fd00::${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`;
}

test('Viewing request form accepts local Egyptian phone without +20 and shows clear Arabic error for invalid phone', async ({browser, request}) => {
  test.setTimeout(90_000);
  const owner = await createUser(request, {role: 'LISTER', verifiedPhone: true});
  const seeker = await createUser(request, {role: 'SEEKER', verifiedPhone: false});
  const listing = await seedPublishedListing(owner.id);
  const ctx = await browser.newContext({extraHTTPHeaders: {'x-forwarded-for': testIp()}});

  try {
    const page = await ctx.newPage();
    await page.goto(`${web}/ar/account`);
    await signInOnAccountPage(page, seeker.email, seeker.password);
    await expect(page.getByText('اختبار مرحلة 2 SEEKER')).toBeVisible();

    await page.goto(`${web}/ar/property/${listing.ref}`);
    await page.locator('summary', {hasText: 'اطلب معاينة'}).click();

    const future = new Date(Date.now() + 3 * 86_400_000);
    const pad = (/** @type {number} */ n) => String(n).padStart(2, '0');
    const slotValue = `${future.getUTCFullYear()}-${pad(future.getUTCMonth() + 1)}-${pad(future.getUTCDate())}T14:00`;

    await page.getByLabel('المواعيد المقترحة 1').fill(slotValue);
    // Reject invalid non-Egyptian / invalid prefix inline with clear Arabic error while preserving slot value
    await page.getByLabel('هاتفك للتواصل').fill('01312345678');
    await page.getByRole('button', {name: 'اطلب معاينة'}).click();
    await expect(page.locator('main [role="alert"]')).toContainText('رقم الهاتف المصري غير صحيح');
    await expect(page).toHaveURL(`${web}/ar/property/${listing.ref}`);
    await expect(page.getByLabel('المواعيد المقترحة 1')).toHaveValue(slotValue);

    // Accept natural local Egyptian mobile format with spaces & dashes (no +20 required!)
    await page.getByLabel('هاتفك للتواصل').fill('010 1234-5678');
    await page.getByRole('button', {name: 'اطلب معاينة'}).click();
    await expect(page).toHaveURL(new RegExp(`/ar/viewings/[0-9a-f-]+$`));
    await expect(page.getByRole('link', {name: '+201012345678'})).toBeVisible();
  } finally {
    await ctx.close();
    await db.query('DELETE FROM lead_events WHERE property_id = $1', [listing.id]).catch(() => {});
    await db.query('DELETE FROM viewing_requests WHERE property_id = $1', [listing.id]).catch(() => {});
    await db.query("UPDATE properties SET status = 'DRAFT', live_revision_id = NULL, expires_at = NULL WHERE id = $1", [listing.id]).catch(() => {});
    await db.query('DELETE FROM property_revisions WHERE property_id = $1', [listing.id]).catch(() => {});
    await db.query('DELETE FROM properties WHERE id = $1', [listing.id]).catch(() => {});
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [[owner.id, seeker.id]]).catch(() => {});
  }
});

test('Add Property CTA routes guest via returnUrl, eligible lister directly, and seeker through inline onboarding', async ({browser, request}) => {
  test.setTimeout(90_000);
  const eligibleLister = await createUser(request, {role: 'LISTER', verifiedPhone: true});
  const unverifiedSeeker = await createUser(request, {role: 'SEEKER', verifiedPhone: false});
  const verifiedSeeker = await createUser(request, {role: 'SEEKER', verifiedPhone: true});

  try {
    // 1. Guest clicks "أضف عقارك" -> login with returnUrl -> lands directly on /lister/properties/new
    const guestCtx = await browser.newContext({extraHTTPHeaders: {'x-forwarded-for': testIp()}});
    try {
      const page = await guestCtx.newPage();
      await page.goto(`${web}/ar`);
      await page.getByRole('link', {name: 'أضف عقارك'}).first().click();
      await expect(page).toHaveURL(/\/ar\/account\?returnUrl=%2Far%2Flister%2Fproperties%2Fnew$/);
      await signInOnAccountPage(page, eligibleLister.email, eligibleLister.password);
      await expect(page).toHaveURL(`${web}/ar/lister/properties/new`);
      await expect(page.getByRole('heading', {name: 'إضافة إعلان'})).toBeVisible();

      // Already logged-in eligible LISTER clicking "أضف عقارك" from Home goes straight to /lister/properties/new
      await page.goto(`${web}/ar`);
      await page.getByRole('link', {name: 'أضف عقارك'}).first().click();
      await expect(page).toHaveURL(`${web}/ar/lister/properties/new`);
      await expect(page.getByRole('heading', {name: 'إضافة إعلان'})).toBeVisible();
    } finally {
      await guestCtx.close();
    }

    // 2. Signed-in SEEKER without verified phone -> stays in /lister/properties/new with focused Step 1 OTP card
    const unverifiedCtx = await browser.newContext({extraHTTPHeaders: {'x-forwarded-for': testIp()}});
    try {
      const page = await unverifiedCtx.newPage();
      await page.goto(`${web}/ar/account`);
      await signInOnAccountPage(page, unverifiedSeeker.email, unverifiedSeeker.password);
      await expect(page.getByText('اختبار مرحلة 2 SEEKER')).toBeVisible();

      await page.goto(`${web}/ar`);
      await page.getByRole('link', {name: 'أضف عقارك'}).first().click();
      await expect(page).toHaveURL(`${web}/ar/lister/properties/new`);
      await expect(page.getByRole('heading', {name: 'خطوة سريعة قبل إضافة عقارك'})).toBeVisible();
      await expect(page.getByLabel('رقم الهاتف المصري')).toBeVisible();

      // Invalid phone shows clear Arabic error inline
      await page.getByLabel('رقم الهاتف المصري').fill('01912345678');
      await page.getByRole('button', {name: 'إرسال رمز التوثيق'}).click();
      await expect(page.locator('main [role="alert"]')).toContainText('رقم الهاتف المصري غير صحيح');
    } finally {
      await unverifiedCtx.close();
    }

    // 3. Signed-in SEEKER with verified phone -> stays in /lister/properties/new with inline Step 2 upgrade,
    //    and clicking upgrade immediately unlocks the Add Property form in place!
    const verifiedCtx = await browser.newContext({extraHTTPHeaders: {'x-forwarded-for': testIp()}});
    try {
      const page = await verifiedCtx.newPage();
      await page.goto(`${web}/ar/account`);
      await signInOnAccountPage(page, verifiedSeeker.email, verifiedSeeker.password);
      await expect(page.getByText('اختبار مرحلة 2 SEEKER')).toBeVisible();

      await page.goto(`${web}/ar`);
      await page.getByRole('link', {name: 'أضف عقارك'}).first().click();
      await expect(page).toHaveURL(`${web}/ar/lister/properties/new`);
      await expect(page.getByRole('heading', {name: 'خطوة سريعة قبل إضافة عقارك'})).toBeVisible();
      await expect(page.getByRole('button', {name: 'الترقية إلى مُعلن'})).toBeVisible();

      await page.getByRole('button', {name: 'الترقية إلى مُعلن'}).click();
      await expect(page).toHaveURL(`${web}/ar/lister/properties/new`);
      await expect(page.getByRole('heading', {name: 'إضافة إعلان'})).toBeVisible();
    } finally {
      await verifiedCtx.close();
    }
  } finally {
    await db.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [
      [eligibleLister.id, unverifiedSeeker.id, verifiedSeeker.id],
    ]).catch(() => {});
  }
});
