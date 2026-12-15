import Link from 'next/link';
import {notFound, redirect} from 'next/navigation';
import {listStaffUsers, listStaffUserSessions} from '@makani/api-client';
import {staffUserUpdate, viewingId} from '@makani/validation';
import copy from '@makani/i18n/staff-ops.json';
import common from '@makani/i18n/commerce.json';
import messages from '@makani/i18n/messages.json';
import {Card} from '@makani/ui/components/card';
import {buttonClasses} from '@makani/ui/components/button';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  adminCheckboxClass,
  adminFieldClass,
  adminLabelClass,
  AdminEmptyState,
  AdminNotice,
  AdminPageHeader,
} from '../../../components/admin-ui.jsx';
import {staffOptions} from '../commerce/session.mjs';
import {manageUser} from './actions.mjs';

/** @param {string} status */
function userStatusTone(status) {
  if (status === 'ACTIVE') return 'published';
  if (status === 'SUSPENDED') return 'changes';
  if (status === 'BANNED') return 'rejected';
  return 'archived';
}

/** @param {{params: Promise<{locale: string}>, searchParams: Promise<{q?: string, cursor?: string, sessionCursor?: string, error?: string, done?: string}>}} props */
export default async function StaffUsersPage({params, searchParams}) {
  const {locale} = await params;
  if (locale !== 'ar' && locale !== 'en') notFound();
  const {q, cursor, sessionCursor, error, done} = await searchParams;
  const options = await staffOptions();
  const labels = copy[locale];
  const shared = common[locale];
  const response = await listStaffUsers({q, cursor}, options).catch(() => null);
  if (response?.status === 401 || response?.status === 403) redirect(`/${locale}/commerce`);
  const selected = viewingId.safeParse(q);
  const sessions = selected.success ? await listStaffUserSessions(selected.data, {cursor: sessionCursor}, options).catch(() => null) : null;

  return (
    <div className="grid gap-6">
      <AdminPageHeader
        title={labels.users}
        description={messages[locale].adminUi.sectionDesc.users}
      />

      <Card className="p-5">
        <form method="get" className="flex flex-wrap items-end gap-3">
          <label className={`${adminLabelClass} min-w-[240px] flex-1`}>
            {labels.userQuery}
            <input name="q" maxLength={254} defaultValue={q} className={adminFieldClass} />
          </label>
          <button type="submit" className={buttonClasses({variant: 'primary'})}>{shared.filter}</button>
        </form>
      </Card>

      {(error || response?.status !== 200) && <AdminNotice tone="error">{shared.error}</AdminNotice>}
      {done && <AdminNotice tone="success">{shared.saved}</AdminNotice>}

      {response?.status === 200 && response.data.items.length === 0 && (
        <AdminEmptyState icon="users" message={shared.none} />
      )}

      {response?.status === 200 && response.data.items.length > 0 && (
        <div className="grid gap-4">
          {response.data.items.map(user => (
            <Card key={user.id} className="grid gap-4 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="grid gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] font-bold text-[var(--foreground)]">{user.name}</h2>
                    <StatusBadge status="brand">{labels.roles[user.role]}</StatusBadge>
                    <StatusBadge status={userStatusTone(user.status)}>{labels.userStatuses[user.status]}</StatusBadge>
                  </div>
                  <p dir="ltr" className="text-start font-mono text-[12.5px] text-[var(--muted-foreground)]">
                    {[user.email, user.phoneSuffix && '••••' + user.phoneSuffix, user.id].filter(Boolean).join(' · ')}
                  </p>
                </div>

                <Link
                  className={buttonClasses({variant: 'outline', size: 'sm', className: 'no-underline'})}
                  href={`/${locale}/users?q=${user.id}`}
                >
                  {labels.sessions}
                </Link>
              </div>

              {user.role !== 'ADMIN' && user.status !== 'PENDING_DELETION' && user.status !== 'DELETED' && (
                <form
                  action={manageUser.bind(null, locale, user.id)}
                  className="flex flex-wrap items-end gap-3 border-t border-[var(--border)] pt-4"
                >
                  <label className={`${adminLabelClass} min-w-[140px]`}>
                    {labels.role}
                    <select name="role" defaultValue={user.role} className={adminFieldClass}>
                      {staffUserUpdate.shape.role.options.filter(role => role !== 'ADMIN').map(role => (
                        <option key={role} value={role}>{labels.roles[role]}</option>
                      ))}
                    </select>
                  </label>
                  <label className={`${adminLabelClass} min-w-[140px]`}>
                    {shared.stage}
                    <select name="status" defaultValue={user.status} className={adminFieldClass}>
                      {staffUserUpdate.shape.status.options.map(status => (
                        <option key={status} value={status}>{labels.userStatuses[status]}</option>
                      ))}
                    </select>
                  </label>
                  <label className={adminCheckboxClass}>
                    <input type="checkbox" name="verified" defaultChecked={user.verified} />
                    <span>{labels.verified}</span>
                  </label>
                  <label className={adminCheckboxClass}>
                    <input type="checkbox" name="trusted" defaultChecked={user.trusted} />
                    <span>{labels.trusted}</span>
                  </label>
                  <button type="submit" className={buttonClasses({variant: 'secondary'})}>{shared.save}</button>
                </form>
              )}

              {selected.success && selected.data === user.id && sessions?.status === 200 && (
                <div className="grid gap-2 border-t border-[var(--border)] pt-3">
                  {sessions.data.items.map(session => (
                    <form
                      key={session.id}
                      action={manageUser.bind(null, locale, user.id)}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--background)] px-3.5 py-2.5"
                    >
                      <input type="hidden" name="sessionId" value={session.id} />
                      <p className="font-mono text-[13px] text-[var(--foreground)]">
                        {session.platform} · {session.lastSeen}
                      </p>
                      {user.role !== 'ADMIN' && (
                        <button type="submit" className={buttonClasses({variant: 'destructive', size: 'sm'})}>
                          {labels.revokeSession}
                        </button>
                      )}
                    </form>
                  ))}
                  {sessions.data.next && (
                    <Link
                      className={buttonClasses({variant: 'outline', size: 'sm', className: 'w-fit no-underline'})}
                      href={`/${locale}/users?q=${user.id}&sessionCursor=${sessions.data.next}`}
                    >
                      {shared.next}
                    </Link>
                  )}
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      {response?.status === 200 && response.data.next && (
        <div className="flex justify-end">
          <Link
            className={buttonClasses({variant: 'outline', className: 'no-underline'})}
            href={`/${locale}/users?q=${encodeURIComponent(q ?? '')}&cursor=${response.data.next}`}
          >
            {shared.next}
          </Link>
        </div>
      )}
    </div>
  );
}
