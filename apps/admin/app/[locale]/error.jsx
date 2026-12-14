'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {buttonClasses} from '@makani/ui/components/button';

/** @param {{error: Error & {digest?: string}, reset: () => void}} props */
export default function AdminError({reset}) {
  const pathname = usePathname() || '/ar';
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-[var(--foreground)]">
        {locale === 'ar' ? 'حدث خطأ في لوحة الإدارة' : 'Admin dashboard error'}
      </h1>
      <p className="text-sm text-[var(--muted-foreground)]">
        {locale === 'ar'
          ? 'تعذّر إتمام الطلب حالياً. يرجى المحاولة مرة أخرى.'
          : 'Unable to complete the request right now. Please try again.'}
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={reset} className={buttonClasses({variant: 'primary'})}>
          {locale === 'ar' ? 'إعادة المحاولة' : 'Try again'}
        </button>
        <Link href={`/${locale}/commerce`} className={buttonClasses({variant: 'outline', className: 'no-underline'})}>
          {locale === 'ar' ? 'العودة للوحة الإدارة' : 'Back to admin'}
        </Link>
      </div>
    </main>
  );
}
