import {randomUUID} from 'node:crypto';
import {notFound} from 'next/navigation';
import {listPlans,listProperties} from '@makani/api-client';
import {freeListingSlots} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {AppLink} from '#components/app-link';
import {SiteWebHeader} from '#components/site-web-header';
import {account,apiOptions,authenticatedOptions,forwardedHeaders} from '../account/session.mjs';
import {sendPlanRequest} from './actions.mjs';

const field='rounded-md border bg-[var(--background)] p-2';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{error?:string}>}} props */
export default async function PackagesPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const labels=copy[locale];
  const [catalog,viewer]=await Promise.all([listPlans({...apiOptions,headers:await forwardedHeaders()}).catch(()=>null),account()]);
  const own=viewer?.role==='LISTER'?await listProperties(undefined,await authenticatedOptions()).catch(()=>null):null;
  const available=own?.status===200?own.data.items.filter(item=>item.status==='PUBLISHED'):[];
  const {error}=await searchParams;
  return (
    <>
      <SiteWebHeader locale={locale} switchPath="/packages" />
      <main className="mx-auto grid max-w-6xl gap-5 px-4 py-8">
      <AppLink href={`/${locale}/lister/plans`} variant="inline">{labels.myPlan}</AppLink>
      <h1 className="text-3xl font-bold">{labels.packages}</h1>
      <p>{labels.offline}</p>
      {(error || catalog?.status!==200) && <p role="alert">{error==='phone'?messages[locale].authUi.invalidPhone:labels.error}</p>}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {catalog?.status===200 && catalog.data.map(plan=>{
          const spotlight=plan.code.startsWith('FEATURE_');
          return <Card key={plan.id} className="grid content-start gap-3 p-5">
            <h2 className="text-xl font-bold">{locale==='ar'?plan.nameAr:plan.nameEn}</h2>
            <p>{plan.displayPriceEgp==='0'?labels.free:plan.displayPriceEgp?
              new Intl.NumberFormat(locale,{style:'currency',currency:'EGP'}).format(BigInt(plan.displayPriceEgp)):labels.priceOnRequest}</p>
            <ul className="grid gap-1">
              <li>{labels.slots} · {plan.code==='FREE'?freeListingSlots:plan.listingSlots}</li>
              <li>{labels.features} · {plan.featureDays}</li>
              <li>{labels.refresh} · {plan.refreshCredits}</li>
            </ul>
            {plan.code!=='FREE' && (viewer?.role==='LISTER'?(
              <details>
                <summary className="cursor-pointer font-semibold">{labels.ask}</summary>
                <form action={sendPlanRequest.bind(null,locale,plan.id,randomUUID())} className="mt-3 grid gap-2">
                  {spotlight && <label className="grid gap-1">{labels.property}<select name="propertyId" className={field} required>
                    <option value="">{labels.selectProperty}</option>
                    {available.map(item=><option key={item.id} value={item.id}>{item.ref}</option>)}
                  </select></label>}
                  <label className="grid gap-1">{labels.phone}<input name="phone" type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="01012345678" className={field} required /></label>
                  <label className="grid gap-1">{labels.agency}<input name="agency" className={field} maxLength={120} /></label>
                  <label className="grid gap-1">{labels.notes}<textarea name="note" className={field} maxLength={500} /></label>
                  <SubmitButton>{labels.ask}</SubmitButton>
                </form>
              </details>
            ):<AppLink href={`/${locale}/account`} variant="inline">{labels.signIn}</AppLink>)}
          </Card>;
        })}
      </section>
      </main>
    </>
  );
}
