import Link from 'next/link';
import {notFound,redirect} from 'next/navigation';
import {getViewingRequest} from '@makani/api-client';
import {viewingId} from '@makani/validation';
import copy from '@makani/i18n/viewings.json';
import {buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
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
  if (response?.status!==200) return <main className="mx-auto max-w-3xl p-6"><p role="alert">{labels.error}</p></main>;
  const viewing=response.data;
  const {error}=await searchParams;
  const inbox=viewing.participant==='LISTER'?'/lister/leads':'/viewings';
  const timeline=viewing.slots.filter(slot=>slot.round===viewing.round);
  const act=updateViewing.bind(null,locale,id,viewing.version);
  const actionable=['REQUESTED','ALTERNATIVE_PROPOSED','CONFIRMED'].includes(viewing.status);
  return (
    <main className="mx-auto grid max-w-3xl gap-5 px-4 py-8">
      <Link href={`/${locale}${inbox}`} className="w-fit underline">{labels.title}</Link>
      <h1 className="text-2xl font-bold">{labels.actions[viewing.status]}</h1>
      <Link href={`/${locale}/property/${viewing.ref}`} className="w-fit underline">{viewing.ref}</Link>
      {error && <p role="alert">{labels.error}</p>}
      <Card className="grid gap-3 p-5">
        <p>{labels.timezone}</p>
        {viewing.confirmedStartsAt && <p className="text-lg font-semibold">{formatViewingTime(locale,viewing.confirmedStartsAt)}</p>}
        {viewing.message && <p>{viewing.message}</p>}
        {viewing.cancelReason && <p>{viewing.cancelReason}</p>}
        {viewing.contactPhone && <a dir="ltr" href={`tel:${viewing.contactPhone}`} className="w-fit underline">{viewing.contactPhone}</a>}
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
              <button name="action" value="confirm" type="submit" className={buttonClasses()}>{labels.confirm}</button>
              <button name="action" value="decline" type="submit" formNoValidate className={buttonClasses({variant:'outline'})}>{labels.decline}</button>
            </div>
          </form>
        )}
        {(viewing.canRespond || viewing.status==='CONFIRMED') && viewing.round<3 && (
          <details>
            <summary className="cursor-pointer">{labels.propose}</summary>
            <form action={act} className="mt-3 grid gap-2">
              <ViewingSlotsFields locale={locale} />
              <button name="action" value="propose" type="submit" className={buttonClasses({variant:'secondary',className:'w-fit'})}>{labels.propose}</button>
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
              <button name="action" value="cancel" type="submit" className={buttonClasses({variant:'outline',className:'w-fit'})}>{labels.cancel}</button>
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
  );
}
