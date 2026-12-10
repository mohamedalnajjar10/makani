import {notFound} from 'next/navigation';
import {ViewingInbox} from '../../viewings/inbox.jsx';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,error?:string}>}} props */
export default async function ListerLeadsPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const {cursor,error}=await searchParams;
  return <ViewingInbox locale={locale} scope="owner" cursor={cursor} error={error} />;
}
