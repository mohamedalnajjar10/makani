import {revalidateTag} from 'next/cache';
import {NextResponse} from 'next/server';

/** @param {Request} request */
export async function POST(request) {
  const expectedSecret = process.env.WEB_REVALIDATE_SECRET;
  const provided = request.headers.get('x-revalidate-secret');
  if (!expectedSecret || provided !== expectedSecret) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const body = await request.json().catch(() => null);
  const tags = Array.isArray(body?.tags) ? body.tags.filter((/** @type {unknown} */ t) => typeof t === 'string') : [];
  for (const tag of tags) {
    revalidateTag(tag, 'default');
  }
  return NextResponse.json({revalidated: true, tags});
}
