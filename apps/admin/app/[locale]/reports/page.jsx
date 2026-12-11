import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {getMe,listReportedProperties} from '@makani/api-client';
import copy from '@makani/i18n/reporting.json';
import commerce from '@makani/i18n/commerce.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {staffOptions} from '../commerce/session.mjs';
import {handleReport} from '../commerce/actions.mjs';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,error?:string,done?:string}>}} props */
export default async function AdminReportsPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar'&&locale!=='en') notFound();
  const {cursor,error,done}=await searchParams;
  const options=await staffOptions();
  const [profile,page]=await Promise.all([getMe(options).catch(()=>null),listReportedProperties({cursor},options).catch(()=>null)]);
  if (profile?.status===401||page?.status===401||page?.status===403) redirect(`/${locale}/commerce`);
  const labels=copy[locale], common=commerce[locale];
  return <main className="mx-auto grid max-w-4xl gap-4 px-4 py-8">
    <Link href={`/${locale}/commerce`} className="w-fit underline">{common.packages}</Link>
    <h1 className="text-2xl font-bold">{labels.queue}</h1>
    {error&&<p role="alert">{common.error}</p>}
    {done&&<p role="status">{common.saved}</p>}
    {page?.status!==200&&<p role="alert">{common.error}</p>}
    {page?.status===200&&page.data.items.length===0&&<p>{common.none}</p>}
    {page?.status===200&&page.data.items.map(group=><Card key={group.propertyId} className="grid gap-3 p-5">
      <h2 className="text-lg font-semibold">{group.ref} · {group.count}</h2>
      {group.reports.map(report=><form key={report.id} action={handleReport.bind(null,locale,report.id)} className="grid gap-2 rounded-md border p-3">
        <p>{labels.reportReasons[report.reason]}{report.details&&` · ${report.details}`}</p>
        <label className="grid gap-1">{labels.audit}<input name="note" required maxLength={240} className="rounded-md border p-2" /></label>
        <div className="flex flex-wrap gap-2">
          <button name="action" value="HIDE" className={buttonClasses({variant:'secondary'})} type="submit">{labels.hide}</button>
          <button name="action" value="WARN" className={buttonClasses({variant:'outline'})} type="submit">{labels.warn}</button>
          <button name="action" value="DISMISS" className={buttonClasses({variant:'outline'})} type="submit">{labels.dismiss}</button>
          {profile?.status===200&&profile.data.role==='ADMIN'&&
            <button name="action" value="BAN" className={buttonClasses({variant:'outline'})} type="submit">{labels.ban}</button>}
        </div>
      </form>)}
    </Card>)}
    {page?.status===200&&page.data.next&&<Link className="underline" href={`/${locale}/reports?cursor=${page.data.next}`}>{common.next}</Link>}
  </main>;
}
