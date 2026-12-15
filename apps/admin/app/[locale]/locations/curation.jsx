import copy from '@makani/i18n/location-curation.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {adminFieldClass, adminLabelClass, AdminNotice} from '../../../components/admin-ui.jsx';
import {curateLocation} from './curation-actions.mjs';

const kinds = /** @type {const} */ (['governorate', 'city', 'district', 'compound']);
const aliasKinds = /** @type {const} */ (['SPELLING', 'TRANSLATION', 'ABBREVIATION', 'COLLOQUIAL']);

/** @param {{locale: 'ar' | 'en', status: {error?: string, done?: string, conflict?: string}}} props */
export function Curation({locale, status}) {
  const labels = copy[locale];
  const location = messages[locale].locationAdmin;
  const action = curateLocation.bind(null, locale);
  return (
    <Card className="grid gap-5 p-6">
      <h2 className="border-b border-[var(--border)] pb-3 text-[18px] font-semibold text-[var(--foreground)]">
        {labels.title}
      </h2>
      {status.error && <AdminNotice tone="error">{messages[locale].identity.error}</AdminNotice>}
      {status.conflict && <AdminNotice tone="error">{labels.conflict}</AdminNotice>}
      {status.done && <AdminNotice tone="success">{messages[locale].identity.success}</AdminNotice>}
      <form action={action} className="grid gap-3.5 sm:grid-cols-2">
        <input type="hidden" name="action" value="alias" />
        <label className={adminLabelClass}>
          {location.kind}
          <select className={adminFieldClass} name="kind">
            {kinds.map(k => <option key={k} value={k}>{location[k]}</option>)}
          </select>
        </label>
        <label className={adminLabelClass}>
          {location.id}
          <input className={adminFieldClass} type="number" name="id" min={1} required dir="ltr" />
        </label>
        <label className={adminLabelClass}>
          {labels.alias}
          <input className={adminFieldClass} name="alias" minLength={2} maxLength={120} required />
        </label>
        <label className={adminLabelClass}>
          {labels.language}
          <select className={adminFieldClass} name="language" defaultValue={locale}>
            <option value="ar">العربية</option>
            <option value="en">English</option>
          </select>
        </label>
        <label className={adminLabelClass}>
          {labels.aliasKind}
          <select className={adminFieldClass} name="aliasKind">
            {aliasKinds.map(k => <option key={k} value={k}>{labels[k]}</option>)}
          </select>
        </label>
        <button type="submit" className={buttonClasses({variant: 'secondary', className: 'self-end'})}>
          {labels.add}
        </button>
      </form>
      <form action={action} className="grid gap-3.5 border-t border-[var(--border)] pt-5 sm:grid-cols-2">
        <input type="hidden" name="action" value="merge" />
        <label className={adminLabelClass}>
          {location.kind}
          <select className={adminFieldClass} name="kind">
            {kinds.slice(2).map(k => <option key={k} value={k}>{location[k]}</option>)}
          </select>
        </label>
        <label className={adminLabelClass}>
          {labels.source}
          <input className={adminFieldClass} type="number" name="source" min={1} required dir="ltr" />
        </label>
        <label className={adminLabelClass}>
          {labels.target}
          <input className={adminFieldClass} type="number" name="target" min={1} required dir="ltr" />
        </label>
        <button type="submit" className={buttonClasses({variant: 'outline', className: 'self-end'})}>
          {labels.merge}
        </button>
      </form>
    </Card>
  );
}
