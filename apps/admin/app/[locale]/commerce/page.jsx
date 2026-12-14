import Link from 'next/link';
import {notFound} from 'next/navigation';
import {getAdminFactorStatus,getMe} from '@makani/api-client';
import copy from '@makani/i18n/commerce.json';
import reporting from '@makani/i18n/reporting.json';
import operations from '@makani/i18n/staff-ops.json';
import sponsors from '@makani/i18n/sponsors.json';
import messages from '@makani/i18n/messages.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {signInStaff,signOutStaff} from './actions.mjs';
import {staffOptions} from './session.mjs';
import {StaffSecondFactor} from './totp.jsx';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{error?:string}>}} props */
export default async function CommerceHome({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const labels=copy[locale], common=messages[locale].identity;
  const options=await staffOptions();
  const profile=options.headers.has('authorization')?await getMe(options).catch(()=>null):null;
  const factor=profile?.status===200?await getAdminFactorStatus(options).catch(()=>null):null;
  const permitted=factor?.status===200 && (!factor.data.required || Boolean(factor.data.verifiedUntil));
  const {error}=await searchParams;
  return <main className="mx-auto grid max-w-3xl gap-4 px-4 py-8">
    {profile?.status===200 && <Link href={`/${locale}`} className="w-fit underline">{messages[locale].admin}</Link>}
    <h1 className="text-2xl font-bold">{profile?.status===200 ? labels.packages : messages[locale].admin}</h1>
    {error && <p role="alert">{labels.error}</p>}
    {profile?.status===200 && <form action={signOutStaff.bind(null,locale)}><button type="submit" className={buttonClasses({variant:'outline'})}>{common.logout}</button></form>}
    {factor?.status===200 && factor.data.required && !factor.data.verifiedUntil && <StaffSecondFactor locale={locale} enrolled={factor.data.enrolled} />}
    {permitted && <Link href={`/${locale}/moderation`} className="w-fit underline">{operations[locale].moderation}</Link>}
    {permitted && <Link href={`/${locale}/reports`} className="w-fit underline">{reporting[locale].queue}</Link>}
    {profile?.status===200 && profile.data.role==='ADMIN' && permitted && <Card className="grid gap-3 p-5">
      {/** @type {const} */ (['metrics','audit','tools']).map(screen=><Link className="underline" key={screen} href={`/${locale}/operations/${screen}`}>{operations[locale][screen]}</Link>)}
      {/** @type {const} */ (['taxonomy','synonyms']).map(screen=><Link className="underline" key={screen} href={`/${locale}/settings/${screen}`}>{operations[locale][screen]}</Link>)}
      <Link className="underline" href={`/${locale}/locations`}>{messages[locale].locationAdmin.title}</Link>
      <Link className="underline" href={`/${locale}/users`}>{operations[locale].users}</Link>
      <Link className="underline" href={`/${locale}/commerce/catalog`}>{labels.catalog}</Link>
      <Link className="underline" href={`/${locale}/commerce/plans`}>{labels.planQueue}</Link>
      <Link className="underline" href={`/${locale}/sponsored-slots`}>{sponsors[locale].title}</Link>
      <Link className="underline" href={`/${locale}/commerce/compound-leads`}>{labels.leadQueue}</Link>
    </Card>}
    {profile?.status!==200 && <Card className="p-5">
      <form method="post" action={signInStaff.bind(null,locale)} className="grid gap-3">
        <label className="grid gap-1">{common.email}<input name="email" type="email" className="rounded-md border p-2" required autoComplete="email" /></label>
        <label className="grid gap-1">{common.password}<input name="password" type="password" className="rounded-md border p-2" required autoComplete="current-password" /></label>
        <button type="submit" className={buttonClasses({className:'w-fit'})}>{common.login}</button>
      </form>
    </Card>}
  </main>;
}
