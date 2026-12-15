'use client';

import dynamic from 'next/dynamic';
import {useEffect, useMemo, useState} from 'react';
import {listingLocation, propertyAmenities, propertyCategories} from '@makani/validation';
import {CheckIcon, MapPinIcon, SearchIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {locationChildren} from '../../../actions.mjs';

const LocationPinMap = dynamic(
  () => import('./location-pin-map.jsx').then(mod => mod.LocationPinMap),
  {ssr: false},
);

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {NonNullable<Listing['editor']>['content']} Content */
/** @typedef {import('../../../frame.jsx').Copy} Copy */
/** @typedef {Record<string, string | undefined>} FieldErrors */

export const inputClass =
  'mt-1.5 block h-11 w-full rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] px-3.5 text-[14px] text-[var(--foreground)] transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--ring)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:bg-[var(--muted)] disabled:opacity-70';

export const textareaClass =
  'mt-1.5 block w-full rounded-[var(--radius-md)] border border-[var(--input)] bg-[var(--card)] p-3.5 text-[14px] leading-relaxed text-[var(--foreground)] transition-colors placeholder:text-[var(--text-muted)] focus:border-[var(--ring)] focus:outline-none focus:ring-2 focus:ring-[var(--ring)]/20 disabled:cursor-not-allowed disabled:bg-[var(--muted)] disabled:opacity-70';

const errorInputClass = 'border-[var(--status-rejected-border)] focus:border-[var(--status-rejected-fg)] focus:ring-[var(--status-rejected-fg)]/20';

/**
 * Form field wrapper with optional required indicator, helper hint, and inline validation error.
 * Keeps hint/error outside `<label>` so the control's accessible name stays exact.
 * @param {{label: string, required?: boolean, hint?: string, error?: string, children: import('react').ReactNode}} props
 */
export function Field({label, required = false, hint, error, children}) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <label className="grid min-w-0 content-start gap-1 text-[14px] font-medium text-[var(--foreground)]">
        <span className={required ? "w-fit after:ms-1 after:text-[#b91c1c] after:content-['*']" : 'w-fit'}>
          {label}
        </span>
        {children}
      </label>
      {hint && !error && (
        <span className="text-[12px] font-normal text-[var(--muted-foreground)]">{hint}</span>
      )}
      {error && (
        <span role="alert" className="text-[12px] font-medium text-[var(--status-rejected-fg)]">
          {error}
        </span>
      )}
    </div>
  );
}

/** @param {string} value */
const number = value => (value === '' ? undefined : Number(value));

/**
 * Searchable native select wrapper: shows a quick search box automatically when lists are long (> 6 items)
 * while preserving native `<select>` accessibility and keeping the selected item visible.
 * @param {{
 *   label: string,
 *   required?: boolean,
 *   placeholder: string,
 *   searchPlaceholder: string,
 *   locale: string,
 *   items: Array<{id: number, nameAr: string, nameEn: string}>,
 *   value: number | '' | undefined,
 *   disabled?: boolean,
 *   error?: string,
 *   onChange: (value: string) => void,
 * }} props
 */
function SearchableSelect({
  label,
  required = false,
  placeholder,
  searchPlaceholder,
  locale,
  items,
  value,
  disabled = false,
  error,
  onChange,
}) {
  const [query, setQuery] = useState('');
  const showFilter = items.length > 6;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      item =>
        item.id === value
        || item.nameAr.toLowerCase().includes(q)
        || item.nameEn.toLowerCase().includes(q),
    );
  }, [items, query, value]);

  return (
    <div className="grid content-start gap-1.5">
      {showFilter && !disabled && (
        <div className="relative">
          <SearchIcon
            size={14}
            className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
          />
          <input
            type="search"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            className="h-9 w-full rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--background)] pe-3 ps-8 text-[12px] text-[var(--foreground)] placeholder:text-[var(--text-muted)] focus:border-[var(--ring)] focus:outline-none"
          />
        </div>
      )}
      <Field label={label} required={required} error={error}>
        <select
          className={`${inputClass} cursor-pointer ${error ? errorInputClass : ''}`}
          value={value || ''}
          disabled={disabled}
          onChange={e => onChange(e.target.value)}
        >
          <option value="">{placeholder}</option>
          {filtered.map(item => (
            <option key={item.id} value={item.id}>
              {locale === 'ar' ? item.nameAr : item.nameEn}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

/**
 * Step 2: Hierarchical Egypt Location Picker with quick filtering, privacy cards, and interactive map.
 * @param {{
 *   locale: string,
 *   t: Copy,
 *   governorates: import('@makani/api-client').GetGovernorates200Item[],
 *   location: NonNullable<Content['location']>,
 *   setLocation: (value: NonNullable<Content['location']>) => void,
 *   errors?: FieldErrors,
 * }} props
 */
export function LocationFields({locale, t, governorates, location, setLocation, errors = {}}) {
  const [children, setChildren] = useState(
    /** @type {Awaited<ReturnType<typeof locationChildren>>} */ ({cities: [], districts: [], compounds: []}),
  );
  const [loadingChildren, setLoadingChildren] = useState(false);
  const governorate = governorates.find(item => item.id === location.governorateId)?.slug;

  useEffect(() => {
    let current = true;
    if (governorate) {
      setLoadingChildren(true);
      void locationChildren(governorate, location.cityId).then(items => {
        if (current) {
          setChildren(items);
          setLoadingChildren(false);
        }
      });
    } else {
      setChildren({cities: [], districts: [], compounds: []});
      setLoadingChildren(false);
    }
    return () => {
      current = false;
    };
  }, [governorate, location.cityId]);

  const precisionOptions = /** @type {const} */ ([
    {key: 'AREA_ONLY', desc: t.precisionAreaDesc, Icon: ShieldCheckIcon},
    {key: 'APPROXIMATE', desc: t.precisionApproxDesc, Icon: MapPinIcon},
    {key: 'EXACT', desc: t.precisionExactDesc, Icon: MapPinIcon},
  ]);

  return (
    <div className="grid gap-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <SearchableSelect
          label={t.governorate}
          required
          placeholder={t.choose}
          searchPlaceholder={t.searchFilterPlaceholder}
          locale={locale}
          items={governorates}
          value={location.governorateId}
          error={errors.governorateId}
          onChange={val =>
            setLocation({
              ...location,
              governorateId: Number(val),
              cityId: 0,
              districtId: undefined,
              compoundId: undefined,
            })
          }
        />

        <SearchableSelect
          label={t.city}
          required
          placeholder={loadingChildren ? t.loadingLocations : t.choose}
          searchPlaceholder={t.searchFilterPlaceholder}
          locale={locale}
          items={children.cities}
          value={location.cityId}
          disabled={!location.governorateId}
          error={errors.cityId}
          onChange={val =>
            setLocation({
              ...location,
              cityId: Number(val),
              districtId: undefined,
              compoundId: undefined,
            })
          }
        />

        {location.cityId > 0 && (
          <>
            <SearchableSelect
              label={t.district}
              placeholder={t.optional}
              searchPlaceholder={t.searchFilterPlaceholder}
              locale={locale}
              items={children.districts}
              value={location.districtId}
              onChange={val =>
                setLocation({
                  ...location,
                  districtId: number(val),
                  compoundId: undefined,
                })
              }
            />

            <SearchableSelect
              label={t.compound}
              placeholder={t.optional}
              searchPlaceholder={t.searchFilterPlaceholder}
              locale={locale}
              items={children.compounds}
              value={location.compoundId}
              onChange={val =>
                setLocation({
                  ...location,
                  compoundId: number(val),
                })
              }
            />
          </>
        )}
      </div>

      {/* Location Precision Selectable Cards */}
      <fieldset className="grid gap-3 border-t border-[var(--border)] pt-5">
        <legend className="mb-1 text-[14px] font-semibold text-[var(--foreground)]">{t.precision}</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {precisionOptions.map(({key, desc, Icon}) => {
            void Icon;
            const selected = location.precision === key;
            return (
              <label
                key={key}
                className={`relative flex cursor-pointer items-start gap-3 rounded-[var(--radius-lg)] border p-3.5 transition-all duration-150 focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 ${
                  selected
                    ? 'border-[var(--primary)] bg-[var(--accent)]/70 shadow-[var(--shadow-subtle)]'
                    : 'border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]/50'
                }`}
              >
                <input
                  type="radio"
                  name="location-precision"
                  aria-label={t[key]}
                  value={key}
                  checked={selected}
                  onChange={() => {
                    const precision = listingLocation.shape.precision.parse(key);
                    const center = children.cities.find(item => item.id === location.cityId)?.center;
                    setLocation({
                      ...location,
                      precision,
                      pin:
                        precision === 'AREA_ONLY'
                          ? undefined
                          : location.pin ?? {
                              lat: center?.latitude ?? 30.0444,
                              lng: center?.longitude ?? 31.2357,
                            },
                    });
                  }}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
                <Icon size={18} className="mt-0.5 text-[var(--primary)]" />
                <span className="grid flex-1 gap-0.5">
                  <span className="text-[13px] font-semibold text-[var(--foreground)]">{t[key]}</span>
                  <span className="text-[12px] leading-relaxed text-[var(--muted-foreground)]">{desc}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>

      {/* Progressive Disclosure: Interactive Map & Coordinates only when APPROXIMATE or EXACT */}
      {location.pin && (
        <div className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)]/60 p-4">
          <p className="text-[13px] text-[var(--muted-foreground)]">{t.mapPinHint}</p>
          <LocationPinMap
            lat={location.pin.lat}
            lng={location.pin.lng}
            approximate={location.precision === 'APPROXIMATE'}
            onSelect={pin => setLocation({...location, pin})}
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.lat}>
              <input
                className={inputClass}
                type="number"
                step="any"
                dir="ltr"
                value={location.pin.lat}
                onChange={e =>
                  setLocation({
                    ...location,
                    pin: {lat: Number(e.target.value), lng: location.pin?.lng ?? 31.2357},
                  })
                }
              />
            </Field>
            <Field label={t.lng}>
              <input
                className={inputClass}
                type="number"
                step="any"
                dir="ltr"
                value={location.pin.lng}
                onChange={e =>
                  setLocation({
                    ...location,
                    pin: {lng: Number(e.target.value), lat: location.pin?.lat ?? 30.0444},
                  })
                }
              />
            </Field>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Step 3A: Area, category-specific attributes (Progressive Disclosure), and selectable amenity chips.
 * @param {{
 *   t: Copy,
 *   locale: string,
 *   listing: Listing,
 *   content: Content,
 *   change: (patch: Partial<Content>) => void,
 *   attributes: Record<string, {type?: string, enum?: string[], minimum?: number, maximum?: number}>,
 *   requiredAttributes?: string[],
 *   errors?: FieldErrors,
 * }} props
 */
export function DetailFields({
  t,
  locale,
  listing,
  content,
  change,
  attributes,
  requiredAttributes = [],
  errors = {},
}) {
  /** @param {string} key @param {string | number | boolean | undefined} value */
  function changeAttribute(key, value) {
    const next = {...content.attributes};
    if (value === undefined) delete next[key];
    else next[key] = value;
    change({attributes: next});
  }

  const categoryAmenities = propertyAmenities.filter(amenity =>
    amenity.categoryIds.includes(listing.categoryId),
  );

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t.area} required error={errors.areaSqm}>
          <input
            className={`${inputClass} ${errors.areaSqm ? errorInputClass : ''}`}
            type="number"
            min="1"
            step="any"
            dir="ltr"
            value={content.areaSqm ?? ''}
            onChange={e => change({areaSqm: number(e.target.value)})}
          />
        </Field>

        {Object.entries(attributes).map(([key, field]) => {
          const label = t.attribute[/** @type {keyof Copy['attribute']} */ (key)];
          const value = content.attributes?.[key];
          const isReq = requiredAttributes.includes(key);
          const fieldError = errors[`attr.${key}`];
          return (
            <Field key={key} label={label} required={isReq} error={fieldError}>
              {field.enum || field.type === 'boolean' ? (
                <select
                  className={`${inputClass} cursor-pointer ${fieldError ? errorInputClass : ''}`}
                  value={String(value ?? '')}
                  onChange={e =>
                    changeAttribute(
                      key,
                      e.target.value === ''
                        ? undefined
                        : field.type === 'boolean'
                          ? e.target.value === 'true'
                          : e.target.value,
                    )
                  }
                >
                  <option value="">{t.choose}</option>
                  {field.enum?.map(v => (
                    <option key={v} value={v}>
                      {t.attribute[/** @type {keyof Copy['attribute']} */ (v)]}
                    </option>
                  ))}
                  {field.type === 'boolean' && (
                    <>
                      <option value="true">{t.yes}</option>
                      <option value="false">{t.no}</option>
                    </>
                  )}
                </select>
              ) : (
                <input
                  className={`${inputClass} ${fieldError ? errorInputClass : ''}`}
                  type={field.type === 'integer' || field.type === 'number' ? 'number' : 'text'}
                  step={field.type === 'integer' ? 1 : 'any'}
                  min={field.minimum}
                  max={field.maximum}
                  dir={field.type === 'integer' || field.type === 'number' ? 'ltr' : undefined}
                  value={String(value ?? '')}
                  onChange={e =>
                    changeAttribute(
                      key,
                      field.type === 'integer' || field.type === 'number'
                        ? number(e.target.value)
                        : e.target.value || undefined,
                    )
                  }
                />
              )}
            </Field>
          );
        })}
      </div>

      {categoryAmenities.length > 0 && (
        <fieldset className="grid gap-2.5 border-t border-[var(--border)] pt-5">
          <legend className="mb-1 text-[14px] font-semibold text-[var(--foreground)]">{t.amenities}</legend>
          <div className="flex flex-wrap gap-2">
            {categoryAmenities.map(amenity => {
              const checked = content.amenities?.includes(amenity.id) ?? false;
              return (
                <label
                  key={amenity.id}
                  className={`relative inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] transition-all duration-150 focus-within:ring-2 focus-within:ring-[var(--ring)] focus-within:ring-offset-2 ${
                    checked
                      ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--primary)]'
                      : 'border-[var(--border)] bg-[var(--card)] font-medium text-[var(--foreground)] hover:border-[var(--primary)]/50 hover:bg-[var(--muted)]/50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={e =>
                      change({
                        amenities: e.target.checked
                          ? [...(content.amenities ?? []), amenity.id]
                          : (content.amenities ?? []).filter(id => id !== amenity.id),
                      })
                    }
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  {checked && <CheckIcon size={14} />}
                  <span>{locale === 'ar' ? amenity.nameAr : amenity.nameEn}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
    </div>
  );
}

/**
 * Step 3B: EGP Price with live formatted preview & price/sqm, Payment Selectable Cards, and Rent Period Cards.
 * @param {{
 *   t: Copy,
 *   listing: Listing,
 *   content: Content,
 *   change: (patch: Partial<Content>) => void,
 *   errors?: FieldErrors,
 * }} props
 */
export function PriceFields({t, listing, content, change, errors = {}}) {
  const category = propertyCategories.find(item => item.metadata.id === listing.categoryId);
  const validIntegerPrice = Boolean(content.priceEgp && /^\d+$/.test(content.priceEgp) && Number(content.priceEgp) > 0);
  const formattedPrice = validIntegerPrice
    ? new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(Number(content.priceEgp))
    : null;
  const pricePerSqm =
    validIntegerPrice && content.areaSqm && content.areaSqm > 0
      ? new Intl.NumberFormat('en-US', {maximumFractionDigits: 0}).format(
          Math.round(Number(content.priceEgp) / content.areaSqm),
        )
      : null;

  return (
    <div className="grid gap-5 border-t border-[var(--border)] pt-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={t.price}
          required
          error={errors.priceEgp}
          hint={formattedPrice ? `${formattedPrice} ${t.egpUnit}${pricePerSqm ? ` · ${t.priceSqm}: ${pricePerSqm} ${t.egpUnit}` : ''}` : undefined}
        >
          <input
            className={`${inputClass} font-mono ${errors.priceEgp ? errorInputClass : ''}`}
            inputMode="numeric"
            dir="ltr"
            value={content.priceEgp ?? ''}
            onChange={e => change({priceEgp: e.target.value.replace(/[^\d]/g, '') || undefined})}
          />
        </Field>

        {/* Payment Method Selectable Cards */}
        <fieldset className="grid content-start gap-1.5">
          <legend className="text-[14px] font-medium text-[var(--foreground)]">{t.payment}</legend>
          <div className="mt-1.5 grid grid-cols-2 gap-2">
            {/** @type {const} */ (['CASH', 'INSTALLMENTS']).map(method => {
              const selected = (content.payment ?? 'CASH') === method;
              return (
                <label
                  key={method}
                  className={`relative flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border px-3 text-[13px] transition-all duration-150 focus-within:ring-2 focus-within:ring-[var(--ring)] ${
                    selected
                      ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--primary)]'
                      : 'border-[var(--input)] bg-[var(--card)] font-medium text-[var(--foreground)] hover:border-[var(--primary)]/50'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    value={method}
                    checked={selected}
                    onChange={() => change({payment: method})}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                  {selected && <CheckIcon size={14} />}
                  <span>{t[method]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      </div>

      {/* Progressive Disclosure: Rent Period only when purpose === RENT */}
      {listing.purpose === 'RENT' && (
        <div className="grid gap-2">
          <Field label={t.rentPeriod} required error={errors.rentPeriod}>
            <select
              className={`${inputClass} cursor-pointer ${errors.rentPeriod ? errorInputClass : ''}`}
              value={content.rentPeriod ?? ''}
              onChange={e =>
                change({
                  rentPeriod: /** @type {Content['rentPeriod']} */ (e.target.value || undefined),
                })
              }
            >
              <option value="">{t.choose}</option>
              {category?.metadata.allowedRentPeriods.map(period => (
                <option key={period} value={period}>
                  {t[/** @type {'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'} */ (period)]}
                </option>
              ))}
            </select>
          </Field>
          {category && (
            <div className="flex flex-wrap gap-2">
              {category.metadata.allowedRentPeriods.map(period => {
                const typedPeriod = /** @type {'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'} */ (period);
                const selected = content.rentPeriod === typedPeriod;
                return (
                  <button
                    key={period}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => change({rentPeriod: typedPeriod})}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] transition-colors ${
                      selected
                        ? 'border-[var(--primary)] bg-[var(--accent)] font-semibold text-[var(--primary)]'
                        : 'border-[var(--border)] bg-[var(--card)] font-medium text-[var(--muted-foreground)] hover:border-[var(--primary)]/50 hover:text-[var(--foreground)]'
                    }`}
                  >
                    {selected && <CheckIcon size={12} />}
                    <span>{t[typedPeriod]}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {pricePerSqm && (
        <p className="w-fit rounded-[var(--radius-md)] bg-[var(--accent)]/70 px-3 py-1.5 text-[13px] font-medium text-[var(--primary)]">
          {t.priceSqm} · {pricePerSqm} {t.egpUnit}
        </p>
      )}
    </div>
  );
}
