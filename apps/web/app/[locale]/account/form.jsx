'use client';

import {useActionState} from 'react';
import messages from '@makani/i18n/messages.json';
import {accountAction} from './actions.mjs';

/** @param {{locale: 'ar' | 'en', action: string, label: string, children?: import('react').ReactNode}} props */
export function AccountForm({locale, action, label, children}) {
  const [result, submit, pending] = useActionState(accountAction, {status: 'initial'});
  const copy = messages[locale].identity;
  return <form action={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-5">
    <input type="hidden" name="action" value={action} />
    <input type="hidden" name="locale" value={locale} />
    {children}
    <button disabled={pending} className="w-fit rounded-lg bg-teal-800 px-4 py-2 text-white disabled:opacity-60">
      {label}
    </button>
    {result.status === 'error' && <p role="alert" className="text-red-800">{copy.error}</p>}
    {result.status === 'success' && <p role="status" className="text-teal-800">{copy.success}</p>}
  </form>;
}
