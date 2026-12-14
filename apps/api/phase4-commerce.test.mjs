import assert from 'node:assert/strict';
import {randomBytes,randomInt,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {currentStaffCode} from './test-support/staff-totp.mjs';
import {consumePublication,deliverSavedSearchMail,deliverViewingNotice,mailpitTransport} from './src/modules/engagement/index.mjs';
import {createApp} from './src/app.mjs';
import {expirePlans} from './src/modules/commerce/index.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';
import {applyNextSearchSetting,SearchService} from './src/modules/search/index.mjs';

test('Plan request, Activate, Ledger, Expiry and compound consultation on localhost',async()=>{
  process.env.TRUSTED_PROXY_IPS='127.0.0.1,::1';
  process.env.AUTH_SIGNING_KEY=randomBytes(32).toString('hex');
  process.env.ADMIN_TOTP_REQUIRED='1';
  process.env.ADMIN_TOTP_KEY=randomBytes(32).toString('hex');
  const app=await createApp({bullBoard:true});
  let propertyId='',savedSearchId='';
  const users=/** @type {string[]} */ ([]);
  const rentalIds=/** @type {string[]} */ ([]);
  const compound=randomInt(1500000000,2000000000);
  const slug='phase4-'+randomUUID();
  const duplicateCompound=compound+1;
  const syntheticCode='TEST_'+randomBytes(6).toString('hex').toUpperCase();
  const synonym='phasefour'+randomBytes(6).toString('hex');
  const searchSettings=process.env.MEILISEARCH_URL==='http://127.0.0.1:37700'?new SearchService():null;
  try {
    await app.listen(0,'127.0.0.1');
    const root=await app.getUrl()+'/v1';
    /** @param {string} path @param {{method?:string, token?:string, body?:unknown,key?:string}} [options] */
    function request(path,{method='GET',token,body,key}={}) {
      const headers={'x-forwarded-for':'fd04::'+randomBytes(2).toString('hex')+':'+randomBytes(2).toString('hex'),...(token?{authorization:'Bearer '+token}:{}),
        ...(body?{'content-type':'application/json'}:{}),...(key?{'idempotency-key':key}:{})};
      return fetch(root+path,{method,headers,body:body?JSON.stringify(body):undefined});
    }
    /** @param {Response} response @param {number} code */
    async function expect(response,code) {
      const json=await response.json();
      assert.equal(response.status,code,JSON.stringify(json));
      return json;
    }
    /** @param {string} role */
    async function identity(role) {
      const email=randomUUID()+'@example.test', password=randomBytes(24).toString('base64url');
      const {id}=await expect(await request('/auth/register',{method:'POST',key:randomUUID(),
        body:{email,password,fullName:'Synthetic commerce account'}}),201);
      users.push(id);
      await propertyPool.query('UPDATE users SET role=$2 WHERE id=$1',[id,role]);
      const auth=await expect(await request('/auth/login',{method:'POST',body:{email,password}}),200);
      return {id,token:auth.accessToken,refreshToken:auth.refreshToken};
    }
    const admin=await identity('ADMIN'), broker=await identity('LISTER'), moderator=await identity('MODERATOR');
    await expect(await request('/admin/plan-requests',{token:admin.token}),401);
    const board='/admin/tools/bull-board';
    assert.equal((await request(board)).status,401);
    assert.equal((await request(board,{token:admin.token})).status,401);
    for (const staff of [admin,moderator]) {
      const enrollment=await expect(await request('/admin/2fa/enroll',{method:'POST',token:staff.token}),201);
      await expect(await request('/admin/2fa/challenge',{method:'POST',token:staff.token,body:{code:currentStaffCode(enrollment.secret)}}),201);
    }
    assert.equal((await request(board,{token:moderator.token})).status,403);
    const boardPage=await request(board,{token:admin.token});
    assert.equal(boardPage.status,200);
    assert.match(await boardPage.text(),/bull-board|Bull Board/i);
    assert.equal((await request(board+'/api/queues',{token:admin.token})).status,200);
    assert.equal((await request(board+'/api/queues/makani-commerce-maintenance/fixture/retry',{token:admin.token,method:'PUT'})).status,405);
    if (process.env.MAILPIT_URL) {
      const seeker=await identity('SEEKER');
      const key=randomUUID();
      const title='Cairo apartment '+key.slice(0,8);
      await propertyPool.query(`UPDATE users SET phone_e164=$2,phone_verified_at=now() WHERE id=$1`,
        [broker.id,'+2015'+String(randomInt(100000000)).padStart(8,'0')]);
      const search=await expect(await request('/me/saved-searches',{
        method:'POST',token:seeker.token,key:randomUUID(),
        body:{name:'Synthetic journey',filters:{q:title,purpose:'SALE'},locale:'en',frequency:'INSTANT',active:true,notifyPriceDrops:true},
      }),201);
      savedSearchId=search.id;
      const draft=await expect(await request('/me/properties',{method:'POST',token:broker.token,key:randomUUID(),body:{purpose:'SALE',categoryId:1}}),201);
      propertyId=draft.id;
      const {rows:[town]}=await propertyPool.query(`SELECT c.id AS city,c.governorate_id AS governorate
        FROM cities c JOIN governorates g ON g.id=c.governorate_id WHERE c.is_active AND g.is_active ORDER BY c.id LIMIT 1`);
      const {rows:[media]}=await propertyPool.query(`INSERT INTO media_assets
       (property_id,owner_id,uploaded_for,status,mime,bytes,sha256,blurhash) VALUES ($1,$2,$3,'READY','image/png',8,$4,'LEHV6nWB2yk8pyo0adR*.7kCMdnj') RETURNING id`,
      [draft.id,broker.id,draft.editor.id,'0'.repeat(64)]);
      const edited=await expect(await request('/me/properties/'+draft.id,{method:'PATCH',token:broker.token,
        body:{version:draft.version,revisionId:draft.editor.id,photos:[media.id],content:{
          title,description:'Synthetic listing used for the local Phase 4 end-to-end journey.',
          location:{governorateId:town.governorate,cityId:town.city,precision:'AREA_ONLY'},
          priceEgp:'2500000',areaSqm:120,attributes:{bedrooms:3},amenities:[],rentPeriod:null,payment:'CASH',
        }}}),200);
      const submitted=await expect(await request('/me/properties/'+draft.id+'/actions',{method:'POST',token:broker.token,
        body:{version:edited.version,action:'SUBMIT'}}),201);
      const review='/admin/properties/'+draft.id;
      assert.deepEqual(await expect(await request(review+'/publisher-history',{token:moderator.token}),200),[]);
      await expect(await request(review+'/publisher-history',{token:seeker.token}),403);
      await expect(await request(review+'/revisions/'+draft.editor.id+'/lock',{method:'POST',token:admin.token,body:{version:submitted.version}}),201);
      await expect(await request(review+'/review',{method:'POST',token:admin.token,
        body:{version:submitted.version,revisionId:draft.editor.id,decision:'APPROVE'}}),201);

      const transport=mailpitTransport(process.env.MAILPIT_URL);
      assert.equal(await consumePublication(draft.id),true);
      assert.equal(await deliverSavedSearchMail(transport,{origin:'http://127.0.0.1:4300',savedSearchId:search.id}),true);
      const {rows:[mail]}=await propertyPool.query('SELECT id,status FROM saved_search_mail WHERE saved_search_id=$1',[search.id]);
      assert.equal(mail.status,'SENT');
      const messageId=await transport.find(mail.id);
      assert(messageId);
      const received=await fetch(new URL('/api/v1/message/'+encodeURIComponent(messageId),process.env.MAILPIT_URL));
      assert.equal(received.status,200);
      assert.match(String((await received.json()).Text),new RegExp(draft.ref));

      for (const property of [1,2]) {
        const {rows:[rental]}=await propertyPool.query("INSERT INTO properties (owner_id,category_id,purpose,status) VALUES ($1,1,'RENT','RENTED') RETURNING id",[broker.id]);
        rentalIds.push(rental.id);
        const {rows:[revision]}=await propertyPool.query(`INSERT INTO property_revisions (property_id,state,content,price_egp,public_location,rent_period)
          SELECT $1,'APPROVED',content || jsonb_build_object('title',content->>'title'||$3::text,'rentPeriod','MONTHLY'),price_egp,public_location,'MONTHLY'
          FROM property_revisions WHERE id=$2 RETURNING id`,[rental.id,draft.editor.id,' rental '+property]);
        await propertyPool.query('UPDATE properties SET live_revision_id=$2 WHERE id=$1',[rental.id,revision.id]);
      }
      const race=await Promise.all(rentalIds.map(id=>request('/me/properties/'+id+'/actions',{method:'POST',token:broker.token,body:{version:1,action:'RELIST'}})));
      assert.deepEqual(race.map(response=>response.status).sort(),[201,409]);
      const rejected=await expect(race.find(response=>response.status===409)??race[0],409);
      assert.match(JSON.stringify(rejected),/LISTING_QUOTA_REACHED/);

      await expect(await request('/properties/'+draft.id+'/contact-reveal',{method:'POST',token:seeker.token,key:randomUUID(),
        body:{channel:'PHONE'}}),200);
      const slots=[1,2,3].map(hours=>new Date(Date.now()+hours*3600000).toISOString());
      const viewing=await expect(await request('/properties/'+draft.id+'/viewing-requests',{method:'POST',token:seeker.token,key:randomUUID(),
        body:{contactPhone:'+201100000004',slots}}),201);
      const confirmed=await expect(await request('/viewing-requests/'+viewing.id+'/confirm',{method:'POST',token:broker.token,
        body:{version:viewing.version,slotId:viewing.slots[1].id}}),200);
      const own=await expect(await request('/me/viewing-requests',{token:seeker.token}),200);
      const incoming=await expect(await request('/my/viewing-requests',{token:broker.token}),200);
      assert.equal(confirmed.confirmedStartsAt,slots[1]);
      assert.equal(own.items[0].confirmedStartsAt,confirmed.confirmedStartsAt);
      assert.equal(incoming.items[0].confirmedStartsAt,confirmed.confirmedStartsAt);
      assert.equal(incoming.items[0].displayTimezone,'Africa/Cairo');
      assert.equal(confirmed.confirmedBy,broker.id);
      assert.equal(await deliverViewingNotice(transport,'http://127.0.0.1:4300',viewing.id),true);
      assert.equal(await deliverViewingNotice(transport,'http://127.0.0.1:4300',viewing.id),true);
      const action={actionId:randomUUID(),type:'CALL_CLICK'};
      const track={method:'POST',token:seeker.token,body:action};
      const clickPath='/properties/'+draft.id+'/lead-events';
      await expect(await request(clickPath,track),201);
      await expect(await request(clickPath,track),201);
      const stats=await expect(await request('/my/properties/'+draft.id+'/stats',{token:broker.token}),200);
      assert.deepEqual([stats.items[0].phoneReveals,stats.items[0].callClicks,stats.items[0].viewings],[1,1,1]);

      const reportPath='/properties/'+draft.id+'/reports';
      const report={method:'POST',token:seeker.token,body:{reason:'FAKE',details:'Synthetic report'}};
      await expect(await request(reportPath,{...report,body:{...report.body,mediaId:randomUUID()}}),404);
      const duplicates=await Promise.all([request(reportPath,report),request(reportPath,report)]);
      const firstReport=await expect(duplicates[0],201);
      assert.equal((await expect(duplicates[1],201)).id,firstReport.id);
      const moderation=await expect(await request('/admin/reports',{token:moderator.token}),200);
      assert.equal(moderation.items.find((/** @type {{propertyId:string}} */ item)=>item.propertyId===draft.id)?.count,1);
      const reportAdmin='/admin/reports/'+firstReport.id;
      await expect(await request(reportAdmin,{method:'PATCH',token:moderator.token,body:{action:'BAN',note:'Synthetic action'}}),403);
      await expect(await request(reportAdmin,{method:'PATCH',token:moderator.token,body:{action:'HIDE',note:'Synthetic action'}}),200);
      await expect(await request('/public/properties/'+draft.ref),404);

    }

    await expect(await request('/admin/users',{token:moderator.token}),403);
    const roles=await expect(await request('/admin/users?q='+broker.id,{token:admin.token}),200);
    assert.equal(roles.items[0].id,broker.id);
    assert.equal(roles.items[0].role,'LISTER');
    const sessions=await expect(await request('/admin/users/'+broker.id+'/sessions',{token:admin.token}),200);
    assert.equal(sessions.items.length,1);
    const stats=await expect(await request('/admin/analytics/overview',{token:admin.token}),200);
    assert(stats.newUsers>=3);
    await expect(await request('/admin/analytics/overview',{token:moderator.token}),403);
    await expect(await request('/admin/audit-logs?actorId='+admin.id,{token:admin.token}),200);
    await expect(await request('/admin/moderation/queue',{token:moderator.token}),200);
    await expect(await request('/admin/taxonomy',{token:moderator.token}),403);
    const taxonomy=await expect(await request('/admin/taxonomy',{token:admin.token}),200);
    assert(taxonomy.some((/** @type {{kind:string}} */ item)=>item.kind==='amenity'));
    await expect(await request('/admin/tools/queues',{token:admin.token}),200);
    if(searchSettings) {
      const search=searchSettings;
      const path='/admin/synonyms/'+synonym, apply='/admin/synonyms/apply';
      const save={method:'PUT',token:admin.token,body:{values:[synonym+'alias']}};
      await expect(await request(path,{...save,token:moderator.token}),403);
      await expect(await request(path,save),200);
      const changes=await expect(await request('/admin/synonyms?cursor=phasefour',{token:admin.token}),200);
      assert(changes.items.some((/** @type {{term:string}} */ row)=>row.term===synonym));
      await search.meili.ensureIndex();
      try {
        await expect(await request(apply,{method:'POST',token:admin.token}),201);
        await expect(await request('/admin/tools/search-cache',{method:'POST',token:admin.token}),201);
        for(let i=0;i<10&&await applyNextSearchSetting(search);i++) {
          // Drain the isolated operations queue.
        }
        assert.deepEqual((await search.meili.getSettings()).synonyms[synonym],[synonym+'alias']);
      } finally {
        await expect(await request(path,{method:'DELETE',token:admin.token}),200);
        await expect(await request(apply,{method:'POST',token:admin.token}),201);
        for(let i=0;i<10&&await applyNextSearchSetting(search);i++) {
          // Restore the settings after deleting the synthetic term.
        }
        assert.equal((await search.meili.getSettings()).synonyms[synonym],undefined);
      }
    }
    const catalog=await expect(await request('/plans'),200);
    assert.equal(catalog.length,5);
    const chosen=catalog.find((/** @type {{code:string}} */ option)=>option.code==='BROKER_BASIC');
    const orders={method:'POST',token:broker.token,body:{planId:chosen.id,phone:'+201100000002',agency:'Synthetic Agency'},key:randomUUID()};
    const [a,b]=await Promise.all([request('/plan-requests',orders),request('/plan-requests',orders)]);
    const order=await expect(a,201);
    assert.equal((await expect(b,201)).id,order.id);
    await expect(await request('/admin/plan-requests',{token:moderator.token}),403);
    assert.equal((await expect(await request('/admin/plan-requests',{token:admin.token}),200)).items.find(
      (/** @type {{id:string}} */ item)=>item.id===order.id)?.id,order.id);
    const url='/admin/users/'+broker.id+'/plan-assignments';
    const activate={method:'POST',key:randomUUID(),token:admin.token,body:{requestId:order.id,recordedRevenueEgp:'1950'}};
    await expect(await request(url,{...activate,token:moderator.token}),403);
    const [first,second]=await Promise.all([request(url,activate),request(url,activate)]);
    const assignment=await expect(first,201);
    assert.equal((await expect(second,201)).id,assignment.id);
    assert.equal(assignment.planSnapshot.listingSlots,chosen.listingSlots);
    const revenue=await expect(await request('/admin/analytics/overview',{token:admin.token}),200);
    assert(BigInt(revenue.recordedRevenueEgp)>=1950n);
    const after=await expect(await request('/me/entitlements',{token:broker.token}),200);
    assert.equal(after.balances.LISTING_SLOT,chosen.listingSlots);
    const plans=await expect(await request('/admin/plans',{token:admin.token}),200);
    const editedPlan=plans.find((/** @type {{code:string}} */ plan)=>plan.code==='BROKER_BASIC');
    const patch={nameAr:editedPlan.nameAr,nameEn:editedPlan.nameEn,displayPriceEgp:editedPlan.displayPriceEgp,
      durationDays:editedPlan.durationDays,listingSlots:editedPlan.listingSlots,
      featureDays:editedPlan.featureDays,refreshCredits:editedPlan.refreshCredits,
      includesVerifiedBadge:editedPlan.includesVerifiedBadge,active:editedPlan.active};
    await expect(await request('/admin/plans/BROKER_BASIC',{method:'PUT',token:admin.token,
      body:{...patch,listingSlots:patch.listingSlots+1}}),200);
    try {
      const historical=await expect(await request(url,{token:admin.token}),200);
      assert.equal(historical.items[0].planSnapshot.listingSlots,patch.listingSlots);
      assert.equal(historical.items[0].ledger.length,3);
    } finally {
      await expect(await request('/admin/plans/BROKER_BASIC',{method:'PUT',token:admin.token,body:patch}),200);
    }
    const extra=await expect(await request('/admin/plans/'+syntheticCode,{method:'PUT',token:admin.token,body:patch}),200);
    assert.equal(extra.code,syntheticCode);
    const toDecline=await expect(await request('/plan-requests',{...orders,key:randomUUID(),body:{...orders.body,planId:extra.id}}),201);
    const decline={method:'PATCH',token:admin.token,body:{reason:'Synthetic decline'}};
    await expect(await request('/admin/plan-requests/'+toDecline.id,{...decline,token:moderator.token}),403);
    assert.equal((await expect(await request('/admin/plan-requests/'+toDecline.id,decline),200)).status,'DECLINED');
    await expect(await request('/admin/plans/'+syntheticCode,{method:'DELETE',token:admin.token}),200);
    const published=await expect(await request('/plans'),200);
    assert(!published.some((/** @type {{code:string}} */ option)=>option.code===syntheticCode));
    const ledger=await propertyPool.query('SELECT delta FROM entitlement_ledger WHERE assignment_id=$1',[assignment.id]);
    assert.equal(ledger.rowCount,3);
    let featuringUsed=false;
    if(rentalIds.length) {
      const {rows:[publishedRental]}=await propertyPool.query(
        "SELECT id FROM properties WHERE id=ANY($1::uuid[]) AND status='PUBLISHED'",[rentalIds]);
      const outsider=await identity('LISTER');
      const placement='/my/properties/'+publishedRental.id+'/feature';
      const feature={method:'POST',key:randomUUID(),token:broker.token,body:{days:2}};
      await expect(await request(placement,{...feature,token:outsider.token}),404);
      const attempts=await Promise.all([request(placement,feature),request(placement,feature)]);
      const placed=await expect(attempts[0],201);
      assert.equal((await expect(attempts[1],201)).id,placed.id);
      await expect(await request(placement,{...feature,key:randomUUID()}),409);
      const remaining=await expect(await request('/me/entitlements',{token:broker.token}),200);
      assert.equal(remaining.balances.FEATURE_DAYS,chosen.featureDays-2);
      featuringUsed=true;
    }
    await propertyPool.query("UPDATE user_plan_assignments SET starts_at=now()-interval '2 hours', ends_at=now()-interval '1 hour' WHERE id=$1",[assignment.id]);
    await Promise.all([expirePlans(),expirePlans()]);
    assert.equal((await expect(await request('/me/entitlements',{token:broker.token}),200)).balances.LISTING_SLOT,0);
    const reversed=await propertyPool.query('SELECT sum(delta)::int AS total,count(*)::int AS entries FROM entitlement_ledger WHERE assignment_id=$1',[assignment.id]);
    assert.deepEqual(reversed.rows[0],{total:0,entries:featuringUsed?7:6});
    if(featuringUsed) {
      const {rows:[placement]}=await propertyPool.query('SELECT status FROM feature_placements WHERE assignment_id=$1',[assignment.id]);
      assert.equal(placement.status,'ENDED');
    }
    await propertyPool.query(`INSERT INTO compounds (id,city_id,slug,name_ar,name_en,developer_name) VALUES ($1,17,$2,'كمبوند اصطناعي','Synthetic compound','Synthetic developer')`,
      [compound,slug]);
    assert.equal((await expect(await request('/compounds/'+slug),200)).id,compound);
    if(rentalIds.length) {
      const {rows:[unit]}=await propertyPool.query(`UPDATE property_revisions r
        SET public_location=jsonb_set(public_location,'{areaIds}',(public_location->'areaIds')||to_jsonb($2::int))
        FROM properties p WHERE p.id=ANY($1::uuid[]) AND p.status='PUBLISHED' AND p.live_revision_id=r.id
        RETURNING r.id,p.ref`,[rentalIds,compound]);
      // District and compound identifiers can have the same numeric value.
      const before=await expect(await request('/compounds/'+slug),200);
      assert.deepEqual(before.units,[]);
      await propertyPool.query(`UPDATE property_revisions SET content=jsonb_set(content,'{location,compoundId}',to_jsonb($2::int))
        WHERE id=$1`,[unit.id,compound]);
      const after=await expect(await request('/compounds/'+slug),200);
      assert.deepEqual(after.units.map((/** @type {{ref:string}} */ item)=>item.ref),[unit.ref]);
    }
    const alias={method:'POST',token:admin.token,body:{kind:'compound',id:compound,alias:slug,locale:'en',aliasKind:'SPELLING'}};
    await expect(await request('/admin/locations/aliases',{...alias,token:moderator.token}),403);
    await expect(await request('/admin/locations/aliases',alias),201);
    await expect(await request('/admin/locations/aliases',alias),201);
    const aliasRows=await expect(await request('/locations/autocomplete?q='+slug),200);
    assert.equal(aliasRows.filter((/** @type {{id:number}} */ row)=>row.id===compound).length,1);
    await propertyPool.query("INSERT INTO compounds (id,city_id,slug,name_ar,name_en) VALUES ($1,17,$2,'مكرر اصطناعي','Synthetic duplicate')",
      [duplicateCompound,slug+'-duplicate']);
    const leadRequest={method:'POST',key:randomUUID(),body:{fullName:'Synthetic lead',phone:'+201100000003',
      budgetEgp:'2450000',unitType:'Apartment',purpose:'SALE'}};
    const lead=await expect(await request('/compounds/'+compound+'/leads',leadRequest),201);
    assert.equal((await expect(await request('/compounds/'+compound+'/leads',leadRequest),201)).id,lead.id);
    await expect(await request('/admin/compound-leads',{token:moderator.token}),403);
    const inbox=await expect(await request('/admin/compound-leads?compoundId='+compound+'&budgetMin=2000000',{token:admin.token}),200);
    assert.equal(inbox.items[0].id,lead.id);
    const updated=await expect(await request('/admin/compound-leads/'+lead.id,{method:'PATCH',token:admin.token,
      body:{status:'CONTACTED',assignee:'Synthetic consultant',note:null}}),200);
    assert.equal(updated.status,'CONTACTED');
    const merge={method:'POST',token:admin.token,body:{kind:'compound',source:compound,target:duplicateCompound}};
    await expect(await request('/admin/locations/merge',merge),409);
    await expect(await request('/admin/locations/merge',{...merge,body:{...merge.body,source:duplicateCompound,target:compound}}),201);
    const aliasAfterMerge=await expect(await request('/locations/autocomplete?q='+slug+'-duplicate'),200);
    assert.equal(aliasAfterMerge[0].id,compound);
    const departing=await identity('SEEKER');
    assert.equal((await request('/me',{method:'DELETE',token:departing.token})).status,204);
    await expect(await request('/me',{token:departing.token}),401);
    await expect(await request('/auth/refresh',{method:'POST',body:{refreshToken:departing.refreshToken}}),401);
  } finally {
    await searchSettings?.cache.close();
    if (savedSearchId) {
      await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id=$1',[savedSearchId]);
      await propertyPool.query('DELETE FROM saved_searches WHERE id=$1',[savedSearchId]);
    }
    await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id=ANY($1::uuid[])',[rentalIds]);
    await propertyPool.query('DELETE FROM feature_placements WHERE property_id=ANY($1::uuid[])',[rentalIds]);
    await propertyPool.query('DELETE FROM property_status_history WHERE property_id=ANY($1::uuid[])',[rentalIds]);
    await propertyPool.query("UPDATE properties SET status='ARCHIVED',live_revision_id=NULL WHERE id=ANY($1::uuid[])",[rentalIds]);
    await propertyPool.query('DELETE FROM property_revisions WHERE property_id=ANY($1::uuid[])',[rentalIds]);
    await propertyPool.query('DELETE FROM properties WHERE id=ANY($1::uuid[])',[rentalIds]);
    if (propertyId) {
      await propertyPool.query('DELETE FROM outbox_events WHERE aggregate_id=$1 OR aggregate_id IN (SELECT id FROM viewing_requests WHERE property_id=$1)',[propertyId]);
      await propertyPool.query('UPDATE viewing_requests SET confirmed_slot_id=NULL WHERE property_id=$1',[propertyId]);
      await propertyPool.query('DELETE FROM viewing_requests WHERE property_id=$1',[propertyId]);
      await propertyPool.query('DELETE FROM moderation_decisions WHERE property_id=$1',[propertyId]);
      await propertyPool.query('DELETE FROM property_status_history WHERE property_id=$1',[propertyId]);
      await propertyPool.query('DELETE FROM revision_media WHERE revision_id IN (SELECT id FROM property_revisions WHERE property_id=$1)',[propertyId]);
      await propertyPool.query('DELETE FROM media_assets WHERE property_id=$1',[propertyId]);
      await propertyPool.query("UPDATE properties SET status='ARCHIVED',editor_id=NULL,live_revision_id=NULL WHERE id=$1",[propertyId]);
      await propertyPool.query('DELETE FROM property_revisions WHERE property_id=$1',[propertyId]);
      await propertyPool.query('DELETE FROM properties WHERE id=$1',[propertyId]);
    }

    await propertyPool.query('DELETE FROM compound_leads WHERE compound_id=$1',[compound]);
    await propertyPool.query('DELETE FROM compounds WHERE id=ANY($1::int[])',[[compound,duplicateCompound]]);
    await propertyPool.query('DELETE FROM entitlement_ledger WHERE user_id=ANY($1::uuid[])',[users]);
    await propertyPool.query('DELETE FROM user_entitlements WHERE user_id=ANY($1::uuid[])',[users]);
    await propertyPool.query('DELETE FROM user_plan_assignments WHERE user_id=ANY($1::uuid[])',[users]);
    await propertyPool.query('DELETE FROM plan_requests WHERE user_id=ANY($1::uuid[])',[users]);
    await propertyPool.query('DELETE FROM plans WHERE code=$1',[syntheticCode]);
    await propertyPool.query('DELETE FROM search_synonyms WHERE term=$1',[synonym]);
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
    await app.close();
  }
});
