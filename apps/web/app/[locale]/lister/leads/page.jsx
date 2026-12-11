import {notFound} from 'next/navigation';
import {ViewingInbox} from '../../viewings/inbox.jsx';
import {LeadStats} from './stats.jsx';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,leadCursor?:string,error?:string}>}} props */
export default async function ListerLeadsPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const {cursor,leadCursor,error}=await searchParams;
  return <>
    <ViewingInbox locale={locale} scope="owner" cursor={cursor} error={error} />
    <LeadStats locale={locale} cursor={leadCursor} />
  </>;
}
