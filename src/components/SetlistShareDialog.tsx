import { CopyIcon as Copy, DownloadIcon as Download } from './AnimatedIcons';
import { copyWithFeedback } from '../services/clipboard';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBlob } from 'html-to-image';
import { X, Share2 } from 'lucide-react';
import type { Setlist, Song } from '../types';
import { PublicSetlistPreviewCard, SetlistShareCard } from './SetlistShareCard';
import { setlistShareUrl, setlistTitle } from '../utils/setlistSharing';
import { shareSetlistContent, shareSetlistPhoto } from '../services/setlistShare';
import { createSetlistPreview, listSetlistPreviews, revokeSetlistPreview, type PublishedSetlistPreview } from '../services/setlistPreview';
import { useBackLayer } from '../hooks/useBackLayer';

export function SetlistShareDialog({ item, songs, badge, highlighted, onClose }: { item: Setlist; songs: Song[]; badge?: string; highlighted?: boolean; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null), close = useRef<HTMLButtonElement>(null);
  const publicCard = useRef<HTMLDivElement>(null);
  const [image, setImage] = useState<{ file: File; url: string } | null>(null);
  const [preparing, setPreparing] = useState(true), [sharing, setSharing] = useState(false);
  const [creatingPreview, setCreatingPreview] = useState(false);
  const [message, setMessage] = useState('');
  const [previewUrl, setPreviewUrl] = useState('');
  const [previews, setPreviews] = useState<PublishedSetlistPreview[]>([]);
  const [publicReady, setPublicReady] = useState(false);
  const [loadingPreviews, setLoadingPreviews] = useState(true);
  const [previewListError, setPreviewListError] = useState('');
  const [listAttempt, setListAttempt] = useState(0);
  const shareLock = useRef(false);
  const imageGeneration = useRef(0);
  const url = previewUrl || setlistShareUrl(item.id), title = `${setlistTitle(item)} · ${item.date}`;
  useBackLayer(true, () => { if (!sharing) onClose(); });
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus({ preventScroll: true });
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = overflow; previous?.focus?.({ preventScroll: true }); };
  }, []);
  useEffect(() => {
    let live = true;
    setPreviews([]); setLoadingPreviews(true); setPreviewListError('');
    void listSetlistPreviews(item.id).then(result => {
      if (live) setPreviews(result);
    }).catch(() => {
      if (live) setPreviewListError('Could not load active preview links.');
    }).finally(() => {
      if (live) setLoadingPreviews(false);
    });
    return () => { live = false; };
  }, [item.id, listAttempt]);
  useEffect(() => {
    let cancelled = false, objectUrl: string | undefined;
    imageGeneration.current++;
    setPreparing(true); setImage(null); setPreviewUrl(''); setMessage('');
    void (async () => {
      await document.fonts?.ready;
      if (!card.current || cancelled) return;
      const blob = await toBlob(card.current, { pixelRatio: 2, preferredFontFormat: 'truetype' });
      if (!blob) throw new Error('The image could not be prepared.');
      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      setImage({ file: new File([blob], `qnlbc-setlist-${item.id}.png`, { type: 'image/png' }), url: objectUrl });
    })().catch(() => { if (!cancelled) setMessage('Image unavailable. You can still share or copy the setlist link.'); })
      .finally(() => { if (!cancelled) setPreparing(false); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [item, songs, badge, highlighted]);
  const share = async () => {
    if (shareLock.current) return;
    shareLock.current = true;
    setSharing(true); setMessage('');
    try {
      if (publicReady && !previewUrl) {
        setCreatingPreview(true);
        const generation = imageGeneration.current, element = publicCard.current;
        if (!element) throw new Error('The public preview could not be prepared.');
        await document.fonts?.ready;
        const blob = await toBlob(element, { pixelRatio: 2, preferredFontFormat: 'truetype' });
        if (!blob || generation !== imageGeneration.current) throw new Error('The public preview changed. Try again.');
        const preview = await createSetlistPreview(item.id, new File([blob], 'qnlbc-public-preview.png', { type: 'image/png' }));
        setPreviews(previous => [preview, ...previous.filter(entry => entry.url !== preview.url)]);
        if (generation !== imageGeneration.current) { setMessage('The setlist changed. Please create its new preview link.'); return; }
        setPreviewUrl(preview.url);
        setMessage('Preview link ready. Tap Share preview link, or copy it into Messenger.');
        return;
      }
      // Share one URL, without a file attachment: the recipient app can render
      // its Open Graph image as a clickable card instead of dropping the text.
      const result = await shareSetlistContent(title, url);
      if (result === 'unsupported') setMessage('Copy the link and paste it into Messenger.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Sharing could not open. Please retry.'); }
    finally { shareLock.current = false; setSharing(false); setCreatingPreview(false); }
  };
  const revoke = async (preview: PublishedSetlistPreview) => {
    if (shareLock.current) return;
    shareLock.current = true; setSharing(true); setMessage('');
    try {
      await revokeSetlistPreview(item.id, preview.url);
      setPreviews(previous => previous.filter(entry => entry.url !== preview.url));
      if (previewUrl === preview.url) setPreviewUrl('');
      setMessage('Preview link revoked.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not revoke the preview link.'); }
    finally { shareLock.current = false; setSharing(false); }
  };
  const sharePhoto = async () => {
    if (!image || sharing) return;
    setSharing(true); setMessage('');
    try {
      if (await shareSetlistPhoto(title, image.file) === 'unsupported') setMessage('Download the image and attach it in Messenger.');
    } catch { setMessage('Photo sharing could not open. Use Download image instead.'); }
    finally { setSharing(false); }
  };
  return createPortal(<div className="fixed inset-0 z-[250] bg-black/60 flex items-center justify-center p-3" onClick={event => { if (event.target === event.currentTarget && !sharing) onClose(); }}>
    <div role="dialog" aria-modal="true" aria-labelledby="share-setlist-title" className="w-full max-w-md max-h-[90dvh] flex flex-col rounded-2xl bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-2xl" onKeyDown={event => {
      if (event.key === 'Escape') { event.stopPropagation(); if (!sharing) onClose(); }
      if (event.key === 'Tab') {
        const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input, a')];
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    }}>
      <header className="flex items-center justify-between p-4"><h2 id="share-setlist-title" className="text-lg font-semibold">Share setlist</h2><button ref={close} type="button" aria-label="Close share preview" disabled={sharing} onClick={onClose} className="h-11 w-11 flex items-center justify-center"><X className="h-5 w-5" /></button></header>
      <div className="overflow-y-auto min-h-0 px-4 pb-4 space-y-3">
        {image ? <img src={image.url} alt={`Expanded ${setlistTitle(item)} for ${item.date}`} className="w-full rounded-2xl" /> : <p className="py-8 text-center text-sm text-slate-500" role="status">{preparing ? 'Preparing setlist image…' : 'Setlist link ready'}</p>}
        <p className="text-sm text-slate-500 dark:text-slate-400">The photo above includes assignments. The public preview shows the service type and date and expires after seven days. Opening the setlist requires sign-in.</p>
        <button type="button" className="ui-secondary" disabled={sharing} aria-expanded={publicReady} onClick={() => setPublicReady(value => !value)}>
          {publicReady ? 'Hide public preview' : 'Review public preview'}
        </button>
        {publicReady && <div className="overflow-hidden rounded-2xl"><PublicSetlistPreviewCard ref={publicCard} type={item.type} date={item.date} /></div>}
        <input aria-label="Setlist link" readOnly value={url} onFocus={event => event.currentTarget.select()} className="w-full rounded-xl border border-slate-300 dark:border-slate-700 p-3 text-xs bg-transparent" />
        {previewListError && <p role="status" className="text-sm">{previewListError} <button type="button" className="underline" onClick={() => setListAttempt(value => value + 1)}>Retry</button></p>}
        {previews.length > 0 && <section aria-label="Active preview links" className="space-y-2">
          <h3 className="text-sm font-semibold">Active preview links</h3>
          {previews.map((preview, index) => <div key={preview.url} className="flex flex-wrap items-center gap-2 text-xs">
            <span className="flex-1">Expires {new Date(preview.expiresAt).toLocaleString()}</span>
            <button type="button" className="ui-secondary" disabled={sharing} aria-label={`Select preview link ${index + 1}`} onClick={() => setPreviewUrl(preview.url)}>Select</button>
            <button type="button" className="ui-secondary" disabled={sharing} aria-label={`Revoke preview link ${index + 1}`} onClick={() => void revoke(preview)}>Revoke</button>
          </div>)}
        </section>}
        {message && <p role="status" className="text-sm text-sky-700 dark:text-sky-300">{message}</p>}
      </div>
      <footer className="border-t border-slate-200 dark:border-slate-800 p-4 space-y-2">
        <button type="button" onClick={share} disabled={sharing || (publicReady && !previewUrl && loadingPreviews)} className="w-full rounded-xl bg-blue-700 text-white px-4 min-h-11 flex items-center justify-center gap-2 disabled:opacity-50"><Share2 className="h-4 w-4" />{sharing ? creatingPreview ? 'Creating preview link…' : 'Working…' : previewUrl ? 'Share preview link' : publicReady ? 'Create preview link' : 'Share app link'}</button>
        {image && <><button type="button" onClick={sharePhoto} disabled={preparing || sharing} className="w-full min-h-11 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold disabled:opacity-50">Share photo only — no link</button><p className="text-xs text-slate-500 dark:text-slate-400">Photo only shows the setlist text and image, without a URL. Tapping the photo will not open the QNLBC setlist.</p></>}
        <div className="flex gap-2"><button type="button" disabled={preparing || sharing} className="min-h-11 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2 text-sm disabled:opacity-50" onClick={async () => { if (await copyWithFeedback(url, 'Link copied.')) setMessage('Link copied.'); else setMessage('Select the link above and copy it.'); }}><Copy className="h-4 w-4" />{previewUrl ? 'Copy preview link' : 'Copy app link'}</button>{image && <a href={image.url} download={image.file.name} className="min-h-11 flex-1 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2 text-sm"><Download className="h-4 w-4" />Download image</a>}</div>
      </footer>
    </div>
    <div aria-hidden="true" className="pointer-events-none fixed top-0 -left-[10000px]"><SetlistShareCard ref={card} item={item} songs={songs} badge={badge} highlighted={highlighted} /></div>
  </div>, document.body);
}
