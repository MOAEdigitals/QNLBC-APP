import { Capacitor } from '@capacitor/core';
import { downloadYoutubeMp3, youtubeMp3VideoId } from '../services/youtubeMp3';
import { downloadAttachmentAudio, isDownloadableAudio } from '../services/attachmentAudio';
import { trackDownloadName, trackLabels, trackSource } from '../utils/trackName';
import { AboutSong } from './AboutSong';
import { SuccessIcon, CopyIcon as Copy, LoadingIcon as Loader2 } from './AnimatedIcons';
import { copyWithFeedback } from '../services/clipboard';
import { formatFreeShowLyrics } from '../utils/freeShowLyrics';
import { SongCategorySheet } from './SongCategorySheet';
import { confirmAction, showAppMessage } from '../services/appDialogs';
import { SheetSelect } from './SheetSelect';
import { BottomSheet } from './BottomSheet';
import { getUpcomingSongSchedule } from '../utils/songSchedule';
import { scheduledSongMedia, type SongNavigationRequest } from '../utils/songMediaNavigation';
import { supabase } from '../supabase';
import { saveAppSettings } from '../services/supabaseData';
import { compareTracksFirst } from '../utils/songTracks';
import { isMissingLyrics } from '../utils/missingLyrics';
import { letterTargets, loadSongSort, saveSongSort, songGroupLabel, sortSongs, SONG_SORT_OPTIONS, type SongSortMode } from '../utils/songSort';
import { LetterStrip } from './LetterStrip';
import { useBackLayer } from '../hooks/useBackLayer';
import { LyricsScreenAwake } from './LyricsScreenAwake';
import { useHeaderSearch } from './HeaderSearch';
import { useSearchResultsScroll } from '../hooks/useSearchResultsScroll';
import { AutoGrowTextarea } from './AutoGrowTextarea';
import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useDeferredValue, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Song, Setlist, SongAttachment, AttachmentCategory } from '../types';
import { isPastDate, formatDateStr } from '../utils/dateUtils';
import { formatDuplicateTitle } from '../utils/storage';
import { uploadMediaToCloudStorage } from '../services/cloudMediaStorage';
import { useTrackUpload } from '../hooks/useTrackUpload';
import { TrackUploadStatus } from './TrackUploadStatus';
import { generateUUID, isUUID } from '../services/supabaseData';
import {
  Music,
  Plus,
  Search,
  BookOpen,
  ExternalLink,
  Paperclip,
  Trash2,
  Edit3,
  X,
  CalendarPlus,
  Type,
  Check,
  Link2,
  Volume2,
  ChevronDown,
  ChevronUp,
  MoreHorizontal,
  Download,
  Repeat,
  Sparkles,
  BookmarkCheck,
  Clock,
  AlertTriangle,
  Radio,
  Cloud,
  Tag,
  Filter,
  Star,
  Tv,
  Maximize2,
  ArrowLeft,
  ArrowUpDown,
} from 'lucide-react';
import { StagePrompterModal } from './StagePrompterModal';
import {
  searchSong,
  compareSongSearchResults,
  getSongUsageHistory,
  getSongUsageHistoryFromMap,
  buildSongUsageMap,
  SongUsageHistory,
} from '../utils/songSearch';
import { directMediaKind, getYouTubeEmbedUrl, isSameTrackLink, localRecordingId } from '../utils/mediaUtils';
import { isManagedMediaUrl } from '../services/r2Media';
import { ManagedMediaPlayer } from './ManagedMediaPlayer';
import { KeepReadingPlace } from './KeepReadingPlace';

export const VALID_SONG_CATEGORIES = ['Hymn', 'Special', 'Contemporary', 'Choir', 'Tagalog'] as const;
export type SongCategory = string;
const SONG_PAGE_SIZE = 80;
const NO_LYRICS_FILTER = 'no-lyrics';
// Songs kept above the letter jumped to, so scrolling up a little still shows what comes before it.
const SONGS_BEFORE_JUMP = 20;

export function getSongCategories(song: Song): SongCategory[] {
  if (Array.isArray(song.categories) && song.categories.length > 0) {
    return song.categories.filter((c): c is SongCategory =>
      typeof c === 'string' && c.trim().length > 0
    );
  }
  if (song.category && typeof song.category === 'string') {
    const parts = song.category.split(',').map((c) => c.trim());
    return parts.filter((c): c is SongCategory =>
      typeof c === 'string' && c.trim().length > 0
    );
  }
  return [];
}

function MinusOneCopyLink({ url, name }: { url: string; name: string }) {
  const link = url.trim();
  if (!/^https?:\/\/\S+$/i.test(link)) return null;

  return (
    <button
      type="button"
      aria-label={`Copy Minus One link for ${name}`}
      title="Copy Minus One link"
      onClick={(event) => {
        event.stopPropagation();
        void copyWithFeedback(link, 'Minus One link copied.');
      }}
      className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-lg text-blue-600 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400 dark:hover:bg-slate-700"
    >
      <Link2 aria-hidden="true" className="h-4 w-4" />
    </button>
  );
}

function SongExpansion({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);
  useLayoutEffect(() => {
    if (!open && !mounted) return;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    if (open) { setMounted(true); frame = requestAnimationFrame(() => setVisible(true)); }
    else { setVisible(false); timer = setTimeout(() => setMounted(false), 180); }
    return () => { cancelAnimationFrame(frame); if (timer) clearTimeout(timer); };
  }, [open]);
  return <div data-song-expansion data-expanded={open || undefined} aria-hidden={!open} inert={!open} className="grid transition-[grid-template-rows,opacity] duration-150 ease-in-out motion-reduce:transition-none" style={{gridTemplateRows:visible?'1fr':'0fr',opacity:visible?1:0}}><div className="min-h-0 overflow-hidden">{mounted ? children : null}</div></div>;
}

interface SongsTabProps {
  userId?: string;
  readOnly?: boolean;
  /** Account may add new items (Marius, Dec 14: no add buttons without Add access). */
  canAdd?: boolean;
  /** Account may edit songs: shows Add/Edit in About this song. */
  canEdit?: boolean;
  songs: Song[];
  canManageCategories?: boolean;
  setlists: Setlist[];
  onSaveSong: (song: Song) => Promise<Song>;
  onBatchSaveSongs?: (songs: Song[]) => void;
  onDeleteSong: (id: string) => void | Promise<boolean | void>;
  onAddSongToNewSetlist: (song: Song) => void;
  onAddSongToExistingUpcomingSetlist: (song: Song, targetSetlistId: string, part: 'sundaySchool' | 'worshipService') => void;
  initialSelectedSongId?: string | null;
  songNavigationTrigger?: SongNavigationRequest | null;
  onSongMediaConsumed?: (timestamp: number) => void;
  onClearInitialSelectedSongId?: () => void;
  collapseSignal?: number;
  returnSetlistId?: string | null;
  onBackToSetlist?: () => void;
  onFinishReadinessRepair?: () => void;
}

export const SongsTab: React.FC<SongsTabProps> = ({
  userId,
  readOnly = false,
  canAdd = true,
  canEdit = true,
  songs: persistedSongs,
  canManageCategories = false,
  setlists,
  onSaveSong,
  onBatchSaveSongs,
  onDeleteSong,
  onAddSongToNewSetlist,
  onAddSongToExistingUpcomingSetlist,
  initialSelectedSongId,
  songNavigationTrigger,
  onSongMediaConsumed,
  onClearInitialSelectedSongId,
  collapseSignal,
  returnSetlistId,
  onBackToSetlist,
  onFinishReadinessRepair,
}) => {
  const [starOverrides, setStarOverrides] = useState<Record<string, boolean>>({});
  const starWrites = useRef(new Map<string, { song: Song; desired: boolean }>());
  const songs = useMemo(() => persistedSongs.map(song => song.id in starOverrides
    ? { ...song, isStarred: starOverrides[song.id], starred: starOverrides[song.id] } : song), [persistedSongs, starOverrides]);
  const [selectedSongId, setSelectedSongId] = useState<string | null>(initialSelectedSongId || null);
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearchQuery = useDeferredValue(searchQuery);
  const scrollToSearchResults = useSearchResultsScroll(searchQuery, deferredSearchQuery);
  useHeaderSearch({ value: searchQuery, onChange: setSearchQuery, onOpen: scrollToSearchResults, placeholder: 'Search title, artist, or lyrics', label: 'Search songs' });
  const [visibleResultCount, setVisibleResultCount] = useState(SONG_PAGE_SIZE);
  const [firstVisibleResult, setFirstVisibleResult] = useState(0);
  const [sortMode, setSortMode] = useState<SongSortMode>(() => loadSongSort(userId));
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const categoryLock = useRef(false);
  const allCategories = useMemo(() => [...new Set([...VALID_SONG_CATEGORIES, ...customCategories, ...songs.flatMap(getSongCategories)])], [customCategories, songs]);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const { data, error } = await supabase.from('app_settings').select('value').like('key', 'song_category:%');
      if (active && !error) setCustomCategories((data || []).map(row => row.value).filter((value): value is string => typeof value === 'string'));
      if (active && error) setCategoryError('Could not load categories. Please reopen Songs to retry.');
    };
    void load();
    const channel = supabase.channel('song-category-settings').on('postgres_changes', { event: '*', schema: 'public', table: 'app_settings' }, () => { void load(); }).subscribe();
    return () => { active = false; void supabase.removeChannel(channel); };
  }, []);
  const createCategory = async () => {
    if (readOnly) return;
    const name = newCategory?.trim();
    if (!name || categoryLock.current) return;
    if (['all', 'starred', 'uncategorized', 'no lyrics', NO_LYRICS_FILTER, ...allCategories.map(value => value.toLowerCase())].includes(name.toLowerCase()) || name.includes(',')) {
      setCategoryError('Choose a new category name without commas.'); return;
    }
    categoryLock.current = true; setSavingCategory(true); setCategoryError('');
    try {
      await saveAppSettings(`song_category:${name.toLowerCase()}`, name);
      setCustomCategories(current => [...new Set([...current, name])]); setNewCategory(null);
    } catch (error) { setCategoryError(error instanceof Error ? error.message : 'Could not save category.'); }
    finally { categoryLock.current = false; setSavingCategory(false); }
  };
  const [isEditing, setIsEditing] = useState(false);
  const [editFocus, setEditFocus] = useState<'about' | 'lyrics' | null>(null);
  const [editingSong, setEditingSong] = useState<Partial<Song> | null>(null);
  const [isSavingSong, setIsSavingSong] = useState(false);
  const savingSongRef = useRef(false);

  // Category quick-picker popup state for song card
  const [categoryPickerSongId, setCategoryPickerSongId] = useState<string | null>(null);

  // 3-dot dropdown menu open state for song id
  const [openMenuSongId, setOpenMenuSongId] = useState<string | null>(null);

  // Repeat / Loop mode for audio & video player (resets on reload / sign out)
  const [isLooping, setIsLooping] = useState(false);

  // Background play mode for tracks & links to keep playing even when minimized
  const [isBgPlayEnabled, setIsBgPlayEnabled] = useState(false);

  // Fullscreen Stage Prompter Modal for Stage Worship Leaders
  const [isStagePrompterOpen, setIsStagePrompterOpen] = useState(false);
  const [stagePrompterSong, setStagePrompterSong] = useState<Song | null>(null);

  // In-card lyrics reading font level (0: 15px, 1: 18px, 2: 22px, 3: 28px)
  const [inCardFontSize, setInCardFontSize] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('worship_incard_font_size');
      if (saved !== null) {
        const idx = parseInt(saved, 10);
        if (!isNaN(idx) && idx >= 0 && idx <= 3) return idx;
      }
    } catch {}
    return 1; // Default to 18px (clean, easily legible)
  });

  useEffect(() => {
    try {
      if (!readOnly) localStorage.setItem('worship_incard_font_size', inCardFontSize.toString());
    } catch {}
  }, [inCardFontSize]);

  // Active playing media for the in-line player right after lyrics
  const [activeMedia, setActiveMedia] = useState<{
    id: string;
    name: string;
    url: string;
    type: 'link' | 'audio' | 'video' | 'image' | 'text' | 'file';
  } | null>(null);
  const pendingPlayerScroll = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (!activeMedia || !pendingPlayerScroll.current) return;
    const id = pendingPlayerScroll.current;
    pendingPlayerScroll.current = null;
    const frame = requestAnimationFrame(() => {
      const player = document.getElementById(`song-player-${id}`);
      if (!player) return;
      const headerHeight = document.querySelector('[data-app-header]')?.getBoundingClientRect().height || 56;
      window.scrollTo({ top: window.scrollY + player.getBoundingClientRect().top - headerHeight - 8, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeMedia]);

  // Background Audio / MediaSession integration when BG play is enabled
  useEffect(() => {
    if (!activeMedia) return;

    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeMedia.name || 'Worship Track',
        artist: 'Church Song Library',
        album: 'Worship Service Resources',
      });

      navigator.mediaSession.setActionHandler('play', () => {
        const audioEl = document.querySelector('audio') as HTMLAudioElement | null;
        const videoEl = document.querySelector('video') as HTMLVideoElement | null;
        if (audioEl) audioEl.play().catch(() => {});
        if (videoEl) videoEl.play().catch(() => {});
      });

      navigator.mediaSession.setActionHandler('pause', () => {
        const audioEl = document.querySelector('audio') as HTMLAudioElement | null;
        const videoEl = document.querySelector('video') as HTMLVideoElement | null;
        if (audioEl) audioEl.pause();
        if (videoEl) videoEl.pause();
      });
    }
  }, [activeMedia, isBgPlayEnabled]);

  // Add to Setlist Modal state
  const [isAddToSetlistOpen, setIsAddToSetlistOpen] = useState(false);
  const [targetSetlistId, setTargetSetlistId] = useState('');
  const [targetPart, setTargetPart] = useState<'sundaySchool' | 'worshipService'>('worshipService');
  const [addedNotice, setAddedNotice] = useState(false);
  const [copiedSongId, setCopiedSongId] = useState<string | null>(null);

  // Attachment adding modal state
  const [isAddingAttachment, setIsAddingAttachment] = useState(false);
  const [editingAttachmentId, setEditingAttachmentId] = useState<string | null>(null);
  const [openAttachmentMenuId, setOpenAttachmentMenuId] = useState<string | null>(null);
  const [attachmentMenuPosition, setAttachmentMenuPosition] = useState<React.CSSProperties>();
  const [attachmentCategory, setAttachmentCategory] = useState<AttachmentCategory>('minus_one');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentLinkOrData, setAttachmentLinkOrData] = useState('');
  const [attachmentType, setAttachmentType] = useState<'link' | 'audio' | 'video' | 'image' | 'text' | 'file'>('link');
  const [attachmentFileName, setAttachmentFileName] = useState('');
  const [attachmentError, setAttachmentError] = useState('');
  const [isSavingAttachment, setIsSavingAttachment] = useState(false);
  const savingAttachmentRef = useRef(false);
  const { uploadPhase, uploadFile, cancelUpload } = useTrackUpload();
  const isUploadingCloudMedia = Boolean(uploadPhase);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const expandedItemRef = useRef<HTMLDivElement>(null);

  // Scroll anchor reference for keeping tapped song header pinned in place on screen
  const scrollAnchorRef = useRef<{
    songId: string;
    initialScreenY: number;
  } | null>(null);

  // Precise Scroll Anchoring:
  // When a song is tapped while another song above it collapses, the document height above shrinks.
  // We capture the tapped song header's screen position before the state change and in useLayoutEffect
  // after the DOM updates, we adjust the scroll position by the exact difference (delta) so the tapped
  // song's header stays locked in the exact same screen position without jumping up or down.
  useLayoutEffect(() => {
    const anchor = scrollAnchorRef.current;
    if (!anchor) return;
    if (selectedSongId && selectedSongId !== anchor.songId) {
      scrollAnchorRef.current = null;
      return;
    }

    const headerEl = document.getElementById(`song-header-${anchor.songId}`);
    if (!headerEl) {
      scrollAnchorRef.current = null;
      return;
    }

    // Measure new position of the header after collapse of previous and expansion of current
    const currentScreenY = headerEl.getBoundingClientRect().top;
    const delta = currentScreenY - anchor.initialScreenY;

    const applyScrollCorrection = (offset: number) => {
      let scrollContainer: HTMLElement | null = null;
      let parent = headerEl.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const style = window.getComputedStyle(parent);
        if ((style.overflowY === 'auto' || style.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight) {
          scrollContainer = parent;
          break;
        }
        parent = parent.parentElement;
      }

      if (scrollContainer) {
        scrollContainer.scrollTop += offset;
      } else {
        const scroller = document.scrollingElement || document.documentElement || document.body;
        const currentTop = window.scrollY || scroller.scrollTop || 0;
        const newTop = Math.max(0, currentTop + offset);
        try {
          window.scrollTo({ top: newTop, behavior: 'instant' as ScrollBehavior });
        } catch {
          window.scrollTo(0, newTop);
        }
        if (scroller && scroller.scrollTop !== newTop) {
          scroller.scrollTop = newTop;
        }
      }
    };

    if (Math.abs(delta) > 0.5) {
      applyScrollCorrection(delta);
    }

    // Secondary verification on requestAnimationFrame to compensate for any micro-shifts
    let started: number | null = null;
    let rafId = 0;
    const trackAnchor = (time: number) => {
      if (started === null) started = time;
      const el = document.getElementById(`song-header-${anchor.songId}`);
      if (el) {
        const rafScreenY = el.getBoundingClientRect().top;
        const rafDelta = rafScreenY - anchor.initialScreenY;
        if (Math.abs(rafDelta) > 1) {
          applyScrollCorrection(rafDelta);
        }
      }
      if (typeof time === 'number' && time - started < 190) rafId = requestAnimationFrame(trackAnchor);
      else scrollAnchorRef.current = null;
    };
    rafId = requestAnimationFrame(trackAnchor);

    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [selectedSongId]);

  // Triggered when collapsing an open song (e.g. from footer tap or header toggle)
  const handleCollapseSong = () => {
    if (selectedSongId) {
      const header = document.getElementById(`song-header-${selectedSongId}`);
      if (header) scrollAnchorRef.current = { songId: selectedSongId, initialScreenY: header.getBoundingClientRect().top };
    }
    setSelectedSongId(null);
    setActiveMedia(null);
    setOpenMenuSongId(null);
    setCategoryPickerSongId(null);
    onClearInitialSelectedSongId?.();
  };

  // Capture outside interactions before cards can stop propagation.
  useEffect(() => {
    const handleOutsideActions = (event: Event) => {
      const target = event.target as Element | null;
      if (target?.closest('[data-song-actions]')?.getAttribute('data-song-actions') !== openMenuSongId) setOpenMenuSongId(null);
      if (target?.closest('[data-attachment-actions]')?.getAttribute('data-attachment-actions') !== openAttachmentMenuId) setOpenAttachmentMenuId(null);
      if (!target?.closest('.ui-bottom-sheet-backdrop') && target?.closest('[data-song-categories]')?.getAttribute('data-song-categories') !== categoryPickerSongId) setCategoryPickerSongId(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && (openMenuSongId || openAttachmentMenuId || categoryPickerSongId)) {
        event.stopPropagation(); event.preventDefault();
        setOpenMenuSongId(null); setOpenAttachmentMenuId(null); setCategoryPickerSongId(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsideActions, true);
    document.addEventListener('click', handleOutsideActions, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideActions, true);
      document.removeEventListener('click', handleOutsideActions, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [openMenuSongId, openAttachmentMenuId, categoryPickerSongId]);

  const lastProcessedSignalRef = useRef<number>(0);

  useEffect(() => {
    if (!openAttachmentMenuId) return;
    const close = () => setOpenAttachmentMenuId(null);
    window.addEventListener('resize', close);
    document.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('resize', close);
      document.removeEventListener('scroll', close, true);
    };
  }, [openAttachmentMenuId]);

  // Songs Tab Click Action: Pressing tab again collapses open song; pressing once more scrolls to top
  useEffect(() => {
    if (collapseSignal !== undefined && collapseSignal > 0 && collapseSignal !== lastProcessedSignalRef.current) {
      lastProcessedSignalRef.current = collapseSignal;

if (isEditing && !savingSongRef.current) {
        setIsEditing(false);
        setEditingSong(null);
        return;
      }
      if (isAddingAttachment) {
        setIsAddingAttachment(false);
        return;
      }
      if (isAddToSetlistOpen) {
        setIsAddToSetlistOpen(false);
        return;
      }

      // Step 1: If an expanded song is open, pressing the tab collapses it
      if (selectedSongId) {
        setSelectedSongId(null);
        setActiveMedia(null);
        setOpenMenuSongId(null);
        setCategoryPickerSongId(null);
        onClearInitialSelectedSongId?.();
        return;
      }

      // Step 2: Pressing once more after that scrolls back to the top of the song list
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [collapseSignal, selectedSongId, isEditing, isAddingAttachment, isAddToSetlistOpen, onClearInitialSelectedSongId]);

  useBackLayer(!isStagePrompterOpen && (isSortMenuOpen || !!openMenuSongId || isEditing || isAddingAttachment || isAddToSetlistOpen || !!selectedSongId), () => {
    if (isSortMenuOpen) setIsSortMenuOpen(false);
    else if (isEditing) { if (!savingSongRef.current) { setIsEditing(false); setEditingSong(null); } }
    else if (isAddingAttachment) { if (!isUploadingCloudMedia && !savingAttachmentRef.current) setIsAddingAttachment(false); }
    else if (isAddToSetlistOpen) setIsAddToSetlistOpen(false);
    else if (openAttachmentMenuId) setOpenAttachmentMenuId(null);
    else if (openMenuSongId) setOpenMenuSongId(null);
    else if (selectedSongId && returnSetlistId && onBackToSetlist) {
      // A song opened from an expanded setlist belongs to that stage flow.
      // Return to the same setlist instead of stopping at the collapsed song list.
      onClearInitialSelectedSongId?.();
      onBackToSetlist();
    }
    else { setSelectedSongId(null); setActiveMedia(null); setOpenMenuSongId(null); onClearInitialSelectedSongId?.(); }
  });
  // Instantly position the selected song card so its top outline/edge is right below the sticky header (no scroll transition)
  const alignSongCardBelowHeader = useCallback((targetSongId: string) => {
    const align = () => {
      const cardEl =
        (expandedItemRef.current && expandedItemRef.current.id === `song-card-${targetSongId}` ? expandedItemRef.current : null) ||
        document.getElementById(`song-card-${targetSongId}`);

      if (!cardEl) return false;

      const header = document.querySelector('header');
      const headerHeight = header ? header.getBoundingClientRect().height : 56;
      const cardRect = cardEl.getBoundingClientRect();
      const currentScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      const cardTopDoc = cardRect.top + currentScrollY;

      // Position the top outline/edge with an 8px offset right below the header
      const targetScrollY = Math.max(0, Math.round(cardTopDoc - headerHeight - 8));

      const scroller = document.scrollingElement || document.documentElement || document.body;
      try {
        window.scrollTo({ top: targetScrollY, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, targetScrollY);
      }
      if (scroller && scroller.scrollTop !== targetScrollY) {
        scroller.scrollTop = targetScrollY;
      }
      return true;
    };

    if (!align()) {
      requestAnimationFrame(() => {
        if (!align()) {
          requestAnimationFrame(() => {
            align();
          });
        }
      });
    } else {
      requestAnimationFrame(() => {
        align();
      });
    }
  }, []);

  const pendingInstantSongIdRef = useRef<string | null>(initialSelectedSongId || null);

  const revealSong = useCallback((songId: string) => {
    pendingInstantSongIdRef.current = songId;
    setCategoryFilter('all');
    setSearchQuery('');
    setSelectedSongId(songId);
  }, []);

  const openRequestedSong = useCallback((songId: string) => {
    revealSong(songId);
    alignSongCardBelowHeader(songId);
    // Already open, so nothing is left to position. A leftover request would pull the reader
    // back to the top of the song when the library next refreshes.
    if (expandedItemRef.current?.id === `song-card-${songId}`) pendingInstantSongIdRef.current = null;
  }, [revealSong, alignSongCardBelowHeader]);

  useEffect(() => {
    if (initialSelectedSongId) openRequestedSong(initialSelectedSongId);
  }, [initialSelectedSongId, openRequestedSong]);

  const handledNavigationRef = useRef<number | null>(null);
  useEffect(() => {
    // The same request comes back without its media link once playback starts; position the song only once.
    if (songNavigationTrigger?.songId && handledNavigationRef.current !== songNavigationTrigger.timestamp) {
      handledNavigationRef.current = songNavigationTrigger.timestamp;
      openRequestedSong(songNavigationTrigger.songId);
      if (songNavigationTrigger.mediaUrl) {
        const song = songs.find(item => item.id === songNavigationTrigger.songId);
        if (song) {
          pendingPlayerScroll.current = song.id;
          setActiveMedia(scheduledSongMedia(song, songNavigationTrigger.mediaUrl));
          onSongMediaConsumed?.(songNavigationTrigger.timestamp);
        }
      }
    }
  }, [songNavigationTrigger, openRequestedSong]);

  const handleCopySongRequest=useRef(0);
  const copyIndicatorTimer=useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(()=>()=>{if(copyIndicatorTimer.current)clearTimeout(copyIndicatorTimer.current)},[]);
  const handleCopySong = async (song: Song, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    const textToCopy = formatFreeShowLyrics(song.title, song.lyrics || '');
    const request=++handleCopySongRequest.current;
    setCopiedSongId(null);
    if (copyIndicatorTimer.current) clearTimeout(copyIndicatorTimer.current);
    if (!await copyWithFeedback(textToCopy, 'Song copied.')) return;
    if (request !== handleCopySongRequest.current) return;
    setCopiedSongId(song.id);
    if (copyIndicatorTimer.current) clearTimeout(copyIndicatorTimer.current);
    copyIndicatorTimer.current=setTimeout(() => setCopiedSongId(null),2500);
  };

  // Fast O(1) cached usage map
  const usageMap = useMemo(() => buildSongUsageMap(setlists), [setlists]);



  const sortedSongs = useMemo(
    () => sortSongs(songs, sortMode, song => getSongUsageHistoryFromMap(song.title, usageMap)),
    [songs, sortMode, usageMap],
  );

  // Category counts across library (multi-category compatible)
  const categoryCounts = useMemo(() => {
    let hymn = 0;
    let special = 0;
    let contemporary = 0;
    let choir = 0;
    let tagalog = 0;
    let uncategorized = 0;
    let starred = 0;
    let missingLyrics = 0;
    for (const s of songs) {
      const cats = getSongCategories(s);
      if (cats.includes('Hymn')) hymn++;
      if (cats.includes('Special')) special++;
      if (cats.includes('Contemporary')) contemporary++;
      if (cats.includes('Choir')) choir++;
      if (cats.includes('Tagalog')) tagalog++;
      if (cats.length === 0) uncategorized++;
      if (s.isStarred || (s as any).starred) starred++;
      if (isMissingLyrics(s)) missingLyrics++;
    }
    return { Hymn: hymn, Special: special, Contemporary: contemporary, Choir: choir, Tagalog: tagalog, uncategorized, starred, missingLyrics };
  }, [songs]);

  const categoryBarRef = useRef<HTMLDivElement>(null);
  const hasUncategorized = categoryCounts.uncategorized > 0;
  // A to-do list for members who can edit songs. Stays while it is open, so saving the last missing song does not hide the way back.
  const showMissingLyrics = canEdit && categoryCounts.missingLyrics > 0 || categoryFilter === NO_LYRICS_FILTER;
  useLayoutEffect(() => {
    const bar = categoryBarRef.current;
    if (!bar) return;

    let active = true;
    const fitCategories = () => {
      if (!active) return;
      bar.removeAttribute('data-wrap-labels');
      const buttons = Array.from(bar.children) as HTMLElement[];
      const naturalRows = new Set(buttons.map(button => button.offsetTop));
      if (naturalRows.size > 2 || buttons.some(button => button.offsetWidth > bar.clientWidth)) {
        bar.setAttribute('data-wrap-labels', '');
      }
    };

    fitCategories();
    let width = bar.getBoundingClientRect().width;
    const observer = new ResizeObserver(() => {
      const nextWidth = bar.getBoundingClientRect().width;
      if (nextWidth === width) return;
      width = nextWidth;
      fitCategories();
    });
    observer.observe(bar);
    void document.fonts?.ready.then(fitCategories);
    document.fonts?.addEventListener('loadingdone', fitCategories);
    window.addEventListener('resize', fitCategories);
    return () => {
      active = false;
      observer.disconnect();
      document.fonts?.removeEventListener('loadingdone', fitCategories);
      window.removeEventListener('resize', fitCategories);
    };
  }, [allCategories, hasUncategorized]);

  // Category Filtered Songs (multi-category compatible)
  const categoryFilteredSongs = useMemo(() => {
    if (categoryFilter === 'all') return sortedSongs;
    if (categoryFilter === 'Starred') {
      return sortedSongs.filter((s) => Boolean(s.isStarred || (s as any).starred));
    }
    if (categoryFilter === NO_LYRICS_FILTER) return sortedSongs.filter(isMissingLyrics);
    if (categoryFilter === 'uncategorized') {
      return sortedSongs.filter((s) => getSongCategories(s).length === 0);
    }
    return sortedSongs.filter((s) => getSongCategories(s).includes(categoryFilter as SongCategory));
  }, [sortedSongs, categoryFilter]);

  const songSearchResults = useMemo<Array<ReturnType<typeof searchSong> & { history: SongUsageHistory }>>(() => {
    if (!deferredSearchQuery.trim()) {
      return categoryFilteredSongs.map((song) => ({
        song,
        matches: true,
        score: 100,
        matchedField: 'none' as ReturnType<typeof searchSong>['matchedField'],
        lyricSnippet: undefined,
        history: getSongUsageHistoryFromMap(song.title, usageMap),
      }));
    }

    const results = categoryFilteredSongs
      .map((song) => {
        const searchRes = searchSong(song, deferredSearchQuery);
        const history = getSongUsageHistoryFromMap(song.title, usageMap);
        return {
          ...searchRes,
          history,
        };
      })
      .filter((r) => r.matches);

    // When actively searching, sort by search match relevance score descending
    results.sort((a, b) => compareSongSearchResults(a, b) || (sortMode === 'tracks-first' ? compareTracksFirst(a.song, b.song) : 0));
    return results;
  }, [categoryFilteredSongs, deferredSearchQuery, usageMap, sortMode]);

  useEffect(() => {
    setVisibleResultCount(SONG_PAGE_SIZE);
    setFirstVisibleResult(0);
  }, [deferredSearchQuery, categoryFilter, sortMode]);

  const visibleSongSearchResults = useMemo(() => {
    const visible = songSearchResults.slice(firstVisibleResult, firstVisibleResult + visibleResultCount);
    if (selectedSongId && !visible.some((result) => result.song.id === selectedSongId)) {
      const selectedResult = songSearchResults.find((result) => result.song.id === selectedSongId);
      if (selectedResult) visible.push(selectedResult);
    }
    return visible;
  }, [songSearchResults, firstVisibleResult, visibleResultCount, selectedSongId]);

  // A to Z beside the list. Jumping moves the rendered part of the list instead of adding every song before the letter.
  const isAlphabetical = (sortMode === 'alpha-asc' || sortMode === 'alpha-desc') && !deferredSearchQuery.trim();
  const hasLetterStrip = isAlphabetical && songSearchResults.length > 30;
  const letters = useMemo(
    () => hasLetterStrip ? letterTargets(songSearchResults.map(result => result.song.title), sortMode === 'alpha-desc') : [],
    [hasLetterStrip, songSearchResults, sortMode],
  );
  const [letterJump, setLetterJump] = useState<{ songId: string } | null>(null);
  const jumpToResult = (index: number) => {
    const target = songSearchResults[index];
    if (!target) return;
    if (index < firstVisibleResult || index >= firstVisibleResult + visibleResultCount - SONGS_BEFORE_JUMP) {
      setFirstVisibleResult(Math.max(0, index - SONGS_BEFORE_JUMP));
      setVisibleResultCount(SONG_PAGE_SIZE);
    }
    setLetterJump({ songId: target.song.id });
  };
  useLayoutEffect(() => {
    if (!letterJump) return;
    const card = document.getElementById(`song-card-${letterJump.songId}`);
    const target = card?.previousElementSibling?.hasAttribute('data-song-group') ? card.previousElementSibling : card;
    if (!target) return;
    const headerHeight = document.querySelector('[data-app-header]')?.getBoundingClientRect().height ?? 56;
    window.scrollTo({ top: Math.max(0, window.scrollY + target.getBoundingClientRect().top - headerHeight - 8), behavior: 'instant' });
  }, [letterJump]);

  // Earlier songs are added above the ones on screen, which must not move.
  const earlierAnchorRef = useRef<{ id: string; top: number } | null>(null);
  const showEarlierSongs = () => {
    const first = visibleSongSearchResults[0] && document.getElementById(`song-card-${visibleSongSearchResults[0].song.id}`);
    if (first) earlierAnchorRef.current = { id: first.id, top: first.getBoundingClientRect().top };
    const start = Math.max(0, firstVisibleResult - SONG_PAGE_SIZE);
    setVisibleResultCount(count => count + firstVisibleResult - start);
    setFirstVisibleResult(start);
  };
  useLayoutEffect(() => {
    const anchor = earlierAnchorRef.current;
    earlierAnchorRef.current = null;
    const card = anchor && document.getElementById(anchor.id);
    if (card) window.scrollBy({ top: card.getBoundingClientRect().top - anchor.top, behavior: 'instant' });
  }, [firstVisibleResult]);

  useLayoutEffect(() => {
    const songId = pendingInstantSongIdRef.current;
    if (!songId || songId !== selectedSongId || isEditing || deferredSearchQuery.trim()) return;
    if (expandedItemRef.current?.id !== `song-card-${songId}`) return;
    pendingInstantSongIdRef.current = null;
    alignSongCardBelowHeader(songId);
  }, [selectedSongId, visibleSongSearchResults, deferredSearchQuery, isEditing, alignSongCardBelowHeader]);

  const filteredSongs = useMemo(() => songSearchResults.map((r) => r.song), [songSearchResults]);

  const selectedSong = useMemo(() => songs.find((s) => s.id === selectedSongId), [songs, selectedSongId]);

  // Filter upcoming setlists that have not passed
  const upcomingSetlists = useMemo(() => {
    return setlists
      .filter((s) => !isPastDate(s.date))
      .sort((a, b) => a.date.localeCompare(b.date));
  }, [setlists]);

  const newestUpcomingSetlist = upcomingSetlists.length > 0 ? upcomingSetlists[0] : null;

  const handleStartCreateSong = () => {
    setEditFocus(null);
    setEditingSong({
      id: generateUUID(),
      title: '',
      artist: '',
      lyrics: '',
      attachments: [],
      updatedAt: new Date().toISOString(),
    });
    setIsEditing(true);
  };

  const handleStartEditSong = (song: Song, e?: React.MouseEvent, focus: 'about' | 'lyrics' | null = null) => {
    if (e) e.stopPropagation();
    setEditFocus(focus);
    setOpenMenuSongId(null);
    setEditingSong(JSON.parse(JSON.stringify(song)));
    setIsEditing(true);
  };

  const handleToggleStar = (song: Song, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (readOnly) return;
    const pending = starWrites.current.get(song.id);
    const nextVal = !(pending?.desired ?? Boolean(song.isStarred || song.starred));
    setStarOverrides(previous => ({ ...previous, [song.id]: nextVal }));
    if (pending) { pending.desired = nextVal; return; }
    const write = { song, desired: nextVal };
    starWrites.current.set(song.id, write);
    void (async () => {
      try {
        while (Boolean(write.song.isStarred || write.song.starred) !== write.desired) {
          const desired = write.desired;
          write.song = await onSaveSong({ ...write.song, isStarred: desired, starred: desired, updatedAt: new Date().toISOString() });
        }
      } catch { /* The save handler reports the failure; remove the optimistic state. */ }
      finally {
        starWrites.current.delete(song.id);
        setStarOverrides(previous => { const next = { ...previous }; delete next[song.id]; return next; });
      }
    })();
  };

  const handleSaveSongForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (readOnly) return;
    if (!editingSong || !editingSong.title?.trim() || savingSongRef.current) return;

    const formattedTitle = formatDuplicateTitle(editingSong.title.trim(), songs, editingSong.id);

    const isExistingSong = songs.some((s) => s.id === editingSong.id);
    const wasAlreadySelected = selectedSongId === editingSong.id;

    const finalSong: Song = {
      id: editingSong.id && isUUID(editingSong.id) ? editingSong.id : generateUUID(),
      revision: editingSong.revision,
      title: formattedTitle,
      artist: editingSong.artist,
      lyrics: editingSong.lyrics || '',
      about: editingSong.about,
      category: editingSong.category,
      categories: editingSong.categories,
      minusOneLink: editingSong.minusOneLink,
      attachments: editingSong.attachments || [],
      isThemeSong: editingSong.isThemeSong,
      isWelcomeSong: editingSong.isWelcomeSong,
      isClosingSong: editingSong.isClosingSong,
      isStarred: editingSong.isStarred,
      starred: (editingSong as any)?.starred,
      updatedAt: new Date().toISOString(),
    };

    savingSongRef.current = true;
    setIsSavingSong(true);
    let savedSong: Song;
    try {
      savedSong = await onSaveSong(finalSong);
    } catch {
      // The parent reports the database error. Keep the draft open for correction or retry.
      return;
    } finally {
      savingSongRef.current = false;
      setIsSavingSong(false);
    }
    setIsEditing(false);
    setEditingSong(null);
    if (!isExistingSong) {
      setActiveMedia(null);
      revealSong(savedSong.id);
    } else {
      // A song leaves the No lyrics list once it has lyrics, so it cannot stay open there.
      const leftList = categoryFilter === NO_LYRICS_FILTER && !isMissingLyrics(savedSong);
      setSelectedSongId(wasAlreadySelected && !leftList ? savedSong.id : null);
    }
  };

  const handleOpenAddAttachment = (category: AttachmentCategory = 'minus_one', e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setAttachmentError('');
    setEditingAttachmentId(null);
    setOpenAttachmentMenuId(null);
    setAttachmentCategory(category);
    setAttachmentName('');
    setAttachmentLinkOrData('');
    setAttachmentType('link');
    setAttachmentFileName('');
    setIsAddingAttachment(true);
  };

  const openedRepair = useRef<number | null>(null);
  const repairEditorWasOpen = useRef(false);
  useEffect(() => {
    const request = songNavigationTrigger;
    if (!request?.repair || readOnly || request.songId !== selectedSong?.id) return;
    if (openedRepair.current !== request.timestamp) {
      openedRepair.current = request.timestamp;
      repairEditorWasOpen.current = false;
      if (request.repair === 'lyrics') handleStartEditSong(selectedSong);
      else handleOpenAddAttachment('minus_one');
    } else if (isEditing || isAddingAttachment) {
      repairEditorWasOpen.current = true;
    } else if (repairEditorWasOpen.current) {
      repairEditorWasOpen.current = false;
      onFinishReadinessRepair?.();
    }
  }, [songNavigationTrigger, selectedSong, readOnly, isEditing, isAddingAttachment, onFinishReadinessRepair]);

  const handleOpenEditAttachment = (attachment: SongAttachment, e: React.MouseEvent) => {
    e.stopPropagation();
    setAttachmentError('');
    setEditingAttachmentId(attachment.id);
    setOpenAttachmentMenuId(null);
    setAttachmentCategory(attachment.category);
    setAttachmentName(trackSource(selectedSong?.title || '', attachment.name));
    setAttachmentLinkOrData(attachment.urlOrData || attachment.url || '');
    setAttachmentType(attachment.type);
    setAttachmentFileName('');
    setIsAddingAttachment(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file || isUploadingCloudMedia || savingAttachmentRef.current) return;
    setAttachmentError('');

    let detectedType: 'audio' | 'video' | 'file' = 'file';
    if (file.type.startsWith('audio/')) {
      detectedType = 'audio';
    } else if (file.type.startsWith('video/')) {
      detectedType = 'video';
    }

    const attId = editingAttachmentId || generateUUID();
    try {
      const uploadRes = await uploadFile(file, attId);
      if (!uploadRes) return;
      setAttachmentLinkOrData(uploadRes.url);
      setAttachmentType(detectedType);
      setAttachmentFileName(file.name);
      if (!attachmentName.trim()) {
        setAttachmentName(trackSource(selectedSong?.title || '', file.name.replace(/\.[^/.]+$/, '')));
      }
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Could not upload this track. Please try again.');
    }
  };

  const handleSaveAttachment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSong || !attachmentLinkOrData.trim() || isUploadingCloudMedia || savingAttachmentRef.current) return;
    savingAttachmentRef.current = true;
    setIsSavingAttachment(true);
    setAttachmentError('');

    try {
      // The name holds only the artist. Without one it is the song title, which older app versions can still show;
      // lists show "Minus One" or "Plus One" instead and downloads leave that part out.
      const finalName = trackSource(selectedSong.title, attachmentName) || selectedSong.title;

      const existingAttachment = editingAttachmentId
        ? (selectedSong.attachments || []).find(attachment => attachment.id === editingAttachmentId)
        : undefined;
      let finalUrl = attachmentLinkOrData.trim();
      const attId = existingAttachment?.id || generateUUID();
      if (finalUrl.startsWith('data:') && finalUrl !== (existingAttachment?.urlOrData || existingAttachment?.url)) {
        const res = await uploadMediaToCloudStorage(finalUrl, attId, finalName);
        finalUrl = res.url;
      }

      const newAtt: SongAttachment = {
        id: attId,
        name: finalName,
        category: attachmentCategory,
        type: attachmentType,
        urlOrData: finalUrl,
        createdAt: existingAttachment?.createdAt || new Date().toISOString().split('T')[0],
      };

      const updatedSong: Song = {
        ...selectedSong,
        attachments: existingAttachment
          ? (selectedSong.attachments || []).map(attachment => attachment.id === newAtt.id ? newAtt : attachment)
          : [...(selectedSong.attachments || []), newAtt],
        updatedAt: new Date().toISOString(),
      };

      await onSaveSong(updatedSong);
      setIsAddingAttachment(false);
      setEditingAttachmentId(null);
      if (!songNavigationTrigger?.repair) setActiveMedia({ id: newAtt.id, name: trackLabels(selectedSong.title, [newAtt])[0], url: newAtt.urlOrData, type: newAtt.type });
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Could not save this attachment. Please try again.');
    } finally {
      savingAttachmentRef.current = false;
      setIsSavingAttachment(false);
    }
  };

  const handleDeleteAttachment = (attId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenAttachmentMenuId(null);
    if (!selectedSong) return;
    const updated = (selectedSong.attachments || []).filter((a) => a.id !== attId);
    onSaveSong({ ...selectedSong, attachments: updated, updatedAt: new Date().toISOString() });
    if (activeMedia?.id === attId) {
      setActiveMedia(null);
    }
  };

  const [convertingTrack, setConvertingTrack] = useState<string | null>(null);
  const [readyDownload, setReadyDownload] = useState<{ id: string; href: string; filename: string } | null>(null);
  const conversion = useRef<AbortController | null>(null);
  useEffect(() => () => conversion.current?.abort(), []);
  useEffect(() => () => { if (readyDownload) URL.revokeObjectURL(readyDownload.href); }, [readyDownload]);

  async function convertTrack(attachment: SongAttachment, videoId?: string, songTitle = '') {
    if (conversion.current) return;
    const controller = new AbortController();
    conversion.current = controller;
    setOpenAttachmentMenuId(null);
    setReadyDownload(null);
    setConvertingTrack(attachment.id);
    try {
      const downloadName = trackDownloadName(songTitle, attachment);
      const file = videoId ? await downloadYoutubeMp3(videoId, downloadName, controller.signal) : await downloadAttachmentAudio(attachment, controller.signal, downloadName);
      if (controller.signal.aborted) {
        URL.revokeObjectURL(file.href);
        return;
      }
      if (Capacitor.isNativePlatform()) {
        // Android WebViews do not save blob links; hand the file to the native Save/Share sheet.
        const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
        const blob = await (await fetch(file.href)).blob();
        URL.revokeObjectURL(file.href);
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
          reader.onerror = reader.onabort = () => reject(new Error('Could not read the track.'));
          reader.readAsDataURL(blob);
        });
        const saved = await Filesystem.writeFile({ directory: Directory.Cache, path: `shared/${generateUUID()}/${file.filename}`, data, recursive: true });
        await Share.share({ title: file.filename, files: [saved.uri], dialogTitle: 'Save Minus One' });
        return;
      }
      setReadyDownload({ id: attachment.id, ...file });
      const link = document.createElement('a');
      link.href = file.href;
      link.download = file.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      if (!controller.signal.aborted) {
        const detail = error instanceof Error ? error.message : 'The conversion failed. Please try again.';
        void showAppMessage(`Could not download the MP3.\n\n${detail}`);
      }
    } finally {
      conversion.current = null;
      if (!controller.signal.aborted) setConvertingTrack(null);
    }
  }

  /** Minus One rows: uploaded tracks get a download button; YouTube and other web links keep the copy-link button. */
  const renderMinusOneLead = (attachment: SongAttachment, songTitle: string, label = attachment.name) => {
    if (!isDownloadableAudio(attachment)) {
      return <MinusOneCopyLink url={attachment.urlOrData || attachment.url || ''} name={label} />;
    }
    const busy = convertingTrack === attachment.id;
    return (
      <button
        type="button"
        aria-label={`Download ${label}`}
        title={busy ? 'Preparing download…' : 'Download Minus One'}
        disabled={!!convertingTrack}
        onClick={(event) => {
          event.stopPropagation();
          void convertTrack(attachment, undefined, songTitle);
        }}
        className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-lg text-blue-600 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default dark:text-blue-400 dark:hover:bg-slate-700"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" className="h-4 w-4" />}
      </button>
    );
  };

  const renderAttachmentActions = (attachment: SongAttachment, songTitle = '', label = attachment.name) => {
    const videoId = !Capacitor.isNativePlatform() && youtubeMp3VideoId(attachment.urlOrData || attachment.url || '');
    const audioFile = !videoId && isDownloadableAudio(attachment);
    const file = readyDownload?.id === attachment.id ? readyDownload : null;
    return (
    <div data-attachment-actions={attachment.id} className="relative shrink-0" onClick={(event) => event.stopPropagation()}>
      <button type="button" aria-expanded={openAttachmentMenuId === attachment.id} aria-label={`Actions for ${label}`} title={convertingTrack === attachment.id ? "Preparing MP3…" : "Track actions"} onClick={(event) => {
        event.stopPropagation();
        const anchor = event.currentTarget.getBoundingClientRect();
        const width = Math.min(176, window.innerWidth - 24);
        setAttachmentMenuPosition({
          width,
          left: Math.max(12, Math.min(anchor.right - width, window.innerWidth - width - 12)),
          ...(window.innerHeight - anchor.bottom >= 154 ? { top: anchor.bottom + 4 } : { bottom: window.innerHeight - anchor.top + 4 }),
        });
        setOpenAttachmentMenuId(current => current === attachment.id ? null : attachment.id);
      }} className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white">
        {convertingTrack === attachment.id ? <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-300" aria-hidden="true" /> : <MoreHorizontal className="h-4 w-4" />}
      </button>
      {convertingTrack === attachment.id && <span role="status" className="sr-only">Preparing MP3…</span>}
      {file && <a href={file.href} download={file.filename} aria-label="Save MP3" title="Save MP3" className="absolute right-full top-0 grid size-11 place-items-center rounded-lg text-blue-700 dark:text-blue-300">
        <Download className="size-4" aria-hidden="true" />
      </a>}
      {openAttachmentMenuId === attachment.id && createPortal(
        <div data-attachment-actions={attachment.id} style={attachmentMenuPosition} className="fixed z-[120] rounded-xl border border-slate-200 bg-white p-1 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {file ? <a href={file.href} download={file.filename} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"><Download className="size-4 shrink-0" aria-hidden="true" />Save MP3</a>
            : (videoId || audioFile) && <button type="button" disabled={!!convertingTrack} onClick={() => void convertTrack(attachment, videoId || undefined, songTitle)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"><Download className="size-4 shrink-0" aria-hidden="true" />Download MP3</button>}
          <button type="button" onClick={(event) => handleOpenEditAttachment(attachment, event)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"><Edit3 className="size-4 shrink-0" />Edit</button>
          <button type="button" onClick={(event) => handleDeleteAttachment(attachment.id, event)} className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"><Trash2 className="size-4 shrink-0" />Delete</button>
        </div>, document.body)}
    </div>
    );
  };

  const handleExecuteAddToSetlist = () => {
    if (!selectedSong) return;

    if (targetSetlistId === 'NEW') {
      onAddSongToNewSetlist(selectedSong);
      setIsAddToSetlistOpen(false);
    } else if (targetSetlistId) {
      onAddSongToExistingUpcomingSetlist(selectedSong, targetSetlistId, targetPart);
      setIsAddToSetlistOpen(false);
      setAddedNotice(true);
      setTimeout(() => setAddedNotice(false), 3000);
    }
  };

  return (
    <div data-read-only={readOnly || undefined} className="ui-revamp ui-screen songs-screen space-y-4 relative">
      <LyricsScreenAwake active={!!selectedSongId && !isStagePrompterOpen && !isEditing} />

      {addedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          <Check className="w-4 h-4 text-emerald-600" />
          <span>Song added to the selected upcoming setlist successfully!</span>
        </div>
      )}

      {/* Categories share the theme accent only when selected. */}
      <div ref={categoryBarRef} role="group" aria-label="Song categories" className="song-category-bar relative flex min-w-0 flex-wrap gap-1.5 py-1 text-xs">
        {[
          { value: 'all', label: 'All' },
          ...allCategories.map(value => ({ value, label: value === 'Hymn' ? 'Hymns' : value })),
          ...(hasUncategorized ? [{ value: 'uncategorized', label: 'Uncategorized' }] : []),
          { value: 'Starred', label: 'Starred' },
        ].map(({ value, label }) => (
          <button key={value} type="button" aria-pressed={categoryFilter === value}
            onClick={() => setCategoryFilter(value)}
            className="ui-category-pill flex min-h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 font-semibold transition-colors cursor-pointer select-none">
            {value === 'Starred' && <Star aria-hidden="true" className="size-3.5 shrink-0 text-yellow-400" fill="currentColor" />}
            <span>{label}</span>
          </button>
        ))}
      </div>

      {newCategory !== null && <form className="flex gap-2 items-center" onSubmit={event => { event.preventDefault(); void createCategory(); }}>
        <input aria-label="Category name" maxLength={40} autoComplete="off" value={newCategory} onChange={event => setNewCategory(event.target.value)} className="min-w-0 flex-1 border rounded-lg p-2 bg-transparent" />
        <button className="ui-primary" disabled={savingCategory || !newCategory.trim()}>{savingCategory ? 'Saving�' : 'Save'}</button>
        <button type="button" className="ui-secondary" disabled={savingCategory} onClick={() => setNewCategory(null)}>Cancel</button>
      </form>}
      {categoryError && <p role="alert" className="text-red-600">{categoryError}</p>}

      {/* Song list header with one compact sort menu */}
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
          {categoryFilter === 'all'
            ? 'All Songs'
            : categoryFilter === 'Starred'
            ? 'Starred Songs'
            : categoryFilter === NO_LYRICS_FILTER
            ? 'Songs without lyrics'
            : `${categoryFilter} Songs`} ({filteredSongs.length})
        </span>

        <div ref={sortMenuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setIsSortMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={isSortMenuOpen}
            data-library-sort
            aria-label={`Sort songs: ${SONG_SORT_OPTIONS.find(option => option.value === sortMode)?.label}`}
            style={{ minHeight: 0 }}
            className="relative max-w-[55vw] p-0 border-0 bg-transparent text-slate-500 dark:text-slate-400 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-500 before:absolute before:inset-x-0 before:-inset-y-2.5 before:content-['']"
          >
            <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {SONG_SORT_OPTIONS.find((option) => option.value === sortMode)?.label}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${isSortMenuOpen ? 'rotate-180' : ''}`} />
          </button>

          <BottomSheet open={isSortMenuOpen} title="Sort songs" onClose={() => setIsSortMenuOpen(false)}>
            <div
              role="menu"
              className="ui-sheet-options"
            >
              {SONG_SORT_OPTIONS.map((option, index) => (<React.Fragment key={option.value}>
                {option.group !== SONG_SORT_OPTIONS[index - 1]?.group && (
                  <p className="px-1 pb-1 pt-3 text-xs font-bold text-slate-500 first:pt-0 dark:text-slate-400">{option.group}</p>
                )}
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={sortMode === option.value}
                  data-sheet-focus={sortMode === option.value || undefined}
                  onClick={() => {
                    setSortMode(option.value);
                    saveSongSort(option.value, userId);
                    setIsSortMenuOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left text-sm transition-colors ${
                    sortMode === option.value
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{option.shortLabel}</span>
                  {sortMode === option.value && <Check className="w-4 h-4 shrink-0" />}
                </button>
              </React.Fragment>))}
              {showMissingLyrics && <>
                <p className="px-1 pb-1 pt-3 text-xs font-bold text-slate-500 dark:text-slate-400">Show only</p>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={categoryFilter === NO_LYRICS_FILTER}
                  onClick={() => {
                    setCategoryFilter(categoryFilter === NO_LYRICS_FILTER ? 'all' : NO_LYRICS_FILTER);
                    setIsSortMenuOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left text-sm transition-colors ${
                    categoryFilter === NO_LYRICS_FILTER
                      ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>No lyrics ({categoryCounts.missingLyrics})</span>
                  {categoryFilter === NO_LYRICS_FILTER && <Check className="w-4 h-4 shrink-0" />}
                </button>
              </>}
            </div>
          </BottomSheet>
        </div>
      </div>

      {/* Songs List with In-Place Accordion Expansion */}
      {songSearchResults.length === 0 ? (
        <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500">
          {categoryFilter === NO_LYRICS_FILTER && !searchQuery.trim()
            ? 'Every song has lyrics now.'
            : <>No songs found matching "{searchQuery}".</>}
        </div>
      ) : (
        <KeepReadingPlace songId={selectedSongId}><div className={`space-y-3 ${hasLetterStrip ? 'pr-2' : ''}`} style={{ overflowAnchor: 'none' }}>
          {hasLetterStrip && !selectedSongId && <LetterStrip letters={letters} onPick={jumpToResult} />}
          {firstVisibleResult > 0 && (
            <button type="button" onClick={showEarlierSongs}
              className="w-full py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
              Show earlier songs ({firstVisibleResult})
            </button>
          )}
          {visibleSongSearchResults.map((result, position) => {
            const { song, history, matchedField, lyricSnippet } = result;
            const isSelected = selectedSongId === song.id;
            const attachments = song.attachments || [];
            const plusOneList = attachments.filter((a) => a.category === 'plus_one');
            const minusOneList = attachments.filter((a) => a.category === 'minus_one' || !a.category);
            const hasLegacyMinusOne = Boolean(song.minusOneLink && !attachments.some((a) => isSameTrackLink(a.urlOrData || a.url, song.minusOneLink)));
            const totalTrackCount = attachments.length + (hasLegacyMinusOne ? 1 : 0);
            const hasAttachments = totalTrackCount > 0;
            const isMenuOpen = openMenuSongId === song.id;
            const upcomingSchedule = getUpcomingSongSchedule(song, setlists);
            const groupLabel = (entry?: typeof result) => entry && !deferredSearchQuery.trim()
              ? songGroupLabel(entry.song.title, entry.history.lastDate, sortMode) : null;
            const group = groupLabel(result);
            const startsGroup = group !== null && group !== groupLabel(visibleSongSearchResults[position - 1]);

            return (<React.Fragment key={song.id}>
              {startsGroup && <h3 data-song-group={group} className="px-1 pt-1 text-sm font-extrabold text-blue-700 dark:text-blue-300">{group}</h3>}
              <div
                id={`song-card-${song.id}`}
                ref={isSelected ? expandedItemRef : null}
                className={`rounded-2xl transition-colors border overflow-hidden ${
                  isSelected
                    ? 'bg-white dark:bg-slate-900 border-slate-900 dark:border-slate-100 ring-2 ring-slate-900 dark:ring-slate-100 shadow-md'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-600 shadow-xs'
                }`}
              >
                {/* Song Card Header (Tapping expands/collapses with scroll anchoring) */}
                <div
                  id={`song-header-${song.id}`}
                  onClick={(e) => {
                    if (isSelected) {
                      handleCollapseSong();
                    } else {
                      // Tapping a different song:
                      // Capture the tapped song header's current screen position before layout change
                      const headerEl = e.currentTarget;
                      const initialScreenY = headerEl.getBoundingClientRect().top;
                      scrollAnchorRef.current = {
                        songId: song.id,
                        initialScreenY,
                      };

                      // Collapse previously open container and expand tapped container
                      pendingInstantSongIdRef.current = null;
                      setSelectedSongId(song.id);
                      setActiveMedia(null);
                      setOpenMenuSongId(null);
                      setCategoryPickerSongId(null);
                    }
                  }}
                  className="p-4 flex items-center justify-between cursor-pointer select-none group"
                >
                  <div className="min-w-0 pr-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-slate-700 dark:group-hover:text-slate-200 transition-colors truncate">
                        {song.title}
                      </h4>

                      {/* Repetition Warning: Sung recently (within 14 days) */}
                      {history.isRecent && (
                        <span
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-400 border border-rose-200/60 dark:border-rose-800/60 shrink-0"
                          title={`Sung recently on ${history.formattedLastDate || 'recent date'}`}
                        >
                          <AlertTriangle className="w-2.5 h-2.5 text-rose-600 dark:text-rose-400" />
                          <span>Sung {history.relativeTimeAgo}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap mt-0.5">
                      {song.artist && <span className="truncate">{song.artist}</span>}
                      {song.artist && <span className="opacity-30">•</span>}
                      {sortMode === 'most-sung' && history.sungCount > 0 ? (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Sung {history.sungCount} {history.sungCount === 1 ? 'time' : 'times'}</span>
                      ) : upcomingSchedule ? (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Currently scheduled · {formatDateStr(upcomingSchedule.date)}</span>
                      ) : history.relativeTimeAgo ? (
                        <span className="text-slate-400 dark:text-slate-500 flex items-center gap-1 text-[11px]">
                          <Clock className="w-3 h-3" />Last sung: {sortMode === 'recently-sung' || sortMode === 'least-recently-sung' ? history.formattedLastDate : history.relativeTimeAgo}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 text-[11px]">Not scheduled yet</span>
                      )}
                    </div>

                    {/* Matched Lyric Snippet on Search */}
                    {matchedField === 'lyrics' && lyricSnippet && (
                      <div className="text-xs text-emerald-600 dark:text-emerald-400 italic mt-1 truncate max-w-md">
                        🎵 {lyricSnippet}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    {totalTrackCount > 0 && (
                      <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[10px] font-bold border border-slate-200 dark:border-slate-700 whitespace-nowrap">
                        {totalTrackCount} {totalTrackCount === 1 ? 'track' : 'tracks'}
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={readOnly} onClick={(e) => handleToggleStar(song, e)}
                      className={`p-2 rounded-xl transition-all cursor-pointer select-none ${
                        song.isStarred || (song as any).starred
                          ? 'text-yellow-400 hover:text-yellow-500 hover:bg-yellow-50/80 dark:hover:bg-yellow-950/30'
                          : 'text-slate-300 dark:text-slate-600 hover:text-yellow-400 dark:hover:text-yellow-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title={song.isStarred || (song as any).starred ? 'Starred (tap to unstar)' : 'Tap to star song'}
                      aria-label={song.isStarred || (song as any).starred ? 'Unstar song' : 'Star song'}
                      aria-pressed={Boolean(song.isStarred || song.starred)}
                    >
                      <Star
                        className={`w-5 h-5 transition-transform active:scale-125 ${
                          song.isStarred || (song as any).starred
                            ? 'fill-yellow-400 text-yellow-400'
                            : 'text-slate-300 dark:text-slate-600 hover:text-yellow-400 stroke-[1.75]'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* IN-LINE EXPANDED VIEW (When clicked directly in place!) */}
                {<SongExpansion open={isSelected}><div className="px-4 sm:px-6 pb-6 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-5">
                    {/* Action Bar (With Add to Setlist, Category Icon, Font Stepper, Stage View, and 3-dot menu) */}
                    {/* Tighter gaps on narrow phones keep every icon on one line. */}
                    <div className="-mx-1 sm:mx-0 flex items-center gap-1.5 sm:gap-2 pt-2">
                      <div className={`flex min-w-0 flex-wrap items-center gap-[3px] sm:gap-2 ${onBackToSetlist && returnSetlistId ? 'min-[410px]:gap-1.5' : 'min-[380px]:gap-1.5'}`}>
                        {onBackToSetlist && returnSetlistId && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onBackToSetlist();
                            }}
                            className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex shrink-0 items-center gap-1.5 shadow-xs transition-all cursor-pointer"
                            title="Back to Set List"
                            aria-label="Back to Set List"
                          >
                            <ArrowLeft className="w-4 h-4 stroke-[2.5]" />
                            <span className="hidden sm:inline">Back to Set List</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setTargetSetlistId(newestUpcomingSetlist ? newestUpcomingSetlist.id : 'NEW');
                            setIsAddToSetlistOpen(true);
                          }}
                          className="p-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex shrink-0 items-center justify-center shadow-xs hover:bg-slate-800 dark:hover:bg-white cursor-pointer"
                          disabled={readOnly} title="Add to Setlist"
                          aria-label="Add to Setlist"
                        >
                          <CalendarPlus className="w-4 h-4" />
                        </button>

                        {/* Category Button (Icon Only) */}
                        <div data-offline-write data-song-categories={song.id} className="relative" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setCategoryPickerSongId(categoryPickerSongId === song.id ? null : song.id)}
                            className="p-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 transition-colors cursor-pointer flex items-center justify-center shadow-2xs"
                            title={getSongCategories(song).length > 0 ? `Category: ${getSongCategories(song).join(', ')}` : "Set song category"}
                            aria-label="Set song category"
                          >
                            <Tag className="w-4 h-4 opacity-80" />
                          </button>

                          {!readOnly && categoryPickerSongId === song.id && <SongCategorySheet key={song.id} categories={allCategories} selected={getSongCategories(song)} onClose={() => setCategoryPickerSongId(null)} onSave={categories => onSaveSong({ ...song, categories, category: categories.length ? categories.join(', ') : undefined })} />}
                        </div>

                        {/* In-Card Font Stepper A- / A+ */}
                        <div role="group" aria-label="Lyrics text size" className="flex shrink-0 items-center overflow-hidden rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-2xs">
                          <button
                            type="button"
                            onClick={() => setInCardFontSize((prev) => Math.max(0, prev - 1))}
                            aria-disabled={inCardFontSize <= 0}
                            className="song-reading-control text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                            title={`Decrease font size (currently ${['15px', '18px', '22px', '28px'][inCardFontSize]})`}
                            aria-label="Decrease lyrics font size"
                          >
                            <span aria-hidden="true">A−</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setInCardFontSize((prev) => Math.min(3, prev + 1))}
                            aria-disabled={inCardFontSize >= 3}
                            className="song-reading-control text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                            title={`Increase font size (currently ${['15px', '18px', '22px', '28px'][inCardFontSize]})`}
                            aria-label="Increase lyrics font size"
                          >
                            <span aria-hidden="true">A+</span>
                          </button>
                        </div>

                        {/* Copy Song Title and Lyrics - Placed next to Fullscreen Stage View */}
                        <button
                          type="button"
                          onClick={(e) => handleCopySong(song, e)}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-400 dark:hover:border-slate-500 transition-colors shadow-2xs cursor-pointer flex items-center justify-center"
                          title="Copy Song Title and Lyrics"
                          aria-label="Copy Song Title and Lyrics"
                        >
                          {copiedSongId === song.id ? (
                            <SuccessIcon className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>

                        <AboutSong variant="icon" title={song.title} about={song.about} verseEnglish={song.aboutVerseEnglish} onEdit={canEdit && !readOnly ? () => handleStartEditSong(song, undefined, 'about') : undefined} />

                        {/* Stage Prompter / Fullscreen Stage View - One Icon Only */}
                        <button
                          type="button"
                          onClick={() => {
                            setStagePrompterSong(song);
                            setIsStagePrompterOpen(true);
                          }}
                          className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:text-sky-500 dark:hover:text-sky-400 hover:border-sky-300 dark:hover:border-sky-700 transition-colors shadow-2xs cursor-pointer flex items-center justify-center"
                          title="Stage Prompter / Fullscreen Stage View"
                          aria-label="Stage Prompter"
                        >
                          <Maximize2 className="w-4 h-4" />
                        </button>


                      </div>

                      {/* 3-Dot Menu Button (Anchored at the far right) */}
                      <div data-offline-write data-song-actions={song.id} className="relative ml-auto shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => setOpenMenuSongId(isMenuOpen ? null : song.id)}
                          className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-colors cursor-pointer"
                          title="Song Options"
                          aria-label="Song Options"
                          aria-expanded={isMenuOpen}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {/* 3-Dot Dropdown Menu Popover */}
                        {isMenuOpen && (
                          <div className="absolute right-0 top-full mt-1.5 w-56 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-xl py-1.5 z-40 space-y-0.5">
                            <button
                              type="button"
                              onClick={(e) => handleStartEditSong(song, e)}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit Song Details</span>
                            </button>

                            <button
                              type="button"
                              onClick={async (e) => {
                                e.stopPropagation();
                                setOpenMenuSongId(null);
                                if ((await confirmAction(`Remove "${song.title}" from Song Library?`))) {
                                  const card = document.getElementById(`song-card-${song.id}`);
                                  let removal: Animation | undefined;
                                  if (card?.animate && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
                                    const height = card.getBoundingClientRect().height;
                                    const marginBlockEnd = getComputedStyle(card).marginBlockEnd;
                                    try { removal = card.animate([{ height: height + 'px', opacity: 1, marginBlockEnd }, { height: '0px', opacity: 0, marginBlockEnd: '0px', borderTopWidth: '0px', borderBottomWidth: '0px' }], { duration: 160, easing: 'ease-in-out', fill: 'forwards' }); await removal.finished; } catch { /* Animation cancellation still permits deletion. */ }
                                  }
                                  if (await onDeleteSong(song.id) === false) { removal?.cancel(); return; }
                                  setSelectedSongId(null);
                                  onClearInitialSelectedSongId?.();
                                }
                              }}
                              className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete Song</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Lyrics Block */}
                    <div
                      data-open-lyrics={isSelected || undefined}
                      className={`border-t border-slate-200 dark:border-slate-700 pt-4 text-slate-900 dark:text-slate-100 whitespace-pre-wrap transition-all select-text font-sans font-medium ${
                        ['text-[15px] leading-relaxed', 'text-[18px] leading-relaxed', 'text-[22px] leading-relaxed', 'text-[28px] leading-relaxed'][inCardFontSize]
                      }`}
                    >
                      {song.lyrics || (
                        <span className="flex flex-col items-start gap-3 text-base">
                          <span className="text-slate-400 italic">No lyrics entered yet for this song.</span>
                          {canEdit && !readOnly && (
                            <button type="button" onClick={(e) => handleStartEditSong(song, e, 'lyrics')} className="ui-primary">
                              Add lyrics
                            </button>
                          )}
                        </span>
                      )}
                    </div>

                    {/* VIDEO / SOUND PLAYER (Placed right after the lyrics with Repeat / Loop button) */}
                    {activeMedia && !readOnly && (
                      <div id={`song-player-${song.id}`} className="p-4 rounded-2xl bg-slate-900 text-white dark:bg-slate-950 border border-slate-800 shadow-md space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                          <div className="flex items-center space-x-2 min-w-0">
                            <Volume2 className="w-4 h-4 text-sky-400 shrink-0 animate-pulse" />
                            <span className="text-xs font-bold truncate">
                              Playing: {activeMedia.name}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {/* BG Play toggle button for background playback when minimized */}
                            <button
                              type="button"
                              onClick={() => setIsBgPlayEnabled(!isBgPlayEnabled)}
                              className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                isBgPlayEnabled
                                  ? 'bg-emerald-500 text-white shadow-xs'
                                  : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                              }`}
                              title={
                                isBgPlayEnabled
                                  ? 'Background Play ON: Continues playing even when browser/tab is minimized'
                                  : 'Background Play OFF: Click to enable background audio playback'
                              }
                            >
                              <Radio className="w-3.5 h-3.5" />
                              <span className="text-[10px]">{isBgPlayEnabled ? 'BG Play ON' : 'BG Play'}</span>
                            </button>

                            {/* Repeat / Loop toggle button (Only for attached files, not web/youtube links) */}
                            {(activeMedia.type === 'audio' ||
                              activeMedia.type === 'video' ||
                              activeMedia.type === 'file' ||
                              activeMedia.url.startsWith('data:')) && (
                              <button
                                type="button"
                                onClick={() => setIsLooping(!isLooping)}
                                className={`p-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                                  isLooping
                                    ? 'bg-sky-500 text-white'
                                    : 'bg-slate-800 text-slate-400 hover:text-white hover:bg-slate-700'
                                }`}
                                title={isLooping ? 'Repeat Mode: ON (Looping enabled)' : 'Repeat Mode: OFF (Click to loop)'}
                              >
                                <Repeat className="w-3.5 h-3.5" />
                                <span className="text-[10px]">{isLooping ? 'Repeat ON' : 'Repeat'}</span>
                              </button>
                            )}

                            <button
                              onClick={() => setActiveMedia(null)}
                              className="text-slate-400 hover:text-white p-1 cursor-pointer ml-0.5"
                              title="Close Player"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* YouTube Embed Player */}
                        {(() => {
                          if (!activeMedia.url.trim()) return <p role="alert">This attachment has no recording link.</p>;
                          const ytEmbed = getYouTubeEmbedUrl(activeMedia.url);
                          if (ytEmbed) {
                            return (
                              <div className="aspect-video w-full rounded-xl overflow-hidden bg-black">
                                <iframe
                                  src={ytEmbed}
                                  title={activeMedia.name}
                                  className="w-full h-full border-0"
                                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                  allowFullScreen
                                />
                              </div>
                            );
                          }

                          const mediaKind = directMediaKind(activeMedia.url);
                          if (activeMedia.type === 'video' || mediaKind === 'video') {
                            return (
                              <ManagedMediaPlayer
                                kind="video"
                                source={activeMedia.url}
                                loop={isLooping}
                                className="w-full max-h-72 rounded-xl bg-black"
                              />
                            );
                          }

                          if (activeMedia.type === 'audio' || mediaKind === 'audio' || localRecordingId(activeMedia.url) || isManagedMediaUrl(activeMedia.url)) {
                            return (
                              <div className="p-2 bg-slate-800/80 rounded-xl">
                                <ManagedMediaPlayer kind="audio" source={activeMedia.url} loop={isLooping} className="w-full" />
                              </div>
                            );
                          }

                          // Other web links
                          return (
                            <div className="p-3 rounded-xl bg-slate-800/80 flex items-center justify-between text-xs">
                              <span className="truncate pr-2">{activeMedia.url}</span>
                              <a
                                href={activeMedia.url}
                                target="_blank"
                                rel="noreferrer"
                                className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-900 font-bold flex items-center gap-1 shrink-0 hover:bg-white"
                              >
                                <span>Open Link</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* Categorized Attachments (Plus One & Minus One) */}
                    {hasAttachments && !readOnly && (
                      <div className="space-y-4 pt-1">
                        {/* Plus One (+1) Section */}
                        {plusOneList.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
                              Plus One (+1)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {plusOneList.map((att, index) => {
                                const label = trackLabels(song.title, plusOneList)[index];
                                const isPlaying = activeMedia?.id === att.id;
                                return (
                                  <div
                                    key={att.id}
                                    onClick={() =>
                                      setActiveMedia({
                                        id: att.id,
                                        name: label,
                                        url: att.urlOrData || att.url || '',
                                        type: att.type,
                                      })
                                    }
                                    className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-2 transition-all ${
                                      isPlaying
                                        ? 'bg-slate-100 dark:bg-slate-800 border-slate-900 dark:border-slate-100 ring-1 ring-slate-900 dark:ring-slate-100'
                                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                                    }`}
                                  >
                                    <span className="min-w-0 truncate pl-2 text-xs font-bold text-slate-900 dark:text-white">
                                      {label}
                                    </span>

                                    {renderAttachmentActions(att, song.title, label)}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Minus One (-1) Section */}
                        {(minusOneList.length > 0 || hasLegacyMinusOne) && (
                          <div className="space-y-2">
                            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 block">
                              Minus One (-1)
                            </span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {hasLegacyMinusOne && (
                                <div
                                  onClick={() =>
                                    setActiveMedia({
                                      id: `legacy-${song.id}`,
                                      name: `${song.title} (Minus One Link)`,
                                      url: song.minusOneLink!,
                                      type: 'link',
                                    })
                                  }
                                  className="flex min-h-11 cursor-pointer items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 transition-all hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/60"
                                >
                                  {renderMinusOneLead({ id: `legacy-${song.id}`, name: 'Minus One Track', type: 'link', urlOrData: song.minusOneLink } as SongAttachment, song.title)}
                                  <span className="min-w-0 truncate text-xs font-bold text-slate-900 dark:text-white">
                                    Minus One Track
                                  </span>
                                </div>
                              )}

                              {minusOneList.map((att, index) => {
                                const label = trackLabels(song.title, minusOneList)[index];
                                const isPlaying = activeMedia?.id === att.id;
                                const url = att.urlOrData || att.url || '';
                                return (
                                  <div
                                    key={att.id}
                                    onClick={() =>
                                      setActiveMedia({
                                        id: att.id,
                                        name: label,
                                        url,
                                        type: att.type,
                                      })
                                    }
                                    className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-xl border px-2 transition-all ${
                                      isPlaying
                                        ? 'bg-slate-100 dark:bg-slate-800 border-slate-900 dark:border-slate-100 ring-1 ring-slate-900 dark:ring-slate-100'
                                        : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                                    }`}
                                  >
                                    <div className="flex min-w-0 items-center gap-1">
                                      {renderMinusOneLead(att, song.title, label)}
                                      <span className="min-w-0 truncate text-xs font-bold text-slate-900 dark:text-white">
                                        {label}
                                      </span>
                                    </div>

                                    {renderAttachmentActions(att, song.title, label)}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Song Card Footer (Attachment button) */}
                    <div
                      id={`song-footer-${song.id}`}
                      className="mt-4 pt-3 pb-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenAddAttachment('minus_one', e);
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/90 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-xs font-bold text-slate-800 dark:text-slate-200 transition-all cursor-pointer shadow-2xs"
                      >
                        <Plus className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                        <span>Add Attachment</span>
                      </button>
                    </div>
                  </div></SongExpansion>}
              </div>
            </React.Fragment>);
          })}
          {firstVisibleResult + visibleResultCount < songSearchResults.length && (
            <button
              type="button"
              onClick={() => setVisibleResultCount((count) => count + SONG_PAGE_SIZE)}
              className="w-full py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              Show more songs ({songSearchResults.length - firstVisibleResult - visibleResultCount} remaining)
            </button>
          )}
        </div></KeepReadingPlace>
      )}

      {/* MODAL 1: ADD TO SETLIST */}
      {!readOnly && isAddToSetlistOpen && selectedSong && (
        <div role="dialog" aria-modal="true" className="ui-form-screen fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <CalendarPlus className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                <span>Add "{selectedSong.title}" to Setlist</span>
              </h3>
              <button onClick={() => setIsAddToSetlistOpen(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="ui-modal-form">
              <div className="ui-form-body">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Select Target Setlist *
                </label>
                <SheetSelect
                  value={targetSetlistId}
                  onChange={(e) => setTargetSetlistId(e.target.value)}
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                >
                  {newestUpcomingSetlist && (
                    <option value={newestUpcomingSetlist.id}>
                      ★ Newest Upcoming: {formatDateStr(newestUpcomingSetlist.date, { showDayOfWeek: true })}
                    </option>
                  )}
                  {upcomingSetlists
                    .filter((s) => s.id !== newestUpcomingSetlist?.id)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {formatDateStr(s.date, { showDayOfWeek: true })} (Presider: {s.presider})
                      </option>
                    ))}
                  <option value="NEW">New setlist with this song</option>
                </SheetSelect>
              </div>

              {targetSetlistId !== 'NEW' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                      Service Part *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setTargetPart('sundaySchool')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                          targetPart === 'sundaySchool'
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Sunday School
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetPart('worshipService')}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                          targetPart === 'worshipService'
                            ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900'
                            : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Worship Service
                      </button>
                    </div>
                  </div>

                  <p className="text-[11px] text-slate-500">
                    Songs cannot be added to past setlists.
                  </p>
                </>
              )}

              </div>
              <div className="ui-form-actions flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsAddToSetlistOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleExecuteAddToSetlist}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-xs cursor-pointer"
                >
                  {targetSetlistId === 'NEW' ? 'Create New Setlist' : 'Add to Setlist'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD ATTACHMENT / TRACKS */}
      {!readOnly && isAddingAttachment && selectedSong && (
        <div role="dialog" aria-modal="true" className="ui-form-screen fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                <span>{editingAttachmentId ? 'Edit Track or Attachment' : 'Add Track or Attachment'}</span>
              </h3>
              <button type="button" onClick={() => { setIsAddingAttachment(false); setEditingAttachmentId(null); }}
                disabled={isUploadingCloudMedia || isSavingAttachment} aria-label="Close attachment editor" className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAttachment} autoComplete="off" data-form-type="other" className="ui-modal-form">
              <div className="ui-form-body">
              {attachmentError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{attachmentError}</p>}
              {/* Category Choice: Plus One vs. Minus One */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1.5">
                  Attachment Category *
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAttachmentCategory('plus_one')}
                    disabled={songNavigationTrigger?.repair === 'minus_one'}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                      attachmentCategory === 'plus_one'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Plus One (+1)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttachmentCategory('minus_one')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all text-center cursor-pointer ${
                      attachmentCategory === 'minus_one'
                        ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900 border-slate-900 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Minus One (-1)
                  </button>
                </div>
              </div>

              {/* Attachment Title */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Artist or source
                </label>
                <input
                  id="attachment-title-input"
                  name="media_track_title"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="sentences"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  value={attachmentName}
                  onChange={(e) => setAttachmentName(e.target.value)}
                  placeholder="Ministers Hub (blank if unknown)"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
                />
              </div>

              {/* Link Input Box with Attachment Icon on the farthest right */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Link or File *
                </label>
                <div className="relative flex items-center">
                  <input
                    id="attachment-link-input"
                    name="media_web_link"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    data-form-type="other"
                    data-lpignore="true"
                    required
                    value={attachmentFileName ? `Attached File: ${attachmentFileName}` : attachmentLinkOrData}
                    onChange={(e) => {
                      setAttachmentError('');
                      setAttachmentFileName('');
                      setAttachmentType(directMediaKind(e.target.value) ?? 'link');
                      setAttachmentLinkOrData(e.target.value);
                    }}
                    placeholder="Paste link"
                    disabled={isUploadingCloudMedia || isSavingAttachment}
                    className="w-full pr-10 pl-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white placeholder-slate-400"
                  />
                  {/* File Upload Trigger Icon at the farthest right */}
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingCloudMedia || isSavingAttachment}
                    className="absolute right-2 p-1.5 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    title="Attach an audio or video file from this device"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*,video/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </div>

                {uploadPhase && <TrackUploadStatus phase={uploadPhase} onCancel={cancelUpload} />}

                {/* Uploaded file status */}
                {!isUploadingCloudMedia && attachmentFileName && (
                  <div className="mt-2 p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                    <span className="truncate font-semibold flex items-center gap-1.5">
                      <Cloud className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="truncate">File uploaded: {attachmentFileName}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachmentLinkOrData('');
                        setAttachmentFileName('');
                      }}
                      className="text-emerald-700 hover:text-rose-600 ml-2 font-bold cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}

                <span className="text-[11px] text-slate-400 mt-1 block">
                  Paste a track link or attach a file.
                </span>
              </div>

              </div>
              <div className="ui-form-actions flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => { setIsAddingAttachment(false); setEditingAttachmentId(null); }}
                  disabled={isUploadingCloudMedia || isSavingAttachment}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-pointer disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploadingCloudMedia || isSavingAttachment || !attachmentLinkOrData.trim()}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {isUploadingCloudMedia || isSavingAttachment ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>{isSavingAttachment ? 'Saving…' : 'Uploading…'}</span>
                    </>
                  ) : (
                    <span>{editingAttachmentId ? 'Save Changes' : 'Save Attachment'}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: CREATE / EDIT SONG */}
      {isEditing && editingSong && (
        <div role="dialog" aria-modal="true" className="ui-form-screen fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 w-full max-w-xl rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden my-6">
            <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Music className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                <span>
                  {songs.some((s) => s.id === editingSong.id) ? 'Edit Song' : 'Add New Song to Library'}
                </span>
              </h3>
              <button type="button" disabled={isSavingSong} onClick={() => setIsEditing(false)} className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSongForm} autoComplete="off" data-form-type="other" className="ui-modal-form">
              <div className="ui-form-body">
              {/* Song Title (Required) */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  Song Title *
                </label>
                <input
                  id="song-title-input"
                  name="library_song_title"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="sentences"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  required
                  value={editingSong.title || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, title: e.target.value })}
                  placeholder="Enter song title"
                  className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white font-medium"
                />
              </div>

              <div>
                <label htmlFor="song-about-input" className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300 mb-1">
                  About this song
                </label>
                <AutoGrowTextarea
                  id="song-about-input"
                  autoFocus={editFocus === 'about'}
                  name="library_song_about"
                  autoComplete="off"
                  autoCapitalize="sentences"
                  data-form-type="other"
                  data-lpignore="true"
                  rows={3}
                  value={editingSong.about || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, about: e.target.value })}
                  placeholder="What it means, to share before singing"
                  className="min-h-20 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {/* Lyrics editor stays fully open while editing. */}
              <div>
                <div className="mb-1">
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                    Lyrics
                  </label>
                </div>
                <AutoGrowTextarea
                  id="song-lyrics-input"
                  autoFocus={editFocus === 'lyrics' || songNavigationTrigger?.repair === 'lyrics'}
                  name="library_song_lyrics"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="sentences"
                  spellCheck={false}
                  data-form-type="other"
                  data-lpignore="true"
                  rows={8}
                  value={editingSong.lyrics || ''}
                  onChange={(e) => setEditingSong({ ...editingSong, lyrics: e.target.value })}
                  placeholder="Enter lyrics"
                  className="min-h-48 w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              </div>
              <div className="ui-form-actions flex justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSavingSong}
                  onClick={() => setIsEditing(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={readOnly || isSavingSong}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold shadow-xs cursor-pointer"
                >
                  {isSavingSong ? 'Saving…' : 'Save Song'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}


      {/* Stage Prompter Modal for Stage Worship Leaders */}
      <StagePrompterModal
        userId={userId}
        readOnly={readOnly}
        isOpen={isStagePrompterOpen}
        onClose={() => setIsStagePrompterOpen(false)}
        song={stagePrompterSong}
      />

      {/* Floating Action Button (FAB) for New Song - Circular & anchored at lower-right */}
      {!readOnly && canAdd && !isEditing && !isStagePrompterOpen && (
        <button
          type="button"
          onClick={handleStartCreateSong}
          aria-label="New song"
          title="Add new song"
          className="app-fab fixed bottom-20 sm:bottom-22 right-4 sm:right-6 md:right-8 z-30 w-14 h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 active:scale-95 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 shadow-xl shadow-slate-900/30 dark:shadow-black/50 border border-slate-700/20 dark:border-slate-200/30 flex items-center justify-center transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white focus:ring-offset-2"
        >
          <Plus className="w-6 h-6 stroke-[2.5]" />
        </button>
      )}

    </div>
  );
};
