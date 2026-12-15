import {notFound,redirect} from 'next/navigation';
import {getViewingRequest} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/viewings.json';
import {Card} from '@makani/ui/components/card';
import {linkClasses} from '@makani/ui/components/link';
import {SubmitButton} from '@makani/ui/components/submit-button';
import {AppLink} from '#components/app-link';
import {SiteWebHeader} from '#components/site-web-header';
import {authenticatedOptions} from '../../account/session.mjs';
import {updateViewing} from '../actions.mjs';
import {formatViewingTime,ViewingSlotsFields} from '../controls.jsx';

/** @param {{params:Promise<{locale:string,id:string}>,searchParams:Promise<{error?:string}>}} props */
export default async function ViewingPage({params,searchParams}) {
  const {locale,id}=await params;
  if ((locale!=='ar' && locale!=='en') || !viewingId.safeParse(id).success) notFound();
  const response=await getViewingRequest(id,await authenticatedOptions()).catch(()=>null);
  if (response?.status===401) redirect(`/${locale}/account`);
  if (response?.status===404) notFound();
  const labels=copy[locale];
  if (response?.status!==200) return <><SiteWebHeader locale={locale} switchPath={`/viewings/${id}`} /><main className="mx-auto max-w-3xl p-6"><p role="alert">{labels.error}</p></main></>;
  const viewing=response.data;
  const {error}=await searchParams;
  const inbox=viewing.participant==='LISTER'?'/lister/leads':'/viewings';
  const timeline=viewing.slots.filter(slot=>slot.round===viewing.round);
  const act=updateViewing.bind(null,locale,id,viewing.version);
  const actionable=['REQUESTED','ALTERNATIVE_PROPOSED','CONFIRMED'].includes(viewing.status);
  return (
    <>
      <SiteWebHeader locale={locale} switchPath={`/viewings/${id}`} />
      <main className="mx-auto grid max-w-3xl gap-5 px-4 py-8">
      <AppLink href={`/${locale}${inbox}`} variant="inline">{labels.title}</AppLink>
      <h1 className="text-2xl font-bold">{labels.actions[viewing.status]}</h1>
      <AppLink href={`/${locale}/property/${viewing.ref}`} variant="inline">{viewing.ref}</AppLink>
      {error && <p role="alert">{labels.error}</p>}
      <Card className="grid gap-3 p-5">
        <p>{labels.timezone}</p>
        {viewing.confirmedStartsAt && <p className="text-lg font-semibold">{formatViewingTime(locale,viewing.confirmedStartsAt)}</p>}
        {viewing.message && <p>{viewing.message}</p>}
        {viewing.cancelReason && <p>{viewing.cancelReason}</p>}
        {viewing.contactPhone && <a dir="ltr" href={`tel:${viewing.contactPhone}`} className={linkClasses({variant: 'inline'})}>{viewing.contactPhone}</a>}
        {viewing.canRespond && (
          <form action={act} className="grid gap-3">
            <fieldset className="grid gap-2">
              <legend>{labels.schedule}</legend>
              {timeline.map(slot=>(
                <label key={slot.id} className="flex items-center gap-2">
                  <input type="radio" name="slotId" value={slot.id} required />
                  {formatViewingTime(locale,slot.startsAt)}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-wrap gap-2">
              <SubmitButton name="action" value="confirm">{labels.confirm}</SubmitButton>
              <SubmitButton name="action" value="decline" formNoValidate variant="outline">{labels.decline}</SubmitButton>
            </div>
          </form>
        )}
        {(viewing.canRespond || viewing.status==='CONFIRMED') && viewing.round<3 && (
          <details>
            <summary className="cursor-pointer">{labels.propose}</summary>
            <form action={act} className="mt-3 grid gap-2">
              <ViewingSlotsFields locale={locale} />
              <SubmitButton name="action" value="propose" variant="secondary" className="w-fit">{labels.propose}</SubmitButton>
            </form>
          </details>
        )}
        {actionable && (
          <details>
            <summary className="cursor-pointer">{labels.cancel}</summary>
            <form action={act} className="mt-3 grid gap-2">
              <label className="grid gap-1">{labels.reason}
                <input name="reason" required maxLength={240} className="rounded-md border p-2" />
              </label>
              <SubmitButton name="action" value="cancel" variant="destructive" className="w-fit">{labels.cancel}</SubmitButton>
            </form>
          </details>
        )}
      </Card>
      <ol className="grid gap-2">
        {viewing.events.map(item=>(
          <li key={item.id} className="rounded-md border p-3">
            {labels.actions[item.action]} · {item.actor==='LISTER'?labels.lister:labels.seeker} · {formatViewingTime(locale,item.createdAt)}
          </li>
        ))}
      </ol>
      </main>
    </>
  );
}
