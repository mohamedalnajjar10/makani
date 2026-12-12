import {z} from 'zod';

const email = z.email().max(254).transform(value => value.toLowerCase());
const password = z.string().min(12).max(128);
const platform = z.enum(['WEB', 'IOS', 'ANDROID']).default('WEB');
const role = z.enum(['SEEKER', 'LISTER', 'MODERATOR', 'ADMIN']);

export const registrationInput = z.strictObject({email, password, fullName: z.string().trim().min(2).max(120)});
export const accountProfileInput = registrationInput.pick({fullName: true});
export const loginInput = z.strictObject({email, password: z.string().min(1).max(128), platform});
export const refreshInput = z.strictObject({refreshToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/)});
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9_-]{16,128}$/);
export const phoneChallengeInput = z.strictObject({
  phone: z.string().regex(/^[+]20(?:10|11|12|15)[0-9]{8}$/),
  turnstile: z.string().min(1).max(2048).optional(),
});
export const phoneVerificationInput = z.strictObject({challengeId: z.uuid(), code: z.string().regex(/^[0-9]{6}$/)});
export const phoneChallengeResponse = z.object({challengeId: z.uuid(), expiresAt: z.iso.datetime()});
export const listerUpgradeInput = z.strictObject({listerType: z.enum(['OWNER', 'BROKER', 'DEVELOPER'])});
const nonce = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
export const oauthChallengeInput = z.strictObject({provider: z.literal('google')});
export const oauthChallengeResponse = z.object({nonce});
export const oauthInput = z.strictObject({
  idToken: z.string().min(1).max(16384), nonce, platform, fullName: z.string().trim().min(2).max(120).optional(),
});

export const accountResponse = z.object({
  id: z.uuid(), fullName: z.string(), role, phoneVerified: z.boolean(),
});
export const sessionResponse = z.object({accessToken: z.string(), refreshToken: z.string()});
export const accessClaims = z.object({
  sub: z.uuid(), sid: z.uuid(), role, tv: z.number().int().nonnegative(), pv: z.boolean(),
});
export const sessionId = z.uuid();
export const sessionCursor = z.string().max(100).refine(value => {
  const parts = value.split('~');
  return parts.length === 2 && z.iso.datetime().safeParse(parts[0]).success && sessionId.safeParse(parts[1]).success;
}).optional();
export const sessionList = z.object({
  items: z.array(z.object({sessionId, platform: z.enum(['WEB', 'IOS', 'ANDROID']),
    createdAt: z.iso.datetime(), expiresAt: z.iso.datetime()})),
  nextCursor: z.string().nullable(),
});
export const whatsappWebhookQuery = z.object({
  'hub.mode': z.literal('subscribe'),
  'hub.verify_token': z.string().min(1).max(256),
  'hub.challenge': z.string().regex(/^\d{1,32}$/),
});

export const problemDetails = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
});
