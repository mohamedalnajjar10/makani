import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {getEntitlements,listMyPlanRequests} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import {Card} from '@makani/ui/components/card';
import {authenticatedOptions} from '../../account/session.mjs';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{sent?:string,cursor?:string}>}} props */
export default async function MyPlanPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const {sent,cursor}=await searchParams;
  const normalized=viewingId.optional().safeParse(cursor);
  if (!normalized.success) redirect(`/${locale}/lister/plans`);
  const options=await authenticatedOptions();
  const [quota,requests]=await Promise.all([getEntitlements(options).catch(()=>null),
    listMyPlanRequests({cursor:normalized.data},options).catch(()=>null)]);
  if (quota?.status===401 || quota?.status===403) redirect(`/${locale}/account`);
  const labels=copy[locale];
  return (
    <main className="mx-auto grid max-w-3xl gap-5 px-4 py-8">
      <Link href={`/${locale}/packages`} className="w-fit underline">{labels.packages}</Link>
      <h1 className="text-2xl font-bold">{labels.myPlan}</h1>
      {sent && <p role="status">{labels.submitted}</p>}
      {(quota?.status!==200 || requests?.status!==200) && <p role="alert">{labels.error}</p>}
      {quota?.status===200 && <Card className="grid gap-2 p-5">
        <p>{labels.slots} · {quota.data.activeListings} / {Math.max(quota.data.freeListingSlots,quota.data.balances.LISTING_SLOT??0)}</p>
        <p>{labels.features} · {quota.data.balances.FEATURE_DAYS??0}</p>
        <p>{labels.refresh} · {quota.data.balances.REFRESH??0}</p>
        {quota.data.assignments.map(({id,planSnapshot})=><p key={id}>{locale==='ar'?planSnapshot.nameAr:planSnapshot.nameEn}</p>)}
      </Card>}
      <h2 className="text-lg font-bold">{labels.planQueue}</h2>
      {requests?.status===200 && requests.data.items.length===0 && <p>{labels.none}</p>}
      {requests?.status===200 && requests.data.items.map(row=><Card key={row.id} className="p-4">
        {locale==='ar'?row.nameAr:row.nameEn} · {labels[row.status]}
      </Card>)}
      {requests?.status===200 && requests.data.next && <Link className="underline" href={`/${locale}/lister/plans?cursor=${requests.data.next}`}>{labels.next}</Link>}
    </main>
  );
}
