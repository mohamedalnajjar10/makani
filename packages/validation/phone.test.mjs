import assert from 'node:assert/strict';
import {test} from 'node:test';
import {z} from 'zod';
import {
  compoundLeadInput,
  egyptPhoneInput,
  isValidEgyptPhone,
  normalizeEgyptPhone,
  parseEgyptPhone,
  phoneChallengeInput,
  planRequestInput,
  viewingCreate,
} from './index.mjs';

test('normalizeEgyptPhone converts all valid Egyptian mobile formats to E.164', () => {
  /** @type {Array<[string, string]>} */
  const cases = [
    ['01012345678', '+201012345678'],
    ['01123456789', '+201123456789'],
    ['01234567890', '+201234567890'],
    ['01545678901', '+201545678901'],
    ['1012345678', '+201012345678'],
    ['1123456789', '+201123456789'],
    ['1234567890', '+201234567890'],
    ['1545678901', '+201545678901'],
    ['201012345678', '+201012345678'],
    ['2001012345678', '+201012345678'],
    ['00201012345678', '+201012345678'],
    ['002001123456789', '+201123456789'],
    ['+201012345678', '+201012345678'],
    ['+2001234567890', '+201234567890'],
    ['010 1234 5678', '+201012345678'],
    ['011-2345-6789', '+201123456789'],
    ['(+20) 012-3456.7890', '+201234567890'],
    ['\u200f015 4567–8901\u200e', '+201545678901'],
    ['٠١٠١٢٣٤٥٦٧٨', '+201012345678'],
    ['٠١١-٢٣٤٥-٦٧٨٩', '+201123456789'],
    ['+٢٠١٢٣٤٥٦٧٨٩٠', '+201234567890'],
    ['۰۱۵۴۵۶۷۸۹۰۱', '+201545678901'],
  ];

  for (const [raw, expected] of cases) {
    assert.equal(normalizeEgyptPhone(raw), expected, `normalizeEgyptPhone(${JSON.stringify(raw)})`);
    assert.deepEqual(parseEgyptPhone(raw), {ok: true, value: expected});
    assert.equal(isValidEgyptPhone(raw), true);
    assert.equal(egyptPhoneInput.parse(raw), expected);
  }
});

test('parseEgyptPhone and Zod input schemas reject non-Egyptian or incomplete numbers', () => {
  const invalid = [
    '',
    '   ',
    '0101234567',
    '010123456789',
    '01312345678',
    '01412345678',
    '01912345678',
    '0223456789',
    '+966501234567',
    '+12025550123',
    '0101234abcd',
    '+20101234567',
  ];

  for (const raw of invalid) {
    assert.deepEqual(parseEgyptPhone(raw), {ok: false, value: null}, `expected invalid: ${JSON.stringify(raw)}`);
    assert.equal(isValidEgyptPhone(raw), false);
    assert.equal(egyptPhoneInput.safeParse(raw).success, false);
  }
});

test('all domain Zod schemas normalize Egyptian phone inputs and generate valid OpenAPI JSON schemas', () => {
  assert.deepEqual(phoneChallengeInput.parse({phone: '010 1234-5678'}), {phone: '+201012345678'});

  const futureSlot = new Date(Date.now() + 86_400_000).toISOString();
  const viewing = viewingCreate.parse({slots: [futureSlot], contactPhone: '٠١١٢٣٤٥٦٧٨٩'});
  assert.equal(viewing.contactPhone, '+201123456789');

  const planReq = planRequestInput.parse({
    planId: '01950000-0000-7000-8000-000000000001',
    phone: '201234567890',
  });
  assert.equal(planReq.phone, '+201234567890');

  const lead = compoundLeadInput.parse({
    fullName: 'أحمد علي',
    phone: '015-4567-8901',
    unitType: 'شقة',
    purpose: 'SALE',
  });
  assert.equal(lead.phone, '+201545678901');

  for (const schema of [phoneChallengeInput, viewingCreate, planRequestInput, compoundLeadInput]) {
    const jsonSchema = z.toJSONSchema(schema, {target: 'openapi-3.0'});
    assert.equal(jsonSchema.type, 'object');
  }
});
