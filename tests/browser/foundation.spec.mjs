import {expect,test} from '@playwright/test';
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
