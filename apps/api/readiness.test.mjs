import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localInbox} from './src/modules/engagement/local-inbox.mjs';
import {PropertySearchSource} from './src/modules/search/source.mjs';

test('local inbox atomically accepts one concurrent delivery across restarts',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'makani-inbox-'));
  try {
    const transport=await localInbox(dir);
    assert.equal(await transport.find('one'),null);
    await Promise.all(Array.from({length:8},()=>transport.send('one',{to:'test@example.test',subject:'test',text:'test'})));
    assert.equal(await (await localInbox(dir)).find('one'),'one');
    assert.equal((await readdir(dir)).length,1);
  } finally {await rm(dir,{recursive:true});}
});

test('unavailable source fails closed and maintenance serializes with incremental writers',async()=>{
  const source=new PropertySearchSource({mode:'auto'});
  /** @type {number[]} */
  const order=[];
  try {
    await Promise.all([1,2].map(i=>source.writeIndex(async()=>{
      order.push(i);
      await source.pool.query('SELECT pg_sleep(0.025)');
      order.push(i);
    })));
    assert.equal(order[0],order[1]);
    assert.equal(order[2],order[3]);
  } finally {await source.close();}
  await assert.rejects(source.listPublishedForIndexing());
});

import {SearchService} from './src/modules/search/service.mjs';
import {deliverNotice} from './src/modules/engagement/notice.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';
import {randomUUID} from 'node:crypto';

test('fallback counts all map hits and facets beyond the search window',async()=>{
  const source=new PropertySearchSource({mode:'fixture'});
  const first=[...source.fixtures.values()].find(row=>row.status==='PUBLISHED' && row.locationPublic);
  assert.ok(first);
  source.fixtures.clear();
  for(let i=0;i<1300;i++) source.fixtures.set(String(i),{...first,id:randomUUID(),refCode:'EG-'+(10000+i)});
  const service=new SearchService({source});
  try {
    const map=await service.completeMap({zoom:9});
    assert.equal(map.total,1300);
    assert.equal(map.clusters.reduce((n,item)=>n+item.count,0),1300);
    assert.equal((await source.fallbackFacets({})).total,1300);
    assert.equal((await source.filterPublishedDocs({})).docs.length,1000);
  } finally {await service.onModuleDestroy();}
});

test('one database query per listing batch and one for sitemap',async t=>{
  const source=new PropertySearchSource({mode:'postgres'});
  const service=new SearchService({source});
  const query=t.mock.method(source.pool,'query');
  try {
    await source.queryPostgresPublished({},{after:null,limit:250});
    assert.equal(query.mock.callCount(),1);
    await service.getSitemapEntries(1,10);
    assert.equal(query.mock.callCount(),2);
    await source.queryPostgresByIdOrRef(randomUUID());
    await source.queryPostgresByIdOrRef('eg-10000');
    assert.equal(query.mock.callCount(),4);
  } finally {await service.onModuleDestroy();}
});

test('failed notice releases its row before transport and defers retry',async()=>{
  const id=randomUUID();
  await propertyPool.query("INSERT INTO outbox_events(id,event,aggregate_id,payload) VALUES ($1,'test.notice',$1,'{}')",[id]);
  try {
    await assert.rejects(deliverNotice(async db=>(await db.query('SELECT id FROM outbox_events WHERE id=$1 FOR UPDATE',[id])).rows[0],async()=>{
      await propertyPool.query('SELECT id FROM outbox_events WHERE id=$1 FOR UPDATE NOWAIT',[id]);
      throw new Error('mail offline');
    }),/mail offline/);
    const {rows:[row]}=await propertyPool.query('SELECT mail_lease,mail_available_at>now() delayed,processed_at FROM outbox_events WHERE id=$1',[id]);
    assert.deepEqual(row,{mail_lease:null,delayed:true,processed_at:null});
  } finally {await propertyPool.query('DELETE FROM outbox_events WHERE id=$1',[id]);}
});

test('bootstrap probes one id and HTTP failure schedules revalidation',async t=>{
  const service=new SearchService({source:new PropertySearchSource({mode:'fixture'})});
  const request=t.mock.method(service.meili,'request',async()=>({results:[{id:'one'}]}));
  const old={...process.env};
  try {
    assert.equal(await service.meili.isEmpty(),false);
    assert.match(String(request.mock.calls[0].arguments[0]),/limit=1$/);
    process.env.WEB_REVALIDATE_URL='http://127.0.0.1:3100/test';
    process.env.WEB_REVALIDATE_SECRET=randomUUID();
    const send=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:send.mock.callCount()?200:503}));
    await service.indexer.triggerWebRevalidate('EG-10000');
    await new Promise(resolve=>setTimeout(resolve,1200));
    assert.equal(send.mock.callCount(),2);
  } finally {
    process.env=old;
    await service.onModuleDestroy();
  }
});

import {transaction} from './src/database.mjs';
test('shared transaction rolls back all writes and returns a reusable connection',async()=>{
  const id=randomUUID();
  await assert.rejects(transaction(async db=>{
    await db.query("INSERT INTO outbox_events(id,event,aggregate_id,payload) VALUES ($1,'test.rollback',$1,'{}')",[id]);
    throw new Error('rejected operation');
  }),/rejected operation/);
  assert.equal((await propertyPool.query('SELECT id FROM outbox_events WHERE id=$1',[id])).rowCount,0);
});

import {listingProjection,publicPropertyEligibility} from './src/listing-sql.mjs';
import {lockActiveUser} from './src/modules/identity/index.mjs';
test('a compound without a district never inherits a district with the same numeric id',async()=>{
  const db=await propertyPool.connect();
  try {
    await db.query('BEGIN');
    const {rows:[place]}=await db.query(`SELECT co.id,co.city_id,c.governorate_id FROM compounds co
      JOIN cities c ON c.id=co.city_id JOIN districts d ON d.id=co.id AND d.city_id=c.id
      WHERE co.district_id IS NULL LIMIT 1`);
    assert.ok(place);
    const {rows:[user]}=await db.query("INSERT INTO users(full_name,email) VALUES ('Synthetic',$1) RETURNING id",[randomUUID()+'@example.test']);
    const {rows:[p]}=await db.query("INSERT INTO properties(owner_id,category_id,purpose) VALUES ($1,1,'SALE') RETURNING id",[user.id]);
    const {rows:[rev]}=await db.query(`INSERT INTO property_revisions(property_id,state,content,public_location,price_egp)
      VALUES ($1,'APPROVED',$2,$3,100000) RETURNING id`,[p.id,{location:{compoundId:place.id}},
      {areaIds:[place.governorate_id,place.city_id,place.id],precision:'AREA_ONLY',point:null}]);
    await db.query("UPDATE properties SET status='PUBLISHED', live_revision_id=$2, expires_at=now()+interval '1 hour' WHERE id=$1",[p.id,rev.id]);
    const {rows:[projection]}=await db.query(listingProjection+' WHERE '+publicPropertyEligibility+' AND p.id=$1',[p.id]);
    assert.equal(projection.compound.id,place.id);
    assert.equal(projection.district.id,null);
    assert.equal(projection.isEligible,true);
  } finally {await db.query('ROLLBACK');db.release();}
});

test('in-flight private write waits for concurrent account deletion then fails',async()=>{
  const {rows:[account]}=await propertyPool.query("INSERT INTO users(full_name,email) VALUES ('Synthetic',$1) RETURNING id",[randomUUID()+'@example.test']);
  const deletion=await propertyPool.connect();
  try {
    await deletion.query('BEGIN');
    await deletion.query("UPDATE users SET status='DELETED',deleted_at=now() WHERE id=$1",[account.id]);
    const pending=assert.rejects(transaction(db=>lockActiveUser(db,account.id)),{name:'UnauthorizedException'});
    await deletion.query('SELECT pg_sleep(0.05)');
    await deletion.query('COMMIT');
    await pending;
  } finally {
    await deletion.query('ROLLBACK');
    deletion.release();
    await propertyPool.query('DELETE FROM users WHERE id=$1',[account.id]);
  }
});

test('auto sitemap includes fixture slugs without loading listing media',async t=>{
  const service=new SearchService({source:new PropertySearchSource({mode:'auto'})});
  const full=t.mock.method(service.source,'listPublishedForIndexing');
  try {
    const result=await service.getSitemapEntries();
    assert.ok(result.properties.some(item=>item.refCode==='EG-10492'));
    assert.equal(full.mock.callCount(),0);
  } finally {await service.onModuleDestroy();}
});

test('a withdrawal arriving during staging runs after swap, and failed reads never delete documents',async t=>{
  const source=new PropertySearchSource({mode:'postgres'});
  const service=new SearchService({source});
  const meili=service.meili;
  const row=[...source.fixtures.values()][0];
  const active=new Set([row.id]);
  t.mock.method(meili,'ensureIndex',async()=>{});
  t.mock.method(meili,'getSettings',async()=>({}));
  t.mock.method(meili,'deleteIndex',async()=>{});
  t.mock.method(meili,'listDocumentVersions',async()=>new Map([[row.id,row.stateVersion]]));
  t.mock.method(service.cache,'invalidateAll',async()=>{});
  t.mock.method(source,'getLivePropertyState',async()=>null);
  t.mock.method(meili,'swapIndexes',async()=>active.add(row.id));
  t.mock.method(meili,'deleteDocument',async()=>active.delete(row.id));
  const deletes=t.mock.method(meili,'deleteDocuments',async()=>{});
  const list=t.mock.method(source,'listPublishedForIndexing',async()=>[row]);
  /** @type {Promise<unknown>|undefined} */
  let withdrawal;
  t.mock.method(meili,'addDocuments',async()=>{
    withdrawal=service.indexer.syncPropertyFromTruth(row.id);
    await source.pool.query('SELECT pg_sleep(0.05)');
    assert.equal(active.has(row.id),true);
  });
  try {
    await service.indexer.rebuildIndex();
    await withdrawal;
    assert.equal(active.has(row.id),false);
    list.mock.mockImplementation(async()=>{throw new Error('source offline');});
    await assert.rejects(service.indexer.reconcileIndex(),/source offline/);
    assert.equal(deletes.mock.callCount(),0);
  } finally {await service.onModuleDestroy();}
});

test('auto search source excludes un-backed fixtures in development while keeping them in test/fixture modes', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevMakaniEnv = process.env.MAKANI_ENV;
  const source = new PropertySearchSource({mode: 'auto'});
  try {
    process.env.NODE_ENV = 'development';
    delete process.env.MAKANI_ENV;
    assert.equal(source.shouldIncludeFixtures(), false);

    delete process.env.NODE_ENV;
    process.env.MAKANI_ENV = 'development';
    assert.equal(source.shouldIncludeFixtures(), false);

    process.env.NODE_ENV = 'test';
    delete process.env.MAKANI_ENV;
    assert.equal(source.shouldIncludeFixtures(), true);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevMakaniEnv === undefined) delete process.env.MAKANI_ENV;
    else process.env.MAKANI_ENV = prevMakaniEnv;
    await source.close();
  }
});
