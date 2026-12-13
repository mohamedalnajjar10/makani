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
