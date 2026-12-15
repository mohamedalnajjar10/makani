import {randomUUID} from 'node:crypto';
import {notFound} from 'next/navigation';
import {getCompoundPage} from '@makani/api-client';
import {compoundSlug} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {AppLink} from '#components/app-link';
import {SiteWebHeader} from '#components/site-web-header';
import {apiOptions,forwardedHeaders} from '../../account/session.mjs';
import {sendConsultation} from '../../packages/actions.mjs';

const field='rounded-md border bg-[var(--background)] p-2';

/** @param {{params:Promise<{locale:string,slug:string}>,searchParams:Promise<{sent?:string,error?:string}>}} props */
export default async function CompoundPage({params,searchParams}) {
  const {locale,slug}=await params;
  if ((locale!=='ar' && locale!=='en') || !compoundSlug.safeParse(slug).success) notFound();
  const response=await getCompoundPage(slug,{...apiOptions,headers:await forwardedHeaders()}).catch(()=>null);
  if (response?.status===404) notFound();
  const labels=copy[locale];
  if (response?.status!==200) return <><SiteWebHeader locale={locale} switchPath={`/compounds/${slug}`} /><main className="mx-auto max-w-3xl p-6"><p role="alert">{labels.error}</p></main></>;
  const detail=response.data;
  const {sent,error}=await searchParams;
  const formatter=new Intl.NumberFormat(locale,{style:'currency',currency:'EGP',maximumFractionDigits:0});
  return (
    <>
      <SiteWebHeader locale={locale} switchPath={`/compounds/${slug}`} />
      <main className="mx-auto grid max-w-5xl gap-6 px-4 py-8">
      <header className="grid gap-2">
        <h1 className="text-3xl font-bold">{locale==='ar'?detail.nameAr:detail.nameEn}</h1>
        <p>{locale==='ar'?detail.cityAr:detail.cityEn}{detail.developer&&` · ${detail.developer}`}</p>
        {detail.minPrice && detail.maxPrice && <p>{formatter.format(BigInt(detail.minPrice))} – {formatter.format(BigInt(detail.maxPrice))}</p>}
      </header>
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="grid gap-4 p-5">
          <h2 className="text-lg font-bold">{labels.consult}</h2>
          {sent && <p role="status">{labels.submitted}</p>}
          {error && <p role="alert">{error==='phone'?messages[locale].authUi.invalidPhone:labels.error}</p>}
          <form action={sendConsultation.bind(null,locale,detail.id,slug,randomUUID())} className="grid gap-3">
            <label className="grid gap-1">{labels.name}<input name="name" autoComplete="name" className={field} required maxLength={120} /></label>
            <label className="grid gap-1">{labels.phone}<input name="phone" autoComplete="tel" inputMode="tel" type="tel" dir="ltr" placeholder="01012345678" className={field} required /></label>
            <label className="grid gap-1">{labels.budget}<input name="budget" inputMode="numeric" className={field} /></label>
            <label className="grid gap-1">{labels.unit}<input name="unit" className={field} required maxLength={80} /></label>
            <label className="grid gap-1">{labels.purpose}<select name="purpose" className={field}>
              <option value="SALE">{labels.sale}</option><option value="RENT">{labels.rent}</option>
            </select></label>
            <SubmitButton>{labels.consult}</SubmitButton>
          </form>
        </Card>
        <div className="grid content-start gap-3">
          {detail.units.map(unit=><Card key={unit.ref} className="grid gap-2 p-4">
            <AppLink href={`/${locale}/property/${unit.ref}`} variant="cardTitle">{unit.title}</AppLink>
            <p>{formatter.format(BigInt(unit.priceEgp))}</p>
          </Card>)}
        </div>
      </div>
      </main>
    </>
  );
}
