import {cn} from '../lib/utils.mjs';

/**
 * Exact Figma Brand Mark (`MakaniLogo`) — Pine 800 square, Pine 100 pin, Gold 300 house.
 * @param {{size?: number, className?: string}} props
 */
export function MakaniLogo({size = 36, className}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      <rect width="64" height="64" rx="16" fill="#115E59" />
      <path
        d="M32 12C22.6 12 15 19.6 15 29C15 41.2 32 53 32 53C32 53 49 41.2 49 29C49 19.6 41.4 12 32 12Z"
        stroke="#CCFBF1"
        strokeWidth="3.5"
      />
      <path
        d="M24 31L32 24L40 31V39H35V33H29V39H24V31Z"
        fill="#FCD34D"
      />
    </svg>
  );
}
