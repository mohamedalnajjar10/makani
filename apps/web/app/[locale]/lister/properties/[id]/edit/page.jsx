import {notFound} from 'next/navigation';
import {getCategoryAttributes, getGovernorates, getProperty} from '@makani/api-client';
import {listingCursor, propertyCategories} from '@makani/validation';
import {apiOptions, authenticatedOptions} from '../../../../account/session.mjs';
import {ListingFrame, propertyCopy} from '../../../frame.jsx';
import Wizard from './wizard.jsx';

export const dynamic = 'force-dynamic';

/** @param {{params: Promise<{locale: string, id: string}>, searchParams: Promise<{step?: string}>}} props */
export default async function Page({params, searchParams}) {
  const {locale, id} = await params;
  if (!listingCursor.safeParse(id).success) notFound();
  const t = propertyCopy(locale);
  const [listing, governorates, query] = await Promise.all([
    getProperty(encodeURIComponent(id), await authenticatedOptions()).catch(() => null),
    getGovernorates(apiOptions).catch(() => null),
    searchParams,
  ]);
  if (listing?.status === 404 || listing?.status === 400) notFound();
  if (listing?.status !== 200) return <ListingFrame locale={locale}><p>{t.noAccess}</p></ListingFrame>;

  const data = listing.data;
  const category = propertyCategories.find(item => item.metadata.id === data.categoryId);
  const schema = category ? await getCategoryAttributes(category.metadata.slug, apiOptions).catch(() => null) : null;
  const attributes =
    schema?.status === 200
      ? /** @type {{properties?: Record<string, {type?: string, enum?: string[], minimum?: number, maximum?: number}>}} */ (
          schema.data.draft
        ).properties ?? {}
      : {};
  const requiredAttributes = category
    ? Object.entries(category.submitSchema.shape)
        .filter(([, field]) => !field.isOptional())
        .map(([key]) => key)
    : [];

  const saved = data.editor?.content;
  const suggested = !saved?.location ? 2 : !saved.areaSqm || !saved.priceEgp ? 3 : 4;
  const requested = Number(query.step);
  const step = Number.isInteger(requested) && requested >= 1 && requested <= 4 ? requested : suggested;

  return (
    <ListingFrame locale={locale}>
      <Wizard
        locale={locale}
        t={t}
        initial={data}
        start={step}
        governorates={governorates?.status === 200 ? governorates.data : []}
        attributes={attributes}
        requiredAttributes={requiredAttributes}
      />
    </ListingFrame>
  );
}
