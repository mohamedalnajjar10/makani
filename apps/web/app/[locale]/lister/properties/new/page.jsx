import {getCategories} from '@makani/api-client';
import {apiOptions,account} from '../../../account/session.mjs';
import {ListingFrame,propertyCopy} from '../../frame.jsx';
import Start from './start.jsx';

/** @param {{params:Promise<{locale:string}>}} props */
export default async function Page({params}) {
  const {locale} = await params;
  const t = propertyCopy(locale);
  const [user,categories] = await Promise.all([account(),getCategories(apiOptions).catch(()=>null)]);
  return <ListingFrame locale={locale}>{user?.role==='LISTER' && categories?.status===200
    ? <Start locale={locale} t={t} categories={categories.data}/>
    : <p>{user?.role==='LISTER'?t.error:t.noAccess}</p>}</ListingFrame>;
}
