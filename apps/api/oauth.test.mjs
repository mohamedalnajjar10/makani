import assert from 'node:assert/strict';
import {test} from 'node:test';
import {generateKeyPair, SignJWT} from 'jose';
import {verifyProviderToken} from './src/modules/identity/oauth.mjs';

for (const [provider, issuer] of /** @type {const} */ ([
  ['google', 'https://accounts.google.com'], ['apple', 'https://appleid.apple.com'],
])) {
  test(`${provider} verifies signature, issuer, audience, expiry and nonce`, async () => {
    const keys = await generateKeyPair('RS256');
    const alternate = await generateKeyPair('RS256');
    const nonce = 'fixture-nonce';
    const audience = 'makani.test.client';
    const args = {iss: issuer, aud: audience, sub: 'fixture-user', exp: Math.floor(Date.now() / 1000) + 300, nonce};
    const sign = (/** @type {import('jose').JWTPayload} */ claims, key = keys.privateKey) =>
      new SignJWT(claims).setProtectedHeader({alg: 'RS256'}).setIssuedAt().sign(key);
    const verify = (/** @type {string} */ jwt) => verifyProviderToken(provider, jwt, nonce, [audience], async () => keys.publicKey);

    assert.equal((await verify(await sign(args))).sub, 'fixture-user');
    await assert.rejects(verify(await sign(args, alternate.privateKey)), {status: 401});
    await assert.rejects(verify(await sign({...args, iss: 'https://example.test'})), {status: 401});
    await assert.rejects(verify(await sign({...args, aud: 'other-client'})), {status: 401});
    await assert.rejects(verify(await sign({...args, exp: 1})), {status: 401});
    await assert.rejects(verify(await sign({...args, nonce: 'other-nonce'})), {status: 401});
  });
}
