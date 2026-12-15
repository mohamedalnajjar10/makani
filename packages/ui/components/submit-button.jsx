'use client';

import {useFormStatus} from 'react-dom';
import {Button} from './button.jsx';

/**
 * Form submit button that automatically disables and shows a loading indicator
 * while its parent Server Action is pending.
 * @param {import('react').ButtonHTMLAttributes<HTMLButtonElement> & {
 *   variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'whatsapp' | 'inverse',
 *   size?: 'sm' | 'md' | 'lg',
 * }} props
 */
export function SubmitButton({variant = 'primary', size = 'md', className, disabled, children, ...rest}) {
  const {pending} = useFormStatus();
  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      loading={pending}
      disabled={disabled}
      className={className}
      {...rest}
    >
      {children}
    </Button>
  );
}
