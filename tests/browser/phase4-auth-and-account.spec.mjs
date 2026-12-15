import {randomUUID} from 'node:crypto';
import {expect, test} from '@playwright/test';

const WEB = 'http://127.0.0.1:3100';

test.describe('Phase 4: Auth Portal & My Account Redesign', () => {
  test('Live password validation UI matches backend rules, eye toggle works, and registers cleanly without console/hydration errors', async ({browser}) => {
    const context = await browser.newContext({
      viewport: {width: 1280, height: 800},
      extraHTTPHeaders: {'x-forwarded-for': '198.51.100.41'},
    });
    const page = await context.newPage();
    /** @type {string[]} */
    const consoleErrors = [];
    /** @type {string[]} */
    const pageErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', err => pageErrors.push(String(err)));

    await page.goto(`${WEB}/ar/account`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

    // Login tab is active by default with prominent Google button & email divider
    await expect(page.getByRole('tab', {name: 'تسجيل الدخول'})).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('button', {name: 'المتابعة باستخدام Google'})).toBeVisible();
    await expect(page.getByText('أو عبر البريد الإلكتروني')).toBeVisible();

    // Switch to Register tab
    await page.getByRole('tab', {name: 'إنشاء حساب جديد'}).click();
    await expect(page.getByRole('tab', {name: 'إنشاء حساب جديد'})).toHaveAttribute('aria-selected', 'true');

    const registerForm = page.locator('form').filter({has: page.getByRole('button', {name: 'إنشاء حساب'})});
    const passwordInput = registerForm.getByLabel('كلمة المرور');
    const validationBox = registerForm.getByTestId('password-validation');
    await expect(validationBox).toBeVisible();

    // 1. Short password (< 12 chars) -> red X on minLength & field status invalid
    await passwordInput.fill('abc123');
    await expect(validationBox.locator('[data-rule="minLength"]')).toHaveAttribute('data-status', 'fail');
    await expect(validationBox.locator('[data-rule="maxLength"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="letter"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="number"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="upperOrSymbol"]')).toHaveAttribute('data-status', 'fail');
    await expect(registerForm.getByTestId('password-field-status')).toHaveAttribute('data-valid', 'false');
    await expect(registerForm.getByTestId('password-strength-label')).toHaveText('ضعيفة');

    // 2. Eye toggle reveals and hides password
    await expect(passwordInput).toHaveAttribute('type', 'password');
    await registerForm.getByRole('button', {name: 'إظهار النص'}).click();
    await expect(passwordInput).toHaveAttribute('type', 'text');
    await registerForm.getByRole('button', {name: 'إخفاء النص'}).click();
    await expect(passwordInput).toHaveAttribute('type', 'password');

    // 3. Strong password (>= 12 chars + mixed) -> all green checkmarks & strong meter
    const strongPassword = `Makani2026!${randomUUID().slice(0, 6)}`;
    const email = `phase4-${randomUUID()}@example.test`;
    await registerForm.getByLabel('الاسم الكامل').fill('سارة المنصور');
    await registerForm.getByLabel('البريد الإلكتروني').fill(email);
    await passwordInput.fill(strongPassword);

    await expect(validationBox.locator('[data-rule="minLength"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="maxLength"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="letter"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="number"]')).toHaveAttribute('data-status', 'pass');
    await expect(validationBox.locator('[data-rule="upperOrSymbol"]')).toHaveAttribute('data-status', 'pass');
    await expect(registerForm.getByTestId('password-field-status')).toHaveAttribute('data-valid', 'true');
    await expect(registerForm.getByTestId('password-strength-label')).toHaveText('قوية');

    // 4. Submit registration -> backend accepts, switch to login via CTA, and sign in
    await registerForm.getByRole('button', {name: 'إنشاء حساب'}).click();
    await expect(registerForm.getByRole('status')).toHaveText('تم حفظ التغيير');
    await registerForm.getByRole('button', {name: 'انتقل لتسجيل الدخول الآن'}).click();

    const loginForm = page.locator('form').filter({has: page.getByRole('button', {name: 'تسجيل الدخول'})});
    await loginForm.getByLabel('البريد الإلكتروني').fill(email);
    await loginForm.getByLabel('كلمة المرور').fill(strongPassword);
    await loginForm.getByRole('button', {name: 'تسجيل الدخول'}).click();

    // 5. Redesigned My Account dashboard: navigate all 5 tabs on Desktop
    await expect(page.getByText('سارة المنصور')).toBeVisible();
    await expect(page.getByRole('tab', {name: /الملف الشخصي والتوثيق/})).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('heading', {name: 'البيانات الشخصية'})).toBeVisible();

    await page.getByRole('tab', {name: /إعلاناتي وعقاراتي/}).click();
    await expect(page.getByRole('heading', {name: 'هل لديك عقار للبيع أو الإيجار؟'})).toBeVisible();

    await page.getByRole('tab', {name: /طلبات المعاينة/}).click();
    await expect(page.getByRole('heading', {name: 'طلبات المعاينة'})).toBeVisible();

    await page.getByRole('tab', {name: /المفضلة والبحث المحفوظ/}).click();
    await expect(page.getByRole('heading', {name: 'المفضلة'})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'عمليات البحث المحفوظة'})).toBeVisible();

    await page.getByRole('tab', {name: /الأمان والجلسات/}).click();
    await expect(page.getByRole('heading', {name: 'الجلسات النشطة'})).toBeVisible();
    await expect(page.getByRole('heading', {name: 'حذف الحساب'})).toBeVisible();

    // 6. Verify Mobile viewport (390x844) responsiveness and tab navigation without overflow
    await page.setViewportSize({width: 390, height: 844});
    await page.getByRole('tab', {name: /الملف الشخصي والتوثيق/}).click();
    await expect(page.getByRole('heading', {name: 'البيانات الشخصية'})).toBeVisible();
    await page.getByRole('tab', {name: /الأمان والجلسات/}).click();
    await expect(page.getByRole('heading', {name: 'الجلسات النشطة'})).toBeVisible();

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);

    await context.close();
  });
});
