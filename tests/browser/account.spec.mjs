import {randomBytes, randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';

test('Arabic web account registers, signs in and stores its session in HttpOnly cookies', async ({page}) => {
  const email = `${randomUUID()}@example.test`;
  const password = randomBytes(24).toString('base64url');
  await page.goto('http://127.0.0.1:3100/ar');
  await page.getByRole('link', {name: 'حسابي'}).click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const register = page.locator('form').filter({has: page.getByRole('button', {name: 'إنشاء حساب'})});
  await register.getByLabel('الاسم الكامل').fill('حساب اختبار');
  await register.getByLabel('البريد الإلكتروني').fill(email);
  await register.getByLabel('كلمة المرور').fill(password);
  await register.getByRole('button', {name: 'إنشاء حساب'}).click();
  await expect(register.getByRole('status')).toHaveText('تم حفظ التغيير');

  const login = page.locator('form').filter({has: page.getByRole('button', {name: 'تسجيل الدخول'})});
  await login.getByLabel('البريد الإلكتروني').fill(email);
  await login.getByLabel('كلمة المرور').fill(password);
  await login.getByRole('button', {name: 'تسجيل الدخول'}).click();
  await expect(page.getByText('حساب اختبار')).toBeVisible();
  const session = (await page.context().cookies()).filter(cookie => ['makani_access', 'makani_refresh'].includes(cookie.name));
  expect(session).toHaveLength(2);
  expect(session.every(cookie => cookie.httpOnly && cookie.sameSite === 'Lax')).toBe(true);
  await page.getByRole('button', {name: 'تسجيل الخروج'}).click();
  await expect(page.getByRole('button', {name: 'تسجيل الدخول'})).toBeVisible();
});
