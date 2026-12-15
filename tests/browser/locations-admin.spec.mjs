import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {expect, test} from '@playwright/test';

const fixture = promisify(execFile);

test('Arabic admin can create and deactivate a location through the generated client', async ({page, request}) => {
  /** @type {string[]} */
  const consoleErrors = [];
  /** @type {string[]} */
  const pageErrors = [];
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', err => pageErrors.push(String(err)));
  const email = `browser-admin-${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  const districtId = String(randomInt(1000000000, 2000000000));
  const slug = `browser-district-${districtId}`;
  const registration = await request.post('http://127.0.0.1:3102/v1/auth/register', {
    data: {email, password, fullName: 'Curator fixture'}, headers: {'idempotency-key': randomUUID()},
  });
  expect(registration.status()).toBe(201);
  const {id} = await registration.json();
  /** @param {'grant' | 'cleanup'} action */
  const prepare = (action) => fixture(process.execPath, ['apps/api/test-support/browser-admin.mjs', action, id, districtId]);

  try {
    await prepare('grant');
    await page.goto('http://127.0.0.1:3101/ar');
    await expect(page).toHaveURL('http://127.0.0.1:3101/ar/commerce');
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
    await page.getByLabel('البريد الإلكتروني').fill(email);
    await page.getByLabel('كلمة المرور').fill(password);
    await page.getByRole('button', {name: 'تسجيل الدخول'}).click();
    await expect(page.getByRole('link', {name: 'إدارة المواقع'})).toBeVisible();
    expect(consoleErrors).toEqual([]);
    await page.getByRole('link', {name: 'إدارة المواقع'}).click();
    const editor = page.locator('form').filter({has: page.getByRole('button', {name: 'حفظ الموقع'})});
    await editor.getByLabel('نوع الموقع').selectOption('district');
    async function fillLocation() {
      await editor.getByLabel('معرّف السجل').fill(districtId);
      await editor.getByLabel('معرّف الرابط').fill(slug);
      await editor.getByLabel('الاسم بالعربية').fill('حي اختبار الواجهة');
      await editor.getByLabel('الاسم بالإنجليزية').fill(slug);
      await editor.getByLabel('معرّف الموقع التابع له').fill('17');
    }
    await fillLocation();
    await page.getByRole('button', {name: 'حفظ الموقع'}).click();
    await expect(editor.getByRole('status')).toHaveText('تم حفظ التغيير');

    const url = `http://127.0.0.1:3102/v1/locations/autocomplete?q=${slug}`;
    expect((await (await request.get(url)).json())[0]?.slug).toBe(slug);
    await fillLocation();
    await editor.getByLabel('الظهور').selectOption('false');
    await page.getByRole('button', {name: 'حفظ الموقع'}).click();
    await expect.poll(async () => (await request.get(url)).json()).toEqual([]);
    expect(consoleErrors.filter(e => /hydration|encType|method|action/i.test(e))).toEqual([]);
    expect(pageErrors).toEqual([]);
  } finally {
    await prepare('cleanup');
  }
});
