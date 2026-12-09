import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  calculateMonthlyEquivalentEgp,
  GENERAL_SEARCH_SYNONYMS,
  normalizeArabicText,
  searchPropertiesQuery,
} from './index.mjs';

test('normalizeArabicText normalizes hamza, taa marbuta, alif maqsura, diacritics, tatweel, and Arabic-Indic digits', () => {
  assert.equal(normalizeArabicText('شَقَّةٌ للإيجار بالتجمُّع الخامِس — ٣ غُرف'), 'شقه للايجار بالتجمع الخامس 3 غرف');
  assert.equal(normalizeArabicText('أرض إستثمارية آمنة ٱخرى مؤثثة مهيئة'), 'ارض استثماريه امنه اخري موثثه مهييه');
  assert.equal(normalizeArabicText('Apartment   New-Cairo  ٥٠٠٠'), 'apartment new cairo 5000');
});

test('calculateMonthlyEquivalentEgp converts daily, weekly, monthly, and yearly rents consistently', () => {
  assert.equal(calculateMonthlyEquivalentEgp(3000, 'DAILY'), 90000);
  assert.equal(calculateMonthlyEquivalentEgp(7000, 'WEEKLY'), 30000);
  assert.equal(calculateMonthlyEquivalentEgp(15000, 'MONTHLY'), 15000);
  assert.equal(calculateMonthlyEquivalentEgp(120000, 'YEARLY'), 10000);
  assert.equal(calculateMonthlyEquivalentEgp(3000000, null), null);
});

test('GENERAL_SEARCH_SYNONYMS excludes location names (Master Plan Section 12.6)', () => {
  const allTerms = new Set([
    ...Object.keys(GENERAL_SEARCH_SYNONYMS),
    ...Object.values(GENERAL_SEARCH_SYNONYMS).flat(),
  ]);
  assert(!allTerms.has('التجمع الخامس'));
  assert(!allTerms.has('new cairo'));
  assert(!allTerms.has('القاهره الجديده'));
  assert(allTerms.has('شقه'));
  assert(allTerms.has('apartment'));
});

test('searchPropertiesQuery validates filters, coercion, and defaults', () => {
  const parsed = searchPropertiesQuery.parse({
    q: 'شقة إيجار التجمع',
    purpose: 'RENT',
    furnishing: 'FURNISHED',
    isSeasonal: 'true',
    amenities: '1,4,7',
    priceMin: '5000',
    priceMax: '50000',
  });
  assert.equal(parsed.purpose, 'RENT');
  assert.equal(parsed.isSeasonal, true);
  assert.deepEqual(parsed.amenities, [1, 4, 7]);
  assert.equal(parsed.sort, 'featured');
  assert.equal(parsed.page, 1);
  assert.equal(parsed.limit, 20);
});
