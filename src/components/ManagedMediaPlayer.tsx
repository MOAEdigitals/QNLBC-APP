import { useEffect, useState } from 'react';
import type { Ref } from 'react';
import { getMediaPlaybackUrl, isManagedMediaUrl } from '../services/r2Media';
import { getAudioFromStorage } from '../utils/audioStorage';
import { localRecordingId, resolveMediaUrl } from '../utils/mediaUtils';

export function ManagedMediaPlayer({ source, kind, className, loop, videoRef }: {
  source: string;
  kind: 'audio' | 'video';
  className?: string;
  loop?: boolean;
  videoRef?: Ref<HTMLVideoElement>;
}) {
  const managed = isManagedMediaUrl(source);
  const localId = localRecordingId(source);
  const requiresResolution = managed || Boolean(localId);
  const [grant, setGrant] = useState<{ source: string; url?: string; error?: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!requiresResolution) return;
    let current = true;
    setGrant(undefined);
    const resolve = async () => {
      const stored = localId ? await getAudioFromStorage(localId) : source;
      if (!stored) throw new Error('The local copy is missing on this device. Attach a shared audio or video link to play it here.');
      return getMediaPlaybackUrl(stored);
    };
    void resolve().then(url => {
      if (current) setGrant({ source, url });
    }).catch(error => {
      if (current) setGrant({ source, error: error instanceof Error ? error.message : 'Could not load the recording.' });
    });
    return () => { current = false; };
  }, [requiresResolution, localId, source, attempt]);

  const url = requiresResolution ? grant?.source === source ? grant.url : undefined : resolveMediaUrl(source);
  const error = grant?.source === source ? grant.error : undefined;
  if (error) return <div role="alert" className="space-y-2 text-sm"><p>{error}</p><button className="ui-secondary" type="button" onClick={() => { setGrant(undefined); setAttempt(count => count + 1); }}>Retry playback</button></div>;
  if (!url) return <p role="status" className="text-sm">Loading recording…</p>;

  const onError = () => setGrant({ source, error: managed
    ? 'Recording could not play. Retry to renew access.'
    : 'This recording could not play. Check that the file or link is accessible and in a supported format.' });
  return kind === 'video'
    ? <video ref={videoRef} src={url} controls autoPlay playsInline loop={loop} className={className} onError={onError} />
    : <audio src={url} controls autoPlay loop={loop} className={className} onError={onError} />;
}
