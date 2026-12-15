'use client';

import {useRouter} from 'next/navigation';
import {useState} from 'react';
import {Button} from '@makani/ui/components/button';
import {AppLink} from '#components/app-link';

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
            aria-pressed={purpose === item}
            onClick={() => setPurpose(item)}
            className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--pine-900)] active:scale-[0.98] ${
              purpose === item
                ? 'bg-[var(--gold-300)] text-[var(--pine-950)] shadow-[var(--shadow-subtle)]'
                : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {item === 'RENT' ? labels.purposeRent : labels.purposeSale}
          </button>
        ))}
        <AppLink
          href={`/${locale}/map`}
          variant="onDark"
          className="ms-auto text-[var(--gold-300)] decoration-[var(--gold-300)]/45 hover:text-[#fde07a] hover:decoration-[#fde07a]"
        >
          {labels.openMap}
        </AppLink>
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

        <Button
          type="submit"
          variant="primary"
          size="md"
          className="h-11 bg-[var(--gold-300)] px-6 text-[var(--pine-950)] hover:bg-[#fde07a] active:bg-[#f7d25b]"
        >
          {labels.searchButton}
        </Button>
      </div>
    </form>
  );
}
