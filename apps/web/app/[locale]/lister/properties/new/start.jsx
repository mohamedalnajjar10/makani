'use client';

import {useRef, useState} from 'react';
import {useRouter} from 'next/navigation';
import {categoryGroups} from '@makani/validation';
import {Button} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {BuildingIcon, CalendarIcon, CheckIcon, HomeIcon, LayersIcon} from '@makani/ui/components/icons';
import {startDraft} from '../../actions.mjs';
import {PropertyStepper} from '../stepper.jsx';

/**
 * Step 1 of the 4-step Add Property wizard: Purpose & Property Category selection
 * using visual selectable cards and smart defaults while preserving exact backend draft creation.
 * @param {{locale: string, t: import('../../frame.jsx').Copy, categories: import('@makani/api-client').GetCategories200Item[]}} props
 */
export default function Start({locale, t, categories}) {
  const router = useRouter();
  const key = useRef('');
  const [purpose, setPurpose] = useState(/** @type {'SALE' | 'RENT'} */ ('SALE'));
  const defaultCategory = categories.find(item => item.allowedPurposes.includes('SALE'))?.id ?? 0;
  const [category, setCategory] = useState(defaultCategory);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const availableCategories = categories.filter(item => item.allowedPurposes.includes(purpose));
  const grouped = categoryGroups
    .map(group => ({
      ...group,
      items: availableCategories.filter(item => item.groupId === group.id),
    }))
    .filter(group => group.items.length > 0);

  /** @param {'SALE' | 'RENT'} nextPurpose */
  function handlePurposeChange(nextPurpose) {
    setPurpose(nextPurpose);
    key.current = '';
    const nextAvailable = categories.filter(item => item.allowedPurposes.includes(nextPurpose));
    if (!nextAvailable.some(item => item.id === category)) {
      setCategory(nextAvailable[0]?.id ?? 0);
    }
  }

  return (
    <div className="grid gap-6">
      <PropertyStepper
        currentStep={1}
        stepOfText={t.stepOf.replace('{step}', '1').replace('{total}', '4')}
        steps={[
          {number: 1, label: t.step1Short},
          {number: 2, label: t.step2Short},
          {number: 3, label: t.step3Short},
          {number: 4, label: t.step4Short},
        ]}
      />

      <Card className="grid gap-6 p-6 sm:p-8">
        <header className="grid gap-1.5">
          <h1 className="text-[26px] font-bold text-[var(--foreground)] sm:text-[30px]">{t.new}</h1>
          <p className="text-[14px] text-[var(--muted-foreground)]">{t.startSubtitle}</p>
        </header>

        <form
          className="grid gap-7"
          onSubmit={async event => {
            event.preventDefault();
            if (!category) return;
            setBusy(true);
            setError(false);
            key.current ||= crypto.randomUUID();
            const result = await startDraft({purpose, categoryId: category}, key.current);
            if (result?.status === 201) {
              router.push(`/${locale}/lister/properties/${result.data.id}/edit?step=2`);
            } else {
              setBusy(false);
              setError(true);
            }
          }}
        >
          {/* Purpose Selectable Cards */}
          <fieldset className="grid gap-3">
            <legend className="mb-1 text-[15px] font-semibold text-[var(--foreground)]">{t.purpose}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {/** @type {const} */ (['SALE', 'RENT']).map(value => {
                const selected = purpose === value;
                return (
                  <label
                    key={value}
                    className={`relative flex cursor-pointer items-start gap-3.5 rounded-[var(--radius-lg)] border p-4 transition-all duration-150 focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 ${
                      selected
                        ? 'border-[var(--primary)] bg-[var(--accent)]/70 shadow-[var(--shadow-subtle)]'
                        : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/50 hover:bg-[var(--muted)]/40'
                    }`}
                  >
                    <input
                      type="radio"
                      name="purpose"
                      aria-label={t[value]}
                      value={value}
                      checked={selected}
                      onChange={() => handlePurposeChange(value)}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                    <span
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] ${
                        selected
                          ? 'bg-[var(--primary)] text-white'
                          : 'bg-[var(--muted)] text-[var(--primary)]'
                      }`}
                    >
                      {value === 'SALE' ? <HomeIcon size={20} /> : <CalendarIcon size={20} />}
                    </span>
                    <span className="grid flex-1 gap-0.5">
                      <span className="text-[16px] font-semibold text-[var(--foreground)]">
                        {t[value]}
                      </span>
                      <span className="text-[12px] leading-relaxed text-[var(--muted-foreground)]">
                        {value === 'SALE' ? t.saleDesc : t.rentDesc}
                      </span>
                    </span>
                    {selected && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary)] text-white">
                        <CheckIcon size={13} />
                      </span>
                    )}
                  </label>
                );
              })}
            </div>
          </fieldset>

          {/* Grouped Property Category Selectable Cards */}
          <fieldset className="grid gap-5">
            <legend className="mb-1 text-[15px] font-semibold text-[var(--foreground)]">{t.category}</legend>
            {grouped.map(group => (
              <div key={group.id} className="grid gap-2.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--muted-foreground)]">
                  {group.id === 1 ? (
                    <HomeIcon size={15} className="text-[var(--primary)]" />
                  ) : group.id === 2 ? (
                    <BuildingIcon size={15} className="text-[var(--primary)]" />
                  ) : (
                    <LayersIcon size={15} className="text-[var(--primary)]" />
                  )}
                  <span>{locale === 'ar' ? group.nameAr : group.nameEn}</span>
                </div>
                <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-3">
                  {group.items.map(item => {
                    const selected = category === item.id;
                    const label = locale === 'ar' ? item.nameAr : item.nameEn;
                    return (
                      <label
                        key={item.id}
                        className={`relative flex cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-lg)] border px-4 py-3.5 transition-all duration-150 focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 ${
                          selected
                            ? 'border-[var(--primary)] bg-[var(--accent)]/75 font-semibold text-[var(--primary)] shadow-[var(--shadow-subtle)]'
                            : 'border-[var(--border)] bg-[var(--card)] font-medium text-[var(--foreground)] hover:border-[var(--primary)]/50 hover:bg-[var(--muted)]/40'
                        }`}
                      >
                        <input
                          type="radio"
                          name="category"
                          aria-label={label}
                          checked={selected}
                          required
                          onChange={() => {
                            setCategory(item.id);
                            key.current = '';
                          }}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                        <span className="text-[14px]">{label}</span>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            selected
                              ? 'border-[var(--primary)] bg-[var(--primary)] text-white'
                              : 'border-[var(--input)] bg-[var(--background)]'
                          }`}
                        >
                          {selected && <CheckIcon size={12} />}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </fieldset>

          {error && (
            <p
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-4 py-3 text-[13px] font-medium text-[var(--status-rejected-fg)]"
            >
              {t.error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
            <span className="text-[13px] text-[var(--muted-foreground)]">
              {t.stepOf.replace('{step}', '1').replace('{total}', '4')}
            </span>
            <Button type="submit" variant="primary" size="lg" loading={busy} disabled={!category}>
              {busy ? t.loading : t.next}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
