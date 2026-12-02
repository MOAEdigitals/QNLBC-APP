import { DownloadIcon as Download, RefreshIcon as RefreshCw, LoadingIcon as Loader2 } from './AnimatedIcons';
import { Capacitor } from '@capacitor/core';
import { audioVersion } from '../utils/audioVersion';
import { readPracticeDuration, savePracticeDuration } from '../utils/practiceDurationCache';
import { recordDiagnostic } from '../services/diagnostics';
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Pause,
  MoreHorizontal,
  Repeat,
  Pencil,
  Trash2,
  Mic,
  AlertCircle,
  ExternalLink,
  Upload,
  Cloud,
} from 'lucide-react';
import { getAudioFromStorage, subscribeToAudioUpdates } from '../utils/audioStorage';
import {
  registerActiveAudio,
  notifyAudioStopped,
} from '../utils/audioCoordinator';
import { downloadPracticeTrack, findPracticeDownload, removePracticeDownload, type PracticeDownload } from '../services/practiceDownloads';
import { resolveMediaUrl } from '../utils/mediaUtils';
import { syncLocalAudioToCloud, dataUrlToBlob } from '../services/cloudMediaStorage';
import { useTrackUpload } from '../hooks/useTrackUpload';
import { TrackUploadStatus } from './TrackUploadStatus';
import { getMediaPlaybackUrl, isManagedMediaUrl, mediaHash, verifiedMediaHash } from '../services/r2Media';

export interface PracticeAudioTrackRowProps {
  id: string;
  badgeLabel: string; // e.g. "TENOR", "SOPRANO", "ALTO", "BASS", "MINUS ONE", "PLUS ONE"
  badgeCategory?: 'vocal_part' | 'minus_one' | 'plus_one' | 'custom';
  performerName: string; // e.g. "ROGER", "SIS. CLARISSE", "STUDIO REFERENCE"
  subtitle?: string;
  audioUrl?: string; // dataUrl, blobUrl, indexeddb:id, or http link
  isCurrentlyPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  practice?: Omit<PracticeDownload, 'trackId'>;
  offline?: boolean;
  onRecordNewAudio?: () => void;
  onAudioUrlUpdated?: (newCloudUrl: string) => Promise<void>;
}

export const PracticeAudioTrackRow: React.FC<PracticeAudioTrackRowProps> = ({
  id,
  badgeLabel,
  badgeCategory = 'custom',
  performerName,
  audioUrl,
  isCurrentlyPlaying,
  onPlay,
  onPause,
  onEdit,
  onDelete,
  onRecordNewAudio,
  onAudioUrlUpdated,
  practice,
  offline = false,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingPlay = useRef<HTMLAudioElement | null>(null);
  const playbackAttempt = useRef<HTMLAudioElement | null>(null);
  const stopEndProbe = useRef<(() => void) | null>(null);
  const attemptedFallback = useRef(false);
  const playbackBlobUrl = useRef<string | null>(null);
  const recoverPlayback = useRef<(() => Promise<void>) | null>(null);
  const recoveringAudio = useRef<HTMLAudioElement | null>(null);
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const accountId = practice?.accountId;
  const practiceId = practice?.practiceId;
  const songTitle = practice?.songTitle;
  const sourceVersion = React.useMemo(() => audioVersion(audioUrl) || practice?.sourceVersion, [audioUrl, practice?.sourceVersion]);
  const durationKey = accountId && practiceId && id
    ? 'qnlbc-practice-duration:' + JSON.stringify([accountId, practiceId, id])
    : undefined;
  const durationIdentity = JSON.stringify([durationKey, id, sourceVersion]);
  const sourceIdentity = JSON.stringify([durationIdentity, offline]);
  const [resolvedSource, setResolvedSource] = useState({ identity: '', src: '', storedVersion: undefined as string | undefined });
  const resolvedAudioSrc = resolvedSource.identity === sourceIdentity ? resolvedSource.src : '';
  const resolveUsesLocalStorage = !offline && (!audioUrl?.trim() || /^(indexeddb:|firestore:media:)/.test(audioUrl.trim()));
  const durationVersion = resolveUsesLocalStorage
    ? (resolvedSource.identity === sourceIdentity ? resolvedSource.storedVersion : undefined)
    : sourceVersion;
  const savedDuration = React.useMemo(() => readPracticeDuration(durationKey, durationVersion), [durationKey, durationVersion]);
  const [measuredDuration, setMeasuredDuration] = useState({ identity: '', version: undefined as string | undefined, seconds: 0 });
  const duration = measuredDuration.identity === durationIdentity && measuredDuration.version === durationVersion
    ? measuredDuration.seconds || savedDuration
    : savedDuration;
  function setResolvedAudioSrc(src: string, storedVersion?: string) {
    setResolvedSource({ identity: sourceIdentity, src, storedVersion });
  }
  const downloadContext = React.useMemo(() => Capacitor.getPlatform() === 'android' && accountId && practiceId && songTitle
    ? { accountId, practiceId, songTitle, trackId: id, sourceVersion } : null, [accountId, practiceId, songTitle, id, sourceVersion]);
  const [localAudio, setLocalAudio] = useState<Awaited<ReturnType<typeof findPracticeDownload>>>(null);
  const [downloadState, setDownloadState] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);
  const downloadLock = useRef(false);
  const privateRecording = isManagedMediaUrl(audioUrl);
  const [loadMetadata, setLoadMetadata] = useState(false);
  const grant = useRef<{ source: string | undefined; url: Promise<string> } | null>(null);
  function requestPlaybackUrl(source: string | undefined) {
    const pending = grant.current;
    if (pending && pending.source === source) return pending.url;
    const url = getMediaPlaybackUrl(source);
    const request = { source, url };
    grant.current = request;
    const clear = () => { if (grant.current === request) grant.current = null; };
    void url.then(clear, clear);
    return url;
  }

  useEffect(() => {
    if (!privateRecording || offline || savedDuration || loadMetadata || !rowRef.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setLoadMetadata(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setLoadMetadata(true);
      }
    });
    observer.observe(rowRef.current);
    return () => observer.disconnect();
  }, [privateRecording, offline, loadMetadata, savedDuration]);
  const playbackRequest = useRef<object | null>(null);
  const [authorizing, setAuthorizing] = useState(false);
  useEffect(() => {
    setAuthorizing(false);
    return () => { playbackRequest.current = null; };
  }, [audioUrl, offline]);
  useEffect(() => () => { if (playbackBlobUrl.current) URL.revokeObjectURL(playbackBlobUrl.current); }, []);

  useEffect(() => {
    let active = true;
    setLocalAudio(null);
    if (downloadContext) void (async () => {
      const file = await findPracticeDownload(downloadContext);
      if (active) setLocalAudio(file);
      if (file || offline || !audioUrl || !active) return;
      const previous = await findPracticeDownload({ ...downloadContext, sourceVersion: undefined });
      if (!previous || !active) return;
      // Existing downloads update quietly; tracks never downloaded remain opt-in.
      const replacement = await downloadPracticeTrack(downloadContext, await getMediaPlaybackUrl(audioUrl));
      if (active) setLocalAudio(replacement);
    })().catch(error => recordDiagnostic('offline-download', error));
    return () => { active = false; };
  }, [downloadContext, audioUrl, offline]);

  const [currentTime, setCurrentTime] = useState<number>(0);
  useEffect(() => { pendingSeek.current = null; setCurrentTime(0); }, [sourceIdentity]);
  const [isLooping, setIsLooping] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState<boolean>(false);
  const [, setIsDragging] = useState<boolean>(false);

  const [isUploadingCloud, setIsUploadingCloud] = useState<boolean>(false);
  const isUploadingCloudRef = useRef(false);
  const { uploadPhase, uploadFile, cancelUpload } = useTrackUpload();
  const [isCheckingSync, setIsCheckingSync] = useState<boolean>(false);

  const isWebUrl = Boolean(
    !privateRecording && audioUrl && (audioUrl.startsWith('http://') || audioUrl.startsWith('https://'))
  );

  const isIndexedDb = Boolean(audioUrl && audioUrl.trim().startsWith('indexeddb:'));

  const menuRef = useRef<HTMLDivElement | null>(null);

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: Event) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setIsMenuOpen(false); menuRef.current?.querySelector('button')?.focus(); } };
    if (isMenuOpen) {
      document.addEventListener('pointerdown', handleClickOutside, true);
      document.addEventListener('click', handleClickOutside, true);
      document.addEventListener('keydown', escape, true);
    }
    return () => {
      document.removeEventListener('pointerdown', handleClickOutside, true);
      document.removeEventListener('click', handleClickOutside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [isMenuOpen]);

  // Format seconds to mm:ss
  const formatTime = (sec: number) => {
    if (isNaN(sec) || !isFinite(sec) || sec < 0) return '00:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  // Resolve audio source (checking memory cache, IndexedDB, or direct URL)
  useEffect(() => {
    let isCancelled = false;

    const resolveSource = async () => {
      setAudioError(null);
      attemptedFallback.current = false;
      if (localAudio || offline) {
        setResolvedAudioSrc(localAudio?.src ?? '');
        return;
      }
      if (!audioUrl || !audioUrl.trim()) {
        const stored = await getAudioFromStorage(id);
        if (!isCancelled) {
          if (stored) {
            setResolvedAudioSrc(stored, audioVersion(stored));
            setAudioError(null);
          } else {
            setResolvedAudioSrc('');
          }
        }
        return;
      }

      const raw = audioUrl.trim();
      if (raw.startsWith('indexeddb:') || raw.startsWith('firestore:media:')) {
        const targetId = raw.replace(/^indexeddb:/, '').replace(/^firestore:media:/, '');
        const stored = await getAudioFromStorage(targetId, id);
        if (!isCancelled) {
          if (stored) {
            setResolvedAudioSrc(stored, audioVersion(stored));
            setAudioError(null);

          } else {
            setResolvedAudioSrc('');
            setAudioError('Saved audio recording not found on this device');
          }
        }
      } else if (raw.startsWith('data:')) {
        try {
          const blob = await dataUrlToBlob(raw);
          if (isCancelled) return;
          if (playbackBlobUrl.current) URL.revokeObjectURL(playbackBlobUrl.current);
          playbackBlobUrl.current = URL.createObjectURL(blob);
          setResolvedAudioSrc(playbackBlobUrl.current);
          setAudioError(null);
        } catch { if (!isCancelled) setAudioError('Could not load the saved recording.'); }
      } else {
        if (!privateRecording) {
          setResolvedAudioSrc(resolveMediaUrl(raw));
        } else {
          setResolvedAudioSrc('');
          if (loadMetadata && !savedDuration) {
            const url = await requestPlaybackUrl(audioUrl).catch(() => '');
            if (!isCancelled && url) setResolvedAudioSrc(url);
          }
        }
      }
    };

    resolveSource();

    // Listen for storage events (e.g. when an audio file finishes saving into IndexedDB or memcache)
    const unsubscribe = subscribeToAudioUpdates((audioId) => {
      const cleanRawId = audioUrl ? audioUrl.trim().replace(/^indexeddb:/, '') : '';
      if (!privateRecording && (audioId === id || audioId === cleanRawId)) {
        resolveSource();
      }
    });

    return () => {
      isCancelled = true;
      unsubscribe();
    };
  }, [id, audioUrl, localAudio, offline, privateRecording, loadMetadata, sourceIdentity, savedDuration]);

  // Keep onPause reference fresh
  const onPauseRef = useRef(onPause);
  useEffect(() => {
    onPauseRef.current = onPause;
  }, [onPause]);

  const isDraggingRef = useRef(false);

  // Handle HTML Audio element setup - only re-create when resolved audio source changes
  useEffect(() => {
    if (!resolvedAudioSrc) {
      if (audioRef.current) {
        try {
          audioRef.current.pause();
          audioRef.current.src = '';
        } catch (_) {}
        audioRef.current = null;
      }
      return;
    }

    const audio = new Audio();
    audioRef.current = audio;
    setCurrentTime(pendingSeek.current ?? 0);
    audio.preload = savedDuration ? 'none' : 'metadata';
    audio.loop = isLooping;

    let lastMeasured = savedDuration;
    const rememberDuration = (seconds: number) => {
      if (!Number.isFinite(seconds) || seconds <= 0 || seconds === lastMeasured) return;
      lastMeasured = seconds;
      setMeasuredDuration({ identity: durationIdentity, version: durationVersion, seconds });
      savePracticeDuration(durationKey, durationVersion, seconds);
    };

    let findingEnd = false;
    let endProbeAttempted = false;
    const endProbe = 30 * 24 * 60 * 60;
    const handleLoadedMetadata = () => {
      if (audio.duration > 0 && Number.isFinite(audio.duration)) {
        rememberDuration(audio.duration);
      } else if (!lastMeasured && audio.duration === Infinity && !endProbeAttempted && playbackAttempt.current !== audio) {
        // Some recordings omit the duration from their container header.
        // Seeking past the end lets the media engine discover it without playing.
        findingEnd = true;
        endProbeAttempted = true;
        try { audio.currentTime = endProbe; } catch { findingEnd = false; }
      }
      setAudioError(null);
    };

    stopEndProbe.current = () => {
      if (!findingEnd) return;
      findingEnd = false;
      audio.currentTime = 0;
    };

    const handleSeeked = () => {
      if (!findingEnd) return;
      const end = audio.currentTime;
      if (end < endProbe && !Number.isFinite(audio.duration)) rememberDuration(end);
      stopEndProbe.current?.();
    };

    const handleDurationChange = () => {
      if (audio.duration && isFinite(audio.duration)) {
        rememberDuration(audio.duration);
      }
    };

    const handleTimeUpdate = () => {
      if (findingEnd) return;
      if (!isDraggingRef.current) {
        setCurrentTime(audio.currentTime);
        if (audio.duration && isFinite(audio.duration)) {
          rememberDuration(audio.duration);
        }
        // Safety check for end of playback if ended event is missed
        if (!audio.loop && audio.duration > 0 && audio.currentTime >= audio.duration - 0.05) {
          setCurrentTime(0);
          audio.currentTime = 0;
          onPauseRef.current();
        }
      }
    };

    const handleEnded = () => {
      if (!isFinite(audio.duration) && !lastMeasured) rememberDuration(audio.currentTime);
      if (!audio.loop) {
        setCurrentTime(0);
        audio.currentTime = 0;
        onPauseRef.current();
      }
    };

    const handleError = async () => {
      if (playbackAttempt.current !== audio) return;
      if (recoveringAudio.current === audio) return;
      recoveringAudio.current = audio;
      recordDiagnostic('audio-playback', { code: audio.error?.code ?? 'UNKNOWN' });
      try {
      if (!offline && !attemptedFallback.current) {
        attemptedFallback.current = true;
        const hash = verifiedMediaHash(audioUrl);
        const cloud = await getMediaPlaybackUrl(audioUrl).catch(() => '');
        const expired = privateRecording && Number(new URL(resolvedAudioSrc).searchParams.get('expires')) <= Date.now() / 1000;
        let fallback = localAudio?.src === resolvedAudioSrc || expired ? cloud : '';
        if (!fallback && badgeCategory === 'vocal_part' && hash && /^[a-f0-9]{64}$/.test(hash)) {
          try {
            const cached = await getAudioFromStorage(id);
            if (cached?.startsWith('data:audio/') && await mediaHash(await dataUrlToBlob(cached)) === hash) fallback = cached;
          } catch (error) {
            console.warn('Could not read cached recording:', error);
          }
        }
        if (!fallback && badgeCategory === 'vocal_part' && /^https?:\/\//.test(cloud)) {
          try {
            const response = await fetch(cloud, { cache: 'reload', signal: AbortSignal.timeout(15000) });
            if (response.ok) {
              const blob = await response.blob();
              if (blob.size && !blob.type.includes('text/html') && (!hash || await mediaHash(blob) === hash) && audioRef.current === audio) {
                if (playbackBlobUrl.current) URL.revokeObjectURL(playbackBlobUrl.current);
                playbackBlobUrl.current = URL.createObjectURL(blob);
                fallback = playbackBlobUrl.current;
              }
            }
          } catch { /* Report the underlying playback failure below. */ }
        }
        if (audioRef.current !== audio) return;
        if (fallback && fallback !== resolvedAudioSrc) {
          if (fallback.startsWith('data:')) {
            const blob = await dataUrlToBlob(fallback);
            if (audioRef.current !== audio) return;
            if (playbackBlobUrl.current) URL.revokeObjectURL(playbackBlobUrl.current);
            playbackBlobUrl.current = URL.createObjectURL(blob);
            fallback = playbackBlobUrl.current;
          }
          setResolvedAudioSrc(fallback, resolvedSource.storedVersion);
          return;
        }
      }
      const code = audio.error?.code;
      setAudioError(code === 4 ? 'This device could not play the audio format.' : code === 3 ? 'This device could not decode the recording.' : 'Audio could not load. Tap play to retry.');
      onPauseRef.current();
      } finally { if (recoveringAudio.current === audio) recoveringAudio.current = null; }
    };
    recoverPlayback.current = handleError;

    audio.addEventListener('loadedmetadata', handleLoadedMetadata);
    audio.addEventListener('durationchange', handleDurationChange);
    audio.addEventListener('seeked', handleSeeked);
    audio.addEventListener('timeupdate', handleTimeUpdate);
    audio.addEventListener('ended', handleEnded);
    audio.addEventListener('error', handleError);
    audio.src = resolvedAudioSrc;

    return () => {
      try {
        audio.pause();
        audio.src = '';
      } catch (_) {}
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata);
      audio.removeEventListener('durationchange', handleDurationChange);
      audio.removeEventListener('seeked', handleSeeked);
      audio.removeEventListener('timeupdate', handleTimeUpdate);
      audio.removeEventListener('ended', handleEnded);
      audio.removeEventListener('error', handleError);
      if (pendingPlay.current === audio) pendingPlay.current = null;
      if (playbackAttempt.current === audio) playbackAttempt.current = null;
      stopEndProbe.current = null;
      recoverPlayback.current = null;
      if (recoveringAudio.current === audio) recoveringAudio.current = null;
      notifyAudioStopped(id);
      audioRef.current = null;
    };
  }, [resolvedAudioSrc, id, audioUrl, badgeCategory, localAudio, offline, privateRecording, sourceIdentity, durationIdentity, durationKey, durationVersion, savedDuration]);

  // Sync Loop state to audio element
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping]);

  function startPlayback(audio: HTMLAudioElement) {
    if (pendingPlay.current === audio) return;
    stopEndProbe.current?.();
    if (pendingSeek.current !== null) {
      audio.currentTime = pendingSeek.current;
      pendingSeek.current = null;
    }
    playbackAttempt.current = audio;
    pendingPlay.current = audio;
    registerActiveAudio(id, audio, () => onPauseRef.current());
    audio.play().catch(error => {
      if (audioRef.current !== audio || pendingPlay.current !== audio) return;
      pendingPlay.current = null;
      if (error?.name === 'AbortError') return;
      if (error?.name === 'NotAllowedError') {
        setAudioError('Tap play again');
        onPauseRef.current();
      } else if (!audio.error) {
        void recoverPlayback.current?.();
      }
    });
  }

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (isCurrentlyPlaying) startPlayback(audio);
    else {
      pendingPlay.current = null;
      audio.pause();
      notifyAudioStopped(id);
    }
  }, [isCurrentlyPlaying, id, resolvedAudioSrc]);

  const handleTogglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (privateRecording && !localAudio && !offline && !isCurrentlyPlaying && !resolvedAudioSrc.startsWith('blob:')
      && (!resolvedAudioSrc || Number(new URL(resolvedAudioSrc).searchParams.get('expires')) <= Date.now() / 1000 + 10)) {
      if (playbackRequest.current) return;
      const request = {};
      playbackRequest.current = request;
      setAuthorizing(true);
      setAudioError(null);
      attemptedFallback.current = false;
      void requestPlaybackUrl(audioUrl).then(url => {
        if (playbackRequest.current !== request) return;
        setResolvedAudioSrc(url);
        onPlay();
      }).catch(error => {
        if (playbackRequest.current === request) setAudioError(error instanceof Error ? error.message : 'Could not authorize playback. Try again.');
      }).finally(() => {
        if (playbackRequest.current !== request) return;
        playbackRequest.current = null;
        setAuthorizing(false);
      });
      return;
    }
    if (!audio || !resolvedAudioSrc) {
      if (!offline) onRecordNewAudio?.();
      return;
    }
    if (isCurrentlyPlaying) {
      pendingPlay.current = null;
      audio.pause();
      onPause();
      return;
    }
    setAudioError(null);
    attemptedFallback.current = false;
    if (audio.error) audio.load();
    startPlayback(audio);
    onPlay();
  };

  // Direct upload of an MP3 file (e.g. from the laptop to fix missing track)
  const handleUploadTrackDirectly = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !onAudioUrlUpdated || isUploadingCloudRef.current) return;
    isUploadingCloudRef.current = true;
    setIsUploadingCloud(true);
    setAudioError(null);

    try {
      const res = await uploadFile(file, id);
      if (res?.url) {
        await onAudioUrlUpdated(res.url);
        setAudioError(null);
      }
    } catch (err: any) {
      console.error('Direct audio upload error:', err);
      setAudioError(`Upload failed: ${err?.message || 'Network error'}`);
    } finally {
      isUploadingCloudRef.current = false;
      setIsUploadingCloud(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Check / retry cloud sync
  const handleRetrySync = async () => {
    setIsCheckingSync(true);
    const raw = (audioUrl || '').trim();
    const targetId = raw.replace(/^indexeddb:/, '').replace(/^firestore:media:/, '');

    try {
      const stored = await getAudioFromStorage(targetId, id);
      if (stored) {
        setResolvedAudioSrc(stored);
        setAudioError(null);
        if (onAudioUrlUpdated) {
          setIsUploadingCloud(true);
          const cloudUrl = await syncLocalAudioToCloud(targetId, performerName, id);
          if (cloudUrl) {
            await onAudioUrlUpdated(cloudUrl);
          } else {
            setAudioError('Could not sync the recording. Your local copy is still available.');
          }
        }
      } else {
        setAudioError('Saved audio recording not found on this device');
      }
    } catch (error) {
      setAudioError(error instanceof Error ? error.message : 'Could not save the synced recording. Try again.');
    } finally {
      setIsUploadingCloud(false);
      setIsCheckingSync(false);
    }
  };

  // Scrubber scrubbing calculations
  const calculateScrubPosition = useCallback(
    (clientX: number) => {
      if (!progressBarRef.current || !duration) return 0;
      const rect = progressBarRef.current.getBoundingClientRect();
      const clickX = clientX - rect.left;
      const pct = Math.max(0, Math.min(1, clickX / rect.width));
      return pct * duration;
    },
    [duration]
  );

  function seekTo(time: number) {
    setCurrentTime(time);
    if (audioRef.current) audioRef.current.currentTime = time;
    else pendingSeek.current = time;
  }

  const canSeek = duration > 0 && (Boolean(resolvedAudioSrc) || (privateRecording && !offline));

  const handleProgressBarMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!canSeek) return;

    isDraggingRef.current = true;
    setIsDragging(true);

    seekTo(calculateScrubPosition(e.clientX));

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (!isDraggingRef.current) return;
      seekTo(calculateScrubPosition(moveEvent.clientX));
    };

    const handleMouseUp = () => {
      isDraggingRef.current = false;
      setIsDragging(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleProgressBarTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!canSeek) return;

    isDraggingRef.current = true;
    setIsDragging(true);

    seekTo(calculateScrubPosition(e.touches[0].clientX));

    const handleTouchMove = (moveEvent: TouchEvent) => {
      if (!isDraggingRef.current) return;
      seekTo(calculateScrubPosition(moveEvent.touches[0].clientX));
    };

    const handleTouchEnd = () => {
      isDraggingRef.current = false;
      setIsDragging(false);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };

    window.addEventListener('touchmove', handleTouchMove);
    window.addEventListener('touchend', handleTouchEnd);
  };

  // Badge background coloring
  const getBadgeStyle = (_label: string) =>
    badgeCategory === 'plus_one'
      ? 'bg-amber-400 text-amber-950 border-amber-400'
      : badgeCategory === 'minus_one'
      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 border-slate-900 dark:border-slate-100'
      : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700';

  const compactBadgeLabel = (() => {
    const normalized = badgeLabel.trim().toLowerCase();
    if (normalized.startsWith('soprano')) return 'S';
    if (normalized.startsWith('alto')) return 'A';
    if (normalized.startsWith('tenor')) return 'T';
    if (normalized.startsWith('bass')) return 'B';
    if (badgeCategory === 'plus_one') return '+1';
    if (badgeCategory === 'minus_one') return '−1';
    return badgeLabel.trim().slice(0, 2).toUpperCase();
  })();

  // External link opener
  const handleOpenExternal = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (audioUrl) {
      window.open(audioUrl, '_blank', 'noopener,noreferrer');
    }
  };

  async function handleOfflineDownload(event: React.MouseEvent) {
    event.stopPropagation();
    setIsMenuOpen(false);
    if (!downloadContext || downloadLock.current || (!localAudio && ((!resolvedAudioSrc && !privateRecording) || offline))) return;
    downloadLock.current = true;
    setDownloadBusy(true);
    setDownloadState('');
    try {
      if (localAudio) {
        if (isCurrentlyPlaying) onPause();
        await removePracticeDownload(localAudio.path);
        setLocalAudio(null);
      } else {
        const source = privateRecording ? await getMediaPlaybackUrl(audioUrl) : resolvedAudioSrc;
        setLocalAudio(await downloadPracticeTrack(downloadContext, source));
      }
    } catch (error) {
      recordDiagnostic('offline-download', error);
      setDownloadState(localAudio ? 'Could not remove download.' : 'Could not download audio. Try again.');
    } finally {
      downloadLock.current = false;
      setDownloadBusy(false);
    }
  }

  // Download local audio file
  const handleDownloadAudio = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsMenuOpen(false);
    if (!resolvedAudioSrc) return;

    try {
      const a = document.createElement('a');
      a.href = resolvedAudioSrc;
      a.download = `${performerName.replace(/\s+/g, '_')}_${badgeLabel}.mp3`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err) {
      console.warn('Could not trigger direct download:', err);
    }
  };

  const hasDuration = duration > 0;
  const progressPercent = hasDuration ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const trackTime = hasDuration ? formatTime(duration) : currentTime > 0 ? formatTime(currentTime) : '--:--';
  const trackTimeLabel = hasDuration ? 'Track duration' : currentTime > 0 ? 'Elapsed time' : 'Loading or unavailable duration';
  const hasAudioSource = Boolean(resolvedAudioSrc || (audioUrl && audioUrl.trim()));
  const waveformBars = Array.from({ length: 36 }, (_, index) => {
    const seed = `${id}:${badgeLabel}`.charCodeAt(index % `${id}:${badgeLabel}`.length);
    return 5 + ((seed * (index + 3)) % 18);
  });

  return (
    <div
      ref={rowRef}
      id={`practice-track-${id}`}
      className={`relative rounded-lg px-1.5 py-1.5 transition-colors duration-150 ${
        isCurrentlyPlaying
          ? 'bg-amber-50 dark:bg-amber-950/20'
          : 'bg-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'
      }`}
    >
      {uploadPhase && <TrackUploadStatus phase={uploadPhase} onCancel={cancelUpload} />}
      {isUploadingCloud && !uploadPhase && <p role="status" className="text-xs">Saving attachment…</p>}
      {/* Hidden file input for laptop/desktop direct MP3 upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.aac"
        className="hidden"
        onChange={handleUploadTrackDirectly}
      />

      {/* One-line mixer: tap the badge to play, tap the waveform to seek. */}
      <div className="flex min-h-10 items-center gap-2">
        <div className="shrink-0">
          <button
            type="button"
            onClick={handleTogglePlay}
            disabled={isUploadingCloud || authorizing || (offline && !localAudio)}
            aria-label={`${isCurrentlyPlaying ? 'Pause' : 'Play'} ${badgeLabel} track`}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border text-xs font-black uppercase ${getBadgeStyle(
              badgeLabel
            )} transition-transform active:scale-95 disabled:cursor-wait disabled:opacity-60 ${
              isCurrentlyPlaying ? 'ring-2 ring-amber-400 ring-offset-1 dark:ring-offset-slate-900' : ''
            }`}
            title={performerName}
          >
            {isCurrentlyPlaying ? <Pause className="h-3.5 w-3.5 fill-current" /> : compactBadgeLabel}
          </button>
        </div>

        <div
          ref={progressBarRef}
          onMouseDown={handleProgressBarMouseDown}
          onTouchStart={handleProgressBarTouchStart}
          className="flex h-8 min-w-0 flex-1 cursor-pointer items-center gap-[2px] overflow-hidden px-0.5"
          role="slider"
          aria-label={`Seek ${badgeLabel} track`}
          aria-valuenow={hasDuration ? Math.min(currentTime, duration) : 0}
          aria-valuemin={0}
          aria-valuemax={duration}
          aria-disabled={!hasDuration}
          tabIndex={hasDuration ? 0 : -1}
        >
          {waveformBars.map((height, index) => (
            <span
              key={index}
              aria-hidden="true"
              className={`min-w-[2px] flex-1 rounded-full transition-colors ${
                index / waveformBars.length <= progressPercent / 100
                  ? 'bg-amber-500'
                  : 'bg-slate-300 dark:bg-slate-600'
              }`}
              style={{ height: `${height}px` }}
            />
          ))}
        </div>

        <span className="w-9 shrink-0 text-right font-mono text-[9px] text-slate-400" title={trackTimeLabel}>
          {trackTime}
        </span>

        <div className="flex shrink-0 items-center">
          {localAudio && <Download className="mr-1 h-3 w-3 text-emerald-500" aria-label="Downloaded for offline playback" />}
          {downloadBusy && <Loader2 className="mr-1 h-3 w-3 animate-spin" aria-label="Downloading audio" />}
          {/* 3-Dots Dropdown Menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              id={`track-menu-btn-${id}`}
              onClick={(e) => {
                e.stopPropagation();
                setIsMenuOpen(!isMenuOpen);
              }}
              aria-label="Track options"
              aria-expanded={isMenuOpen}
              className="h-9 w-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {/* Dropdown Popover */}
            {isMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-52 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                {!offline && isWebUrl && audioUrl && (
                  <button
                    type="button"
                    onClick={(e) => {
                      setIsMenuOpen(false);
                      handleOpenExternal(e);
                    }}
                    className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Link in New Tab</span>
                  </button>
                )}

                {/* Initial upload only. Existing recordings are intentionally not replaceable here. */}
                {!offline && onAudioUrlUpdated && !hasAudioSource && <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMenuOpen(false);
                    fileInputRef.current?.click();
                  }}
                  className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 hover:text-emerald-700 dark:hover:text-emerald-300 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Upload Audio File</span>
                </button>}

                {/* If audio is in local IndexedDB, offer manual Cloud Sync */}
                {!offline && onAudioUrlUpdated && !localAudio && isIndexedDb && resolvedAudioSrc && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMenuOpen(false);
                      handleRetrySync();
                    }}
                    className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/30 hover:text-blue-700 dark:hover:text-blue-300 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Cloud className="w-3.5 h-3.5 text-blue-500" />
                    <span>Sync to Cloud Now</span>
                  </button>
                )}

                {onRecordNewAudio && !hasAudioSource && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsMenuOpen(false);
                      onRecordNewAudio();
                    }}
                    className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Mic className="w-3.5 h-3.5 text-rose-500" />
                    <span>Record Voice Audio</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsLooping(!isLooping);
                    setIsMenuOpen(false);
                  }}
                  className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Repeat className={`w-3.5 h-3.5 ${isLooping ? 'text-emerald-500' : 'text-slate-500'}`} />
                  <span>{isLooping ? 'Turn Repeat Off' : 'Repeat Track'}</span>
                </button>

                {onEdit && <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMenuOpen(false);
                    onEdit();
                  }}
                  className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Pencil className="w-3.5 h-3.5 text-slate-500" />
                  <span>Edit Details</span>
                </button>}

                {downloadContext && (localAudio || (!offline && (resolvedAudioSrc || privateRecording))) && (
                  <button type="button" disabled={downloadBusy} onClick={handleOfflineDownload}
                    className="w-full px-3.5 py-1.5 text-left text-xs font-semibold flex items-center gap-2 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50">
                    <Download className="w-3.5 h-3.5" />
                    <span>{localAudio ? 'Remove Download' : 'Download for Offline'}</span>
                  </button>
                )}

                {!downloadContext && hasAudioSource && !isWebUrl && !privateRecording && (
                  <button
                    type="button"
                    onClick={handleDownloadAudio}
                    className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer transition-colors"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500" />
                    <span>Download Audio</span>
                  </button>
                )}

                {onDelete && <>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setIsMenuOpen(false);
                    onDelete();
                  }}
                  className="w-full px-3.5 py-1.5 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Part</span>
                </button></>}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="ml-11">
        {downloadState && <p role="status" className="text-xs text-rose-500">{downloadState}</p>}
        {offline && !localAudio && <p className="text-xs text-slate-500">{performerName} · Not downloaded</p>}
        {/* Audio Missing on Current Device (e.g. Phone -> Laptop sync pending) */}
        {audioError === 'Saved audio recording not found on this device' ? (
          <div className="mt-1.5 p-2 rounded-lg bg-sky-500/10 border border-sky-500/25 text-slate-800 dark:text-slate-200 text-xs space-y-1.5">
            <div className="flex items-start gap-1.5">
              <AlertCircle className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
              <div className="leading-snug">
                <span className="font-bold text-sky-700 dark:text-sky-400">
                  Audio saved on original device (Phone):
                </span>{' '}
                <span className="text-slate-600 dark:text-slate-300">
                  This track was saved locally on your phone and hasn't finished syncing to Cloud. Opening the app on that phone will auto-sync it to Cloud.
                </span>
              </div>
            </div>
            {!offline && onAudioUrlUpdated && <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-sky-500/20">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
                disabled={isUploadingCloud}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md cursor-pointer transition-colors shadow-xs"
              >
                {isUploadingCloud ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isUploadingCloud ? 'Uploading…' : 'Upload / Attach MP3 Here'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRetrySync();
                }}
                disabled={isCheckingSync || isUploadingCloud}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-md cursor-pointer transition-colors"
              >
                <RefreshCw className={`w-3 h-3 ${isCheckingSync ? 'animate-spin' : ''}`} />
                <span>Check Cloud Sync</span>
              </button>
            </div>}
          </div>
        ) : audioError ? (
          /* General error notice */
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-rose-500 dark:text-rose-400 pt-0.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{audioError}</span>
            </div>
            {isWebUrl && audioUrl && (
              <button
                type="button"
                onClick={handleOpenExternal}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300 underline cursor-pointer shrink-0"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open Link</span>
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
};
