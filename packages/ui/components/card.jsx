import {cn} from '../lib/utils.mjs';

/**
 * Figma Surface Card (`--card`, `--border`, `--radius-xl`, `Elevation / Card`).
 * @param {import('react').ComponentProps<'section'>} props
 */
export function Card({className, ...props}) {
  return (
    <section
      data-slot="card"
      className={cn(
        'rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--card)] p-6 text-[var(--card-foreground)] shadow-[var(--shadow-card)]',
        className,
      )}
      {...props}
    />
  );
}

/** @param {import('react').ComponentProps<'div'>} props */
export function CardHeader({className, ...props}) {
  return <div className={cn('mb-4 flex flex-col gap-1', className)} {...props} />;
}

/** @param {import('react').ComponentProps<'h2'>} props */
export function CardTitle({className, ...props}) {
  return <h2 className={cn('text-[20px] font-semibold leading-[1.4] text-[var(--foreground)]', className)} {...props} />;
}

/** @param {import('react').ComponentProps<'p'>} props */
export function CardDescription({className, ...props}) {
  return <p className={cn('text-[14px] leading-[1.55] text-[var(--muted-foreground)]', className)} {...props} />;
}
