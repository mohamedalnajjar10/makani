'use client';

import {useRouter} from 'next/navigation';
import {useEffect, useState} from 'react';
import {buttonClasses} from '@makani/ui/components/button';

/**
 * URL-synced search & browse filter bar.
 * @param {{
 *   locale: 'ar' | 'en',
 *   basePath: string,
 *   initialFilters: Record<string, string>,
 *   categories: Array<{slug: string, nameAr: string, nameEn: string}>,
 *   labels: Record<string, string>,
 * }} props
 */
export function SearchFilters({locale, basePath, initialFilters, categories, labels}) {
  const router = useRouter();
  const [form, setForm] = useState({
    q: initialFilters.q || '',
    purpose: initialFilters.purpose || '',
    category: initialFilters.category || '',
    district: initialFilters.district || '',
    priceMin: initialFilters.priceMin || '',
    priceMax: initialFilters.priceMax || '',
    beds: initialFilters.beds || '',
    furnishing: initialFilters.furnishing || '',
    rentPeriod: initialFilters.rentPeriod || '',
    isSeasonal: initialFilters.isSeasonal || '',
    sort: initialFilters.sort || 'featured',
  });

  const initialKey = JSON.stringify(initialFilters);
  useEffect(() => {
    /** @type {Record<string, string>} */
    const next = JSON.parse(initialKey);
    setForm({
      q: next.q || '',
      purpose: next.purpose || '',
      category: next.category || '',
      district: next.district || '',
      priceMin: next.priceMin || '',
      priceMax: next.priceMax || '',
      beds: next.beds || '',
      furnishing: next.furnishing || '',
      rentPeriod: next.rentPeriod || '',
      isSeasonal: next.isSeasonal || '',
      sort: next.sort || 'featured',
    });
  }, [initialKey]);
  /** @param {import('react').FormEvent} event */
  function handleSubmit(event) {
    event.preventDefault();
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(form)) {
      if (value && !(key === 'sort' && value === 'featured')) {
        params.set(key, value);
      }
    }
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  function handleReset() {
    setForm({
      q: '', purpose: '', category: '', district: '', priceMin: '', priceMax: '',
      beds: '', furnishing: '', rentPeriod: '', isSeasonal: '', sort: 'featured',
    });
    router.push(`/${locale}/search`);
  }

  const inputClass = 'h-10 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3 text-[14px] text-[var(--foreground)] focus:border-[var(--primary)] focus:outline-none';

  return (
    <form
      onSubmit={handleSubmit}
      className="grid gap-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-4 shadow-[var(--shadow-subtle)]"
      aria-label={labels.filtersTitle}
    >
      <div className="grid gap-3 md:grid-cols-4">
        <input
          type="search"
          name="q"
          value={form.q}
          onChange={e => setForm(prev => ({...prev, q: e.target.value}))}
          placeholder={labels.queryPlaceholder}
          aria-label={labels.queryPlaceholder}
          className={`${inputClass} md:col-span-2`}
        />

        <select
          name="purpose"
          value={form.purpose}
          onChange={e => setForm(prev => ({...prev, purpose: e.target.value}))}
          aria-label={labels.purpose}
          className={inputClass}
        >
          <option value="">{labels.allPurposes}</option>
          <option value="SALE">{labels.purposeSale}</option>
          <option value="RENT">{labels.purposeRent}</option>
        </select>

        <select
          name="category"
          value={form.category}
          onChange={e => setForm(prev => ({...prev, category: e.target.value}))}
          aria-label={labels.category}
          className={inputClass}
        >
          <option value="">{labels.allCategories}</option>
          {categories.map(cat => (
            <option key={cat.slug} value={cat.slug}>
              {locale === 'ar' ? cat.nameAr : cat.nameEn}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-5">
        <input
          type="number"
          min="0"
          name="priceMin"
          value={form.priceMin}
          onChange={e => setForm(prev => ({...prev, priceMin: e.target.value}))}
          placeholder={labels.priceMin}
          aria-label={labels.priceMin}
          className={inputClass}
        />

        <input
          type="number"
          min="0"
          name="priceMax"
          value={form.priceMax}
          onChange={e => setForm(prev => ({...prev, priceMax: e.target.value}))}
          placeholder={labels.priceMax}
          aria-label={labels.priceMax}
          className={inputClass}
        />

        <select
          name="furnishing"
          value={form.furnishing}
          onChange={e => setForm(prev => ({...prev, furnishing: e.target.value}))}
          aria-label={labels.furnishing}
          className={inputClass}
        >
          <option value="">{labels.furnishing}</option>
          <option value="FURNISHED">{labels.furnishingFURNISHED}</option>
          <option value="SEMI_FURNISHED">{labels.furnishingSEMI_FURNISHED}</option>
          <option value="UNFURNISHED">{labels.furnishingUNFURNISHED}</option>
        </select>

        <select
          name="rentPeriod"
          value={form.rentPeriod}
          onChange={e => setForm(prev => ({...prev, rentPeriod: e.target.value}))}
          aria-label={labels.rentPeriod}
          className={inputClass}
        >
          <option value="">{labels.rentPeriod}</option>
          <option value="DAILY">{labels.periodDAILY}</option>
          <option value="WEEKLY">{labels.periodWEEKLY}</option>
          <option value="MONTHLY">{labels.periodMONTHLY}</option>
          <option value="YEARLY">{labels.periodYEARLY}</option>
        </select>

        <select
          name="sort"
          value={form.sort}
          onChange={e => setForm(prev => ({...prev, sort: e.target.value}))}
          aria-label={labels.sort}
          className={inputClass}
        >
          <option value="featured">{labels.sortFeatured}</option>
          <option value="newest">{labels.sortNewest}</option>
          <option value="price_asc">{labels.sortPriceAsc}</option>
          <option value="price_desc">{labels.sortPriceDesc}</option>
          <option value="area_desc">{labels.sortAreaDesc}</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-[13px] font-medium text-[var(--foreground)]">
            <input
              type="checkbox"
              checked={form.isSeasonal === 'true'}
              onChange={e => setForm(prev => ({...prev, isSeasonal: e.target.checked ? 'true' : ''}))}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            <span>{labels.seasonalOnly}</span>
          </label>
          {form.district && (
            <button
              type="button"
              onClick={() => setForm(prev => ({...prev, district: ''}))}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--muted)] px-2.5 py-0.5 text-[12px] text-[var(--foreground)] hover:border-[var(--primary)]"
            >
              <span>{form.district}</span>
              <span aria-hidden="true">×</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleReset}
            className={buttonClasses({variant: 'outline', size: 'sm'})}
          >
            {labels.resetFilters}
          </button>
          <button
            type="submit"
            className={buttonClasses({variant: 'primary', size: 'sm'})}
          >
            {labels.applyFilters}
          </button>
        </div>
      </div>
    </form>
  );
}
