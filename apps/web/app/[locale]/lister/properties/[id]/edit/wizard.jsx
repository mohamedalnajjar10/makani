'use client';

import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {useState} from 'react';
import {Button, buttonClasses} from '@makani/ui/components/button';
import {Card} from '@makani/ui/components/card';
import {CheckIcon, ShieldCheckIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {
  categorySubmissionSchema,
  listingContent,
  listingLocation,
  propertyCategories,
} from '@makani/validation';
import {moveListing, saveDraft} from '../../../actions.mjs';
import {PropertyStepper} from '../../stepper.jsx';
import {DetailFields, Field, inputClass, LocationFields, PriceFields, textareaClass} from './fields.jsx';
import Photos from './photos.jsx';

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {import('@makani/api-client').ActOnPropertyBodyAction} Action */
/** @typedef {NonNullable<Listing['editor']>['content']} Content */
/** @typedef {import('../../../frame.jsx').Copy} Copy */
/** @typedef {Record<string, string | undefined>} FieldErrors */

const editable = ['DRAFT', 'PUBLISHED', 'CHANGES_REQUESTED', 'EXPIRED', 'RENTED'];
const withdrawable = [...editable, 'PENDING_REVIEW', 'SOLD', 'REJECTED'];
const emptyLocation = /** @type {const} */ ({governorateId: 0, cityId: 0, precision: 'AREA_ONLY'});

const errorInputClass =
  'border-[var(--status-rejected-border)] focus:border-[var(--status-rejected-fg)] focus:ring-[var(--status-rejected-fg)]/20';

/**
 * 4-Step Guided Property Wizard preserving 100% of backend draft/revision/media/review logic:
 * 1. Type & Purpose summary
 * 2. Hierarchical Location + Privacy & Map
 * 3. Specifications, Amenities & EGP Price
 * 4. Drag-and-drop Photos, Title/Description & Live Readiness Review
 * @param {{
 *   locale: string,
 *   t: Copy,
 *   initial: Listing,
 *   start: number,
 *   governorates: import('@makani/api-client').GetGovernorates200Item[],
 *   attributes: Record<string, {type?: string, enum?: string[], minimum?: number, maximum?: number}>,
 *   requiredAttributes?: string[],
 * }} props
 */
export default function Wizard({
  locale,
  t,
  initial,
  start,
  governorates,
  attributes,
  requiredAttributes = [],
}) {
  const router = useRouter();
  const category = propertyCategories.find(item => item.metadata.id === initial.categoryId);
  const defaultRentPeriod =
    initial.purpose === 'RENT'
      ? /** @type {Content['rentPeriod']} */ (
          category?.metadata.allowedRentPeriods.includes('MONTHLY')
            ? 'MONTHLY'
            : category?.metadata.allowedRentPeriods[0] ?? 'MONTHLY'
        )
      : null;

  const [listing, setListing] = useState(initial);
  const [step, setStep] = useState(Math.min(Math.max(start, 1), 4));
  const [photos, setPhotos] = useState(initial.editor?.photos ?? []);
  const [content, setContent] = useState(
    /** @type {Content} */ ({
      attributes: {},
      amenities: [],
      payment: 'CASH',
      rentPeriod: defaultRentPeriod,
      ...initial.editor?.content,
    }),
  );
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [failed, setFailed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState(/** @type {FieldErrors} */ ({}));

  const location = content.location ?? emptyLocation;
  const editing = listing.editor?.state === 'EDITING' && editable.includes(listing.status);
  const resultActions = /** @type {Action[]} */ ([]);
  if (!editing && editable.includes(listing.status) && listing.editor?.state !== 'SUBMITTED') resultActions.push('EDIT');
  if (listing.status === 'PUBLISHED') resultActions.push(listing.purpose === 'SALE' ? 'SOLD' : 'RENTED');
  if (listing.status === 'EXPIRED' && listing.liveRevisionId) resultActions.push('RENEW');
  if (listing.status === 'RENTED') resultActions.push('RELIST');
  if (editing && listing.liveRevisionId) resultActions.push('CANCEL_EDIT');
  if (withdrawable.includes(listing.status)) resultActions.push('WITHDRAW');

  /** @param {Partial<Content>} patch */
  function change(patch) {
    setContent(current => ({...current, ...patch}));
    setFieldErrors(prev => {
      if (!Object.keys(prev).length) return prev;
      const next = {...prev};
      if ('location' in patch) {
        delete next.governorateId;
        delete next.cityId;
      }
      if ('areaSqm' in patch) delete next.areaSqm;
      if ('priceEgp' in patch) delete next.priceEgp;
      if ('rentPeriod' in patch) delete next.rentPeriod;
      if ('title' in patch) delete next.title;
      if ('titleEn' in patch) delete next.titleEn;
      if ('description' in patch) delete next.description;
      if ('attributes' in patch) {
        for (const key of Object.keys(next)) {
          if (key.startsWith('attr.')) delete next[key];
        }
      }
      return next;
    });
  }

  /**
   * Validates fields for a specific step and returns inline Arabic/English messages per field.
   * @param {number} targetStep
   * @returns {FieldErrors}
   */
  function validateStep(targetStep) {
    /** @type {FieldErrors} */
    const nextErrors = {};
    if (targetStep === 2) {
      if (!location.governorateId || location.governorateId < 1) {
        nextErrors.governorateId = t.governorateRequired;
      }
      if (!location.cityId || location.cityId < 1) {
        nextErrors.cityId = t.cityRequired;
      }
      const parsedLoc = listingLocation.safeParse(location);
      if (!parsedLoc.success && !nextErrors.governorateId && !nextErrors.cityId) {
        nextErrors.cityId = t.invalidLocation;
      }
    }

    if (targetStep === 3) {
      if (typeof content.areaSqm !== 'number' || !Number.isFinite(content.areaSqm) || content.areaSqm <= 0) {
        nextErrors.areaSqm = t.areaRequired;
      }
      if (!content.priceEgp || !/^\d+$/.test(content.priceEgp) || Number(content.priceEgp) <= 0) {
        nextErrors.priceEgp = t.priceRequired;
      }
      if (listing.purpose === 'RENT' && !content.rentPeriod) {
        nextErrors.rentPeriod = t.rentPeriodRequired;
      }
      if (category) {
        const subSchema = categorySubmissionSchema(category.metadata.slug, listing.purpose);
        if (subSchema) {
          const payload =
            listing.purpose === 'RENT'
              ? {attributes: content.attributes ?? {}, rentPeriod: content.rentPeriod}
              : {attributes: content.attributes ?? {}};
          const parsedAttr = subSchema.safeParse(payload);
          if (!parsedAttr.success) {
            for (const issue of parsedAttr.error.issues) {
              if (issue.path[0] === 'attributes' && typeof issue.path[1] === 'string') {
                nextErrors[`attr.${issue.path[1]}`] = t.requiredFieldError;
              } else if (issue.path[0] === 'rentPeriod') {
                nextErrors.rentPeriod = t.rentPeriodRequired;
              }
            }
          }
        }
      }
    }

    if (targetStep === 4) {
      if (!photos.length) {
        nextErrors.photos = t.photosRequired;
      }
      if (!content.title || content.title.trim().length < 5) {
        nextErrors.title = t.titleMinError;
      }
      if (content.titleEn && content.titleEn.trim().length > 0 && content.titleEn.trim().length < 5) {
        nextErrors.titleEn = t.titleEnMinError;
      }
      if (!content.description || content.description.trim().length < 15) {
        nextErrors.description = t.descriptionMinError;
      }
    }

    return nextErrors;
  }

  // Live readiness state for Stepper checkmarks & Step 4 Review Card
  const locationReady = listingLocation.safeParse(location).success;
  const detailsPriceReady = Object.keys(validateStep(3)).length === 0;
  const photosReady = photos.length > 0;
  const copyReady =
    Boolean(content.title && content.title.trim().length >= 5)
    && Boolean(content.description && content.description.trim().length >= 15)
    && (!content.titleEn || content.titleEn.trim().length >= 5);

  /** @param {{status: number, data: unknown} | null} result */
  function handleApiError(result) {
    const data = /** @type {{code?: string} | undefined} */ (result?.data);
    setFailed(true);
    if (data?.code === 'INVALID_CATEGORY_DETAILS' || data?.code === 'INVALID_AMENITIES') {
      setStep(3);
      setFeedback(t.invalidDetails);
      return;
    }
    if (data?.code === 'INVALID_LOCATION_HIERARCHY') {
      setStep(2);
      setFeedback(t.invalidLocation);
      return;
    }
    if (data?.code?.includes('PHOTO')) {
      setStep(4);
      setFeedback(t.photoError);
      return;
    }
    setFeedback(result?.status === 409 ? t.conflict : result?.status === 400 || !result ? t.invalid : t.error);
  }

  /**
   * Saves draft progress and optionally advances step or submits for moderation review.
   * @param {number} destination
   * @param {boolean} [submit]
   */
  async function save(destination, submit = false) {
    if (!listing.editor || !editing || uploading || busy) return;
    setFailed(false);
    setFeedback('');

    // Forward navigation validates current step inline (saving draft in place or going backward never blocks!)
    if (!submit && destination > step) {
      const stepErrors = validateStep(step);
      if (Object.keys(stepErrors).length > 0) {
        setFieldErrors(stepErrors);
        setFailed(true);
        setFeedback(t.invalid);
        return;
      }
    }

    // Full pre-submission validation with instant field-level errors and jump-to-step
    if (submit) {
      for (const checkStep of [2, 3, 4]) {
        const errs = validateStep(checkStep);
        if (Object.keys(errs).length > 0) {
          setStep(checkStep);
          setFieldErrors(errs);
          setFailed(true);
          setFeedback(t.invalid);
          return;
        }
      }
      const parsed = listingContent.safeParse(content);
      if (!parsed.success) {
        const field = parsed.error.issues[0]?.path[0];
        if (field === 'location') setStep(2);
        else if (field === 'areaSqm' || field === 'attributes' || field === 'amenities' || field === 'priceEgp' || field === 'payment' || field === 'rentPeriod') setStep(3);
        else setStep(4);
        setFailed(true);
        setFeedback(t.invalid);
        return;
      }
    }

    setFieldErrors({});
    setBusy(true);
    try {
      const cleanLocation = listingLocation.safeParse(location);
      const result = await saveDraft(listing.id, {
        version: listing.version,
        revisionId: listing.editor.id,
        photos,
        content: {
          ...content,
          location: cleanLocation.success ? cleanLocation.data : undefined,
        },
      });
      if (result?.status !== 200) {
        handleApiError(result);
        return;
      }
      setListing(result.data);
      if (submit) {
        const moved = await moveListing(listing.id, {version: result.data.version, action: 'SUBMIT'});
        if (moved?.status !== 201) {
          handleApiError(moved);
          return;
        }
        router.push(`/${locale}/lister/dashboard`);
      } else {
        setStep(destination);
        setFeedback(t.saved);
      }
    } finally {
      setBusy(false);
    }
  }

  /** @param {Action} action */
  async function transition(action) {
    setBusy(true);
    setFeedback('');
    setFailed(false);
    try {
      const changed = await moveListing(listing.id, {version: listing.version, action});
      if (changed?.status !== 201) {
        handleApiError(changed);
        return;
      }
      setListing(changed.data);
      setPhotos(changed.data.editor?.photos ?? []);
      setContent({
        attributes: {},
        amenities: [],
        payment: 'CASH',
        rentPeriod: defaultRentPeriod,
        ...changed.data.editor?.content,
      });
      if (action === 'EDIT') setStep(2);
    } finally {
      setBusy(false);
    }
  }

  const categoryName = locale === 'ar' ? category?.metadata.nameAr : category?.metadata.nameEn;
  const selectedGov = governorates.find(g => g.id === location.governorateId);
  const govName = selectedGov ? (locale === 'ar' ? selectedGov.nameAr : selectedGov.nameEn) : null;

  return (
    <div className="grid gap-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-[26px] font-bold text-[var(--foreground)] sm:text-[30px]">
              {content.title || t.EDIT}
            </h1>
            <StatusBadge status={listing.status === 'PUBLISHED' ? 'published' : listing.status === 'PENDING_REVIEW' ? 'pending' : 'brand'}>
              {t[listing.status]}
            </StatusBadge>
          </div>
          <p className="text-[13px] text-[var(--muted-foreground)]">
            <span className="font-mono">{listing.ref}</span> · {t[listing.purpose]}
            {categoryName ? ` · ${categoryName}` : ''}
          </p>
        </div>
        {listing.status === 'PUBLISHED' && (
          <Link className={buttonClasses({variant: 'outline', size: 'sm'})} href={`/${locale}/property/${listing.ref}`}>
            {t.public}
          </Link>
        )}
      </header>

      {listing.editor?.reason && (
        <p
          role="status"
          className="rounded-[var(--radius-lg)] border border-[var(--status-changes-border)] bg-[var(--status-changes-bg)] p-4 text-[14px] font-medium text-[var(--status-changes-fg)]"
        >
          {listing.editor.reason}
        </p>
      )}

      {/* Private Submitted Preview */}
      {listing.editor?.state === 'SUBMITTED' && (
        <Card className="grid gap-4 p-5 sm:p-7">
          <h2 className="text-[22px] font-bold text-[var(--foreground)]">{t.privatePreview}</h2>
          <p className="whitespace-pre-line text-[14px] leading-relaxed text-[var(--muted-foreground)]">
            {content.description}
          </p>
          <Photos t={t} listing={listing} photos={photos} onChange={setPhotos} disabled onBusy={setUploading} readOnly />
        </Card>
      )}

      {/* 4-Step Active Wizard */}
      {editing && (
        <>
          <PropertyStepper
            currentStep={step}
            stepOfText={t.stepOf.replace('{step}', String(step)).replace('{total}', '4')}
            disabled={busy || uploading}
            onSelectStep={target => void save(target)}
            steps={[
              {number: 1, label: t.step1Short, completed: true},
              {number: 2, label: t.step2Short, completed: locationReady},
              {number: 3, label: t.step3Short, completed: detailsPriceReady},
              {number: 4, label: t.step4Short, completed: photosReady && copyReady},
            ]}
          />

          <Card className="grid gap-6 p-5 sm:p-8">
            {/* Step 1 Summary */}
            {step === 1 && (
              <div className="grid gap-4">
                <div className="grid gap-1">
                  <h2 className="text-[22px] font-bold text-[var(--foreground)]">{t.step1Short}</h2>
                  <p className="text-[14px] text-[var(--muted-foreground)]">{t.changeTypeHint}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-4">
                    <div className="text-[12px] text-[var(--muted-foreground)]">{t.purpose}</div>
                    <div className="mt-1 text-[16px] font-semibold text-[var(--foreground)]">{t[listing.purpose]}</div>
                  </div>
                  <div className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)] p-4">
                    <div className="text-[12px] text-[var(--muted-foreground)]">{t.category}</div>
                    <div className="mt-1 text-[16px] font-semibold text-[var(--foreground)]">{categoryName}</div>
                  </div>
                </div>
                <Link
                  href={`/${locale}/lister/properties/new`}
                  className={buttonClasses({variant: 'outline', size: 'sm', className: 'w-fit'})}
                >
                  {t.startDifferentListing}
                </Link>
              </div>
            )}

            {/* Step 2: Location */}
            {step === 2 && (
              <div className="grid gap-5">
                <div className="grid gap-1">
                  <h2 className="text-[22px] font-bold text-[var(--foreground)]">{t.location}</h2>
                  <p className="text-[14px] text-[var(--muted-foreground)]">{t.locationSubtitle}</p>
                </div>
                <LocationFields
                  locale={locale}
                  t={t}
                  governorates={governorates}
                  location={location}
                  setLocation={value => change({location: value})}
                  errors={fieldErrors}
                />
              </div>
            )}

            {/* Step 3: Details & Price */}
            {step === 3 && (
              <div className="grid gap-5">
                <div className="grid gap-1">
                  <h2 className="text-[22px] font-bold text-[var(--foreground)]">{t.step3Short}</h2>
                  <p className="text-[14px] text-[var(--muted-foreground)]">{t.detailsPriceSubtitle}</p>
                </div>
                <DetailFields
                  locale={locale}
                  t={t}
                  listing={listing}
                  content={content}
                  change={change}
                  attributes={attributes}
                  requiredAttributes={requiredAttributes}
                  errors={fieldErrors}
                />
                <PriceFields
                  t={t}
                  listing={listing}
                  content={content}
                  change={change}
                  errors={fieldErrors}
                />
              </div>
            )}

            {/* Step 4: Photos, Title/Description & Live Readiness Review */}
            {step === 4 && (
              <div className="grid gap-7">
                <div className="grid gap-1">
                  <h2 className="text-[22px] font-bold text-[var(--foreground)]">{t.step4Short}</h2>
                  <p className="text-[14px] text-[var(--muted-foreground)]">{t.mediaReviewSubtitle}</p>
                </div>

                {/* Photos Uploader */}
                <section className="grid gap-3">
                  <Photos
                    t={t}
                    listing={listing}
                    photos={photos}
                    onChange={nextPhotos => {
                      setPhotos(nextPhotos);
                      if (nextPhotos.length > 0) {
                        setFieldErrors(prev => {
                          if (!prev.photos) return prev;
                          const copy = {...prev};
                          delete copy.photos;
                          return copy;
                        });
                      }
                    }}
                    disabled={busy}
                    onBusy={setUploading}
                    inlineError={fieldErrors.photos}
                  />
                </section>

                {/* Title & Description */}
                <section className="grid gap-4 border-t border-[var(--border)] pt-6">
                  <div className="grid gap-1">
                    <h3 className="text-[18px] font-semibold text-[var(--foreground)]">{t.copy}</h3>
                    <p className="text-[13px] text-[var(--muted-foreground)]">{t.copyHelp}</p>
                  </div>

                  <Field
                    label={t.title}
                    required
                    error={fieldErrors.title}
                    hint={`${content.title?.trim().length ?? 0} / 120`}
                  >
                    <input
                      className={`${inputClass} ${fieldErrors.title ? errorInputClass : ''}`}
                      maxLength={120}
                      value={content.title ?? ''}
                      onChange={e => change({title: e.target.value || undefined})}
                    />
                  </Field>

                  <Field
                    label={t.titleEn}
                    error={fieldErrors.titleEn}
                    hint={content.titleEn ? `${content.titleEn.trim().length} / 120` : undefined}
                  >
                    <input
                      className={`${inputClass} ${fieldErrors.titleEn ? errorInputClass : ''}`}
                      dir="ltr"
                      lang="en"
                      maxLength={120}
                      value={content.titleEn ?? ''}
                      onChange={e => change({titleEn: e.target.value || undefined})}
                    />
                  </Field>

                  <Field
                    label={t.description}
                    required
                    error={fieldErrors.description}
                    hint={`${content.description?.trim().length ?? 0} / 5000`}
                  >
                    <textarea
                      className={`${textareaClass} ${fieldErrors.description ? errorInputClass : ''}`}
                      maxLength={5000}
                      rows={5}
                      value={content.description ?? ''}
                      onChange={e => change({description: e.target.value || undefined})}
                    />
                  </Field>
                </section>

                {/* Live Pre-Submission Review Checklist */}
                <section className="grid gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--background)]/75 p-5">
                  <div className="flex items-center gap-2">
                    <ShieldCheckIcon size={18} className="text-[var(--primary)]" />
                    <h3 className="text-[16px] font-semibold text-[var(--foreground)]">{t.readinessTitle}</h3>
                  </div>

                  <ul className="grid gap-2 sm:grid-cols-2">
                    {[
                      {
                        label: t.location,
                        detail: govName || '—',
                        ok: locationReady,
                        targetStep: 2,
                      },
                      {
                        label: t.step3Short,
                        detail: content.priceEgp ? `${Number(content.priceEgp).toLocaleString('en-US')} ${t.egpUnit}` : '—',
                        ok: detailsPriceReady,
                        targetStep: 3,
                      },
                      {
                        label: t.photos,
                        detail: String(photos.length),
                        ok: photosReady,
                        targetStep: 4,
                      },
                      {
                        label: t.copy,
                        detail: content.title || '—',
                        ok: copyReady,
                        targetStep: 4,
                      },
                    ].map(row => (
                      <li
                        key={row.label}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--card)] px-3.5 py-2.5 text-[13px]"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                              row.ok
                                ? 'bg-[#dcfce7] text-[#15803d]'
                                : 'bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]'
                            }`}
                          >
                            {row.ok ? <CheckIcon size={12} /> : '!'}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--foreground)]">{row.label}</div>
                            <div className="truncate text-[12px] text-[var(--muted-foreground)]">{row.detail}</div>
                          </div>
                        </div>
                        {row.ok ? (
                          <StatusBadge status="published">{t.readyBadge}</StatusBadge>
                        ) : row.targetStep !== step ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setStep(row.targetStep)}
                          >
                            {t.jumpToFix}
                          </Button>
                        ) : (
                          <StatusBadge status="pending">{t.incompleteBadge}</StatusBadge>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>
            )}

            {/* Wizard Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
              <div className="flex flex-wrap items-center gap-2">
                {step > 1 && (
                  <Button
                    type="button"
                    disabled={busy || uploading}
                    variant="outline"
                    onClick={() => void save(step - 1)}
                  >
                    {t.previous}
                  </Button>
                )}
                <Button
                  type="button"
                  disabled={busy || uploading}
                  variant="secondary"
                  onClick={() => void save(step)}
                >
                  {t.save}
                </Button>
              </div>

              {step < 4 ? (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  loading={busy}
                  disabled={uploading}
                  onClick={() => void save(step + 1)}
                >
                  {t.next}
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  size="lg"
                  loading={busy}
                  disabled={uploading}
                  onClick={() => void save(step, true)}
                >
                  {t.submit}
                </Button>
              )}
            </div>

            {(busy || feedback) && (
              <p
                role={failed ? 'alert' : 'status'}
                aria-live="polite"
                className={
                  failed
                    ? 'rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-rejected-fg)]'
                    : 'rounded-[var(--radius-md)] border border-[var(--status-published-border)] bg-[var(--status-published-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-published-fg)]'
                }
              >
                {busy ? t.loading : feedback}
              </p>
            )}
          </Card>
        </>
      )}

      {/* Post-Publish Status Actions */}
      {resultActions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {resultActions.map(action => (
            <Button
              key={action}
              disabled={busy || uploading}
              variant={action === 'WITHDRAW' ? 'destructive' : 'outline'}
              onClick={() => {
                if (action !== 'WITHDRAW' || window.confirm(t.WITHDRAW)) void transition(action);
              }}
            >
              {t[/** @type {'EDIT' | 'RENEW' | 'RELIST' | 'WITHDRAW' | 'SOLD' | 'RENTED' | 'CANCEL_EDIT'} */ (action)]}
            </Button>
          ))}
        </div>
      )}

      {/* Audit History */}
      <details className="rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-4">
        <summary className="cursor-pointer text-[14px] font-semibold text-[var(--foreground)]">{t.history}</summary>
        <ul className="mt-3 grid gap-2 text-[13px] text-[var(--muted-foreground)]">
          {listing.history
            .filter(event => event.fromStatus !== event.toStatus || event.reason)
            .map(event => (
              <li key={event.version}>
                <time dateTime={event.occurredAt}>
                  {new Intl.DateTimeFormat(locale, {dateStyle: 'medium', timeZone: 'Africa/Cairo'}).format(
                    new Date(event.occurredAt),
                  )}
                </time>
                {' · '}
                {t[event.toStatus]}
                {event.reason && ` · ${event.reason}`}
              </li>
            ))}
        </ul>
      </details>
    </div>
  );
}
