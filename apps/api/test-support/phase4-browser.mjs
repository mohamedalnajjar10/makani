import assert from 'node:assert/strict';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from '@playwright/test';
import pg from 'pg';
import {currentStaffCode} from './staff-totp.mjs';

/** @param {string|undefined} override @param {number} fallback */
function localhost(override,fallback) {
  const port=Number(override??fallback);
  if(!Number.isInteger(port)||port<1024||port>65535) throw new Error('Invalid Phase 4 application port');
  return 'http://127.0.0.1:'+port;
}
const web=localhost(process.env.PHASE4_WEB_PORT,4300),admin=localhost(process.env.PHASE4_ADMIN_PORT,4301);
const api=localhost(process.env.PHASE4_API_PORT,4302)+'/v1';
const output=process.env.PHASE4_SCREENSHOTS;
const database=process.env.DATABASE_URL;
if(!database||new URL(database).host!=='127.0.0.1:35432') {
  throw new Error('Use the isolated Phase 4 database on loopback port 35432');
}

/** @param {import('playwright').Page} page @param {string} name */
async function capture(page,name) {
  if(!output) return;
  await mkdir(output,{recursive:true});
  await page.screenshot({path:join(output,'phase4-'+name+'.png'),fullPage:true});
}

test('Saved-search, viewing, staff activation and compound consultation in the browser',async()=>{
  const pool=new pg.Pool({connectionString:database});
  const users=/** @type {string[]} */ ([]);
  let propertyId='';
  const compound=randomInt(1500000000,2000000000),slug='phase4-browser-'+randomUUID();
  let browser;
  /** @param {'SEEKER'|'LISTER'|'ADMIN'} role */
  async function account(role) {
    const email=randomUUID()+'@example.test',password=randomBytes(24).toString('base64url');
    const post=(/** @type {string} */ path,/** @type {unknown} */ body)=>fetch(api+path,{method:'POST',
      headers:{'content-type':'application/json','idempotency-key':randomUUID()},body:JSON.stringify(body)});
    const registered=await post('/auth/register',{email,password,fullName:'Synthetic '+role});
    assert.equal(registered.status,201);
    const {id}=await registered.json();
    users.push(id);
    await pool.query('UPDATE users SET role=$2 WHERE id=$1',[id,role]);
    if(role==='LISTER') await pool.query('UPDATE users SET phone_e164=$2,phone_verified_at=now() WHERE id=$1',
      [id,'+2015'+String(randomInt(100000000)).padStart(8,'0')]);
    const login=await post('/auth/login',{email,password});
    assert.equal(login.status,200);
    return {id,token:(await login.json()).accessToken};
  }
  try {
    const seeker=await account('SEEKER'),lister=await account('LISTER'),manager=await account('ADMIN');
    const {rows:[draft]}=await pool.query("INSERT INTO properties(owner_id,category_id,purpose) VALUES ($1,1,'SALE') RETURNING id,ref",[lister.id]);
    propertyId=draft.id;
    const {rows:[revision]}=await pool.query(`INSERT INTO property_revisions(property_id,state,content,public_location,price_egp)
      VALUES ($1,'APPROVED',$2,$3,2400000) RETURNING id`,
      [draft.id,{title:'Cairo apartment',description:'Synthetic viewing listing',rentPeriod:null},
        {precision:'AREA_ONLY',areaIds:[1,17],point:null}]);
    await pool.query("UPDATE properties SET status='PUBLISHED',live_revision_id=$2,expires_at=now()+interval '12 hours' WHERE id=$1",[draft.id,revision.id]);
    await pool.query(`INSERT INTO compounds(id,city_id,slug,name_ar,name_en,developer_name)
      VALUES ($1,17,$2,'كمبوند تجريبي','Synthetic compound','Synthetic developer')`,[compound,slug]);
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--renderer-process-limit=1','--disable-gpu']});
    const context=await browser.newContext({viewport:{width:1200,height:820}});
    const use=(/** @type {string} */ token)=>context.addCookies([{name:'makani_access',value:token,url:web,httpOnly:true}]);
    await use(seeker.token);
    await context.addCookies([{name:'makani_staff_access',value:manager.token,url:admin,httpOnly:true}]);
    const page=await context.newPage();
    page.setDefaultTimeout(35000);
    /** @param {string} url */
    async function navigate(url) {
      for(let attempt=1;attempt<=4;attempt++) {
        try {
          await page.goto(url,{timeout:65000,waitUntil:'domcontentloaded'});
          await page.waitForLoadState('networkidle');
          return;
        } catch(error) {
          if(attempt===4) throw error;
          await new Promise(resolve=>setTimeout(resolve,1000));
        }
      }
    }

    await navigate(web+'/en/search?q=Cairo+apartment');
    await page.getByText('Save this search',{exact:true}).first().click();
    await page.getByLabel('Search name',{exact:true}).fill('Cairo homes');
    await page.getByRole('button',{name:'Save this search',exact:true}).click();
    await page.getByText('Cairo homes',{exact:true}).first().waitFor();
    await capture(page,'saved-search-en');
    await navigate(web+'/en/property/'+draft.ref);
    await page.getByText('Request a viewing',{exact:true}).first().click();
    const format=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo',dateStyle:'short',timeStyle:'short'});
    for(let slot=1;slot<=3;slot++) {
      await page.getByLabel('Proposed times '+slot).fill(format.format(new Date(Date.now()+slot*3600000)).replace(' ','T'));
    }
    await page.getByLabel('Your contact phone').fill('+201100000005');
    await page.getByRole('button',{name:'Request a viewing',exact:true}).click();
    await page.getByRole('heading',{name:'Viewing requested'}).waitFor();
    const detail=page.url();
    await use(lister.token);
    await navigate(web+'/en/lister/leads');
    await page.getByRole('link',{name:draft.ref,exact:true}).first().click();
    await page.getByRole('radio').nth(1).check();
    await page.getByRole('button',{name:'Confirm time'}).click();
    await page.getByRole('heading',{name:'Viewing confirmed'}).waitFor();
    await capture(page,'viewing-lister-en');
    await use(seeker.token);
    await navigate(detail.replace('/en/','/ar/'));
    await page.getByRole('heading',{name:'تم تأكيد المعاينة'}).waitFor();
    await capture(page,'viewing-seeker-ar');

    await use(lister.token);
    await navigate(web+'/en/packages');
    const basic=page.locator('section').getByRole('heading',{name:'Basic',exact:true}).locator('..');
    await basic.locator('summary').click();
    const agency='Synthetic '+slug.slice(-8);
    await basic.getByLabel('Contact phone').fill('+201100000006');
    await basic.getByLabel('Agency name').fill(agency);
    await basic.getByRole('button',{name:'Request activation'}).click();
    await page.getByRole('status').filter({hasText:'Makani received your request.'}).waitFor();
    await navigate(admin+'/en/commerce');
    await page.getByRole('button',{name:'Set up authenticator'}).click();
    const secret=await page.locator('code').textContent();
    assert(secret);
    await page.getByLabel('Authenticator code').fill(currentStaffCode(secret));
    await page.getByRole('button',{name:'Verify code'}).click();
    await page.getByRole('link',{name:'Plan requests'}).click();
    await page.getByText(agency,{exact:true}).locator('..').getByRole('button',{name:'Activate plan'}).click();
    await page.getByRole('status').filter({hasText:'Activated'}).waitFor();
    await capture(page,'admin-plan-en');
    await navigate(web+'/en/lister/plans');
    await page.getByText('Active listings · 1 / 10',{exact:true}).waitFor();
    await capture(page,'lister-quota-en');

    await context.clearCookies({name:'makani_access'});
    await navigate(web+'/en/compounds/'+slug);
    const lead='Synthetic lead '+slug.slice(-8);
    await page.getByLabel('Name',{exact:true}).fill(lead);
    await page.getByLabel('Contact phone').fill('+201100000007');
    await page.getByLabel('Budget in EGP').fill('2350000');
    await page.getByLabel('Unit type').fill('Apartment');
    await page.getByRole('button',{name:'Request a consultation'}).click();
    await page.getByText('Makani received your request.').waitFor();
    await capture(page,'compound-en');
    await navigate(admin+'/en/commerce/compound-leads?compoundId='+compound);
    await page.getByRole('heading',{name:lead+' · Apartment'}).waitFor();
    await capture(page,'admin-compound-en');
    const board=admin+'/v1/admin/tools/bull-board';
    const queues=await page.request.get(board+'/api/queues');
    assert.equal(queues.status(),200);
    assert.match(await queues.text(),/makani-commerce-maintenance/);
    await navigate(board);
    await page.getByText('makani-commerce-maintenance',{exact:true}).first().waitFor();
    await capture(page,'admin-queues-en');
  } finally {
    await browser?.close();
    await pool.query('DELETE FROM compound_leads WHERE compound_id=$1',[compound]);
    await pool.query('DELETE FROM compounds WHERE id=$1',[compound]);
    if(propertyId) {
      await pool.query('DELETE FROM outbox_events WHERE aggregate_id IN (SELECT id FROM viewing_requests WHERE property_id=$1)',[propertyId]);
      await pool.query('UPDATE viewing_requests SET confirmed_slot_id=NULL WHERE property_id=$1',[propertyId]);
      await pool.query('DELETE FROM viewing_requests WHERE property_id=$1',[propertyId]);
      await pool.query('DELETE FROM property_status_history WHERE property_id=$1',[propertyId]);
      await pool.query("UPDATE properties SET status='ARCHIVED',live_revision_id=NULL WHERE id=$1",[propertyId]);
      await pool.query('DELETE FROM property_revisions WHERE property_id=$1',[propertyId]);
      await pool.query('DELETE FROM properties WHERE id=$1',[propertyId]);
    }
    for(const table of ['entitlement_ledger','user_entitlements','user_plan_assignments','plan_requests','saved_searches']) {
      await pool.query('DELETE FROM '+table+' WHERE user_id=ANY($1::uuid[])',[users]);
    }
    await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
    await pool.end();
  }
});
