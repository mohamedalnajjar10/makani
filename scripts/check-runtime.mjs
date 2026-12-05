import assert from 'node:assert/strict';
import sharp from 'sharp';
import {hash, verify} from '@node-rs/argon2';
import {Queue} from 'bullmq';
const image = await sharp({create:{width:1,height:1,channels:3,background:'white'}}).webp().toBuffer();
assert.equal((await sharp(image).metadata()).format,'webp');
assert(await verify(await hash('local-test'), 'local-test'));
const queue = new Queue('makani-runtime-check',{connection:{host:'127.0.0.1',port:16379}});
try {
  const job = await queue.add('probe',{});
  assert(job.id);
  assert(await queue.getJob(job.id));
  await job.remove();
} finally { await queue.close(); }
