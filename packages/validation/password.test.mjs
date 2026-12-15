import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluatePassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  registrationInput,
} from './identity.mjs';

test('evaluatePassword.isValid matches backend registrationInput password schema 100%', () => {
  assert.equal(PASSWORD_MIN_LENGTH, 12);
  assert.equal(PASSWORD_MAX_LENGTH, 128);

  const samples = [
    '',
    'short',
    '12345678901', // 11 chars -> invalid
    '123456789012', // 12 chars -> valid
    'abcdefghijkl', // 12 lowercase -> valid
    'Makani2026!#', // 12 mixed -> valid
    'كلمةمرورقوية123', // Arabic + digits >= 12 -> valid
    'a'.repeat(128), // exact max -> valid
    'a'.repeat(129), // exceeds max -> invalid
  ];

  for (const sample of samples) {
    const uiResult = evaluatePassword(sample);
    const backendResult = registrationInput.shape.password.safeParse(sample);
    assert.equal(
      uiResult.isValid,
      backendResult.success,
      `UI validity must match backend schema for length=${sample.length}`,
    );
  }
});

test('evaluatePassword computes live rules and strength levels accurately', () => {
  const empty = evaluatePassword('');
  assert.equal(empty.level, 'empty');
  assert.equal(empty.isValid, false);

  const tooShort = evaluatePassword('Ab1!short');
  assert.equal(tooShort.minLength, false);
  assert.equal(tooShort.maxLength, true);
  assert.equal(tooShort.hasLetter, true);
  assert.equal(tooShort.hasNumber, true);
  assert.equal(tooShort.hasUpperOrSymbol, true);
  assert.equal(tooShort.isValid, false);
  assert.equal(tooShort.level, 'weak');

  const twelveLower = evaluatePassword('abcdefghijkl');
  assert.equal(twelveLower.minLength, true);
  assert.equal(twelveLower.maxLength, true);
  assert.equal(twelveLower.isValid, true);
  assert.equal(twelveLower.hasLetter, true);
  assert.equal(twelveLower.hasNumber, false);
  assert.equal(twelveLower.hasUpperOrSymbol, false);
  assert.equal(twelveLower.level, 'weak');

  const strong = evaluatePassword('Makani2026!Secure');
  assert.equal(strong.minLength, true);
  assert.equal(strong.maxLength, true);
  assert.equal(strong.hasLetter, true);
  assert.equal(strong.hasNumber, true);
  assert.equal(strong.hasUpperOrSymbol, true);
  assert.equal(strong.isValid, true);
  assert.equal(strong.level, 'strong');

  const tooLong = evaluatePassword('A1!'.repeat(45));
  assert.equal(tooLong.maxLength, false);
  assert.equal(tooLong.isValid, false);
  assert.equal(tooLong.level, 'weak');
});
