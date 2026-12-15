import {z} from 'zod';

/**
 * Canonical Egyptian mobile E.164 pattern: `+20` followed by valid mobile operator
 * prefix (`10` Vodafone, `11` Etisalat/e&, `12` Orange, `15` WE) and 8 subscriber digits.
 */
export const EGYPT_MOBILE_E164_REGEX = /^\+20(?:10|11|12|15)[0-9]{8}$/;

/**
 * Converts Arabic-Indic (`٠-٩`) and Eastern Arabic (`۰-۹`) numerals to ASCII digits,
 * strips RTL/LTR directional marks and common separators (` `, `-`, `–`, `—`, `(`, `)`, `.`, `/`),
 * and normalizes valid Egyptian mobile inputs to canonical E.164 (`+201XXXXXXXXX`).
 *
 * Accepted Egyptian mobile formats:
 * - Local 11-digit: `01012345678`, `011...`, `012...`, `015...`
 * - Local 10-digit (without leading zero): `1012345678`, `11...`, `12...`, `15...`
 * - Country code without plus: `201012345678`, `2001012345678`
 * - International `00` prefix: `00201012345678`, `002001012345678`
 * - E.164 / `+20` prefix: `+201012345678`, `+2001012345678`
 * - Any of the above with spaces, dashes, parentheses, dots, or Arabic numerals (`٠١٠...`)
 *
 * Invalid / non-Egyptian / incomplete numbers are returned cleaned (not coerced) so strict
 * E.164 validation rejects them deterministically.
 *
 * @param {unknown} raw
 * @returns {string}
 */
export function normalizeEgyptPhone(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\s\-–—()./]/g, '');

  if (/^\+20(?:10|11|12|15)\d{8}$/.test(cleaned)) return cleaned;
  if (/^\+200(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+20${cleaned.slice(4)}`;
  if (/^0020(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+${cleaned.slice(2)}`;
  if (/^00200(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+20${cleaned.slice(5)}`;
  if (/^20(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+${cleaned}`;
  if (/^200(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+20${cleaned.slice(3)}`;
  if (/^0(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+20${cleaned.slice(1)}`;
  if (/^(?:10|11|12|15)\d{8}$/.test(cleaned)) return `+20${cleaned}`;
  return cleaned;
}

/**
 * Parses and normalizes an Egyptian mobile phone number to canonical E.164.
 * @param {unknown} raw
 * @returns {{ok: true, value: string} | {ok: false, value: null}}
 */
export function parseEgyptPhone(raw) {
  const normalized = normalizeEgyptPhone(raw);
  if (EGYPT_MOBILE_E164_REGEX.test(normalized)) {
    return {ok: true, value: normalized};
  }
  return {ok: false, value: null};
}

/**
 * Returns `true` if `raw` normalizes to a valid Egyptian mobile number (`+20(10|11|12|15)XXXXXXXX`).
 * @param {unknown} raw
 */
export function isValidEgyptPhone(raw) {
  return parseEgyptPhone(raw).ok;
}

/** Strict canonical E.164 Egyptian mobile schema (used for API response contracts). */
export const egyptPhoneE164 = z.string().regex(/^[+]20(?:10|11|12|15)[0-9]{8}$/);

/**
 * Smart Egyptian mobile input schema: accepts local (`010...`), `20...`, `0020...`, `+20...`,
 * spaces/dashes, and Arabic digits, normalizing to canonical `+201XXXXXXXXX` before validation.
 */
export const egyptPhoneInput = z.preprocess(
  value => (typeof value === 'string' ? normalizeEgyptPhone(value) : value),
  egyptPhoneE164,
);
