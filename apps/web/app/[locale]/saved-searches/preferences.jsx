import messages from '@makani/i18n/messages.json';

/** @param {{locale: 'ar' | 'en', search?: {name: string, frequency: 'INSTANT' | 'DAILY', active: boolean, notifyPriceDrops: boolean}}} props */
export function SavedSearchPreferences({locale, search = {name: '', frequency: 'INSTANT', active: true, notifyPriceDrops: true}}) {
  const copy = messages[locale].savedSearches;
  return (
    <div className="flex flex-wrap items-end gap-4">
      <label className="grid gap-1">
        {copy.name}
        <input name="name" defaultValue={search.name} maxLength={80} required className="rounded-md border px-3 py-2" />
      </label>
      <label className="grid gap-1">
        {copy.frequency}
        <select name="frequency" defaultValue={search.frequency} className="rounded-md border px-3 py-2">
          <option value="INSTANT">{copy.instant}</option>
          <option value="DAILY">{copy.daily}</option>
        </select>
      </label>
      <label className="flex items-center gap-2 pb-2"><input name="notifyPriceDrops" type="checkbox" defaultChecked={search.notifyPriceDrops} />{copy.priceDrop}</label>
      <label className="flex items-center gap-2 pb-2"><input name="active" type="checkbox" defaultChecked={search.active} />{copy.active}</label>
    </div>
  );
}
