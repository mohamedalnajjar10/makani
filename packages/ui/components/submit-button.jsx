'use client';

import {useFormStatus} from 'react-dom';
import {buttonClasses} from './button.jsx';

/**
 * Form submit button that automatically disables while its parent Server Action is pending.
 * @param {import('react').ButtonHTMLAttributes<HTMLButtonElement> & {
 *   variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'whatsapp',
 *   size?: 'sm' | 'md' | 'lg',
 * }} props
 */
export function SubmitButton({variant = 'primary', size = 'md', className, disabled, children, ...rest}) {
  const {pending} = useFormStatus();
  return (
    <button
      type="submit"
      disabled={Boolean(disabled || pending)}
      aria-busy={pending || undefined}
      className={buttonClasses({variant, size, className})}
      {...rest}
    >
      {children}
    </button>
  );
}
