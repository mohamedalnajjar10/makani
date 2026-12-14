import {createHash, timingSafeEqual} from 'node:crypto';
import {revalidateTag} from 'next/cache';
import {NextResponse} from 'next/server';

const MAX_TAGS = 50;
const TAG_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;

/** @param {string} left @param {string} right */
function secretsMatch(left, right) {
  const a = createHash('sha256').update(left).digest();
  const b = createHash('sha256').update(right).digest();
  return timingSafeEqual(a, b);
}

/** @param {Request} request */
export async function POST(request) {
  const expectedSecret = process.env.WEB_REVALIDATE_SECRET;
  const provided = request.headers.get('x-revalidate-secret');
  if (!expectedSecret || !provided || !secretsMatch(expectedSecret, provided)) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const body = await request.json().catch(() => null);
  const rawTags = Array.isArray(body?.tags) ? body.tags : [];
  if (rawTags.length > MAX_TAGS) {
    return NextResponse.json({error: 'Too many tags'}, {status: 400});
  }
  const tags = rawTags.filter((/** @type {unknown} */ t) => typeof t === 'string' && TAG_PATTERN.test(t));
  for (const tag of tags) {
    revalidateTag(tag, 'default');
  }
  return NextResponse.json({revalidated: true, tags});
}
