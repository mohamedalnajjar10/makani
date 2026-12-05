import {expect,test} from '@playwright/test';
for (const [port,ar,en] of [[3100,'مكاني','Makani'],[3101,'إدارة مكاني','Makani administration']]) {
  test('locale and direction on '+port,async ({page})=>{
    await page.goto('http://127.0.0.1:'+port);
    await expect(page.getByRole('heading',{name:ar,exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir','rtl');
    await page.goto('http://127.0.0.1:'+port+'/en');
    await expect(page.getByRole('heading',{name:en,exact:true})).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('dir','ltr');
  });
}
