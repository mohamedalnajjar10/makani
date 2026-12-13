import {access,link,mkdir,unlink,writeFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {join,isAbsolute} from 'node:path';

/** Explicit local acceptance inbox. A hard link atomically publishes a complete message once.
 * @param {string} root @returns {Promise<ReturnType<typeof import('./mailpit.mjs').mailpitTransport>>} */
export async function localInbox(root) {
  if (!isAbsolute(root)) throw new Error('Local inbox requires an absolute path');
  await mkdir(root,{recursive:true,mode:0o700});
  const target=(/** @type {string} */ id)=>join(root,createHash('sha256').update(id).digest('hex')+'.json');
  return {
    async find(id) {
      try { await access(target(id)); return id; }
      catch(error) {
        if (/** @type {NodeJS.ErrnoException} */(error).code==='ENOENT') return null;
        throw error;
      }
    },
    async send(id,message) {
      const temp=join(root,randomUUID()+'.tmp');
      await writeFile(temp,JSON.stringify({id,...message}),{flag:'wx',mode:0o600});
      try { await link(temp,target(id)); }
      catch(error) {
        if (/** @type {NodeJS.ErrnoException} */(error).code!=='EEXIST') throw error;
      } finally { await unlink(temp); }
      return id;
    },
  };
}
