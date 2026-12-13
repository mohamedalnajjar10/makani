import {ServiceUnavailableException, UnauthorizedException} from '@nestjs/common';
import {SignJWT, jwtVerify} from 'jose';
import {accessClaims} from '@makani/validation';

const issuer = 'makani';
const audience = 'makani-api';

export function identityKey() {
  const secret = process.env.AUTH_SIGNING_KEY;
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) throw new ServiceUnavailableException();
  return Buffer.from(secret, 'hex');
}

export function previousIdentityKey() {
  const secret = process.env.AUTH_SIGNING_KEY_PREVIOUS;
  if (!secret || !/^[a-fA-F0-9]{64}$/.test(secret)) return null;
  return Buffer.from(secret, 'hex');
}

/** @param {import('pg').QueryResultRow} account @param {string} familyId */
export function issueAccess(account, familyId) {
  const claims = accessClaims.parse({
    sub: account.id, role: account.role, tv: account.token_version, pv: Boolean(account.phone_verified_at), sid: familyId,
  });
  return new SignJWT(claims).setProtectedHeader({alg: 'HS256', typ: 'JWT'})
    .setIssuer(issuer).setAudience(audience).setIssuedAt().setExpirationTime('15m').sign(identityKey());
}

/** @param {string | undefined} authorization @param {import('pg').Pool} pool @returns {Promise<import('pg').QueryResultRow & {id:string, role:string, sessionId:string, token_version:number}>} */
export async function authenticate(authorization, pool) {
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) throw new UnauthorizedException();
  const verifyOptions = {
    algorithms: ['HS256'], issuer, audience, requiredClaims: ['sub', 'exp', 'iat'], maxTokenAge: '15m',
  };
  const primary = identityKey();
  let verified = await jwtVerify(token, primary, verifyOptions).catch(() => null);
  if (!verified) {
    const previous = previousIdentityKey();
    if (previous) verified = await jwtVerify(token, previous, verifyOptions).catch(() => null);
  }
  const claims = accessClaims.safeParse(verified?.payload);
  if (!claims.success) throw new UnauthorizedException();

  const {rows: [account]} = await pool.query(`
    SELECT id, full_name, role, phone_verified_at, token_version FROM users u
    WHERE u.id = $1 AND u.token_version = $2 AND u.status = 'ACTIVE' AND u.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM refresh_tokens WHERE user_id = u.id AND family_id = $3
        AND revoked_at IS NULL AND expires_at > now())
  `, [claims.data.sub, claims.data.tv, claims.data.sid]);
  if (!account) throw new UnauthorizedException();
  return {...account, id: account.id, role: account.role, sessionId: claims.data.sid, token_version: claims.data.tv};
}

/** @param {import('pg').PoolClient} db @param {string} id */
export async function lockActiveUser(db,id) {
  const result=await db.query("SELECT id FROM users WHERE id=$1 AND status='ACTIVE' AND deleted_at IS NULL FOR SHARE",[id]);
  if (!result.rowCount) throw new UnauthorizedException();
}
