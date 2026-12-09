import {z} from 'zod';

const uuid = z.uuid();
const version = z.number().int().positive();
const point = z.strictObject({lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180)});
export const egpPrice = z.string().regex(/^[1-9][0-9]{0,18}$/).refine(value => value.length < 19 || value <= '9223372036854775807');
const ref = z.string().regex(/^EG-\d+$/);
export const publicPropertyV1 = z.strictObject({
  propertyId: uuid, ref, revisionId: uuid, version,
  purpose: z.enum(['SALE', 'RENT']), categoryId: z.number().int().positive(),
  title: z.string().min(1), description: z.string().min(1),
  location: z.strictObject({
    precision: z.enum(['AREA_ONLY', 'APPROXIMATE', 'EXACT']),
    areaIds: z.array(z.number().int().positive()).min(2).max(4), point: point.nullable(),
  }),
  priceEgp: egpPrice,
  rentPeriod: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']).nullable(),
  images: z.array(z.strictObject({
    id: uuid, blurhash: z.string().min(6),
    variants: z.strictObject({thumb: z.string(), md: z.string(), lg: z.string()}),
  })),
  canonicalPath: z.strictObject({ar: z.string(), en: z.string()}),
  expiresAt: z.iso.datetime(),
}).refine((p) => (
  (p.purpose === 'RENT') === (p.rentPeriod !== null) &&
  (p.location.precision === 'AREA_ONLY' || p.location.point !== null) &&
  p.canonicalPath.ar === '/ar/property/' + p.ref && p.canonicalPath.en === '/en/property/' + p.ref &&
  p.images.every(({id, variants}) => Object.entries(variants).every(([size, path]) =>
    path === '/v1/public/property-media/' + id + '/' + size))
));

export const propertyEventV1 = z.strictObject({
  schemaVersion: z.literal(1), eventId: uuid,
  type: z.enum(['property.published', 'property.updated', 'property.hidden']),
  occurredAt: z.iso.datetime(), propertyId: uuid, version,
  projection: publicPropertyV1.nullable(),
}).refine((event) => event.type === 'property.hidden'
  ? event.projection === null
  : event.projection?.propertyId === event.propertyId && event.projection.version === event.version);
