import {listingMediaSize,listingCursor} from '@makani/validation';

/** @param {Request} request @param {{params:Promise<{id:string,size:string}>}} context */
export async function GET(request,{params}) {
  const {id,size} = await params;
  const headers = {'Cache-Control':'private, no-store'};
  if(!listingCursor.safeParse(id).success||!listingMediaSize.safeParse(size).success) return new Response(null,{status:404,headers});
  const base = process.env.MAKANI_API_URL||'http://127.0.0.1:3002';
  const upstream = await fetch(new URL('/v1/public/property-media/'+id+'/'+size,base),{cache:'no-store',signal:request.signal});
  if(!upstream.ok) return new Response(null,{status:upstream.status,headers});
  return new Response(upstream.body,{headers:{...headers,'Content-Type':'image/webp','X-Content-Type-Options':'nosniff'}});
}
