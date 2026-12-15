import {randomUUID} from 'node:crypto';
import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listStaffPlanAssignments, listStaffPlans} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  adminCheckboxClass,
  adminFieldClass,
  adminLabelClass,
  AdminNotice,
  AdminPageHeader,
} from '../../../../components/admin-ui.jsx';
import {staffOptions} from '../session.mjs';
import {manageAssignment, retireCatalog, saveCatalog} from './actions.mjs';

const numeric = /** @type {const} */ (['displayPriceEgp', 'durationDays', 'listingSlots', 'featureDays', 'refreshCredits']);
const creditTypes = /** @type {const} */ (['LISTING_SLOT', 'FEATURE_DAYS', 'REFRESH']);

/** @param {{locale: 'ar' | 'en', plan?: import('@makani/api-client').ListStaffPlans200Item}} props */
function CatalogForm({locale, plan}) {
  const labels = copy[locale];
  return (
    <Card className="grid gap-4 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <h2 className="text-[17px] font-bold text-[var(--foreground)]">
          {plan ? (locale === 'ar' ? plan.nameAr : plan.nameEn) : labels.newPlan}
        </h2>
        {plan && (
          <div className="flex items-center gap-2">
            <span dir="ltr" className="font-mono text-[12px] text-[var(--muted-foreground)]">{plan.code}</span>
            <StatusBadge status={plan.active ? 'published' : 'archived'}>
              {plan.active ? labels.active : labels.retirePlan}
            </StatusBadge>
          </div>
        )}
      </div>

      <form action={saveCatalog.bind(null, locale, plan?.code ?? null)} className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {!plan && (
          <label className={adminLabelClass}>
            {labels.planIdentifier}
            <input name="code" className={adminFieldClass} pattern="[A-Z][A-Z0-9_]{1,38}[A-Z0-9]" maxLength={40} required dir="ltr" />
          </label>
        )}
        {/** @type {const} */ (['nameAr', 'nameEn']).map(name => (
          <label key={name} className={adminLabelClass}>
            {labels[name]}
            <input name={name} className={adminFieldClass} defaultValue={plan?.[name]} maxLength={120} required dir={name === 'nameEn' ? 'ltr' : 'rtl'} />
          </label>
        ))}
        {numeric.map(name => (
          <label key={name} className={adminLabelClass}>
            {labels[name]}
            <input
              type="number"
              min={name === 'durationDays' ? 1 : 0}
              name={name}
              className={adminFieldClass}
              defaultValue={plan?.[name] ?? ''}
              required={name !== 'displayPriceEgp'}
              dir="ltr"
            />
          </label>
        ))}
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
          <label className={adminCheckboxClass}>
            <input type="checkbox" name="verified" defaultChecked={plan?.includesVerifiedBadge} />
            <span>{labels.verified}</span>
          </label>
          <label className={adminCheckboxClass}>
            <input type="checkbox" name="active" defaultChecked={plan?.active ?? true} />
            <span>{labels.active}</span>
          </label>
        </div>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <button type="submit" className={buttonClasses({variant: 'primary', className: 'w-fit'})}>
            {labels.save}
          </button>
        </div>
      </form>

      {plan?.active && plan.code !== 'FREE' && (
        <form action={retireCatalog.bind(null, locale, plan.code)} className="border-t border-[var(--border)] pt-3">
          <button type="submit" className={buttonClasses({variant: 'outline', size: 'sm'})}>
            {labels.retirePlan}
          </button>
        </form>
      )}
    </Card>
  );
}

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{user?: string, cursor?: string, error?: string, done?: string}>}} props */
export default async function CatalogAdmin({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const labels = copy[locale];
  const options = await staffOptions();
  const query = await searchParams;
  const catalog = await listStaffPlans(options).catch(() => null);
  if (catalog?.status === 401 || catalog?.status === 403) redirect(`/${locale}/commerce`);
  const owner = viewingId.safeParse(query.user);
  const history = owner.success ? await listStaffPlanAssignments(owner.data, {cursor: query.cursor}, options).catch(() => null) : null;

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.catalog}
        description={messages[locale].adminUi.sectionDesc.catalog}
      />

      {(query.error || catalog?.status !== 200) && <AdminNotice tone="error">{labels.error}</AdminNotice>}
      {query.done && <AdminNotice tone="success">{labels.saved}</AdminNotice>}

      {catalog?.status === 200 && (
        <div className="grid gap-4">
          <CatalogForm locale={locale} />
          {catalog.data.map(plan => <CatalogForm key={plan.id} locale={locale} plan={plan} />)}
        </div>
      )}

      <Card className="grid gap-4 p-6">
        <h2 className="text-[18px] font-bold text-[var(--foreground)]">{labels.ledger}</h2>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className={`${adminLabelClass} min-w-[240px] flex-1`}>
            {labels.ownerId}
            <input name="user" className={adminFieldClass} defaultValue={query.user} required dir="ltr" />
          </label>
          <button type="submit" className={buttonClasses({variant: 'primary'})}>{labels.filter}</button>
        </form>
      </Card>

      {owner.success && history?.status === 200 && history.data.items.map(row => (
        <Card key={row.id} className="grid gap-4 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
            <p className="text-[15px] font-bold text-[var(--foreground)]">
              {locale === 'ar' ? row.planSnapshot.nameAr : row.planSnapshot.nameEn}
            </p>
            <div className="flex items-center gap-2">
              <StatusBadge status={row.status === 'ACTIVE' ? 'published' : row.status === 'REVOKED' ? 'rejected' : 'archived'}>
                {labels.assignmentStates[row.status]}
              </StatusBadge>
              <span dir="ltr" className="font-mono text-[12px] text-[var(--muted-foreground)]">{row.endsAt}</span>
            </div>
          </div>

          <ol className="grid gap-1.5 text-[13px] text-[var(--muted-foreground)]">
            {row.ledger.map((entry, index) => (
              <li key={index} className="rounded-[var(--radius-md)] bg-[var(--background)] px-3 py-2">
                {entry.when} ·{' '}
                <strong className="text-[var(--foreground)]">
                  {labels.entries[/** @type {keyof typeof labels.entries} */ (entry.entryType)] ?? entry.entryType}
                </strong>{' '}
                · {labels.credits[/** @type {typeof creditTypes[number]} */ (entry.type)]} ·{' '}
                <span className="font-mono font-semibold text-[var(--primary)]">{entry.delta}</span>
              </li>
            ))}
          </ol>

          {row.status === 'ACTIVE' && (
            <form action={manageAssignment.bind(null, locale, owner.data, row.id)} className="grid gap-3 border-t border-[var(--border)] pt-4 sm:grid-cols-3">
              <input type="hidden" name="operation" value={randomUUID()} />
              <label className={adminLabelClass}>
                {labels.reason}
                <input name="reason" className={adminFieldClass} required maxLength={240} />
              </label>
              <label className={adminLabelClass}>
                {labels.amount}
                <input name="amount" type="number" className={adminFieldClass} dir="ltr" />
              </label>
              <label className={adminLabelClass}>
                {labels.credit}
                <select name="credit" className={adminFieldClass}>
                  {creditTypes.map(type => <option key={type} value={type}>{labels.credits[type]}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-2 sm:col-span-3">
                {/** @type {const} */ (['EXTEND', 'ADJUST', 'REVOKE']).map(action => (
                  <button
                    key={action}
                    type="submit"
                    name="action"
                    value={action}
                    className={buttonClasses({variant: action === 'REVOKE' ? 'destructive' : 'outline', size: 'sm'})}
                  >
                    {labels.assignmentActions[action]}
                  </button>
                ))}
              </div>
            </form>
          )}
        </Card>
      ))}

      {owner.success && history?.status === 200 && history.data.next && (
        <div className="flex justify-end">
          <Link
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
            href={`/${locale}/commerce/catalog?user=${owner.data}&cursor=${history.data.next}`}
          >
            {labels.next}
          </Link>
        </div>
      )}
    </div>
  );
}
