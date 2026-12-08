import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeLocation} from './reference.mjs';

test('normalizeLocation folds Arabic diacritics, hamza variants, tatweel and Arabic-Indic digits', () => {
  assert.equal(normalizeLocation('أَلْقَاهِرَةُ الجَدِيدَة'), 'القاهره الجديده');
  assert.equal(normalizeLocation('حدائق الأهرام'), 'حدايق الاهرام');
  assert.equal(normalizeLocation('فؤاد ـ مؤتة'), 'فواد موته');
  assert.equal(normalizeLocation('٦ أكتوبر'), '6 اكتوبر');
  assert.equal(normalizeLocation('مـدينـة ١٥ مـايو'), 'مدينه 15 مايو');
  assert.equal(normalizeLocation('  Fifth   Settlement  '), 'fifth settlement');
});
