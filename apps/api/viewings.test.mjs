import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {deliverViewingNotice,mailpitTransport} from './src/modules/engagement/index.mjs';
import {createApp} from './src/app.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

test('Viewing participants agree on Cairo time and one concurrent confirmation wins', async () => {
  process.env.AUTH_SIGNING_KEY = randomBytes(32).toString('hex');
  const app = await createApp();
  const users = /** @type {string[]} */ ([]);
  let listingId = '';
  try {
    await app.init();
    const server = app.getHttpAdapter().getInstance();
    async function account(/** @type {'SEEKER'|'LISTER'} */ role) {
      const remoteAddress = 'fd04::' + randomBytes(2).toString('hex');
      const email = randomUUID() + '@example.test';
      const password = randomBytes(24).toString('base64url');
      const registration=await server.inject({method:'POST',url:'/v1/auth/register',remoteAddress,
        headers:{'idempotency-key':randomUUID()},payload:{email,password,fullName:'Synthetic viewing account'}});
      assert.equal(registration.statusCode,201);
      const id=registration.json().id;
      users.push(id);
      if (role==='LISTER') await propertyPool.query("UPDATE users SET role='LISTER' WHERE id=$1",[id]);
      const login=await server.inject({method:'POST',url:'/v1/auth/login',remoteAddress,payload:{email,password}});
      assert.equal(login.statusCode,200);
      return {id,authorization:'Bearer '+login.json().accessToken};
    }
    const seeker=await account('SEEKER');
    const owner=await account('LISTER');
    const stranger=await account('SEEKER');
    const listing=(await propertyPool.query(
      "INSERT INTO properties (owner_id,category_id,purpose) VALUES ($1,1,'SALE') RETURNING id,ref",[owner.id])).rows[0];
    listingId=listing.id;
    const revision=(await propertyPool.query(`INSERT INTO property_revisions (property_id,state,content,public_location,price_egp)
      VALUES ($1,'APPROVED',$2,$3,1000000) RETURNING id`,[listingId,
      {title:'Synthetic property',description:'Synthetic viewing fixture',rentPeriod:null},
      {precision:'AREA_ONLY',areaIds:[1,17],point:null}])).rows[0];
    await propertyPool.query(`UPDATE properties SET status='PUBLISHED', live_revision_id=$2,
      expires_at=now()+interval '2 days' WHERE id=$1`,[listingId,revision.id]);
    const createUrl='/v1/properties/'+listingId+'/viewing-requests';
    const slots=[1,2,3].map(hours=>new Date(Date.now()+hours*3600000).toISOString());
    const request={method:/** @type {const} */ ('POST'),url:createUrl,
      headers:{authorization:seeker.authorization,'idempotency-key':randomUUID()},payload:{slots,contactPhone:'+201500000001'}};
    assert.equal((await server.inject({...request,headers:{}})).statusCode,401);
    const [requested,retry]=await Promise.all([server.inject(request),server.inject(request)]);
    assert.equal(requested.statusCode,201,requested.payload);
    assert.equal(retry.statusCode,201);
    const created=requested.json();
    assert.equal(created.id,retry.json().id);
    assert.equal(created.events.length,1);
    const base='/v1/viewing-requests/'+created.id;
    const act=(/** @type {string} */ suffix,/** @type {{authorization:string}} */ by,/** @type {object} */ payload)=>
      server.inject({method:'POST',url:base+'/'+suffix,headers:{authorization:by.authorization},payload});
    assert.equal((await server.inject({method:'GET',url:base,headers:stranger})).statusCode,404);
    assert.equal((await act('confirm',seeker,{slotId:created.slots[1].id,version:1})).statusCode,409);
    const confirmations=await Promise.all(created.slots.slice(0,2).reverse().map((/** @type {{id:string}} */ slot)=>
      act('confirm',owner,{slotId:slot.id,version:1})));
    assert.deepEqual(confirmations.map(result=>result.statusCode).sort(),[200,409]);
    const confirmed=confirmations.find(result=>result.statusCode===200)?.json();
    const seekerView=(await server.inject({method:'GET',url:base,headers:seeker})).json();
    assert.equal(seekerView.status,'CONFIRMED');
    assert.equal(seekerView.confirmedStartsAt,confirmed.confirmedStartsAt);
    assert.equal(seekerView.confirmedBy,owner.id);
    assert.equal(seekerView.displayTimezone,'Africa/Cairo');
    assert.equal(seekerView.events.length,2);
    assert.equal(seekerView.events[1].actor,'LISTER');
    const listerInbox=(await server.inject({method:'GET',url:'/v1/my/viewing-requests',headers:owner})).json();
    assert.equal(listerInbox.items[0].confirmedStartsAt,seekerView.confirmedStartsAt);
    const proposed=await act('propose-slots',seeker,{version:2,slots});
    assert.equal(proposed.statusCode,200);
    assert.equal(proposed.json().round,2);
    assert.equal((await act('propose-slots',owner,{version:3,slots})).statusCode,200);
    assert.equal((await act('propose-slots',seeker,{version:4,slots})).statusCode,409);
    const cancelled=await act('cancel',seeker,{version:4,reason:'Synthetic cancellation'});
    assert.equal(cancelled.statusCode,200);
    assert.equal(cancelled.json().cancelledBy,seeker.id);
    const outbox=await propertyPool.query("SELECT id,payload FROM outbox_events WHERE aggregate_id=$1 AND event='viewing.changed'",[created.id]);
    assert.equal(outbox.rowCount,5);
    assert(!JSON.stringify(outbox.rows).includes(request.payload.contactPhone));
    if (process.env.MAILPIT_URL) {
      const provider=mailpitTransport(process.env.MAILPIT_URL);
      for (let index=0;index<5;index++) assert.equal(await deliverViewingNotice(provider,'http://127.0.0.1:4300',created.id),true);
      assert.equal(await deliverViewingNotice(provider,'http://127.0.0.1:4300',created.id),false);
      for (const event of outbox.rows) assert(await provider.find(event.id));
    }
    assert.equal((await server.inject({method:'DELETE',url:'/v1/me',headers:seeker})).statusCode,204);
    const retained=await server.inject({method:'GET',url:base,headers:owner});
    assert.equal(retained.statusCode,200);
    assert.equal(retained.json().contactPhone,null);
    assert.equal(retained.json().message,null);
    assert.equal(retained.json().status,'CANCELLED');
  } finally {
    if (listingId) {
      await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id IN (SELECT id FROM viewing_requests WHERE property_id=$1)',[listingId]);
      await propertyPool.query('UPDATE viewing_requests SET confirmed_slot_id=NULL WHERE property_id=$1',[listingId]);
      await propertyPool.query('DELETE FROM viewing_requests WHERE property_id=$1',[listingId]);
      await propertyPool.query("UPDATE properties SET status='ARCHIVED',live_revision_id=NULL WHERE id=$1",[listingId]);
      await propertyPool.query('DELETE FROM property_revisions WHERE property_id=$1',[listingId]);
      await propertyPool.query('DELETE FROM properties WHERE id=$1',[listingId]);
    }
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
    await app.close();
  }
});
