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
