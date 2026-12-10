import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {listStaffUsers,listStaffUserSessions} from '@makani/api-client';
import {staffUserUpdate,viewingId} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {staffOptions} from '../commerce/session.mjs';
import {manageUser} from './actions.mjs';

const field='rounded border p-2';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{q?:string,cursor?:string,sessionCursor?:string,error?:string,done?:string}>}} props */
export default async function StaffUsersPage({params,searchParams}) {
  const {locale}=await params;
  if(locale!=='ar'&&locale!=='en') notFound();
  const {q,cursor,sessionCursor,error,done}=await searchParams;
  const options=await staffOptions(), labels=copy[locale], shared=common[locale];
  const response=await listStaffUsers({q,cursor},options).catch(()=>null);
  if(response?.status===401||response?.status===403) redirect(`/${locale}/commerce`);
  const selected=viewingId.safeParse(q);
  const sessions=selected.success?await listStaffUserSessions(selected.data,{cursor:sessionCursor},options).catch(()=>null):null;
  return <main className="mx-auto grid max-w-4xl gap-4 p-6">
    <Link className="w-fit underline" href={`/${locale}/commerce`}>{labels.title}</Link>
    <h1 className="text-2xl font-bold">{labels.users}</h1>
    <form method="get" className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1">{labels.userQuery}<input name="q" maxLength={254} defaultValue={q} className={field} /></label>
      <button type="submit" className={buttonClasses()}>{shared.filter}</button>
    </form>
    {(error||response?.status!==200)&&<p role="alert">{shared.error}</p>}
    {done&&<p role="status">{shared.saved}</p>}
    {response?.status===200&&response.data.items.map(user=><Card key={user.id} className="grid gap-3 p-4">
      <p className="font-semibold">{user.name} · {labels.roles[user.role]} · {labels.userStatuses[user.status]}</p>
      <p dir="ltr">{[user.email,user.phoneSuffix&&'••••'+user.phoneSuffix,user.id].filter(Boolean).join(' · ')}</p>
      {user.role!=='ADMIN'&&user.status!=='PENDING_DELETION'&&user.status!=='DELETED'&&
        <form action={manageUser.bind(null,locale,user.id)} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1">{labels.role}<select name="role" defaultValue={user.role} className={field}>
            {staffUserUpdate.shape.role.options.filter(role=>role!=='ADMIN').map(role=><option key={role} value={role}>{labels.roles[role]}</option>)}
          </select></label>
          <label className="grid gap-1">{shared.stage}<select name="status" defaultValue={user.status} className={field}>
            {staffUserUpdate.shape.status.options.map(status=><option key={status} value={status}>{labels.userStatuses[status]}</option>)}
          </select></label>
          <label className="flex gap-1"><input type="checkbox" name="verified" defaultChecked={user.verified} />{labels.verified}</label>
          <label className="flex gap-1"><input type="checkbox" name="trusted" defaultChecked={user.trusted} />{labels.trusted}</label>
          <button type="submit" className={buttonClasses({variant:'secondary'})}>{shared.save}</button>
        </form>}
      <Link className="w-fit underline" href={`/${locale}/users?q=${user.id}`}>{labels.sessions}</Link>
      {selected.success&&selected.data===user.id&&sessions?.status===200&&sessions.data.items.map(session=>
        <form key={session.id} action={manageUser.bind(null,locale,user.id)} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="sessionId" value={session.id} />
          <p>{session.platform} · {session.lastSeen}</p>
          {user.role!=='ADMIN'&&<button type="submit" className={buttonClasses({variant:'outline'})}>{labels.revokeSession}</button>}
        </form>)}
      {selected.success&&selected.data===user.id&&sessions?.status===200&&sessions.data.next&&
        <Link href={`/${locale}/users?q=${user.id}&sessionCursor=${sessions.data.next}`}>{shared.next}</Link>}
    </Card>)}
    {response?.status===200&&response.data.next&&<Link href={`/${locale}/users?q=${encodeURIComponent(q??'')}&cursor=${response.data.next}`}>{shared.next}</Link>}
  </main>;
}
