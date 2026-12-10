import {z} from 'zod';
import {locationKind,referenceId} from './reference.mjs';

export const locationAliasInput=z.strictObject({kind:locationKind,id:referenceId,
  alias:z.string().trim().min(2).max(120),locale:z.enum(['ar','en']),
  aliasKind:z.enum(['SPELLING','TRANSLATION','ABBREVIATION','COLLOQUIAL']),
});
export const locationMergeInput=z.strictObject({kind:z.enum(['district','compound']),source:referenceId,target:referenceId})
  .refine(row=>row.source!==row.target);
