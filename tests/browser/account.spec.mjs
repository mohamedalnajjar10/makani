import {randomBytes, randomInt, randomUUID} from 'node:crypto';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import {expect, test} from '@playwright/test';

test('Arabic web account registers, verifies its phone, and upgrades with HttpOnly session cookies', async ({page}) => {
  const email = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  await page.goto('http://127.0.0.1:3100/ar');
  await page.getByRole('link', {name: 'حسابي'}).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByRole('tab', {name: 'إنشاء حساب جديد'}).click();
  const register = page.locator('form').filter({has: page.getByRole('button', {name: 'إنشاء حساب'})});
  await register.getByLabel('الاسم الكامل').fill('حساب اختبار');
  await register.getByLabel('البريد الإلكتروني').fill(email);
  await register.getByLabel('كلمة المرور').fill(password);
  await register.getByRole('button', {name: 'إنشاء حساب'}).click();
  await expect(register.getByRole('status')).toHaveText('تم حفظ التغيير');

  await page.getByRole('tab', {name: 'تسجيل الدخول'}).click();
  const login = page.locator('form').filter({has: page.getByRole('button', {name: 'تسجيل الدخول'})});
  await login.getByLabel('البريد الإلكتروني').fill(email);
  await login.getByLabel('كلمة المرور').fill(password);
  await login.getByRole('button', {name: 'تسجيل الدخول'}).click();
  await expect(page.getByText('حساب اختبار')).toBeVisible();
  const profile = page.locator('form').filter({has: page.getByRole('button', {name: 'حفظ الاسم'})});
  await profile.getByLabel('الاسم الكامل').fill('حساب اختبار محدث');
  await profile.getByRole('button', {name: 'حفظ الاسم'}).click();
  await expect(profile.getByRole('status')).toHaveText('تم حفظ التغيير');
  await expect(page.getByText('حساب اختبار محدث', {exact: true})).toBeVisible();
  const session = (await page.context().cookies()).filter(cookie => ['makani_access', 'makani_refresh'].includes(cookie.name));
  expect(session).toHaveLength(2);
  expect(session.every(cookie => cookie.httpOnly && cookie.sameSite === 'Lax')).toBe(true);
  const phone = `+2012${randomInt(100000000).toString().padStart(8, '0')}`;
  await page.getByLabel('رقم الهاتف المصري').fill(phone);
  await page.getByRole('button', {name: 'إرسال رمز التوثيق'}).click();
  await expect(page.getByRole('button', {name: 'توثيق الهاتف'})).toBeVisible();
  await expect.poll(async () => (await page.context().cookies()).some(cookie => cookie.name === 'makani_phone_challenge')).toBe(true);
  const challenge = (await page.context().cookies()).find(cookie => cookie.name === 'makani_phone_challenge');
  if (!challenge) throw new Error('Missing verification challenge cookie');
  const fixture = fork('apps/api/test-support/browser-otp.mjs', [challenge.value], {stdio: ['ignore', 'ignore', 'ignore', 'ipc']});
  const received = await Promise.race([
    once(fixture, 'message').then(([message]) => message),
    once(fixture, 'exit').then(() => { throw new Error('Local OTP adapter exited before delivering the code'); }),
  ]);
  await page.getByLabel('رمز التوثيق').fill(received.code);
  await page.getByRole('button', {name: 'توثيق الهاتف'}).click();
  await page.getByRole('button', {name: 'الترقية إلى مُعلن'}).click();
  await expect(page.getByText('· مُعلن')).toBeVisible();
  await page.getByRole('button', {name: 'تسجيل الخروج'}).click();
  await expect(page.getByRole('button', {name: 'تسجيل الدخول'})).toBeVisible();

  await login.getByLabel('البريد الإلكتروني').fill(email);
  await login.getByLabel('كلمة المرور').fill(password);
  await login.getByRole('button', {name: 'تسجيل الدخول'}).click();
  await page.getByRole('tab', {name: 'الأمان والجلسات'}).click();
  await page.getByLabel('أؤكد أنني أريد حذف حسابي').check();
  await page.getByRole('button', {name: 'حذف حسابي'}).click();
  await expect(page.getByRole('button', {name: 'تسجيل الدخول'})).toBeVisible();
  expect((await page.context().cookies()).filter(cookie => ['makani_access', 'makani_refresh'].includes(cookie.name))).toEqual([]);
});
