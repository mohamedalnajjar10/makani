import assert from 'node:assert/strict';
import {createHmac,randomBytes,randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {createApp} from './src/app.mjs';
import {propertyPool} from './src/modules/properties/index.mjs';

/** @param {string} base32 */
function generate(base32) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bitString=[...base32].map(char=>alphabet.indexOf(char).toString(2).padStart(5,'0')).join('');
  const secret=Buffer.from((bitString.match(/.{8}/g)??[]).map(bits=>parseInt(bits,2)));
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const digest=createHmac('sha1',secret).update(counter).digest();
  return String((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}

test('Local admin TOTP gates staff routes, rejects replays and expires per session',async()=>{
  process.env.ADMIN_TOTP_REQUIRED='1';
  process.env.ADMIN_TOTP_KEY=randomBytes(32).toString('hex');
  process.env.AUTH_SIGNING_KEY=randomBytes(32).toString('hex');
  const app=await createApp();
  const users=/** @type {string[]} */ ([]);
  try {
    await app.init();
    const server=app.getHttpAdapter().getInstance();
    /** @param {string} role */
    async function register(role) {
      const email=randomUUID()+'@example.test', password=randomBytes(24).toString('base64url');
      const remoteAddress='fd04::'+randomBytes(2).toString('hex');
      const created=await server.inject({method:'POST',url:'/v1/auth/register',remoteAddress,
        headers:{'idempotency-key':randomUUID()},payload:{email,password,fullName:'Synthetic staff fixture'}});
      assert.equal(created.statusCode,201);
      const id=created.json().id;
      users.push(id);
      await propertyPool.query('UPDATE users SET role=$2 WHERE id=$1',[id,role]);
      async function session() {
        const login=await server.inject({method:'POST',url:'/v1/auth/login',remoteAddress,payload:{email,password}});
        assert.equal(login.statusCode,200);
        return {authorization:'Bearer '+login.json().accessToken};
      }
      return {id,headers:await session(),session};
    }
    const admin=await register('ADMIN');
    const seeker=await register('SEEKER');
    const moderator=await register('MODERATOR');
    const queue='/v1/admin/plan-requests';
    assert.equal((await server.inject({method:'GET',url:queue,headers:admin.headers})).statusCode,401);
    const enroll='/v1/admin/2fa/enroll';
    assert.equal((await server.inject({method:'POST',url:enroll,headers:seeker.headers})).statusCode,403);
    const enrolled=await server.inject({method:'POST',url:enroll,headers:admin.headers});
    assert.equal(enrolled.statusCode,201);
    assert.equal(enrolled.headers['cache-control'],'private, no-store');
    const code=generate(enrolled.json().secret);
    const send=(/** @type {{authorization:string}} */ headers,/** @type {string} */ token)=>
      server.inject({method:'POST',url:'/v1/admin/2fa/challenge',headers,payload:{code:token}});
    const verified=await Promise.all([send(admin.headers,code),send(admin.headers,code)]);
    assert.deepEqual(verified.map(result=>result.statusCode).sort(),[201,401]);
    assert.equal((await server.inject({method:'GET',url:queue,headers:admin.headers})).statusCode,200);
    const another=await admin.session();
    assert.equal((await server.inject({method:'GET',url:queue,headers:another})).statusCode,401);
    assert.equal((await server.inject({method:'POST',url:enroll,headers:admin.headers})).statusCode,409);
    const mod=await server.inject({method:'POST',url:enroll,headers:moderator.headers});
    assert.equal(mod.statusCode,201);
    assert.equal((await send(moderator.headers,generate(mod.json().secret))).statusCode,201);
    assert.equal((await server.inject({method:'GET',url:queue,headers:moderator.headers})).statusCode,403);
    await propertyPool.query("UPDATE admin_step_up SET expires_at=now()-interval '1 minute' WHERE user_id=$1",[admin.id]);
    assert.equal((await server.inject({method:'GET',url:queue,headers:admin.headers})).statusCode,401);
  } finally {
    await propertyPool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[users]);
    await app.close();
  }
});
