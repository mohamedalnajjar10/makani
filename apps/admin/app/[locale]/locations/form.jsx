'use client';

import {startTransition, useActionState, useState} from 'react';
import messages from '@makani/i18n/messages.json';
import {Button} from '@makani/ui/components/button';
import {InputField, SelectField} from '@makani/ui/components/form-fields';
import curation from '@makani/i18n/location-curation.json';
import {StaffLocationMap} from '../../../components/staff-location-map.jsx';
import {locationAction} from './actions.mjs';

/** @param {{locale: 'ar' | 'en', authorized: boolean, staffVerified?:boolean}} props */
export function LocationForm({locale, authorized, staffVerified}) {
  const [result, submit, pending] = useActionState(locationAction, {status: 'initial'});
  const [coordinates,setCoordinates]=useState({latitude:'',longitude:''});
  const [kind, setKind] = useState('governorate');
  const {locationAdmin: copy, identity, adminUi} = messages[locale];

  return (
    <form
      method="post"
      onSubmit={event => {
        event.preventDefault();
        const {submitter} = /** @type {SubmitEvent} */ (event.nativeEvent);
        const data = new FormData(event.currentTarget, submitter ?? undefined);
        if (!data.has('action')) data.set('action', authorized ? 'save' : 'login');
        startTransition(() => submit(data));
      }}
      className="grid gap-4 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-6 shadow-[var(--shadow-card)]"
    >
      <input type="hidden" name="locale" value={locale} />

      <div className="grid gap-1 border-b border-[var(--border)] pb-4">
        <h2 className="text-[18px] font-semibold text-[var(--foreground)]">
          {authorized ? adminUi.editorTitle : adminUi.authRequiredTitle}
        </h2>
        <p className="text-[13px] text-[var(--muted-foreground)]">
          {authorized ? adminUi.editorDesc : adminUi.authRequiredDesc}
        </p>
      </div>

      {authorized ? (
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label={copy.kind}
              name="kind"
              value={kind}
              onChange={event => setKind(event.target.value)}
            >
              <option value="governorate">{copy.governorate}</option>
              <option value="city">{copy.city}</option>
              <option value="district">{copy.district}</option>
              <option value="compound">{copy.compound}</option>
            </SelectField>
            <InputField label={copy.id} required name="id" min={1} type="number" dir="ltr" />
          </div>

          <InputField label={copy.slug} required name="slug" dir="ltr" placeholder="fifth-settlement" />

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField label={copy.nameAr} required name="nameAr" dir="rtl" />
            <InputField label={copy.nameEn} required name="nameEn" dir="ltr" />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {kind === 'governorate' ? (
              <InputField label={copy.sortOrder} required name="sortOrder" min={0} type="number" dir="ltr" />
            ) : (
              <InputField label={copy.parentId} required name="parentId" min={1} type="number" dir="ltr" />
            )}

            <SelectField label={copy.visibility} name="active" defaultValue="true">
              <option value="true">{copy.active}</option>
              <option value="false">{copy.inactive}</option>
            </SelectField>
          </div>

          {kind === 'compound' && (
            <InputField label={copy.districtId} name="districtId" min={1} type="number" dir="ltr" />
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <InputField label={copy.latitude} name="latitude" value={coordinates.latitude} onChange={event=>setCoordinates(value=>({...value,latitude:event.target.value}))} type="number" step="any" min={22} max={31.7} dir="ltr" />
            <InputField label={copy.longitude} name="longitude" value={coordinates.longitude} onChange={event=>setCoordinates(value=>({...value,longitude:event.target.value}))} type="number" step="any" min={24.7} max={37} dir="ltr" />
          </div>
          {(kind==='district'||kind==='compound')&&<StaffLocationMap label={curation[locale].map}
            onPick={(lat,lng)=>setCoordinates({latitude:lat.toFixed(6),longitude:lng.toFixed(6)})} />}
        </div>
      ) : (
        <div className="grid gap-4">
          <InputField
            label={identity.email}
            name="email"
            type="email"
            required
            dir="ltr"
            autoComplete="email"
          />
          <InputField
            label={identity.password}
            name="password"
            type="password"
            required
            dir="ltr"
            autoComplete="current-password"
          />
        </div>
      )}

      <div className="mt-1 flex flex-wrap gap-3">
        <Button type="submit" disabled={pending} name="action" value={authorized ? 'save' : 'login'} variant="primary" size="lg">
          {authorized ? copy.save : identity.login}
        </Button>
        {authorized && !staffVerified && (
          <Button type="submit" disabled={pending} formNoValidate name="action" value="logout" variant="outline" size="lg">
            {identity.logout}
          </Button>
        )}
      </div>

      {result.status === 'error' && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-rejected-fg)]"
        >
          {identity.error}
        </p>
      )}
      {result.status === 'success' && (
        <p
          role="status"
          className="rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-published-fg)]"
        >
          {identity.success}
        </p>
      )}
    </form>
  );
}
