import {createWriteStream} from 'node:fs';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import {calculateMonthlyEquivalentEgp, normalizeArabicText} from '../packages/validation/index.mjs';
import {MeilisearchClient} from '../apps/api/src/modules/search/meilisearch.mjs';

const args = new Map(
  process.argv.slice(2).map(arg => {
    const [k, v] = arg.replace(/^--/, '').split('=');
    return [k, v ?? 'true'];
  }),
);

const totalCount = Math.max(1, Number.parseInt(args.get('count') || '500000', 10));
const batchSize = Math.max(100, Number.parseInt(args.get('batch') || '5000', 10));
const target = args.get('target') || 'ndjson'; // 'ndjson' | 'meilisearch'
const indexName = args.get('index') || process.env.MEILISEARCH_INDEX || 'properties_500k';
const outFile = args.get('out') || path.join(process.cwd(), 'tmp', `synthetic-${totalCount}.ndjson`);

const LOCATIONS = [
  {govId: 1, govSlug: 'cairo', govAr: 'القاهرة', govEn: 'Cairo', cityId: 17, citySlug: 'new-cairo', cityAr: 'القاهرة الجديدة', cityEn: 'New Cairo', distId: 140, distSlug: 'fifth-settlement', distAr: 'التجمع الخامس', distEn: 'Fifth Settlement', lat: 30.0081, lng: 31.4905, aliases: ['التجمع', '5th settlement']},
  {govId: 1, govSlug: 'cairo', govAr: 'القاهرة', govEn: 'Cairo', cityId: 17, citySlug: 'new-cairo', cityAr: 'القاهرة الجديدة', cityEn: 'New Cairo', distId: 141, distSlug: 'al-rehab', distAr: 'الرحاب', distEn: 'Al Rehab', lat: 30.0609, lng: 31.4913, aliases: ['الرحاب', 'rehab']},
  {govId: 1, govSlug: 'cairo', govAr: 'القاهرة', govEn: 'Cairo', cityId: 18, citySlug: 'maadi', cityAr: 'المعادي', cityEn: 'Maadi', distId: 181, distSlug: 'degla', distAr: 'دجلة', distEn: 'Degla', lat: 29.9602, lng: 31.2769, aliases: ['المعادي']},
  {govId: 2, govSlug: 'giza', govAr: 'الجيزة', govEn: 'Giza', cityId: 201, citySlug: 'sheikh-zayed', cityAr: 'الشيخ زايد', cityEn: 'Sheikh Zayed', distId: 2011, distSlug: 'zayed-central', distAr: 'وسط زايد', distEn: 'Zayed Central', lat: 30.0444, lng: 30.9852, aliases: ['زايد']},
  {govId: 2, govSlug: 'giza', govAr: 'الجيزة', govEn: 'Giza', cityId: 202, citySlug: '6th-of-october', cityAr: '6 أكتوبر', cityEn: '6th of October', distId: 2021, distSlug: 'al-motamayez', distAr: 'الحي المتميز', distEn: 'Al Motamayez', lat: 29.9723, lng: 30.9412, aliases: ['اكتوبر', 'october']},
  {govId: 3, govSlug: 'alexandria', govAr: 'الإسكندرية', govEn: 'Alexandria', cityId: 3010, citySlug: 'alexandria-city', cityAr: 'مدينة الإسكندرية', cityEn: 'Alexandria City', distId: 30101, distSlug: 'smouha', distAr: 'سموحة', distEn: 'Smouha', lat: 31.2156, lng: 29.9553, aliases: ['اسكندريه', 'alex']},
  {govId: 23, govSlug: 'matrouh', govAr: 'مطروح', govEn: 'Matrouh', cityId: 301, citySlug: 'north-coast', cityAr: 'الساحل الشمالي', cityEn: 'North Coast', distId: 3011, distSlug: 'marassi', distAr: 'مراسي', distEn: 'Marassi', lat: 30.9718, lng: 28.7652, aliases: ['الساحل', 'sahel']},
  {govId: 19, govSlug: 'red-sea', govAr: 'البحر الأحمر', govEn: 'Red Sea', cityId: 1901, citySlug: 'hurghada', cityAr: 'الغردقة', cityEn: 'Hurghada', distId: 19011, distSlug: 'el-gouna', distAr: 'الجونة', distEn: 'El Gouna', lat: 27.3949, lng: 33.6782, aliases: ['الغردقه', 'gouna']},
];

const CATEGORIES = [
  {id: 1, slug: 'apartments', ar: 'شقة', en: 'Apartment'},
  {id: 2, slug: 'villas', ar: 'فيلا', en: 'Villa'},
  {id: 4, slug: 'chalets', ar: 'شاليه', en: 'Chalet'},
  {id: 3, slug: 'duplexes', ar: 'دوبلكس', en: 'Duplex'},
  {id: 7, slug: 'offices', ar: 'مكتب إداري', en: 'Office'},
];

const FURNISHINGS = ['FURNISHED', 'SEMI_FURNISHED', 'UNFURNISHED'];
const FINISHINGS = ['CORE_SHELL', 'SEMI_FINISHED', 'FULLY_FINISHED', 'SUPER_LUX', 'ULTRA_LUX'];
const LISTER_TYPES = ['OWNER', 'BROKER', 'DEVELOPER'];

/** @param {number} i */
function generateDocument(i) {
  const loc = LOCATIONS[i % LOCATIONS.length];
  const cat = CATEGORIES[i % CATEGORIES.length];
  const isRent = i % 2 === 0;
  const purpose = isRent ? 'RENT' : 'SALE';
  const isDailyChalet = isRent && cat.slug === 'chalets' && i % 4 === 0;
  const rentPeriod = isRent ? (isDailyChalet ? 'DAILY' : 'MONTHLY') : null;
  const areaSqm = 85 + ((i * 17) % 340);
  const priceEgp = isRent
    ? (isDailyChalet ? 2000 + ((i * 250) % 5000) : 7000 + ((i * 1500) % 45000))
    : 1800000 + ((i * 250000) % 18000000);
  const bedrooms = cat.slug === 'offices' ? null : 1 + (i % 5);
  const bathrooms = 1 + (i % 4);
  const refCode = `EG-S${String(100000 + i)}`;
  const titleAr = `${cat.ar} ${isRent ? 'للإيجار' : 'للبيع'} في ${loc.distAr} ${loc.cityAr} ${areaSqm} متر`;
  const titleEn = `${areaSqm}sqm ${cat.en} for ${isRent ? 'Rent' : 'Sale'} in ${loc.distEn}, ${loc.cityEn}`;
  const jitterLat = (((i * 37) % 200) - 100) * 0.0001;
  const jitterLng = (((i * 53) % 200) - 100) * 0.0001;

  return {
    id: `syn-${i}`,
    refCode,
    slug: `${cat.slug}-${loc.distSlug}-${i}`,
    revisionId: `rev-${i}`,
    stateVersion: 1,
    purpose,
    categoryId: cat.id,
    categorySlug: cat.slug,
    categoryNameAr: cat.ar,
    categoryNameEn: cat.en,
    titleAr,
    titleEn,
    searchText: normalizeArabicText(`${titleAr} ${titleEn} ${loc.govAr} ${loc.cityAr} ${loc.distAr} ${loc.aliases.join(' ')}`),
    priceEgp,
    rentPeriod,
    monthlyEquivalentEgp: isRent ? calculateMonthlyEquivalentEgp(priceEgp, rentPeriod) : null,
    rentContract: isRent ? 'NEW_LAW' : null,
    isSeasonal: isDailyChalet,
    furnishing: FURNISHINGS[i % FURNISHINGS.length],
    areaSqm,
    pricePerSqm: Math.round(priceEgp / areaSqm),
    bedrooms,
    bathrooms,
    finishingType: FINISHINGS[i % FINISHINGS.length],
    salePayment: isRent ? [] : ['CASH', 'INSTALLMENTS'],
    amenityIds: [1, 2 + (i % 5)],
    governorateId: loc.govId,
    governorateSlug: loc.govSlug,
    cityId: loc.cityId,
    citySlug: loc.citySlug,
    districtId: loc.distId,
    districtSlug: loc.distSlug,
    compoundId: null,
    compoundSlug: null,
    locationNamesAr: [loc.govAr, loc.cityAr, loc.distAr],
    locationNamesEn: [loc.govEn, loc.cityEn, loc.distEn],
    locationAliases: loc.aliases.map(normalizeArabicText),
    locationPrecision: 'APPROXIMATE',
    _geo: {
      lat: Math.round((loc.lat + jitterLat) * 10000) / 10000,
      lng: Math.round((loc.lng + jitterLng) * 10000) / 10000,
    },
    isFeatured: i % 20 === 0,
    featuredRank: i % 20 === 0 ? 5 : 0,
    publishedAt: 1764950400 - (i % 864000),
    coverUrl: null,
    galleryUrls: [],
    mediaCount: 0,
    listerType: LISTER_TYPES[i % LISTER_TYPES.length],
    isVerifiedLister: i % 3 === 0,
  };
}

const started = performance.now();

if (target === 'ndjson') {
  await mkdir(path.dirname(outFile), {recursive: true});
  const stream = createWriteStream(outFile, {encoding: 'utf8'});
  for (let i = 0; i < totalCount; i++) {
    const line = `${JSON.stringify(generateDocument(i))}\n`;
    if (!stream.write(line)) {
      await new Promise(resolve => stream.once('drain', resolve));
    }
  }
  await new Promise(resolve => stream.end(resolve));
  const durationMs = Math.round(performance.now() - started);
  console.log(JSON.stringify({target, count: totalCount, outFile, durationMs}));
} else if (target === 'meilisearch') {
  const client = new MeilisearchClient({indexName});
  await client.ensureIndex(indexName);
  for (let offset = 0; offset < totalCount; offset += batchSize) {
    const size = Math.min(batchSize, totalCount - offset);
    const batch = [];
    for (let j = 0; j < size; j++) batch.push(generateDocument(offset + j));
    await client.addDocuments(batch, indexName);
  }
  const durationMs = Math.round(performance.now() - started);
  console.log(JSON.stringify({target, count: totalCount, indexName, durationMs}));
} else {
  throw new Error(`Unsupported target: ${target}`);
}
