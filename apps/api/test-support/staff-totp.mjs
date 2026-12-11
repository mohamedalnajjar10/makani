import {createHmac} from 'node:crypto';

/** @param {string} base32 */
export function currentStaffCode(base32) {
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits=[...base32].map(char=>alphabet.indexOf(char).toString(2).padStart(5,'0')).join('');
  const secret=Buffer.from((bits.match(/.{8}/g)??[]).map(value=>parseInt(value,2)));
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
  const digest=createHmac('sha1',secret).update(counter).digest();
  return String((digest.readUInt32BE(digest[19]&15)&0x7fffffff)%1000000).padStart(6,'0');
}
