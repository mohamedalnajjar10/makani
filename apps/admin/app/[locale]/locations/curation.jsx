import copy from '@makani/i18n/location-curation.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {curateLocation} from './curation-actions.mjs';

const field='rounded border p-2';
const kinds=/** @type {const} */ (['governorate','city','district','compound']);
const aliasKinds=/** @type {const} */ (['SPELLING','TRANSLATION','ABBREVIATION','COLLOQUIAL']);

/** @param {{locale:'ar'|'en',status:{error?:string,done?:string,conflict?:string}}} props */
export function Curation({locale,status}) {
  const labels=copy[locale], location=messages[locale].locationAdmin;
  const action=curateLocation.bind(null,locale);
  return <Card className="grid gap-5 p-5">
    <h2 className="font-semibold">{labels.title}</h2>
    {status.error&&<p role="alert">{messages[locale].identity.error}</p>}
    {status.conflict&&<p role="alert">{labels.conflict}</p>}
    {status.done&&<p role="status">{messages[locale].identity.success}</p>}
    <form action={action} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="action" value="alias" />
      <label className="grid gap-1">{location.kind}<select className={field} name="kind">{kinds.map(k=><option key={k} value={k}>{location[k]}</option>)}</select></label>
      <label className="grid gap-1">{location.id}<input className={field} type="number" name="id" min={1} required /></label>
      <label className="grid gap-1">{labels.alias}<input className={field} name="alias" minLength={2} maxLength={120} required /></label>
      <label className="grid gap-1">{labels.language}<select className={field} name="language" defaultValue={locale}>
        <option value="ar">العربية</option><option value="en">English</option>
      </select></label>
      <label className="grid gap-1">{labels.aliasKind}<select className={field} name="aliasKind">{aliasKinds.map(k=><option key={k} value={k}>{labels[k]}</option>)}</select></label>
      <button type="submit" className={buttonClasses({variant:'secondary',className:'self-end'})}>{labels.add}</button>
    </form>
    <form action={action} className="grid gap-2 sm:grid-cols-2">
      <input type="hidden" name="action" value="merge" />
      <label className="grid gap-1">{location.kind}<select className={field} name="kind">{kinds.slice(2).map(k=><option key={k} value={k}>{location[k]}</option>)}</select></label>
      <label className="grid gap-1">{labels.source}<input className={field} type="number" name="source" min={1} required /></label>
      <label className="grid gap-1">{labels.target}<input className={field} type="number" name="target" min={1} required /></label>
      <button type="submit" className={buttonClasses({variant:'outline',className:'self-end'})}>{labels.merge}</button>
    </form>
  </Card>;
}
