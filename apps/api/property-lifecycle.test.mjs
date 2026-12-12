import assert from 'node:assert/strict';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {createApp} from './src/app.mjs';
import {createDevBuckets,maintainProperties,propertyPool,relayPropertyEvent} from './src/modules/properties/index.mjs';
import {headUpload, readVariant} from './src/modules/properties/storage.mjs';
import {propertyEventV1} from '@makani/validation';

test('listing state, photo privacy, review races, expiry and monotonic relay on localhost',async()=>{
  process.env.AUTH_SIGNING_KEY=randomBytes(32).toString('hex');
  process.env.TRUSTED_PROXY_IPS='127.0.0.1';
  await createDevBuckets();
  const app=await createApp();
  const users=/** @type {string[]} */ ([]);
  try {
    await app.listen(0,'127.0.0.1');
    const base=await app.getUrl();
    const testIp='fd00::'+randomBytes(2).toString('hex')+':'+randomBytes(2).toString('hex');
    /** @param {string} path @param {string} [method] @param {string} [token] @param {unknown} [data] @param {string} [key] */
    const request=(path,method='GET',token,data,key)=>fetch(base+'/v1'+path,{
      method,headers:{'x-forwarded-for':testIp,...(token?{authorization:'Bearer '+token}:{}),...(data?{'content-type':'application/json'}:{}),
        ...(key?{'idempotency-key':key}:{})},...(data?{body:JSON.stringify(data)}:{}),
    });
    /** @param {Response} response @param {number} status */
    async function expect(response,status) {
      const body=await response.json();
      assert.equal(response.status,status,JSON.stringify(body));
      return body;
    }
    /** @param {'LISTER'|'ADMIN'|'MODERATOR'|'SEEKER'} role */
    async function account(role) {
      const email=randomUUID()+'@example.test';
      const password=randomBytes(24).toString('base64url');
      const created=await expect(await request('/auth/register','POST',undefined,{email,password,fullName:'Phase 2 fixture'},randomUUID()),201);
      users.push(created.id);
      await propertyPool.query("UPDATE users SET role=$2::user_role,phone_verified_at=CASE WHEN $2::user_role='LISTER' THEN now() END WHERE id=$1",[created.id,role]);
      return (await expect(await request('/auth/login','POST',undefined,{email,password}),200)).accessToken;
    }
    const owner=await account('LISTER');
    const other=await account('LISTER');
    const admin=await account('ADMIN');
    const moderator=await account('MODERATOR');
    const seeker=await account('SEEKER');
    const start={purpose:'SALE',categoryId:1};
    const key=randomUUID();
    await expect(await request('/me/properties'),401);
    await expect(await request('/me/properties','POST',seeker,start),403);
    const draft=await expect(await request('/me/properties','POST',owner,start,key),201);
    const retry=await expect(await request('/me/properties','POST',owner,start,key),201);
    assert.equal(retry.id,draft.id);
    await expect(await request('/me/properties','POST',owner,{...start,purpose:'RENT'},key),409);
    const listing='/me/properties/'+draft.id;
    const moderation='/admin/properties/'+draft.id;
    const publicPath='/public/properties/'+draft.ref;
    const revisionId=draft.editor.id;
    await expect(await request(listing,'GET',other),404);
    await expect(await request(listing,'PATCH',other,{version:1,revisionId,content:{},photos:[]}),404);
    await expect(await request(listing+'/actions','POST',other,{version:1,action:'SUBMIT'}),404);
    await expect(await request(moderation,'GET',owner),403);
    await expect(await request(moderation,'GET',admin),404);
    await expect(await request(publicPath),404);
    const list=await expect(await request('/me/properties','GET',owner),200);
    assert.equal(list.stats.DRAFT,1);
    assert.equal((await expect(await request('/me/properties','GET',other),200)).items.length,0);

    const jpeg=await sharp({create:{width:1750,height:900,channels:3,background:'#bfc1d0'}})
      .withExif({IFD0:{Artist:'private uploader'}}).jpeg().toBuffer();
    const makeIntent=(/** @type {Buffer} */ bytes,mime='image/jpeg')=>({revisionId,mime,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
    await expect(await request(listing+'/photos','POST',other,makeIntent(jpeg)),404);
    await expect(await request(listing+'/photos','POST',owner,{...makeIntent(jpeg),bytes:16*1024*1024}),400);
    /** @param {Buffer} bytes */
    async function upload(bytes,mime='image/jpeg') {
      const intent=await expect(await request(listing+'/photos','POST',owner,makeIntent(bytes,mime)),201);
      assert.match(new URL(intent.presignedPutUrl).searchParams.get('X-Amz-SignedHeaders')??'',/content-length;content-type/);
      const response=await fetch(intent.presignedPutUrl,{method:'PUT',headers:intent.requiredHeaders,body:new Uint8Array(bytes)});
      assert.equal(response.status,200,await response.text());
      const complete=listing+'/photos/'+intent.mediaId+'/complete';
      await expect(await request(complete,'POST',other),404);
      await expect(await request(complete,'POST',owner),201);
      await expect(await request(complete,'POST',owner),201);
      return intent.mediaId;
    }
    const abandoned=await expect(await request(listing+'/photos','POST',owner,makeIntent(jpeg)),201);
    await expect(await request(listing+'/photos/'+abandoned.mediaId+'/complete','POST',owner),400);
    const broken=await upload(Buffer.from('not an actual JPEG'));
    const first=await upload(jpeg);
    const second=await upload(jpeg);
    const heic=await readFile(new URL('./test-support/property-hevc.heic',import.meta.url));
    const source=await sharp(heic).metadata();
    assert.equal(source.compression,'hevc');
    assert(source.exif?.includes(Buffer.from('Makani synthetic HEIC fixture')));
    const third=await upload(heic,'image/heic');
    const png=await upload(await sharp(jpeg).png().toBuffer(),'image/png');
    const webp=await upload(await sharp(jpeg).webp().toBuffer(),'image/webp');
    while(await relayPropertyEvent()) { /* drain property events */ }
    const ready=await expect(await request(listing,'GET',owner),200);
    assert.equal(ready.media.find((/** @type {{id:string}} */ m)=>m.id===broken).status,'FAILED');
    assert.equal(ready.media.filter((/** @type {{status:string}} */ m)=>m.status==='READY').length,5);
    assert.equal(ready.media.find((/** @type {{id:string}} */ m)=>m.id===second).duplicate,true);
    const photoPath='/public/property-media/'+second;
    const heicPath='/public/property-media/'+third;
    const preview='/media/'+second+'/private-url';
    await expect(await request(photoPath+'/md'),404);
    await expect(await request(heicPath+'/md'),404);
    await expect(await request(preview,'GET',other),404);
    await expect(await request(preview,'GET',admin),404);
    await expect(await request(preview),401);
    const privatePreview=await expect(await request(preview,'GET',owner),200);
    assert.equal((await fetch(privatePreview.url)).status,200);
    assert.equal((await fetch(privatePreview.url.split('?')[0])).ok,false);

    const {rows:[town]}=await propertyPool.query('SELECT city.id AS city,gov.id AS gov FROM cities city JOIN governorates gov ON gov.id=city.governorate_id WHERE city.is_active AND gov.is_active LIMIT 1');
    const pin={lat:30.123456,lng:31.654321};
    const content={title:'شقة الاختبار الأولى',description:'شقة للاختبار المحلي للتحقق من صفحة التفاصيل العامة.',
      location:{governorateId:town.gov,cityId:town.city,precision:'APPROXIMATE',pin},areaSqm:120,attributes:{bedrooms:3},
      amenities:[],priceEgp:'1800000',rentPeriod:null,payment:'CASH'};
    const orderedPhotos=[second,first,third,png,webp];
    const draftEdit={version:draft.version,revisionId,photos:orderedPhotos,content};
    const edits=await Promise.all([request(listing,'PATCH',owner,draftEdit),request(listing,'PATCH',owner,draftEdit)]);
    assert.deepEqual(edits.map(item=>item.status).sort(),[200,409]);
    const edited=await expect(await request(listing,'GET',owner),200);
    assert.deepEqual(edited.editor.photos,orderedPhotos);
    const submit=await expect(await request(listing+'/actions','POST',owner,{version:edited.version,action:'SUBMIT'}),201);
    await expect(await request(publicPath),404);
    await expect(await request(photoPath+'/md'),404);
    await expect(await request(preview,'GET',admin),200);
    assert.equal((await expect(await request(moderation,'GET',admin),200)).editor.id,revisionId);
    const lock=moderation+'/revisions/'+revisionId+'/lock';
    await expect(await request(lock,'POST',owner,{version:submit.version}),403);
    await expect(await request(lock,'POST',admin,{version:submit.version}),201);
    await expect(await request(lock,'POST',moderator,{version:submit.version}),409);
    const approve={version:submit.version,revisionId,decision:'APPROVE'};
    await propertyPool.query("UPDATE media_assets SET status='FAILED' WHERE id=$1",[third]);
    assert.equal((await expect(await request(moderation+'/review','POST',admin,approve),400)).code,'PHOTOS_NOT_READY');
    assert.equal((await expect(await request(moderation,'GET',admin),200)).version,submit.version);
    assert.equal((await propertyPool.query('SELECT 1 FROM outbox_events WHERE aggregate_id=$1',[draft.id])).rowCount,0);
    await propertyPool.query("UPDATE media_assets SET status='READY' WHERE id=$1",[third]);
    const approvals=await Promise.all([request(moderation+'/review','POST',admin,approve),request(moderation+'/review','POST',admin,approve)]);
    assert.deepEqual(approvals.map(item=>item.status).sort(),[201,409]);
    const published=await expect(await request(publicPath),200);
    assert.equal(published.revisionId,revisionId);
    assert.deepEqual(published.images.map((/** @type {{id:string}} */ image)=>image.id),orderedPhotos);
    assert.notDeepEqual(published.location.point,pin);
    assert.equal(published.location.pin,undefined);
    assert.equal(published.ownerId,undefined);
    assert.equal(published.images[0].blurhash.length,28);
    for(const path of [photoPath,heicPath]) {
      for(const [format,width] of Object.entries({thumb:400,md:960,lg:1600})) {
        const image=await request(path+'/'+format);
        assert.equal(image.status,200);
        const parsed=await sharp(Buffer.from(await image.arrayBuffer())).metadata();
        assert.equal(parsed.format,'webp');
        assert.equal(parsed.width,width);
        assert.equal(parsed.exif,undefined);
      }
    }
    while(await relayPropertyEvent()) { /* drain property events */ }
    const afterPublish=await expect(await request(listing,'GET',owner),200);
    const editing=await expect(await request(listing+'/actions','POST',owner,{version:afterPublish.version,action:'EDIT'}),201);
    const revised=await expect(await request(listing,'PATCH',owner,{version:editing.version,revisionId:editing.editor.id,
      photos:[first],content:{...content,title:'تعديل تحت المراجعة'}}),200);
    const pending=await expect(await request(listing+'/actions','POST',owner,{version:revised.version,action:'SUBMIT'}),201);
    assert.equal((await expect(await request(publicPath),200)).revisionId,revisionId);
    const newLock=moderation+'/revisions/'+pending.editor.id+'/lock';
    await expect(await request(newLock,'POST',admin,{version:pending.version}),201);
    const changes=await expect(await request(moderation+'/review','POST',admin,{version:pending.version,
      revisionId:pending.editor.id,decision:'REQUEST_CHANGES',reason:'راجع بيانات العرض'}),201);
    assert.equal(changes.editor.reason,'راجع بيانات العرض');
    const resuming=await expect(await request(listing+'/actions','POST',owner,{version:changes.version,action:'EDIT'}),201);
    assert.notEqual(resuming.editor.id,pending.editor.id);
    const resubmitted=await expect(await request(listing+'/actions','POST',owner,{version:resuming.version,action:'SUBMIT'}),201);
    await expect(await request(moderation+'/revisions/'+resubmitted.editor.id+'/lock','POST',admin,{version:resubmitted.version}),201);
    await expect(await request(moderation+'/review','POST',admin,{version:resubmitted.version,
      revisionId:resubmitted.editor.id,decision:'APPROVE'}),201);
    await expect(await request(photoPath+'/md'),404);
    const updated=await expect(await request(publicPath),200);
    assert.equal(updated.title,'تعديل تحت المراجعة');
    await propertyPool.query("UPDATE users SET status='BANNED' WHERE id=(SELECT owner_id FROM properties WHERE id=$1)",[draft.id]);
    assert.equal((await expect(await request(publicPath),410)).code,'PROPERTY_GONE');
    await expect(await request('/public/property-media/'+first+'/md'),404);
    await propertyPool.query("UPDATE users SET status='ACTIVE' WHERE id=(SELECT owner_id FROM properties WHERE id=$1)",[draft.id]);
    const suspend={version:updated.version,action:'SUSPEND',reason:'مراجعة شكوى'};
    await expect(await request(moderation+'/visibility','POST',owner,suspend),403);
    const suspended=await expect(await request(moderation+'/visibility','POST',moderator,suspend),201);
    assert.equal(suspended.history[0].reason,suspend.reason);
    await expect(await request(publicPath),404);
    await expect(await request(moderation+'/visibility','POST',moderator,
      {version:suspended.version,action:'UNSUSPEND',reason:'أغلقت الشكوى'}),201);
    await expect(await request(publicPath),200);

    await propertyPool.query("UPDATE properties SET expires_at=now()-interval '1 minute' WHERE id=$1",[draft.id]);
    await propertyPool.query("UPDATE media_assets SET created_at=now()-interval '25 hours' WHERE id=$1",[abandoned.mediaId]);
    await propertyPool.query("UPDATE idempotency_records SET expires_at=now()-interval '1 second' WHERE resource_id=$1",[draft.id]);
    assert.equal((await expect(await request(publicPath),410)).code,'PROPERTY_EXPIRED');
    await expect(await request('/public/property-media/'+first+'/md'),404);
    await maintainProperties();
    await maintainProperties();
    const expired=await expect(await request(listing,'GET',owner),200);
    assert.equal(expired.status,'EXPIRED');
    assert.equal(expired.media.some((/** @type {{id:string}} */ m)=>m.id===abandoned.mediaId),false);
    assert.equal((await propertyPool.query('SELECT 1 FROM idempotency_records WHERE resource_id=$1',[draft.id])).rowCount,0);
    const renewed=await expect(await request(listing+'/actions','POST',owner,{version:expired.version,action:'RENEW'}),201);
    assert.equal(renewed.liveRevisionId,expired.liveRevisionId);
    await expect(await request(publicPath),200);
    const material=await expect(await request(listing+'/actions','POST',owner,{version:renewed.version,action:'EDIT'}),201);
    const materialSaved=await expect(await request(listing,'PATCH',owner,{version:material.version,revisionId:material.editor.id,
      photos:[first],content:{...content,priceEgp:'3000000'}}),200);
    await propertyPool.query("UPDATE properties SET expires_at=now()-interval '1 minute' WHERE id=$1",[draft.id]);
    const renewalReview=await expect(await request(listing+'/actions','POST',owner,{version:materialSaved.version,action:'RENEW'}),201);
    assert.equal(renewalReview.status,'PENDING_REVIEW');
    assert.equal((await expect(await request(publicPath),410)).code,'PROPERTY_EXPIRED');
    await expect(await request(moderation+'/revisions/'+material.editor.id+'/lock','POST',admin,{version:renewalReview.version}),201);
    const rejected=await expect(await request(moderation+'/review','POST',admin,{version:renewalReview.version,
      revisionId:material.editor.id,decision:'REJECT',reason:'السعر يحتاج إلى تحقق'}),201);
    assert.equal(rejected.status,'EXPIRED');
    const live=await expect(await request(listing+'/actions','POST',owner,{version:rejected.version,action:'RENEW'}),201);
    assert.equal(live.liveRevisionId,renewed.liveRevisionId);
    await expect(await request(listing+'/actions','POST',owner,{version:live.version,action:'RENTED'}),409);
    const revoke={version:live.version,mediaId:first,reason:'بلاغ خصوصية الصورة'};
    const signedBeforeRevoke=await expect(await request('/media/'+first+'/private-url','GET',owner),200);
    await expect(await request(moderation+'/photos/revoke','POST',owner,revoke),403);
    await expect(await request(moderation+'/photos/revoke','POST',moderator,{...revoke,mediaId:randomUUID()}),404);
    const revoked=await expect(await request(moderation+'/photos/revoke','POST',moderator,revoke),201);
    assert.deepEqual((await expect(await request(publicPath),200)).images,[]);
    await expect(await request('/public/property-media/'+first+'/lg'),404);
    await expect(await request('/media/'+first+'/private-url','GET',owner),404);
    await maintainProperties();
    assert.equal((await fetch(signedBeforeRevoke.url)).status,404);
    const sold=await expect(await request(listing+'/actions','POST',owner,{version:revoked.version,action:'SOLD'}),201);
    const soldResponse=await expect(await request(publicPath),410);
    assert.equal(soldResponse.code,'PROPERTY_SOLD');
    assert.equal(soldResponse.title.includes(content.title),false);
    const withdrawn=await expect(await request(listing+'/actions','POST',owner,{version:sold.version,action:'WITHDRAW'}),201);
    assert.equal(withdrawn.status,'ARCHIVED');
    assert.equal((await expect(await request(publicPath),410)).code,'PROPERTY_GONE');
    await expect(await request('/public/property-media/'+first+'/lg'),404);

    while(await relayPropertyEvent()) { /* drain property events */ }
    const {rows: stored}=await propertyPool.query('SELECT id,payload FROM outbox_events WHERE aggregate_id=$1 ORDER BY created_at,id',[draft.id]);
    const events=stored.map(row=>propertyEventV1.parse(row.payload));
    assert.deepEqual(events.map(event=>event.type),[
      'property.published','property.updated','property.hidden','property.published','property.hidden',
      'property.published','property.hidden','property.published','property.updated','property.hidden',
    ]);
    await propertyPool.query('UPDATE outbox_events SET processed_at=NULL WHERE id=ANY($1::uuid[])',[stored.map(row=>row.id)]);
    while(await relayPropertyEvent()) { /* replay old and duplicate events */ }
    const {rows:[projection]}=await propertyPool.query('SELECT * FROM property_publication WHERE property_id=$1',[draft.id]);
    assert.equal(projection.projection,null);
    assert.equal(projection.version,events.at(-1)?.version);
    const {rows:[tally]}=await propertyPool.query(`SELECT
      (SELECT count(*)::int FROM property_status_history WHERE property_id=$1 AND action='EXPIRE') AS expirations,
      (SELECT count(*)::int FROM moderation_decisions WHERE revision_id=$2) AS decisions`,[draft.id,revisionId]);
    assert.deepEqual(tally,{expirations:1,decisions:1});

    // Advance past the signed upload lifetime before allowing physical deletion.
    await propertyPool.query("UPDATE media_assets SET created_at=now()-interval '7 minutes' WHERE id=$1",[second]);
    await headUpload(second);
    const variant = await readVariant(second,'md');
    await variant.Body?.transformToByteArray();
    assert.equal((await request('/me','DELETE',owner)).status,204);
    await maintainProperties();
    await maintainProperties();
    const notFound = (/** @type {unknown} */ error) =>
      /** @type {import('@aws-sdk/client-s3').S3ServiceException} */ (error).$metadata?.httpStatusCode === 404;
    await assert.rejects(headUpload(second),notFound);
    await assert.rejects(readVariant(second,'thumb'),notFound);
    await assert.rejects(readVariant(second,'md'),notFound);
    await assert.rejects(readVariant(second,'lg'),notFound);
  } finally {
    await app.close();
    const found=await propertyPool.query('SELECT id FROM properties WHERE owner_id=ANY($1::uuid[])',[users]);
    const ids=found.rows.map(row=>row.id);
    const client=await propertyPool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[])',[users]);
      await client.query('DELETE FROM idempotency_records WHERE resource_id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM outbox_events WHERE aggregate_id=ANY($1::uuid[]) OR aggregate_id IN (SELECT id FROM media_assets WHERE property_id=ANY($1::uuid[]))',[ids]);
      await client.query('DELETE FROM property_publication WHERE property_id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM moderation_locks WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id=ANY($1::uuid[]))',[ids]);
      await client.query('DELETE FROM moderation_decisions WHERE property_id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM property_status_history WHERE property_id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM revision_media WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id=ANY($1::uuid[]))',[ids]);
      await client.query('DELETE FROM media_assets WHERE property_id=ANY($1::uuid[])',[ids]);
      await client.query('UPDATE properties SET live_revision_id=NULL,editor_id=NULL,status=\'ARCHIVED\' WHERE id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM property_revisions WHERE property_id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM properties WHERE id=ANY($1::uuid[])',[ids]);
      await client.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
      await client.query('COMMIT');
    } finally {client.release();await propertyPool.end();}
  }
});
