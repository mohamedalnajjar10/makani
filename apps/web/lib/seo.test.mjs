import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  buildAlternates,
  buildBreadcrumbJsonLd,
  buildRealEstateListingJsonLd,
  buildRobots,
  escapeXml,
  getSiteUrl,
  isStagingEnvironment,
  serializeJsonLd,
} from './seo.mjs';

test('SEO alternates include canonical and ar-EG / en / x-default hreflang without query params', () => {
  const alts = buildAlternates('ar', '/rent/apartments/cairo/new-cairo/fifth-settlement');
  assert(alts.canonical.endsWith('/ar/rent/apartments/cairo/new-cairo/fifth-settlement'));
  assert(alts.languages['ar-EG'].endsWith('/ar/rent/apartments/cairo/new-cairo/fifth-settlement'));
  assert(alts.languages.en.endsWith('/en/rent/apartments/cairo/new-cairo/fifth-settlement'));
  assert.equal(alts.languages['x-default'], alts.languages['ar-EG']);
});

test('staging environment enforces noindex, nofollow regardless of page config', () => {
  const prev = process.env.MAKANI_ENV;
  try {
    process.env.MAKANI_ENV = 'staging';
    assert.equal(isStagingEnvironment(), true);
    const robots = buildRobots({noindex: false});
    assert.equal(robots.index, false);
    assert.equal(robots.follow, false);

    process.env.MAKANI_ENV = 'production';
    assert.equal(isStagingEnvironment(), false);
    assert.equal(buildRobots({noindex: false}).index, true);
    assert.equal(buildRobots({noindex: true}).index, false);
  } finally {
    if (prev === undefined) delete process.env.MAKANI_ENV;
    else process.env.MAKANI_ENV = prev;
  }
});

test('JSON-LD builders emit valid RealEstateListing and BreadcrumbList schemas', () => {
  const listing = buildRealEstateListingJsonLd({
    refCode: 'EG-10492',
    titleAr: 'شقة مفروشة بالتجمع الخامس',
    descriptionAr: 'وصف العقار',
    priceEgp: 15000,
    purpose: 'RENT',
    publishedAt: 1764950400,
    locationNamesAr: ['القاهرة', 'القاهرة الجديدة', 'التجمع الخامس'],
    geo: {lat: 30.0081, lng: 31.4905},
  }, 'ar', 'https://makani.eg/ar/property/EG-10492/test');

  assert.equal(listing['@type'], 'RealEstateListing');
  assert.equal(listing.offers['@type'], 'Offer');
  assert.equal(listing.offers.priceCurrency, 'EGP');
  assert.equal(listing.contentLocation['@type'], 'Place');
  assert.equal(listing.contentLocation.geo?.['@type'], 'GeoCoordinates');

  const crumbs = buildBreadcrumbJsonLd([
    {name: 'الرئيسية', url: 'https://makani.eg/ar'},
    {name: 'للإيجار', url: 'https://makani.eg/ar/rent'},
  ]);
  assert.equal(crumbs['@type'], 'BreadcrumbList');
  assert.equal(crumbs.itemListElement.length, 2);
});

test('JSON-LD escapes markup characters without changing the decoded data', () => {
  const listing = {name: 'شقة <وسط البلد>', description: 'A < B & C'};
  const serialized = serializeJsonLd(listing);
  assert.equal(serialized.includes('<'), false);
  assert.deepEqual(JSON.parse(serialized), listing);
});

test('escapeXml escapes all XML special characters and getSiteUrl prefers runtime MAKANI_WEB_ORIGIN', () => {
  assert.equal(escapeXml(`https://makani.eg/?a=1&b="2"&c='3'<tag>`),
    'https://makani.eg/?a=1&amp;b=&quot;2&quot;&amp;c=&apos;3&apos;&lt;tag&gt;');
  const prevOrigin = process.env.MAKANI_WEB_ORIGIN;
  const prevPublic = process.env.NEXT_PUBLIC_SITE_URL;
  try {
    process.env.NEXT_PUBLIC_SITE_URL = 'https://build-time.example.test/';
    process.env.MAKANI_WEB_ORIGIN = 'https://runtime.makani.eg/';
    assert.equal(getSiteUrl(), 'https://runtime.makani.eg');
    delete process.env.MAKANI_WEB_ORIGIN;
    assert.equal(getSiteUrl(), 'https://build-time.example.test');
  } finally {
    if (prevOrigin === undefined) delete process.env.MAKANI_WEB_ORIGIN;
    else process.env.MAKANI_WEB_ORIGIN = prevOrigin;
    if (prevPublic === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = prevPublic;
  }
});
