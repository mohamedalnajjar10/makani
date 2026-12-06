'use client';

import {startTransition, useActionState, useState} from 'react';
import messages from '@makani/i18n/messages.json';
import {locationAction} from './actions.mjs';

const input = 'mt-1 block w-full rounded border border-slate-300 px-2 py-1.5';

/** @param {{locale: 'ar' | 'en', authorized: boolean}} props */
export function LocationForm({locale, authorized}) {
  const [result, submit, pending] = useActionState(locationAction, {status: 'initial'});
  const [kind, setKind] = useState('governorate');
  const {locationAdmin: copy, identity} = messages[locale];

  return <form onSubmit={event => {
    event.preventDefault();
    const {submitter} = /** @type {SubmitEvent} */ (event.nativeEvent);
    const data = new FormData(event.currentTarget, submitter ?? undefined);
    if (!data.has('action')) data.set('action', authorized ? 'save' : 'login');
    startTransition(() => submit(data));
  }} className="grid gap-3 rounded-lg border border-slate-200 p-5">
    <input type="hidden" name="locale" value={locale} />
    {authorized ? <>
      <label>{copy.kind}<select name="kind" value={kind} onChange={event => setKind(event.target.value)} className={input}>
        <option value="governorate">{copy.governorate}</option>
        <option value="city">{copy.city}</option>
        <option value="district">{copy.district}</option>
        <option value="compound">{copy.compound}</option>
      </select></label>
      <label>{copy.id}<input required name="id" min={1} type="number" className={input} /></label>
      <label>{copy.slug}<input required name="slug" dir="ltr" className={input} /></label>
      <label>{copy.nameAr}<input required name="nameAr" dir="rtl" className={input} /></label>
      <label>{copy.nameEn}<input required name="nameEn" dir="ltr" className={input} /></label>
      {kind === 'governorate'
        ? <label>{copy.sortOrder}<input required name="sortOrder" min={0} type="number" className={input} /></label>
        : <label>{copy.parentId}<input required name="parentId" min={1} type="number" className={input} /></label>}
      {kind === 'compound' && <label>{copy.districtId}<input name="districtId" min={1} type="number" className={input} /></label>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label>{copy.latitude}<input name="latitude" type="number" step="any" min={22} max={31.7} className={input} /></label>
        <label>{copy.longitude}<input name="longitude" type="number" step="any" min={24.7} max={37} className={input} /></label>
      </div>
      <label>{copy.visibility}<select name="active" className={input}>
        <option value="true">{copy.active}</option>
        <option value="false">{copy.inactive}</option>
      </select></label>
    </> : <>
      <label>{identity.email}<input name="email" type="email" required autoComplete="email" className={input} /></label>
      <label>{identity.password}<input name="password" type="password" required autoComplete="current-password" className={input} /></label>
    </>}
    <div className="flex flex-wrap gap-2">
      <button disabled={pending} name="action" value={authorized ? 'save' : 'login'}
        className="rounded bg-teal-800 px-4 py-2 text-white">{authorized ? copy.save : identity.login}</button>
      {authorized && <button disabled={pending} formNoValidate name="action" value="logout"
        className="rounded border border-slate-300 px-4 py-2">{identity.logout}</button>}
    </div>
    {result.status === 'error' && <p role="alert">{identity.error}</p>}
    {result.status === 'success' && <p role="status">{identity.success}</p>}
  </form>;
}
