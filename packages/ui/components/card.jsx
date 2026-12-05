import {cn} from '../lib/utils.mjs';

/** @param {import('react').ComponentProps<'section'>} props */
export function Card({className, ...props}) {
  return (
    <section
      data-slot="card"
      className={cn('mx-auto max-w-lg rounded-xl border border-border bg-card p-8 text-card-foreground shadow-sm', className)}
      {...props}
    />
  );
}
