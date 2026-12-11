import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {SponsorMetrics} from './src/modules/commerce/index.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

test('Sponsorship targeting, role authorization and interrupted counter flush',async()=>{
  process.env.AUTH_SIGNING_KEY=randomBytes(32).toString('hex');
  const app=await createApp();
  const users=/** @type {string[]} */ ([]);
  const home=randomUUID(),region=randomUUID(),batch=randomUUID();
  try {
    await app.init();
    const server=app.getHttpAdapter().getInstance();
    /** @param {string} role */
    async function account(role) {
      const email=randomUUID()+'@example.test',password=randomBytes(24).toString('base64url');
      const remoteAddress='fd04::'+randomBytes(2).toString('hex');
      const add=await server.inject({method:'POST',url:'/v1/auth/register',remoteAddress,
        headers:{'idempotency-key':randomUUID()},payload:{email,password,fullName:'Synthetic sponsorship'}});
      assert.equal(add.statusCode,201);
      users.push(add.json().id);
      await propertyPool.query('UPDATE users SET role=$2 WHERE id=$1',[add.json().id,role]);
      const login=await server.inject({method:'POST',url:'/v1/auth/login',remoteAddress,payload:{email,password}});
      assert.equal(login.statusCode,200);
      return {authorization:'Bearer '+login.json().accessToken};
    }
    const admin=await account('ADMIN'),moderator=await account('MODERATOR');
    const base='/v1/admin/sponsored-slots';
    const banner={type:'HOME_BANNER',gov:null,city:null,district:null,category:null,nameAr:'راعي اختباري',nameEn:'Synthetic sponsor',
      imageUrl:'https://example.test/sponsor.png',targetUrl:'https://example.test/sponsor',active:true,priority:12,
      startsAt:new Date(Date.now()-3600000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString()};
    const create={method:/** @type {const} */ ('PUT'),url:base+'/'+home,headers:admin,payload:banner};
    assert.equal((await server.inject({...create,headers:moderator})).statusCode,403);
    assert.equal((await server.inject(create)).statusCode,200);
    assert.equal((await server.inject({...create,url:base+'/'+region,
      payload:{...banner,type:'CATEGORY_SPONSOR',city:17,category:1}})).statusCode,200);
    const main=(await server.inject({method:'GET',url:'/v1/sponsored-slots'})).json();
    assert(main.some((/** @type {{id:string}} */ row)=>row.id===home));
    assert(!main.some((/** @type {{id:string}} */ row)=>row.id===region));
    const targeted=(await server.inject({method:'GET',url:'/v1/sponsored-slots?city=17&category=1'})).json();
    assert(targeted.some((/** @type {{id:string}} */ row)=>row.id===region));
    assert(!targeted.some((/** @type {{id:string}} */ row)=>row.id===home));
    const wrong=(await server.inject({method:'GET',url:'/v1/sponsored-slots?city=17&category=2'})).json();
    assert(!wrong.some((/** @type {{id:string}} */ row)=>row.id===region));

    const interaction={method:/** @type {const} */ ('POST'),url:'/v1/sponsored-slots/'+home+'/impression',payload:{actionId:randomUUID()}};
    const retries=await Promise.all([server.inject(interaction),server.inject(interaction)]);
    assert(retries.every(response=>response.statusCode===201));
    assert.equal((await server.inject({...interaction,url:'/v1/sponsored-slots/'+home+'/click'})).statusCode,201);
    const metrics=app.get(SponsorMetrics);
    await metrics.flush();
    const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Africa/Cairo',dateStyle:'short'}).format(new Date());
    const pending='makani:sponsors:batch:'+batch+':'+home+':'+day;
    await metrics.redis.hset(pending,{impressions:2,clicks:3});
    await metrics.persist(pending);
    // Redis still holds the batch after a worker lost its acknowledgment.
    await metrics.redis.hset(pending,{impressions:2,clicks:3});
    await metrics.persist(pending);
    const summary=(await server.inject({method:'GET',url:base,headers:admin})).json();
    const row=summary.items.find((/** @type {{id:string}} */ item)=>item.id===home);
    assert.equal(row.impressions,3);
    assert.equal(row.clicks,4);
    assert.equal((await server.inject({method:'DELETE',url:base+'/'+home,headers:admin})).statusCode,200);
    assert.equal((await server.inject(interaction)).statusCode,404);
  } finally {
    await propertyPool.query('DELETE FROM sponsored_batches WHERE id=$1',[batch]);
    await propertyPool.query('DELETE FROM sponsored_slots WHERE id=ANY($1::uuid[])',[[home,region]]);
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
    await app.close();
  }
});
