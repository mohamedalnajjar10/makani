'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {Button, buttonClasses} from '@makani/ui/components/button';

/** @param {{error: Error & {digest?: string}, reset: () => void}} props */
export default function LocaleError({reset}) {
  const pathname = usePathname() || '/ar';
  const locale = pathname.startsWith('/en') ? 'en' : 'ar';
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-2xl font-bold text-[var(--foreground)]">
        {locale === 'ar' ? 'حدث خطأ غير متوقع' : 'Something went wrong'}
      </h1>
      <p className="text-sm text-[var(--muted-foreground)]">
        {locale === 'ar'
          ? 'تعذّر تحميل هذه الصفحة حالياً. يمكنك إعادة المحاولة أو العودة إلى الرئيسية.'
          : 'We could not load this page right now. Please try again or return home.'}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="primary" onClick={reset}>
          {locale === 'ar' ? 'إعادة المحاولة' : 'Try again'}
        </Button>
        <Link href={`/${locale}`} className={buttonClasses({variant: 'outline'})}>
          {locale === 'ar' ? 'الرئيسية' : 'Home'}
        </Link>
      </div>
    </main>
  );
}
