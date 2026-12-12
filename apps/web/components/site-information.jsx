import Link from 'next/link';
import {notFound} from 'next/navigation';
import copy from '@makani/i18n/site-info.json';

/** @typedef {'privacy'|'terms'|'about'|'howItWorks'|'contact'} Section */
/** @typedef {{params: Promise<{locale: string}>}} PageProps */

/** @param {Section} key @param {PageProps} props */
async function section(key, {params}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const draft = key === 'privacy' || key === 'terms';
  if (draft && process.env.MAKANI_ENV === 'production') notFound();
  const labels = copy[locale];
  return {locale, draft, labels, content: labels[key]};
}

/** @param {Section} key */
export function informationMetadata(key) {
  return async (/** @type {PageProps} */ props) => {
    const {content, draft} = await section(key, props);
    return {title: content.title, ...(draft ? {robots: {index: false, follow: false}} : {})};
  };
}

/** @param {Section} key */
export function informationPage(key) {
  return async function Information(/** @type {PageProps} */ props) {
    const {locale, draft, labels, content} = await section(key, props);
    const email = process.env.MAKANI_SUPPORT_EMAIL;
    const supportEnabled = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    return <main className="mx-auto grid max-w-3xl gap-5 px-4 py-12">
      <Link className="w-fit underline" href={`/${locale}`}>{labels.home}</Link>
      <h1 className="text-3xl font-bold">{content.title}</h1>
      {draft && <p className="text-sm text-[var(--muted-foreground)]">{labels.draft}</p>}
      {content.body.map(paragraph => <p key={paragraph} className="leading-relaxed">{paragraph}</p>)}
      {key === 'privacy' && <Link className="w-fit underline" href={`/${locale}/account`}>{labels.account}</Link>}
      {key === 'contact' && (supportEnabled
        ? <a className="w-fit underline" href={`mailto:${email}`}>{email}</a>
        : <p>{labels.contact.pending}</p>)}
    </main>;
  };
}
