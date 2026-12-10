import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listStaffPlanAssignments,listStaffPlans} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {staffOptions} from '../session.mjs';
import {manageAssignment,retireCatalog,saveCatalog} from './actions.mjs';

const field='rounded border p-2';
const numeric=/** @type {const} */ (['displayPriceEgp','durationDays','listingSlots','featureDays','refreshCredits']);
const creditTypes=/** @type {const} */ (['LISTING_SLOT','FEATURE_DAYS','REFRESH']);

/** @param {{locale:'ar'|'en',plan?:import('@makani/api-client').ListStaffPlans200Item}} props */
function CatalogForm({locale,plan}) {
  const labels=copy[locale];
  return <Card className="grid gap-2 p-4">
      <h2 className="font-semibold">{plan?(locale==='ar'?plan.nameAr:plan.nameEn):labels.newPlan}</h2>
      <form action={saveCatalog.bind(null,locale,plan?.code??null)} className="grid gap-3 sm:grid-cols-2">
        {!plan&&<label className="grid gap-1">{labels.planIdentifier}<input name="code" className={field} pattern="[A-Z][A-Z0-9_]{1,38}[A-Z0-9]" maxLength={40} required /></label>}
        {/** @type {const} */ (['nameAr','nameEn']).map(name=><label key={name} className="grid gap-1">{labels[name]}
          <input name={name} className={field} defaultValue={plan?.[name]} maxLength={120} required />
        </label>)}
        {numeric.map(name=><label key={name} className="grid gap-1">{labels[name]}
          <input type="number" min={name==='durationDays'?1:0} name={name} className={field} defaultValue={plan?.[name]??''} required={name!=='displayPriceEgp'} />
        </label>)}
        <label className="flex gap-2"><input type="checkbox" name="verified" defaultChecked={plan?.includesVerifiedBadge} />{labels.verified}</label>
        <label className="flex gap-2"><input type="checkbox" name="active" defaultChecked={plan?.active??true} />{labels.active}</label>
        <button type="submit" className={buttonClasses({className:'w-fit'})}>{labels.save}</button>
      </form>
      {plan?.active&&plan.code!=='FREE'&&<form action={retireCatalog.bind(null,locale,plan.code)}>
        <button type="submit" className={buttonClasses({variant:'outline'})}>{labels.retirePlan}</button>
      </form>}
    </Card>;
}

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{user?:string,cursor?:string,error?:string,done?:string}>}} props */
export default async function CatalogAdmin({params,searchParams}) {
  const {locale}=await params;
  if(locale!=='ar'&&locale!=='en') notFound();
  const labels=copy[locale], options=await staffOptions(), query=await searchParams;
  const catalog=await listStaffPlans(options).catch(()=>null);
  if(catalog?.status===401||catalog?.status===403) redirect(`/${locale}/commerce`);
  const owner=viewingId.safeParse(query.user);
  const history=owner.success?await listStaffPlanAssignments(owner.data,{cursor:query.cursor},options).catch(()=>null):null;
  return <main className="mx-auto grid max-w-5xl gap-4 p-6">
    <Link href={`/${locale}/commerce`} className="w-fit underline">{labels.packages}</Link>
    <h1 className="text-2xl font-bold">{labels.catalog}</h1>
    {(query.error||catalog?.status!==200)&&<p role="alert">{labels.error}</p>}
    {query.done&&<p role="status">{labels.saved}</p>}
    {catalog?.status===200&&<>
      <CatalogForm locale={locale} />
      {catalog.data.map(plan=><CatalogForm key={plan.id} locale={locale} plan={plan} />)}
    </>}
    <h2 className="text-lg font-semibold">{labels.ledger}</h2>
    <form method="get" className="flex items-end gap-2">
      <label className="grid gap-1">{labels.ownerId}<input name="user" className={field} defaultValue={query.user} required /></label>
      <button type="submit" className={buttonClasses()}>{labels.filter}</button>
    </form>
    {owner.success&&history?.status===200&&history.data.items.map(row=><Card key={row.id} className="grid gap-3 p-4">
      <p>{locale==='ar'?row.planSnapshot.nameAr:row.planSnapshot.nameEn} · {labels.assignmentStates[row.status]} · {row.endsAt}</p>
      <ol className="grid gap-1">{row.ledger.map((entry,index)=>
        <li key={index}>{entry.when} · {labels.entries[/** @type {keyof typeof labels.entries} */ (entry.entryType)]??entry.entryType} · {labels.credits[/** @type {typeof creditTypes[number]} */ (entry.type)]} · {entry.delta}</li>)}</ol>
      {row.status==='ACTIVE'&&<form action={manageAssignment.bind(null,locale,owner.data,row.id)} className="grid gap-2">
        <input type="hidden" name="operation" value={randomUUID()} />
        <label className="grid gap-1">{labels.reason}<input name="reason" className={field} required maxLength={240} /></label>
        <label className="grid gap-1">{labels.amount}<input name="amount" type="number" className={field} /></label>
        <label className="grid gap-1">{labels.credit}<select name="credit" className={field}>
          {creditTypes.map(type=><option key={type} value={type}>{labels.credits[type]}</option>)}
        </select></label>
        <div className="flex flex-wrap gap-2">
          {/** @type {const} */ (['EXTEND','ADJUST','REVOKE']).map(action=><button key={action} type="submit" name="action" value={action}
            className={buttonClasses({variant:'outline'})}>{labels.assignmentActions[action]}</button>)}
        </div>
      </form>}
    </Card>)}
    {owner.success&&history?.status===200&&history.data.next&&<Link href={`/${locale}/commerce/catalog?user=${owner.data}&cursor=${history.data.next}`}>{labels.next}</Link>}
  </main>;
}
