'use client';

import {useCallback, useEffect, useId, useRef, useState} from 'react';
import {Button} from '@makani/ui/components/button';
import {CameraIcon} from '@makani/ui/components/icons';
import {StatusBadge} from '@makani/ui/components/status-badge';
import {beginPhoto, finishPhoto, refreshPhotos} from '../../../actions.mjs';

/** @typedef {import('@makani/api-client').GetProperty200} Listing */
/** @typedef {import('../../../frame.jsx').Copy} Copy */

/**
 * Drag-and-drop photo uploader with live upload progress bar, preview cards,
 * cover badge, and drag-and-drop / button reordering.
 * @param {{
 *   t: Copy,
 *   listing: Listing,
 *   photos: string[],
 *   onChange: (photos: string[]) => void,
 *   disabled: boolean,
 *   onBusy: (busy: boolean) => void,
 *   readOnly?: boolean,
 *   inlineError?: string,
 * }} props
 */
export default function Photos({
  t,
  listing,
  photos,
  onChange,
  disabled,
  onBusy,
  readOnly = false,
  inlineError,
}) {
  const inputId = useId();
  const [media, setMedia] = useState(listing.media);
  const [previews, setPreviews] = useState(/** @type {Record<string, string | undefined>} */ ({}));
  const [drag, setDrag] = useState(/** @type {string | null} */ (null));
  const [dropActive, setDropActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState({done: 0, total: 0});
  const [error, setError] = useState(false);

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refresh = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const result = await refreshPhotos(listing.id);
      if (result && mountedRef.current) {
        setMedia(result.media);
        setPreviews(result.previews);
      }
    } finally {
      inFlightRef.current = false;
    }
  }, [listing.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pending =
    !readOnly
    && photos.some(id => !media.some(item => item.id === id && !['INTENT', 'UPLOADED'].includes(item.status)));

  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      void refresh();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [refresh, pending]);

  /** @param {File} file @param {string} revisionId */
  async function upload(file, revisionId) {
    const bytes = await file.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    const sha256 = Array.from(hash, value => value.toString(16).padStart(2, '0')).join('');
    const mime = /\.heic$/i.test(file.name) ? 'image/heic' : file.type;
    const intent = await beginPhoto(listing.id, {revisionId, mime, bytes: file.size, sha256});
    if (intent?.status !== 201) throw new Error('Intent failed');
    const {mediaId, presignedPutUrl, requiredHeaders} = intent.data;
    const put = await fetch(presignedPutUrl, {
      method: 'PUT',
      headers: requiredHeaders,
      body: file,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!put.ok) throw new Error('Upload failed');
    const complete = await finishPhoto(listing.id, mediaId);
    if (complete?.status !== 201) throw new Error('Completion failed');
    return mediaId;
  }

  /** @param {File[]} files */
  async function handleFiles(files) {
    if (!files.length || !listing.editor || uploading || disabled) return;
    if (files.length + photos.length > 20) {
      setError(true);
      return;
    }
    setUploading(true);
    onBusy(true);
    setError(false);
    setProgress({done: 0, total: files.length});
    try {
      const revisionId = listing.editor.id;
      let finishedCount = 0;
      const outcomes = await Promise.allSettled(
        files.map(async file => {
          try {
            return await upload(file, revisionId);
          } finally {
            finishedCount += 1;
            if (mountedRef.current) {
              setProgress({done: finishedCount, total: files.length});
            }
          }
        }),
      );
      const added = outcomes.flatMap(result => (result.status === 'fulfilled' ? [result.value] : []));
      onChange([...photos, ...added]);
      setError(added.length !== outcomes.length);
      await refresh();
    } finally {
      setUploading(false);
      onBusy(false);
    }
  }

  /** @param {string} id @param {number} to */
  function move(id, to) {
    const next = photos.filter(value => value !== id);
    next.splice(to, 0, id);
    onChange(next);
  }

  const uploadPercent = progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <div className="grid gap-4">
      {!readOnly && (
        <div
          onDragOver={event => {
            event.preventDefault();
            if (!uploading && !disabled) setDropActive(true);
          }}
          onDragLeave={() => setDropActive(false)}
          onDrop={event => {
            event.preventDefault();
            setDropActive(false);
            const dropped = Array.from(event.dataTransfer.files ?? []);
            if (dropped.length) void handleFiles(dropped);
          }}
          className={`relative grid place-items-center gap-2.5 rounded-[var(--radius-xl)] border-2 border-dashed p-6 text-center transition-colors ${
            dropActive
              ? 'border-[var(--primary)] bg-[var(--accent)]/60'
              : inlineError
                ? 'border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)]/30'
                : 'border-[var(--input)] bg-[var(--background)]/70 hover:border-[var(--primary)]/60'
          }`}
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
            <CameraIcon size={22} />
          </span>
          <label
            htmlFor={inputId}
            className="cursor-pointer text-[15px] font-semibold text-[var(--foreground)] underline decoration-[var(--primary)]/40 underline-offset-4 hover:text-[var(--primary)]"
          >
            {t.photos}
          </label>
          <p className="text-[13px] font-medium text-[var(--foreground)]">{t.dropzoneTitle}</p>
          <p className="max-w-md text-[12px] text-[var(--muted-foreground)]">{t.dropzoneSubtitle}</p>
          <input
            id={inputId}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/heic,.heic"
            disabled={uploading || disabled}
            onChange={event => {
              const files = Array.from(event.currentTarget.files ?? []);
              event.currentTarget.value = '';
              void handleFiles(files);
            }}
            className="sr-only"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading || disabled}
            onClick={() => document.getElementById(inputId)?.click()}
            className="mt-1"
          >
            {t.dropzoneTitle}
          </Button>
        </div>
      )}

      {uploading && (
        <div role="status" className="grid gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--accent)]/50 p-3.5">
          <div className="flex items-center justify-between text-[13px] font-medium text-[var(--primary)]">
            <span>
              {t.uploadingProgress
                .replace('{done}', String(progress.done))
                .replace('{total}', String(progress.total))}
            </span>
            <span className="font-mono text-[12px] tabular-nums">{uploadPercent}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--card)]">
            <div
              className="h-full rounded-full bg-[var(--primary)] transition-all duration-200"
              style={{width: `${Math.max(uploadPercent, 12)}%`}}
            />
          </div>
        </div>
      )}

      {(error || inlineError) && (
        <p
          role="alert"
          className="rounded-[var(--radius-md)] border border-[var(--status-rejected-border)] bg-[var(--status-rejected-bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-rejected-fg)]"
        >
          {error ? t.photoError : inlineError}
        </p>
      )}

      {!readOnly && photos.length > 0 && (
        <p className="text-[13px] text-[var(--muted-foreground)]">{t.moveHelp}</p>
      )}

      {photos.length > 0 ? (
        <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((id, index) => {
            const state = media.find(item => item.id === id)?.status;
            const statusTone =
              state === 'READY' ? 'published' : state === 'FAILED' ? 'rejected' : 'pending';
            return (
              <li
                key={id}
                draggable={!disabled && !uploading && !readOnly}
                onDragStart={() => setDrag(id)}
                onDragOver={event => event.preventDefault()}
                onDrop={event => {
                  event.preventDefault();
                  if (drag && drag !== id) move(drag, index);
                  setDrag(null);
                }}
                className="grid gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-3 shadow-[var(--shadow-subtle)] transition-shadow hover:shadow-[var(--shadow-card)]"
              >
                <div className="relative overflow-hidden rounded-[var(--radius-md)] bg-[var(--muted)]">
                  {previews[id] ? (
                    <img
                      src={previews[id]}
                      alt={`${t.photo} ${index + 1}`}
                      referrerPolicy="no-referrer"
                      className="aspect-[4/3] w-full object-cover"
                    />
                  ) : (
                    <div className="flex aspect-[4/3] w-full items-center justify-center text-[12px] text-[var(--muted-foreground)]">
                      {t.UPLOADED}
                    </div>
                  )}
                  {index === 0 && (
                    <span className="absolute start-2 top-2">
                      <StatusBadge status="brand">{t.cover}</StatusBadge>
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[12px]">
                  <p aria-live="polite" className="font-medium text-[var(--foreground)]">
                    {index === 0 ? t.cover : `${t.photo} ${index + 1}`} · {state ? t[state] : t.UPLOADED}
                  </p>
                  <StatusBadge status={statusTone}>{state ? t[state] : t.UPLOADED}</StatusBadge>
                </div>

                {!readOnly && (
                  <div className="flex flex-wrap gap-1.5 border-t border-[var(--border)]/70 pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={index === 0 || disabled || uploading}
                      onClick={() => move(id, index - 1)}
                    >
                      {t.earlier}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={index === photos.length - 1 || disabled || uploading}
                      onClick={() => move(id, index + 1)}
                    >
                      {t.later}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={disabled || uploading}
                      onClick={() => onChange(photos.filter(value => value !== id))}
                    >
                      {t.remove}
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-[13px] text-[var(--muted-foreground)]">{t.noPhotos}</p>
      )}

      {!readOnly && photos.length > 0 && (
        <Button className="justify-self-start" variant="outline" size="sm" onClick={() => void refresh()}>
          {t.refresh}
        </Button>
      )}
    </div>
  );
}
