import {ImageResponse} from 'next/og';

/** @param {Request} request */
export async function GET(request) {
  const {searchParams} = new URL(request.url);
  const localeParam = searchParams.get('locale');
  const rawTitle = (searchParams.get('title') || '').trim();
  const isArabic = localeParam === 'ar' || (localeParam !== 'en' && /[\u0600-\u06FF]/.test(rawTitle));
  const title = (rawTitle || (isArabic ? 'مكاني — عقارات مصر' : 'Makani Real Estate')).slice(0, 80);
  const ref = (searchParams.get('ref') || 'EG-MAKANI').replace(/[^A-Za-z0-9-]/g, '').slice(0, 24) || 'EG-MAKANI';
  const priceRaw = Number(searchParams.get('price') || 0);
  const validPrice = Number.isFinite(priceRaw) && priceRaw > 0 && priceRaw <= 100_000_000_000;
  const price = validPrice
    ? `${new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(priceRaw)} EGP`
    : (isArabic ? 'عقارات مصر' : 'Egypt Real Estate');

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px',
          background: 'linear-gradient(135deg, #193831 0%, #115E59 60%, #0F2923 100%)',
          color: '#FFFFFF',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
          <div style={{fontSize: 32, fontWeight: 700, color: '#FDE07A'}}>MAKANI</div>
          <div
            style={{
              fontSize: 22,
              fontWeight: 600,
              padding: '8px 18px',
              borderRadius: 999,
              background: 'rgba(255,255,255,0.14)',
              color: '#F7F7F3',
            }}
          >
            {ref}
          </div>
        </div>
        <div style={{display: 'flex', flexDirection: 'column', gap: 18}}>
          <div style={{fontSize: 52, fontWeight: 700, lineHeight: 1.2}}>{title}</div>
          <div style={{fontSize: 38, fontWeight: 700, color: '#FDE07A'}}>{price}</div>
        </div>
        <div style={{display: 'flex', justifyContent: 'space-between', fontSize: 22, color: '#D1FAE5'}}>
          <span>{isArabic ? 'عقارات موثّقة في مصر' : 'Verified Egyptian Real Estate'}</span>
          <span>{isArabic ? 'موقع تقريبي لحماية الخصوصية' : 'Approximate ~300m Privacy Location'}</span>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      },
    },
  );
}
