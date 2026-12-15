import {randomBytes,randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {readFile} from 'node:fs/promises';
import {expect,test} from '@playwright/test';
import pg from 'pg';
import sharp from 'sharp';

const api='http://127.0.0.1:3102/v1';
const web='http://127.0.0.1:3100';
const run=promisify(execFile);
const db=new pg.Pool({connectionString:process.env.DATABASE_URL||'postgres://makani:makani_dev@127.0.0.1:15432/makani_dev',allowExitOnIdle:true});

/** @param {import('@playwright/test').APIRequestContext} request @param {'LISTER'|'ADMIN'} role */
async function account(request,role) {
  const email=randomUUID()+'@example.test';
  const password=randomBytes(24).toString('base64url');
  const address='fd00::'+randomBytes(2).toString('hex')+':'+randomBytes(2).toString('hex');
  const headers={'x-forwarded-for':address,'idempotency-key':randomUUID()};
  const register=await request.post(api+'/auth/register',{headers,data:{email,password,fullName:'حساب اختبار العقارات'}});
  expect(register.status()).toBe(201);
  const {id}=await register.json();
  await db.query("UPDATE users SET role=$2::user_role,phone_verified_at=CASE WHEN $2::user_role='LISTER' THEN now() END WHERE id=$1",[id,role]);
  const login=await request.post(api+'/auth/login',{headers,data:{email,password}});
  expect(login.status()).toBe(200);
  return login.json();
}

test('Arabic lister completes the 4-step wizard with inline validation and a visitor only sees the approved property and photos',async({page,request,browser})=>{
  test.setTimeout(90_000);
  /** @type {string[]} */
  const consoleErrors=[];
  /** @type {string[]} */
  const pageErrors=[];
  page.on('console',msg=>{if(msg.type()==='error') consoleErrors.push(msg.text());});
  page.on('pageerror',err=>pageErrors.push(String(err)));
  await run(process.execPath,['apps/api/src/property-worker.mjs','--init-storage']);
  const owner=await account(request,'LISTER');
  const reviewer=await account(request,'ADMIN');
  await page.context().addCookies([{name:'makani_access',value:owner.accessToken,url:web,httpOnly:true,sameSite:'Lax'}]);
  await page.goto(web+'/ar/lister/dashboard');
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await page.getByRole('link',{name:'إضافة إعلان'}).click();
  await page.getByRole('radio',{name:'للإيجار'}).check();
  await page.getByRole('radio',{name:'شقق',exact:true}).check();
  await page.getByRole('button',{name:'حفظ ومتابعة'}).click();
  await expect(page.getByRole('heading',{name:'الموقع',exact:true})).toBeVisible();
  const draftUrl=page.url().split('?')[0];
  const id=draftUrl.split('/').at(-2);
  const listing=api+'/me/properties/'+id;
  const ownerHeaders={authorization:'Bearer '+owner.accessToken};
  const adminHeaders={authorization:'Bearer '+reviewer.accessToken};
  const initial=await (await request.get(listing,{headers:ownerHeaders})).json();
  const publicUrl=web+'/ar/property/'+initial.ref;

  // Inline validation blocks advancing Step 2 without location
  await page.getByRole('button',{name:'حفظ ومتابعة'}).click();
  await expect(page.getByText('يرجى اختيار المحافظة أولاً.')).toBeVisible();

  await page.getByLabel('المحافظة').selectOption({label:'القاهرة'});
  await expect.poll(()=>page.getByLabel('المدينة').locator('option').count()).toBeGreaterThan(1);
  await page.getByLabel('المدينة').selectOption({index:1});
  await page.getByRole('button',{name:'حفظ ومتابعة'}).click();

  // Step 3: Details & Price unified in one clean step with inline validation
  await expect(page.getByRole('heading',{name:'التفاصيل والسعر',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'حفظ ومتابعة'}).click();
  await expect(page.getByText('يرجى إدخال مساحة صحيحة أكبر من 0.')).toBeVisible();

  await page.getByLabel('المساحة بالمتر المربع').fill('105');
  await page.getByLabel('غرف النوم').fill('2');
  await page.getByLabel('السعر بالجنيه المصري').fill('12500');
  await page.getByLabel('فترة الإيجار').selectOption('MONTHLY');
  await page.getByRole('button',{name:'حفظ ومتابعة'}).click();

  // Step 4: Photos, Title/Description & Live Readiness Review
  await expect(page.getByRole('heading',{name:'الصور والنشر',exact:true})).toBeVisible();
  const first=await sharp({create:{width:510,height:380,channels:3,background:'#a39a85'}}).jpeg().toBuffer();
  const second=await readFile(new URL('../../apps/api/test-support/property-hevc.heic',import.meta.url));
  await page.getByLabel('الصور',{exact:true}).setInputFiles([
    {name:'living-room.jpg',mimeType:'image/jpeg',buffer:first},
    {name:'bedroom.heic',mimeType:'application/octet-stream',buffer:second},
  ]);
  await expect(page.getByRole('button',{name:'أخّر الصورة'}).first()).toBeEnabled();
  await run(process.execPath,['apps/api/src/property-worker.mjs','--once']);
  await expect(page.getByText('صورة الغلاف · جاهزة')).toBeVisible();
  const originalOrder=await page.getByRole('img',{name:/صورة العقار/}).evaluateAll(images=>images.map(image=>image.getAttribute('src')));
  await page.locator('li[draggable="true"]').first().dragTo(page.locator('li[draggable="true"]').nth(1));
  await expect(page.getByRole('img',{name:'صورة العقار 1'})).toHaveAttribute('src',originalOrder[1]??'');
  await page.getByRole('button',{name:'قدّم الصورة'}).nth(1).click();
  await page.getByRole('button',{name:'حفظ المسودة'}).click();
  await expect(page.getByText('تم حفظ المسودة')).toBeVisible();
  const saved=await (await request.get(listing,{headers:ownerHeaders})).json();
  expect(saved.editor.photos).toHaveLength(2);
  const cover=await page.getByRole('img',{name:'صورة العقار 1'}).getAttribute('src');
  expect(new URL(cover??'').pathname).toContain(saved.editor.photos[0]);

  // Reload resumes directly on Step 4 with photos preserved
  await page.goto(draftUrl);
  await expect(page.getByRole('heading',{name:'الصور والنشر',exact:true})).toBeVisible();
  await expect(page.getByText('صورة الغلاف · جاهزة')).toBeVisible();
  expect(new URL(await page.getByRole('img',{name:'صورة العقار 1'}).getAttribute('src')??'').pathname).toContain(saved.editor.photos[0]);

  // Inline validation prevents submitting without Arabic title/description
  await page.getByRole('button',{name:'إرسال للمراجعة'}).click();
  await expect(page.getByText('العنوان يجب أن يكون 5 أحرف على الأقل.')).toBeVisible();

  const title='شقة مفروشة للاختبار في القاهرة';
  await page.getByLabel('العنوان بالعربية').fill(title);
  await page.getByLabel('الوصف',{exact:true}).fill('شقة اختبار مفروشة في القاهرة مع غرفتين ومساحة مناسبة.');
  await page.getByRole('button',{name:'إرسال للمراجعة'}).click();
  await expect(page.getByRole('link',{name:title})).toBeVisible();
  await page.getByRole('link',{name:title}).click();
  await expect(page.getByRole('heading',{name:'معاينة خاصة للنسخة قيد المراجعة'})).toBeVisible();
  await expect(page.getByRole('img',{name:/صورة العقار/})).toHaveCount(2);
  expect(consoleErrors).toEqual([]);
  expect(pageErrors).toEqual([]);

  const visitor=await browser.newPage();
  try {
    await visitor.goto(draftUrl);
    await expect(visitor.getByRole('heading',{name:'معاينة خاصة للنسخة قيد المراجعة'})).toHaveCount(0);
    await expect(visitor.getByRole('img',{name:/صورة العقار/})).toHaveCount(0);
    expect((await visitor.goto(publicUrl))?.status()).toBe(404);
    const pending=await (await request.get(listing,{headers:ownerHeaders})).json();
    const imagePath=web+'/listing-media/'+pending.editor.photos[0]+'/lg';
    expect((await request.get(imagePath)).status()).toBe(404);
    const admin=api+'/admin/properties/'+id;
    const decision={revisionId:pending.editor.id,version:pending.version,decision:'APPROVE'};
    expect((await request.post(admin+'/revisions/'+decision.revisionId+'/lock',{headers:adminHeaders,data:{version:decision.version}})).status()).toBe(201);
    expect((await request.post(admin+'/review',{headers:adminHeaders,data:decision})).status()).toBe(201);
    expect((await visitor.goto(publicUrl))?.status()).toBe(200);
    await expect(visitor.getByRole('heading',{name:title})).toBeVisible();
    await visitor.goto(publicUrl+'/approved-listing');
    await expect(visitor).toHaveURL(publicUrl);
    await expect(visitor.getByRole('img')).toHaveCount(2);
    await expect.poll(()=>visitor.getByRole('img').first().evaluate(image=>/** @type {HTMLImageElement} */ (image).naturalWidth)).toBeGreaterThan(0);

    const published=await (await request.get(listing,{headers:ownerHeaders})).json();
    const rented=await request.post(listing+'/actions',{headers:ownerHeaders,data:{version:published.version,action:'RENTED'}});
    expect(rented.status()).toBe(201);
    expect((await visitor.goto(publicUrl))?.status()).toBe(410);
    await expect(visitor.getByRole('heading',{name:'تم التأجير'})).toBeVisible();
    await expect(visitor.getByRole('img')).toHaveCount(0);
    const rentedState=await rented.json();
    const relisted=await request.post(listing+'/actions',{headers:ownerHeaders,data:{version:rentedState.version,action:'RELIST'}});
    expect(relisted.status()).toBe(201);
    expect((await visitor.goto(publicUrl))?.status()).toBe(200);
    const visible=await relisted.json();
    await db.query("UPDATE properties SET expires_at=now()-interval '1 minute' WHERE id=$1",[id]);
    expect((await visitor.goto(publicUrl))?.status()).toBe(410);
    await expect(visitor.getByRole('heading',{name:'منتهي'})).toBeVisible();
    expect((await request.get(imagePath)).status()).toBe(404);
    const renewed=await request.post(listing+'/actions',{headers:ownerHeaders,data:{version:visible.version,action:'RENEW'}});
    expect(renewed.status()).toBe(201);
    expect((await visitor.goto(publicUrl))?.status()).toBe(200);
    const withdrawn=await request.post(listing+'/actions',{headers:ownerHeaders,data:{version:(await renewed.json()).version,action:'WITHDRAW'}});
    expect(withdrawn.status()).toBe(201);
    expect((await visitor.goto(publicUrl))?.status()).toBe(410);
    await expect(visitor.getByRole('heading',{name:'الإعلان غير متاح'})).toBeVisible();
    expect((await request.get(imagePath)).status()).toBe(404);
  } finally {await visitor.close();}
});
