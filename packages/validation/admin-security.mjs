import {z} from 'zod';
export const adminChallenge=z.strictObject({code:z.string().regex(/^\d{6}$/)});
export const adminEnrollment=z.object({secret:z.string(),uri:z.string()});
export const adminFactorStatus=z.object({required:z.boolean(), enrolled:z.boolean(), verifiedUntil:z.iso.datetime().nullable()});
