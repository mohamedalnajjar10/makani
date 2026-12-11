import {staffOptions} from '../../../../../[locale]/commerce/session.mjs';

const base='/v1/admin/tools/bull-board';

/** @param {Request} request @param {{params:Promise<{segment?:string[]}>}} context */
export async function GET(request,{params}) {
  const {segment=[]}=await params;
  if(segment.some(value=>!value||value==='.'||value==='..'||value.includes('/')||value.includes('\\'))) {
    return new Response(null,{status:404});
  }
  const options=await staffOptions();
  if(!options.headers.has('authorization')) return new Response(null,{
    status:401,headers:{'cache-control':'private, no-store'},
  });
  const target=new URL(base+(segment.length?'/'+segment.map(encodeURIComponent).join('/'):''),options.baseUrl);
  target.search=new URL(request.url).search;
  const upstream=await fetch(target,{headers:options.headers,cache:'no-store',redirect:'manual'}).catch(()=>null);
  if(!upstream) return new Response(null,{status:503});
  const headers=new Headers({'cache-control':'private, no-store','x-content-type-options':'nosniff'});
  const type=upstream.headers.get('content-type');
  if(type) headers.set('content-type',type);
  const location=upstream.headers.get('location');
  if(location && location.startsWith(base+'/')) headers.set('location',location);
  return new Response(upstream.body,{status:upstream.status,headers});
}
