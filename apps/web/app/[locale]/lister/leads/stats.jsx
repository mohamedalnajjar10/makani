import {listLeadDashboard} from '@makani/api-client';
import copy from '@makani/i18n/reporting.json';
import {Card} from '@makani/ui/components/card';
import {AppLink} from '#components/app-link';
import {authenticatedOptions} from '../../account/session.mjs';

/** @param {{locale:'ar'|'en',cursor?:string}} props */
export async function LeadStats({locale,cursor}) {
  const copied=copy[locale];
  const options=await authenticatedOptions();
  if(!options.headers.has('authorization')) return null;
  const result=await listLeadDashboard({cursor},options).catch(()=>null);
  if(result?.status!==200) return null;
  return <section className="mx-auto grid max-w-3xl gap-4 px-4 pb-8">
    <h2 className="text-xl font-semibold">{copied.dashboard}</h2>
    {result.data.items.map(row=><Card key={row.propertyId} className="grid gap-2 p-4">
      <AppLink variant="inline" href={`/${locale}/property/${row.ref}`}>{row.ref}</AppLink>
      <dl className="grid grid-cols-2 gap-2">
        <dt>{copied.phone}</dt><dd>{row.phoneReveals}</dd>
        <dt>{copied.call}</dt><dd>{row.callClicks}</dd>
        <dt>{copied.whatsApp}</dt><dd>{row.whatsAppClicks}</dd>
        <dt>{copied.viewings}</dt><dd>{row.viewings}</dd>
        <dt>{copied.shares}</dt><dd>{row.shares}</dd>
      </dl>
    </Card>)}
    {result.data.next&&<AppLink variant="inline" href={`/${locale}/lister/leads?leadCursor=${result.data.next}`}>{locale === 'ar' ? 'الصفحة التالية' : 'Next page'}</AppLink>}
  </section>;
}
