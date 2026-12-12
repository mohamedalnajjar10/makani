import {expect,test} from '@playwright/test';

test('Local information pages link to account controls and keep drafts out of search', async ({page}) => {
  await page.goto('http://127.0.0.1:3100/ar/about');
  await expect(page.getByRole('heading', {name: 'عن مكاني'})).toBeVisible();
  await page.getByRole('link', {name: 'الخصوصية', exact: true}).click();
  await expect(page.getByText('مسودة للمراجعة المحلية')).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, nofollow');
  await expect(page.getByRole('link', {name: 'إعدادات الحساب'})).toHaveAttribute('href', '/ar/account');
  await page.goto('http://127.0.0.1:3100/en/contact');
  await expect(page.getByRole('heading', {name: 'Contact Makani'})).toBeVisible();
  const missing = await page.goto('http://127.0.0.1:3100/en/nonexistent-category');
  expect(missing?.status()).toBe(404);
  await expect(page.getByRole('heading', {name: 'Page not found'})).toBeVisible();
});
const apps = [
  {port: 3100, ar: 'مكاني', en: 'Makani'},
  {port: 3101, ar: 'إدارة مكاني', en: 'Makani administration'}
];
for (const {port, ar, en} of apps) {
  test('locale and direction on '+port,async ({page})=>{
    await page.goto('http://127.0.0.1:'+port);
    await expect(page.getByRole('heading',{name:ar,exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir','rtl');
    await page.goto('http://127.0.0.1:'+port+'/en');
    await expect(page.getByRole('heading',{name:en,exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  });
}
