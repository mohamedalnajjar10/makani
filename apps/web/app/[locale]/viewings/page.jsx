import {notFound} from 'next/navigation';
import {ViewingInbox} from './inbox.jsx';

/** @param {{params:Promise<{locale:string}>,searchParams:Promise<{cursor?:string,error?:string}>}} props */
export default async function SeekerViewingsPage({params,searchParams}) {
  const {locale}=await params;
  if (locale!=='ar' && locale!=='en') notFound();
  const {cursor,error}=await searchParams;
  return <ViewingInbox locale={locale} scope="seeker" cursor={cursor} error={error} />;
}
