const clock = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short'});
const offset = new Intl.DateTimeFormat('en', {timeZone: 'Africa/Cairo', timeZoneName: 'longOffset'});

/** @param {string | Date} instant */
export function cairoDateTimeInput(instant) {
  return clock.format(new Date(instant)).replace(' ', 'T');
}

/** @param {unknown} raw */
export function cairoDateTimeToIso(raw) {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) return '';
  const utc = Date.parse(raw + ':00Z');
  if (!Number.isFinite(utc)) return '';
  for (const day of [-1, 1]) {
    const part = offset.formatToParts(new Date(utc + day * 86400000)).find(item => item.type === 'timeZoneName');
    const candidate = new Date(raw + ':00' + (part?.value.slice(3) || 'Z'));
    if (cairoDateTimeInput(candidate) === raw) return candidate.toISOString();
  }
  return '';
}
