import {createCipheriv,createDecipheriv,createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {ForbiddenError} from '@casl/ability';
import {ConflictException,ServiceUnavailableException,UnauthorizedException} from '@nestjs/common';
import {defineAbilityFor} from './ability.mjs';

/** @typedef {{id:string,role:string,sessionId:string}} Staff */
/** @typedef {import('pg').Pool} Pool */
const base32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** @param {Buffer} value */
function encodeBase32(value) {
  let accumulator=0,bits=0,encoded='';
  for (const byte of value) {
    accumulator=(accumulator<<8)|byte;
    bits+=8;
    while (bits>=5) {
      bits-=5;
      encoded+=base32[(accumulator>>>bits)&31];
    }
  }
  return bits?encoded+base32[(accumulator<<(5-bits))&31]:encoded;
}

function encryptionKey() {
  const value=process.env.ADMIN_TOTP_KEY || (process.env.NODE_ENV!=='production' && process.env.AUTH_SIGNING_KEY) || '';
  if (!/^[a-fA-F0-9]{64}$/.test(value)) throw new ServiceUnavailableException();
  return Buffer.from(value,'hex');
}

/** @param {Buffer} secret @param {string} id */
function protect(secret,id) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv).setAAD(Buffer.from(id));
  const value=Buffer.concat([cipher.update(secret),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),value]).toString('base64url');
}

/** @param {string} value @param {string} id */
function recover(value,id) {
  const bytes=Buffer.from(value,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),bytes.subarray(0,12))
    .setAAD(Buffer.from(id)).setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]);
}

/** @param {Buffer} secret @param {bigint} counter */
function codeAt(secret,counter) {
  const message=Buffer.alloc(8);
  message.writeBigUInt64BE(counter);
  const hash=createHmac('sha1',secret).update(message).digest();
  const start=hash[hash.length-1]&15;
  const number=(hash.readUInt32BE(start)&0x7fffffff)%1000000;
  return Buffer.from(String(number).padStart(6,'0'));
}

export const staffStepUpRequired=()=>process.env.NODE_ENV==='production' || process.env.ADMIN_TOTP_REQUIRED==='1';

/** @param {Staff} actor */
function authorize(actor) {
  ForbiddenError.from(defineAbilityFor(actor)).throwUnlessCan('verify','StaffSecondFactor');
}

/** @param {Pool} pool @param {Staff} actor */
export async function enrollAdminFactor(pool,actor) {
  authorize(actor);
  const secret=randomBytes(20);
  const result=await pool.query(`INSERT INTO admin_totp(user_id,encrypted_secret) VALUES ($1,$2)
    ON CONFLICT(user_id) DO UPDATE SET encrypted_secret=EXCLUDED.encrypted_secret
    WHERE admin_totp.verified_at IS NULL RETURNING user_id`,[actor.id,protect(secret,actor.id)]);
  if (!result.rowCount) throw new ConflictException({code:'TOTP_ALREADY_ENROLLED'});
  const encoded=encodeBase32(secret);
  const uri='otpauth://totp/Makani%20Admin:'+encodeURIComponent(actor.id)+'?'+new URLSearchParams({
    secret:encoded,issuer:'Makani Admin',algorithm:'SHA1',digits:'6',period:'30',
  }).toString();
  return {secret:encoded,uri};
}

/** @param {Pool} pool @param {Staff} actor */
export async function adminFactorStatus(pool,actor) {
  authorize(actor);
  const {rows:[row]}=await pool.query(`SELECT a.verified_at, g.expires_at FROM admin_totp a LEFT JOIN admin_step_up g
    ON g.user_id=a.user_id AND g.session_id=$2 AND g.expires_at>now() WHERE a.user_id=$1`,[actor.id,actor.sessionId]);
  return {required:staffStepUpRequired(),enrolled:Boolean(row?.verified_at),verifiedUntil:row?.expires_at?.toISOString()??null};
}

/** @param {Pool} pool @param {Staff} actor @param {string} code */
export async function confirmAdminFactor(pool,actor,code) {
  authorize(actor);
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    const {rows:[row]}=await db.query('SELECT * FROM admin_totp WHERE user_id=$1 FOR UPDATE',[actor.id]);
    if (!row) throw new UnauthorizedException();
    const secret=recover(row.encrypted_secret,actor.id);
    const now=BigInt(Math.floor(Date.now()/30000));
    const supplied=Buffer.from(code);
    const accepted=[now,now-1n,now+1n].find(counter=>
      counter>(row.last_counter===null?-1n:BigInt(row.last_counter)) && timingSafeEqual(codeAt(secret,counter),supplied));
    if (accepted===undefined) throw new UnauthorizedException({code:'ADMIN_TOTP_INVALID'});
    await db.query('UPDATE admin_totp SET last_counter=$2,verified_at=COALESCE(verified_at,now()) WHERE user_id=$1',[actor.id,accepted.toString()]);
    const {rows:[grant]}=await db.query(`
      INSERT INTO admin_step_up(session_id,user_id,expires_at) VALUES ($1,$2,now()+interval '10 minutes')
      ON CONFLICT(session_id) DO UPDATE SET expires_at=EXCLUDED.expires_at RETURNING expires_at
    `,[actor.sessionId,actor.id]);
    await db.query('COMMIT');
    return {required:staffStepUpRequired(),enrolled:true,verifiedUntil:grant.expires_at.toISOString()};
  } catch(error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
