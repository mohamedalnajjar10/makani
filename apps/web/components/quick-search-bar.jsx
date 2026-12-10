'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState} from 'react';
import {buttonClasses} from '@makani/ui/components/button';

/**
 * Quick search bar displayed in the Home hero section (Screen 3.1).
 * @param {{
 *   locale: 'ar' | 'en',
 *   categories: Array<{slug: string, nameAr: string, nameEn: string}>,
 *   labels: Record<string, string>,
 * }} props
 */
export function QuickSearchBar({locale, categories, labels}) {
  const router = useRouter();
  const [purpose, setPurpose] = useState('RENT');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');

  /** @param {import('react').FormEvent} event */
  function onSubmit(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (purpose) params.set('purpose', purpose);
    if (category) params.set('category', category);
    router.push(`/${locale}/search?${params.toString()}`);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mt-4 flex w-full flex-col gap-3 rounded-[var(--radius-lg)] border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm"
    >
      <div className="flex flex-wrap items-center gap-2">
        {(['RENT', 'SALE']).map(item => (
          <button
            key={item}
            type="button"
            onClick={() => setPurpose(item)}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
              purpose === item
                ? 'bg-[var(--gold-300)] text-[var(--pine-950)]'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {item === 'RENT' ? labels.purposeRent : labels.purposeSale}
          </button>
        ))}
        <Link
          href={`/${locale}/map`}
          className="ms-auto text-[13px] font-semibold text-[var(--gold-300)] underline-offset-4 hover:underline"
        >
          {labels.openMap}
        </Link>
      </div>

      <div className="grid gap-2.5 sm:grid-cols-[1.5fr_1fr_auto]">
        <input
          type="search"
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder={labels.queryPlaceholder}
          aria-label={labels.queryPlaceholder}
          className="h-11 rounded-[var(--radius-md)] border border-white/20 bg-white px-3.5 text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted-foreground)] focus:outline-none"
        />

        <select
          value={category}
          onChange={e => setCategory(e.target.value)}
          aria-label={labels.allCategories}
          className="h-11 rounded-[var(--radius-md)] border border-white/20 bg-white px-3 text-[14px] text-[var(--foreground)] focus:outline-none"
        >
          <option value="">{labels.allCategories}</option>
          {categories.map(cat => (
            <option key={cat.slug} value={cat.slug}>
              {locale === 'ar' ? cat.nameAr : cat.nameEn}
            </option>
          ))}
        </select>

        <button
          type="submit"
          className={buttonClasses({
            variant: 'primary',
            size: 'md',
            className: 'h-11 bg-[var(--gold-300)] px-6 text-[var(--pine-950)] hover:bg-[#fde07a]',
          })}
        >
          {labels.searchButton}
        </button>
      </div>
    </form>
  );
}
