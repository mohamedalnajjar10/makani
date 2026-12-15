import {
  BarChartIcon,
  BookOpenIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  FlagIcon,
  InboxIcon,
  LayersIcon,
  LayoutDashboardIcon,
  MapPinIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  PackageIcon,
  TagsIcon,
  UsersIcon,
  WrenchIcon,
} from '@makani/ui/components/icons';
import {cn} from '@makani/ui/lib/utils';

export const adminFieldClass =
  'block h-10 w-full rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] px-3 text-[14px] text-[var(--foreground)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--ring)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:bg-[var(--muted)] disabled:opacity-70';

export const adminTextareaClass =
  'block min-h-[84px] w-full rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] px-3 py-2 text-[14px] text-[var(--foreground)] placeholder:text-[var(--text-muted)] transition-colors focus:border-[var(--ring)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20';

export const adminLabelClass = 'grid gap-1.5 text-[13px] font-medium text-[var(--foreground)]';

export const adminCheckboxClass =
  'inline-flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)]/70 px-3 py-2 text-[13px] font-medium text-[var(--foreground)] transition-colors hover:border-[var(--primary)]/40';

/**
 * Renders the icon corresponding to an admin navigation item key.
 * @param {{name: import('./admin-nav-config.mjs').AdminIconKey, size?: number, className?: string}} props
 */
export function AdminNavIcon({name, size = 18, className}) {
  switch (name) {
    case 'clipboard-check':
      return <ClipboardCheckIcon size={size} className={className} />;
    case 'flag':
      return <FlagIcon size={size} className={className} />;
    case 'users':
      return <UsersIcon size={size} className={className} />;
    case 'package':
      return <PackageIcon size={size} className={className} />;
    case 'inbox':
      return <InboxIcon size={size} className={className} />;
    case 'megaphone':
      return <MegaphoneIcon size={size} className={className} />;
    case 'message-square':
      return <MessageSquareIcon size={size} className={className} />;
    case 'tags':
      return <TagsIcon size={size} className={className} />;
    case 'map-pin':
      return <MapPinIcon size={size} className={className} />;
    case 'book-open':
      return <BookOpenIcon size={size} className={className} />;
    case 'bar-chart':
      return <BarChartIcon size={size} className={className} />;
    case 'file-text':
      return <FileTextIcon size={size} className={className} />;
    case 'wrench':
      return <WrenchIcon size={size} className={className} />;
    case 'layers':
      return <LayersIcon size={size} className={className} />;
    case 'dashboard':
    default:
      return <LayoutDashboardIcon size={size} className={className} />;
  }
}

/**
 * Consistent page header for `@makani/admin` subpages.
 * @param {{title: string, description?: string, actions?: import('react').ReactNode, className?: string}} props
 */
export function AdminPageHeader({title, description, actions, className}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)]/80 pb-5', className)}>
      <div className="grid gap-1">
        <h1 className="text-[24px] font-bold leading-tight text-[var(--foreground)] sm:text-[26px]">{title}</h1>
        {description && <p className="max-w-2xl text-[14px] text-[var(--muted-foreground)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </div>
  );
}

/**
 * Consistent alert/status banner for `@makani/admin` pages.
 * @param {{tone: 'error' | 'success', children: import('react').ReactNode, className?: string}} props
 */
export function AdminNotice({tone, children, className}) {
  const isError = tone === 'error';
  return (
    <p
      role={isError ? 'alert' : 'status'}
      className={cn(
        'rounded-[var(--radius-lg)] border px-4 py-3 text-[14px] font-medium',
        isError
          ? 'border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-fg)]'
          : 'border-[var(--status-published-border)] bg-[var(--status-published-bg)] text-[var(--status-published-fg)]',
        className,
      )}
    >
      {children}
    </p>
  );
}

/**
 * Consistent empty state block for admin queues and lists.
 * @param {{message: string, icon?: import('./admin-nav-config.mjs').AdminIconKey}} props
 */
export function AdminEmptyState({message, icon = 'inbox'}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 rounded-[var(--radius-xl)] border border-dashed border-[var(--border)] bg-[var(--card)]/70 px-6 py-12 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--muted)] text-[var(--muted-foreground)]">
        <AdminNavIcon name={icon} size={20} />
      </span>
      <p className="text-[14px] font-medium text-[var(--muted-foreground)]">{message}</p>
    </div>
  );
}
