import { useEffect, useState } from 'react';
import type { Ref } from 'react';
import { getMediaPlaybackUrl, isManagedMediaUrl } from '../services/r2Media';
import { resolveMediaUrl } from '../utils/mediaUtils';

export function ManagedMediaPlayer({ source, kind, className, loop, videoRef }: {
  source: string;
  kind: 'audio' | 'video';
  className?: string;
  loop?: boolean;
  videoRef?: Ref<HTMLVideoElement>;
}) {
  const managed = isManagedMediaUrl(source);
  const [grant, setGrant] = useState<{ source: string; url?: string; error?: string }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!managed) return;
    let current = true;
    setGrant(undefined);
    void getMediaPlaybackUrl(source).then(url => {
      if (current) setGrant({ source, url });
    }).catch(error => {
      if (current) setGrant({ source, error: error instanceof Error ? error.message : 'Could not load the recording.' });
    });
    return () => { current = false; };
  }, [managed, source, attempt]);

  const url = managed ? grant?.source === source ? grant.url : undefined : resolveMediaUrl(source);
  const error = managed && grant?.source === source ? grant.error : undefined;
  if (error) return <div role="alert" className="space-y-2 text-sm"><p>{error}</p><button className="ui-secondary" type="button" onClick={() => setAttempt(count => count + 1)}>Retry playback</button></div>;
  if (!url) return <p role="status" className="text-sm">Loading recording…</p>;

  const onError = managed ? () => setGrant({ source, error: 'Recording could not play. Retry to renew access.' }) : undefined;
  return kind === 'video'
    ? <video ref={videoRef} src={url} controls autoPlay playsInline loop={loop} className={className} onError={onError} />
    : <audio src={url} controls autoPlay loop={loop} className={className} onError={onError} />;
}
