'use client';

import {useActionState} from 'react';
import {Button} from '@makani/ui/components/button';
import messages from '@makani/i18n/messages.json';
import {changeFavorite} from './actions.mjs';

/** @param {{locale: 'ar' | 'en', id: string, saved: boolean}} props */
export function FavoriteButton({locale, id, saved}) {
  const copy = messages[locale].favorites;
  const [state, dispatch, pending] = useActionState(async (/** @type {{saved: boolean, failed: boolean}} */ previous) => {
    const result = await changeFavorite(locale, id, !previous.saved);
    return result.failed ? {saved: previous.saved, failed: true} : {saved: !previous.saved, failed: false};
  }, {saved, failed: false});

  return (
    <form action={dispatch}>
      <Button type="submit" variant="secondary" size="md" aria-pressed={state.saved} loading={pending}>
        {state.saved ? copy.remove : copy.add}
      </Button>
      {state.failed && <p role="alert" className="mt-2 text-sm">{copy.error}</p>}
    </form>
  );
}
