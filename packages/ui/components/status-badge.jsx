import {cn} from '../lib/utils.mjs';

const STATUS_CLASSES = {
  published: 'border border-[var(--status-published-border)] bg-[var(--status-published-bg)] text-[var(--status-published-fg)]',
  pending: 'border border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]',
  changes: 'border border-[var(--status-changes-border)] bg-[var(--status-changes-bg)] text-[var(--status-changes-fg)]',
  rejected: 'border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] text-[var(--status-rejected-fg)]',
  featured: 'border border-transparent bg-[var(--featured-bg)] text-[var(--featured)]',
  sold: 'border border-[var(--border)] bg-[var(--status-archived-bg)] text-[var(--status-archived-fg)]',
  archived: 'border border-[var(--border)] bg-[var(--status-archived-bg)] text-[var(--status-archived-fg)]',
  brand: 'border border-[var(--pine-200)] bg-[var(--accent)] text-[var(--primary)]',
};

/**
 * Figma `Makani/StatusBadge` (`nodeId: 7:244`).
 * @param {import('react').ComponentProps<'span'> & {status?: keyof typeof STATUS_CLASSES}} props
 */
export function StatusBadge({status = 'published', className, ...props}) {
  return (
    <span
      data-slot="status-badge"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-[5px] text-[12px] font-semibold leading-[1.4]',
        STATUS_CLASSES[status],
        className,
      )}
      {...props}
    />
  );
}
