import {cookies} from 'next/headers';
import {notFound} from 'next/navigation';
import {getMe} from '@makani/api-client';
import messages from '@makani/i18n/messages.json';
import {LocationForm} from './form.jsx';
import '@makani/ui/styles.css';

/** @param {{params: Promise<{locale: string}>}} props */
export default async function Locations({params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const token = (await cookies()).get('makani_admin_access')?.value;
  const baseUrl = process.env.MAKANI_API_URL || 'http://127.0.0.1:3002';
  const profile = token ? await getMe({baseUrl, cache: 'no-store', headers: {authorization: `Bearer ${token}`}}).catch(() => null) : null;
  const authorized = Number(profile?.status) === 200 && profile?.data.role === 'ADMIN';
  return <main className="mx-auto grid max-w-2xl gap-4 px-4 py-10">
    <h1 className="text-3xl font-bold text-teal-900">{messages[locale].locationAdmin.title}</h1>
    <LocationForm key={String(authorized)} locale={locale} authorized={authorized} />
  </main>;
}
