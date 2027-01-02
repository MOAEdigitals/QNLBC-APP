import { mergeSongSnapshot, newestSong } from './utils/songRevisions';
import { usePullToRefresh, refreshLocalScreens } from './hooks/usePullToRefresh';
import { PullToRefreshIndicator } from './components/PullToRefreshIndicator';
import { songTitleCase } from './utils/songTitleCase';
import { showAppMessage } from './services/appDialogs';
import { setParentOverride, useAppExitGuard } from './hooks/useAppExitGuard';
import { ExitConfirmation } from './components/ExitConfirmation';
import { flashWhenReady, setlistSongRows } from './utils/attentionFlash';
import { useAssignmentNotifications } from './hooks/useAssignmentNotifications';
import { useDirectoryAvatars } from './hooks/useDirectoryAvatars';
import { NotificationInbox } from './components/NotificationInbox';
import { completeNotifications, type AssignmentNotification, disableAssignmentPush, flushPendingPushRevocations, requestInitialPushPermission } from './services/assignmentNotifications';
import { SwipeNavigationProvider, SwipeTip } from './components/SwipeNavigation';
import { readSetlistShareId } from './utils/setlistSharing';
import { songResolver, linkSetlist, linkSongEntry, linkPracticeEntry } from './utils/linkedSongs';
import { setlistStageSongs } from './utils/setlistStageSongs';
import { initialAppTab } from './utils/tabNavigation';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App as NativeApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import type { SermonOutline } from './features/sermons/model';
import { loadSermons } from './features/sermons/data';
import { parseReference } from './features/bible/model';
import type { BibleOpenRequest } from './features/bible/notifications';
import type { BibleMode, BibleModeRequest } from './features/bible/BibleReader';
import type { SongNavigationRequest } from './utils/songMediaNavigation';
import { isBackLayerMounted, useBackLayer } from './hooks/useBackLayer';
import { canSeeTab } from './features/access/access';
import { swipeTabs } from './utils/swipeNavigation';
import React, { lazy, Suspense, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  UserAccount,
  AppTab,
  Setlist,
  SetlistSongItem,
  Song,
  BirthdayCelebrant,
  AnniversaryCelebrant,
  Visitor,
  SpecialNumberEntry,
  PracticeGroupEntry,
  ScheduleSongSaveOptions,
  ChoirEntry,
  DatabaseStatusInfo,
} from './types';
import { clearDeviceAuthSession, getDeviceAuthToken, getDeviceAuthUserId, isDeviceAuthStorageChange, isDeviceSessionBlocked, revokeDeviceAuthSession, supabase } from './supabase';
import { fetchActivities } from './features/activities/data';
import { androidSignedOut, clearOfflineLibrary, hasOfflineLibraryLease, isAndroidOfflineLibrary, readOfflineLibrary, SAVED_COPY_MAX_AGE, setAndroidSignedOut, writeOfflineLibrary, type OfflineLibrary } from './services/androidOfflineLibrary';
import {
  fetchSetlists,
  saveSetlist as supabaseSaveSetlist,
  saveSetlistOrder as supabaseSaveSetlistOrder,
  deleteSetlist as supabaseDeleteSetlist,
  fetchSongs,
  saveSong as supabaseSaveSong,
  deleteSong as supabaseDeleteSong,
  fetchSpecialNumbers,
  saveSpecialNumber as supabaseSaveSpecialNumber,
  deleteSpecialNumber as supabaseDeleteSpecialNumber,
  fetchChoirEntries,
  saveChoirEntry as supabaseSaveChoirEntry,
  deleteChoirEntry as supabaseDeleteChoirEntry,
  fetchPracticeEntries,
  createPracticeEntry as supabaseCreatePracticeEntry,
  updatePracticeEntry as supabaseUpdatePracticeEntry,
  deletePracticeEntry as supabaseDeletePracticeEntry,
  savePracticeVocalPart as supabaseSavePracticeVocalPart,
  savePracticeAttachment as supabaseSavePracticeAttachment,
  replacePracticeAudioUrl,
  formatSupabaseError,
  executeSoftDelete,
  fetchBirthdays,
  saveBirthday as supabaseSaveBirthday,
  deleteBirthday as supabaseDeleteBirthday,
  fetchAnniversaries,
  saveAnniversary as supabaseSaveAnniversary,
  deleteAnniversary as supabaseDeleteAnniversary,
  fetchVisitors,
  saveVisitor as supabaseSaveVisitor,
  deleteVisitor as supabaseDeleteVisitor,
  fetchMinistrySavedNames,
  saveMinistrySavedNames as supabaseSaveMinistrySavedNames,
  fetchAllProfiles,
  fetchCurrentUserProfile,
  subscribeSupabaseRealtime,
  getDatabaseConnectionStatus,
  generateUUID,
  isUUID,
} from './services/supabaseData';
import {
  cleanupLegacyStorage,
  loadTheme,
  saveTheme,
  upsertSongFromSpecialNumber,
  loadWelcomeSongs,
} from './utils/storage';
import { getNextSundayStr } from './utils/dateUtils';
import { Navbar } from './components/Navbar';
import { loadAppFont, applyAppFont, type AppFont } from './utils/appFont';
import { HeaderSearchProvider } from './components/HeaderSearch';
import { BottomNav } from './components/BottomNav';
import { ProfileHome } from './components/ProfileHome';
import { AuthScreen } from './components/AuthScreen';
import { recordDiagnostic } from './services/diagnostics';
import { FirestoreStatusModal } from './components/FirestoreStatusModal';
import { ChurchLogo } from './components/ChurchLogo';
import { X, CloudOff, Users } from 'lucide-react';
import { directMediaKind, isSameTrackLink } from './utils/mediaUtils';
import { isManagedMediaUrl } from './services/r2Media';

// Execute legacy storage purge immediately before any component lifecycle
cleanupLegacyStorage();

const SetlistsTab = lazy(() => import('./components/SetlistsTab').then((module) => ({ default: module.SetlistsTab })));
const RecognitionsTab = lazy(() => import('./components/RecognitionsTab').then((module) => ({ default: module.RecognitionsTab })));
const SpecialNumberTab = lazy(() => import('./components/SpecialNumberTab').then((module) => ({ default: module.SpecialNumberTab })));
const SongsTab = lazy(() => import('./components/SongsTab').then((module) => ({ default: module.SongsTab })));
const SermonOutlines = React.lazy(() => import('./features/sermons/SermonOutlines'));
const BibleReader = React.lazy(() => import('./features/bible/BibleReader'));
const Notepad = React.lazy(() => import('./features/notepad/Notepad'));
const MinistryHelps = React.lazy(() => import('./features/ministry/MinistryHelps'));
const SettingsTab = lazy(() => import('./components/SettingsTab').then((module) => ({ default: module.SettingsTab })));

function TabLoadingSkeleton() {
  return (
    <div role="status" aria-label="Loading section" className="space-y-3 animate-pulse">
      <div className="h-10 rounded-xl bg-slate-200/80 dark:bg-slate-800" />
      <div className="h-24 rounded-2xl bg-slate-100 dark:bg-slate-900" />
      <div className="h-20 rounded-2xl bg-slate-100 dark:bg-slate-900" />
    </div>
  );
}

export default function App() {
  useEffect(() => { void requestInitialPushPermission().catch(() => {}); }, []);
  // 1. Auth and Loading States
  const [currentUser, setCurrentUserState] = useState<UserAccount | null>(null);
  const currentAccountRef = useRef(currentUser);
  const signedInUserIdRef = useRef<string | null>(null);
  const accountEpoch = useRef(0);
  const authCheckRef = useRef(0);
  const verifiedAtRef = useRef(0);
  const [sessionNotice, setSessionNotice] = useState('');
  const setCurrentUser = useCallback((user: UserAccount | null) => {
    if (signedInUserIdRef.current !== (user?.id ?? null)) accountEpoch.current++;
    signedInUserIdRef.current = user?.id ?? null;
    currentAccountRef.current = user;
    setCurrentUserState(user);
  }, []);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const directoryAvatars = useDirectoryAvatars(currentUser?.id);
  const [isLoadingInitialData, setIsLoadingInitialData] = useState<boolean>(true);
  const [isLoadingCoreData, setIsLoadingCoreData] = useState(true);
  const coreLoadEpoch = useRef(0);
  const [offlineReadOnly, setOfflineReadOnly] = useState(false);
  const [offlineLibrary, setOfflineLibrary] = useState<OfflineLibrary | null>(null);
  const offlineText = offlineLibrary?.text;
  const offlineReadOnlyRef = useRef(false);
  const setReadOnly = useCallback((value: boolean) => {
    offlineReadOnlyRef.current = value;
    setOfflineReadOnly(value);
  }, []);
  // The screen shows the saved copy (it opens first, before the internet answers). It stays view-only until fresh
  // records replace it, because the copy leaves out audio and attachments that an edit would otherwise erase.
  const savedCopyShownRef = useRef(false);
  const savedCopyRefreshRef = useRef<(() => boolean) | null>(null);
  const signingOutRef = useRef(androidSignedOut() || isDeviceSessionBlocked());
  const captureAccountScope = useCallback(() => {
    const id = signedInUserIdRef.current;
    const epoch = accountEpoch.current;
    return () => !!id && signedInUserIdRef.current === id && accountEpoch.current === epoch &&
      !offlineReadOnlyRef.current && !signingOutRef.current;
  }, []);

  // Connection Status
  const [dbStatus, setDbStatus] = useState<DatabaseStatusInfo>(() =>
    getDatabaseConnectionStatus()
  );
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);

  // 2. Personal Display Preferences (Preserved)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme());
  const [appFont, setAppFont] = useState<AppFont>(loadAppFont);
  useEffect(() => { applyAppFont(appFont); }, [appFont]);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    if (Capacitor.isNativePlatform()) void SystemBars.setStyle({ style: theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
    saveTheme(theme);
    try { localStorage.removeItem('qnlbc_color_theme'); } catch {}
  }, [theme]);

  // Active Tab & Browser Navigation (Preserved)
  const [currentTab, setCurrentTab] = useState<AppTab>(() => readSetlistShareId(window.location.href, window.location.href) ? 'home' : initialAppTab(window.location.hash));

  const exitGuard = useAppExitGuard(currentTab, tab => setCurrentTab(tab as AppTab));
  const [isSettingsSectionOpen, setIsSettingsSectionOpen] = useState(false);
  const [outlinesSection, setOutlinesSection] = useState<'sermons' | 'bible'>('bible');
  const [bibleRequest, setBibleRequest] = useState<BibleOpenRequest | null>(null);
  const [bibleModeRequest, setBibleModeRequest] = useState<BibleModeRequest | null>(null);
  // The Bible screen on show, so the top bar reads "< My Study" or "< Topics" rather than "< Bible" (Marius, Dec 11).
  const [bibleMode, setBibleMode] = useState<BibleMode>('Reader');
  const [outlineOpenId, setOutlineOpenId] = useState<string | null>(null);
  // An outline opened from a Setlist returns to Setlists on Back, not to Profile.
  const [outlineFromSetlists, setOutlineFromSetlists] = useState(false);
  const hideMainHeader = currentTab === 'settings' && isSettingsSectionOpen;
  // One notification bell, top right on every bottom-bar tab and the Profile page; hidden on detail pages (Bible, Settings).
  // Profile tab: its own page first; Settings opens from the header gear as a separate page.
  const [profileView, setProfileView] = useState<'home' | 'settings' | 'helps'>('home');
  const [settingsStartSection, setSettingsStartSection] = useState<string | null>(null);
  const openSettingsPage = useCallback((section: string | null = null) => { setSettingsStartSection(section); setProfileView('settings'); }, []);
  useEffect(() => { if (currentTab !== 'settings') setProfileView('home'); }, [currentTab]);
  useEffect(() => { if (currentTab !== 'outlines') setOutlineFromSetlists(false); }, [currentTab]);
  useEffect(() => { setParentOverride('outlines', outlineFromSetlists ? 'home' : null); }, [outlineFromSetlists]);
  // Setlists or Schedules opened from Profile (Sunday checklist): Back returns to Profile, until another tab is opened.
  const [profileReturnTab, setProfileReturnTab] = useState<AppTab | null>(null);
  useEffect(() => { if (profileReturnTab && currentTab !== profileReturnTab) setProfileReturnTab(null); }, [currentTab, profileReturnTab]);
  useEffect(() => {
    if (!profileReturnTab) return;
    setParentOverride(profileReturnTab, 'settings');
    return () => setParentOverride(profileReturnTab, null);
  }, [profileReturnTab]);

  const tabHistoryRef = useRef<AppTab[]>([currentTab]);
  const hasActiveSubViewRef = useRef(false);
  const [collapseSignals, setCollapseSignals] = useState<Record<string, number>>({});
  useEffect(() => { setProfileView('home'); }, [collapseSignals.settings]);
  useBackLayer(currentTab === 'settings' && profileView === 'settings', () => setProfileView('home'));
  useBackLayer(currentTab === 'settings' && profileView === 'helps', () => setProfileView('home'));
  const [isPracticeDetailOpen, setIsPracticeDetailOpen] = useState(false);
  const [practiceCloseSignal, setPracticeCloseSignal] = useState(0);

  const handlePracticeDetailChange = useCallback((isOpen: boolean) => {
    setIsPracticeDetailOpen(isOpen);
    hasActiveSubViewRef.current = isOpen;
  }, []);



  // Deep linking and navigation helpers
  const [selectedSongIdForTab, setSelectedSongIdForTab] = useState<string | null>(null);
  const [songNavigationTrigger, setSongNavigationTrigger] = useState<SongNavigationRequest | null>(null);
  const [returnReadinessId, setReturnReadinessId] = useState<string | null>(null);
  const pendingSharedSetlist = useRef(readSetlistShareId(window.location.href, window.location.href));
  const [sharedLinkRequest, setSharedLinkRequest] = useState(0);
  const [sharedSetlistError, setSharedSetlistError] = useState('');
  const [initialSelectedSetlistId, setInitialSelectedSetlistId] = useState<string | null>(() => pendingSharedSetlist.current);
  // In-memory only: retained between tabs, reset by reload/reopening the app.
  const rememberedSetlists = useRef<{ ids: string[] } | null>(null);
  const outlineCache = useRef<{ userId: string; rows: SermonOutline[] } | null>(null);
  const [nativeSplashVisible, setNativeSplashVisible] = useState(() => Capacitor.isNativePlatform());
  useEffect(() => {
    if ((isLoadingInitialData && !exitGuard.isOpen) || !nativeSplashVisible) return;
    // Also reveal an exit prompt requested while the native launch splash is up.
    void SplashScreen.hide().catch(error => console.warn('Unable to hide launch splash', error))
      .finally(() => setNativeSplashVisible(false));
  }, [isLoadingInitialData, nativeSplashVisible, exitGuard.isOpen]);
  useEffect(() => {
    if (outlineCache.current?.userId !== currentUser?.id) outlineCache.current = null;
  }, [currentUser?.id]);
  const returnSetlistIdRef = useRef<string | null>(null);
  const savedSetlistScrollPosRef = useRef<{ setlistId: string; scrollY: number } | null>(null);
  const [setlistJourney, setSetlistJourney] = useState<{ setlistId: string; scrollY: number } | null>(null);
  useEffect(() => {
    try {
      sessionStorage.removeItem('nlbc_saved_setlist_id');
      sessionStorage.removeItem('nlbc_saved_setlist_scroll_y');
    } catch {}
  }, []);

  // 3. Shared Collections: MUST start strictly as empty arrays - no localStorage loaders!
  const [setlists, setSetlists] = useState<Setlist[]>([]);
  const [songs, setSongs] = useState<Song[]>([]);
  const [birthdays, setBirthdays] = useState<BirthdayCelebrant[]>([]);
  const [anniversaries, setAnniversaries] = useState<AnniversaryCelebrant[]>([]);
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [specialNumbers, setSpecialNumbers] = useState<SpecialNumberEntry[]>([]);
  const [choirEntries, setChoirEntries] = useState<ChoirEntry[]>([]);
  const [practiceEntries, setPracticeEntries] = useState<PracticeGroupEntry[]>([]);
  const resolveLibrarySong = useMemo(() => songResolver(songs), [songs]);
  const linkedSetlists = useMemo(() => setlists.map(entry => linkSetlist(entry, resolveLibrarySong)), [setlists, resolveLibrarySong]);
  const linkedSpecialNumbers = useMemo(() => (offlineReadOnly ? offlineText?.songNumbers ?? [] : specialNumbers).map(entry => linkSongEntry(entry, resolveLibrarySong)), [offlineReadOnly, offlineText, specialNumbers, resolveLibrarySong]);
  const linkedChoirEntries = useMemo(() => (offlineReadOnly ? offlineText?.choir ?? [] : choirEntries).map(entry => linkSongEntry(entry, resolveLibrarySong)), [offlineReadOnly, offlineText, choirEntries, resolveLibrarySong]);
  const linkedPracticeEntries = useMemo(() => (offlineReadOnly ? offlineText?.practice ?? [] : practiceEntries).map(entry => linkPracticeEntry(entry, resolveLibrarySong)), [offlineReadOnly, offlineText, practiceEntries, resolveLibrarySong]);

  const [savedNames, setSavedNames] = useState<string[]>([]);
  const [refreshError, setRefreshError] = useState('');
  const [failedSections, setFailedSections] = useState<Set<AppTab>>(() => new Set());
  const [retryingSection, setRetryingSection] = useState<AppTab | null>(null);
  const retryLock = useRef<symbol | null>(null);
  const updateSectionResult = (updates: [AppTab, boolean][]) => {
    if (updates.some(([, ok]) => !ok)) recordDiagnostic('data-refresh', { code: 'SECTION_READ_FAILED' });
    for (const [tab, ok] of updates) if (ok) loadedSectionsRef.current.add(tab);
    setFailedSections(previous => {
      const next = new Set(previous);
      for (const [tab, ok] of updates) {
        if (ok) next.delete(tab);
        else next.add(tab);
      }
      return next;
    });
  };
  const lastLoadedData = useRef({ setlists, songs, birthdays, anniversaries, visitors, specialNumbers, choirEntries, practiceEntries, savedNames, users });
  lastLoadedData.current = { setlists, songs, birthdays, anniversaries, visitors, specialNumbers, choirEntries, practiceEntries, savedNames, users };
  const preserveOnRefreshFailure = <K extends keyof typeof lastLoadedData.current>(key: K, isCurrent?: () => boolean) => {
    if (!isCurrent || isCurrent()) setRefreshError('Unable to refresh. Showing the last loaded data.');
    return lastLoadedData.current[key];
  };
  const loadedSectionsRef = useRef<Set<AppTab>>(new Set());
  const sectionLoadPromisesRef = useRef<Partial<Record<AppTab, Promise<void>>>>({});
  const snapshotTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(snapshotTimer.current), []);
  const scheduleOfflineSync = () => {
    if (offlineReadOnlyRef.current || signingOutRef.current) return;
    const account = currentAccountRef.current;
    if (!account) return;
    window.clearTimeout(snapshotTimer.current);
    snapshotTimer.current = window.setTimeout(async () => {
      if (offlineReadOnlyRef.current || signedInUserIdRef.current !== account.id || signingOutRef.current) return;
      const epoch = coreLoadEpoch.current;
      try {
        const [latestSongs, latestSetlists, activities] = await Promise.all([fetchSongs(), fetchSetlists(), fetchActivities()]);
        if (epoch !== coreLoadEpoch.current || signedInUserIdRef.current !== account.id || offlineReadOnlyRef.current || signingOutRef.current) return;
        await writeOfflineLibrary(account, latestSongs, latestSetlists, activities, () => epoch === coreLoadEpoch.current && signedInUserIdRef.current === account.id && !offlineReadOnlyRef.current && !signingOutRef.current, verifiedAtRef.current);
      } catch (error) {
        console.warn('Offline library sync failed', error);
      }
    }, isAndroidOfflineLibrary() ? 1000 : 15_000);
  };

  const resetAccountData = useCallback(() => {
    coreLoadEpoch.current++;
    accountEpoch.current++;
    verifiedAtRef.current = 0;
    savedCopyShownRef.current = false;
    window.clearTimeout(snapshotTimer.current);
    loadedSectionsRef.current.clear();
    setFailedSections(new Set());
    retryLock.current = null;
    setRetryingSection(null);
    sectionLoadPromisesRef.current = {};
    outlineCache.current = null;
    pendingSharedSetlist.current = null;
    rememberedSetlists.current = null;
    returnSetlistIdRef.current = null;
    savedSetlistScrollPosRef.current = null;
    setInitialSelectedSetlistId(null);
    setReturnReadinessId(null);
    setSongNavigationTrigger(null);
    setSharedSetlistError('');
    setSetlistJourney(null);
    setNotepadOpen(false);
    setOutlinesSection('bible');
    setBibleRequest(null);
    setNotificationInboxOpen(false);
    setIsStatusModalOpen(false);
    setCurrentUser(null);
    setOfflineLibrary(null);
    setReadOnly(false);
    setSetlists([]);
    setSongs([]);
    setSavedNames([]);
    setBirthdays([]);
    setAnniversaries([]);
    setVisitors([]);
    setSpecialNumbers([]);
    setChoirEntries([]);
    setPracticeEntries([]);
    setUsers([]);
    setRefreshError('');
    setIsLoadingCoreData(false);
    setIsLoadingInitialData(false);
    try {
      sessionStorage.removeItem('nlbc_saved_setlist_id');
      sessionStorage.removeItem('nlbc_saved_setlist_scroll_y');
      localStorage.removeItem('nlbc_selected_setlist_id_v1');
    } catch {}
  }, [setCurrentUser, setReadOnly]);

  const closeAccountSession = useCallback((notice = '', revoke = false) => {
    if (signingOutRef.current) return;
    const token = getDeviceAuthToken();
    signingOutRef.current = true;
    authCheckRef.current++;
    setAndroidSignedOut(true);
    clearDeviceAuthSession();
    resetAccountData();
    setSessionNotice(notice);
    void clearOfflineLibrary().catch(console.warn);
    void disableAssignmentPush(token).catch(() => {})
      .finally(() => {
        if (revoke && navigator.onLine) void revokeDeviceAuthSession(token).catch(() => {
          console.warn('Remote session could not be disconnected.');
        });
      });
  }, [resetAccountData]);

  const loadCoreData = useCallback(async (profile?: UserAccount, keepVisible = false) => {
    const current = captureAccountScope();
    if (!current()) return;
    const own = ++coreLoadEpoch.current;
    if (!keepVisible) setIsLoadingCoreData(true);
    const [setlistResult, songResult, nameResult] = await Promise.allSettled([
      fetchSetlists(), fetchSongs(), fetchMinistrySavedNames(),
    ]);
    if (own !== coreLoadEpoch.current || !current()) return;
    if (setlistResult.status === 'fulfilled') setSetlists(setlistResult.value);
    if (songResult.status === 'fulfilled') setSongs(previous => mergeSongSnapshot(previous, songResult.value));
    if (nameResult.status === 'fulfilled') setSavedNames(nameResult.value);
    const complete = setlistResult.status === 'fulfilled' && songResult.status === 'fulfilled' && nameResult.status === 'fulfilled';
    updateSectionResult([['home', complete], ['songs', songResult.status === 'fulfilled']]);
    setIsLoadingCoreData(false);
    if (profile && complete) {
      void fetchActivities().then(async activities => {
        if (own !== coreLoadEpoch.current || signingOutRef.current || offlineReadOnlyRef.current) return;
        await writeOfflineLibrary(profile, songResult.value, setlistResult.value, activities, () => own === coreLoadEpoch.current && current(), verifiedAtRef.current);
      }).catch(error => console.warn('Offline library sync failed', error));
    }
  }, [captureAccountScope]);

  const loadTabData = useCallback((tab: AppTab, force = false): Promise<void> => {
    const current = captureAccountScope();
    if (!current()) return Promise.resolve();
    if (!force && loadedSectionsRef.current.has(tab)) return Promise.resolve();
    const existing = sectionLoadPromisesRef.current[tab];
    if (existing) return existing;

    const request = (async () => {
      let complete = true;
      const read = <K extends keyof typeof lastLoadedData.current>(key: K, pending: Promise<typeof lastLoadedData.current[K]>) =>
        pending.catch(() => { complete = false; return lastLoadedData.current[key]; });
      if (tab === 'recognitions') {
        const [bday, anniv, visitorRows] = await Promise.all([
          read('birthdays', fetchBirthdays()),
          read('anniversaries', fetchAnniversaries()),
          read('visitors', fetchVisitors()),
        ]);
        if (!current()) return;
        setBirthdays(bday);
        setAnniversaries(anniv);
        setVisitors(visitorRows);
      } else if (tab === 'special-numbers') {
        const [specialRows, choirRows, practiceRows] = await Promise.all([
          read('specialNumbers', fetchSpecialNumbers()),
          read('choirEntries', fetchChoirEntries()),
          read('practiceEntries', fetchPracticeEntries()),
        ]);
        if (!current()) return;
        setSpecialNumbers(specialRows);
        setChoirEntries(choirRows);
        setPracticeEntries(practiceRows);
      } else if (tab === 'settings') {
        const accounts = await read('users', fetchAllProfiles());
        if (!current()) return;
        setUsers(accounts);
      }
      else return;
      if (current()) updateSectionResult([[tab, complete]]);
    })().finally(() => {
      if (sectionLoadPromisesRef.current[tab] === request) delete sectionLoadPromisesRef.current[tab];
    });
    sectionLoadPromisesRef.current[tab] = request;
    return request;
  }, [captureAccountScope]);

  const loadCalendarBirthdays = useCallback(() => loadTabData('recognitions'), [loadTabData]);
  // Profile's This Sunday card and Sunday setlists list that week's celebrants; setlists also link Pastor's outline.
  const [outlineIdByDate, setOutlineIdByDate] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!currentUser || offlineReadOnly || isLoadingInitialData) return;
    if (currentTab === 'home') void loadTabData('recognitions');
    // Profile's Sunday checklist checks the special number and choir song.
    if (currentTab === 'settings' && profileView === 'home') void loadTabData('special-numbers');
    if (currentTab !== 'home') return;
    let active = true;
    loadSermons().then(rows => { if (active) setOutlineIdByDate(Object.fromEntries(rows.map(row => [row.service_date, row.id]))); }).catch(() => {});
    return () => { active = false; };
  }, [currentTab, profileView, currentUser?.id, offlineReadOnly, isLoadingInitialData, loadTabData]);

  // 4. Initial Authoritative Load and Session Management
  useEffect(() => {
    let isMounted = true;
    let snapshotRefreshAt = 0;
    cleanupLegacyStorage();

    const android = isAndroidOfflineLibrary();
    const isCurrent = (attempt: number) => isMounted && attempt === authCheckRef.current &&
      !signingOutRef.current && !isDeviceSessionBlocked();
    const showSavedCopy = (snapshot: OfflineLibrary) => {
      savedCopyShownRef.current = true;
      if (!signedInUserIdRef.current) {
        setCurrentUser({ ...snapshot.user, role: 'user', active: true });
        setSetlists(snapshot.setlists);
        setSongs(snapshot.songs);
      }
      verifiedAtRef.current = Math.max(verifiedAtRef.current, snapshot.verifiedAt);
      setSessionNotice('');
      setOfflineLibrary(snapshot);
    };
    // On the web, a connection drop leaves a fully loaded screen (and any draft on it) alone, as before.
    const usesSavedCopy = () => android || !signedInUserIdRef.current || savedCopyShownRef.current;
    const refreshSavedCopy = async (profile: UserAccount) => {
      // A refresh cut off by a connection drop no longer counts as running.
      if (savedCopyRefreshRef.current?.()) return;
      const current = captureAccountScope();
      savedCopyRefreshRef.current = current;
      try {
        for (const tab of ['home', 'songs', 'recognitions', 'special-numbers'] as const) loadedSectionsRef.current.delete(tab);
        await Promise.all([
          loadCoreData(profile, true), loadTabData('recognitions', true), loadTabData('special-numbers', true),
          loadSermons().then(rows => { if (current()) outlineCache.current = { userId: profile.id, rows }; }).catch(() => {}),
        ]);
        if (!isMounted || !current()) return;
        if (!loadedSectionsRef.current.has('home') || !loadedSectionsRef.current.has('songs')) {
          // Still no usable connection: keep the saved copy and let the next check try again.
          setReadOnly(true);
          return;
        }
        savedCopyShownRef.current = false;
        setReadOnly(false);
        setOfflineLibrary(null);
      } finally { if (savedCopyRefreshRef.current === current) savedCopyRefreshRef.current = null; }
    };
    // With something already on screen, a stalled connection must not hold the account check open.
    const checked = <T,>(request: Promise<T>): Promise<T> => !signedInUserIdRef.current ? request : new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error('The account check timed out.')), 15_000);
      request.then(resolve, reject).finally(() => window.clearTimeout(timer));
    });
    const restoreOffline = async (attempt: number, expectedId = signedInUserIdRef.current ?? getDeviceAuthUserId()) => {
      setReadOnly(true);
      savedCopyShownRef.current = true;
      const snapshot = await readOfflineLibrary();
      if (!isCurrent(attempt) || !offlineReadOnlyRef.current) return;
      if (snapshot && snapshot.user.id === expectedId) {
        showSavedCopy(snapshot);
      } else if (!signedInUserIdRef.current || !hasOfflineLibraryLease(verifiedAtRef.current)) {
        resetAccountData();
        void clearOfflineLibrary().catch(console.warn);
        setSessionNotice('Reconnect to verify your account and open the offline library.');
      } else {
        // A verified account can keep its current screen and unsaved draft.
        setOfflineLibrary(null);
      }
      setIsLoadingCoreData(false);
      setIsLoadingInitialData(false);
    };

    async function initSessionAndData(load = false) {
      const attempt = ++authCheckRef.current;
      if (!isCurrent(attempt)) { setIsLoadingInitialData(false); return; }
      if (!navigator.onLine && usesSavedCopy()) {
        await restoreOffline(attempt, signedInUserIdRef.current ?? undefined);
        return;
      }
      const deviceUserId = getDeviceAuthUserId();
      if (load && !signedInUserIdRef.current && deviceUserId) {
        // Open with the saved copy right away; the account check and fresh records follow.
        const snapshot = await readOfflineLibrary(SAVED_COPY_MAX_AGE);
        if (!isCurrent(attempt)) return;
        if (snapshot?.user.id === deviceUserId && !signedInUserIdRef.current) {
          setReadOnly(true);
          showSavedCopy(snapshot);
          setIsLoadingCoreData(false);
          setIsLoadingInitialData(false);
        }
      }
      let userId: string | undefined;
      try {
        const { data, error } = await checked(supabase.auth.getSession());
        if (!isCurrent(attempt)) return;
        if (error) throw error;
        if (!data.session?.user) {
          if (signedInUserIdRef.current) closeAccountSession('Your session ended. Sign in again.');
          else {
            void clearOfflineLibrary().catch(console.warn);
            setIsLoadingInitialData(false);
          }
          return;
        }
        userId = data.session.user.id;
        const { data: verified, error: verificationError } = await checked(supabase.auth.getUser(data.session.access_token));
        if (!isCurrent(attempt)) return;
        if (verificationError) throw verificationError;
        if (verified.user?.id !== userId) {
          closeAccountSession('Your session ended. Sign in again.');
          return;
        }
        const profile = await fetchCurrentUserProfile(userId, true);
        if (!isCurrent(attempt)) return;
        if (!profile?.active) {
          closeAccountSession('This account is unavailable. Contact your church administrator.', true);
          return;
        }

        const previousId = signedInUserIdRef.current;
        if (previousId && previousId !== profile.id) {
          resetAccountData();
          void clearOfflineLibrary().catch(console.warn);
        }
        verifiedAtRef.current = Date.now();
        setCurrentUser(profile);
        setSessionNotice('');
        setIsLoadingInitialData(false);
        if (savedCopyShownRef.current) {
          setRefreshError('');
          snapshotRefreshAt = Date.now();
          // Reads may run again, while the screen stays view-only until they finish.
          offlineReadOnlyRef.current = false;
          void refreshSavedCopy(profile);
          return;
        }
        setReadOnly(false);
        setOfflineLibrary(null);
        if (load || previousId !== profile.id) {
          setRefreshError('');
          snapshotRefreshAt = Date.now();
          void loadCoreData(profile, previousId === profile.id);
        } else if (Date.now() - snapshotRefreshAt >= 6 * 60 * 60 * 1000) {
          snapshotRefreshAt = Date.now();
          scheduleOfflineSync();
        }
      } catch (error) {
        if (!isCurrent(attempt)) return;
        const status = (error as { status?: number } | null)?.status;
        const code = (error as { code?: string })?.code;
        if (status === 401 || status === 403 || (code && [
          'refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'user_not_found', 'invalid_jwt',
        ].includes(code))) {
          closeAccountSession('Your session ended. Sign in again.');
        } else if (usesSavedCopy()) {
          await restoreOffline(attempt, userId || signedInUserIdRef.current || undefined);
        } else {
          setIsLoadingInitialData(false);
        }
      }
    }

    const goOffline = () => {
      if (!usesSavedCopy() || signingOutRef.current) return;
      accountEpoch.current++;
      coreLoadEpoch.current++;
      sectionLoadPromisesRef.current = {};
      void restoreOffline(++authCheckRef.current, signedInUserIdRef.current ?? undefined);
    };
    const reconnect = () => {
      if (android) void flushPendingPushRevocations().catch(() => {});
      if (document.visibilityState === 'visible') void initSessionAndData();
    };
    const storageChanged = (event: StorageEvent) => {
      if (isDeviceAuthStorageChange(event) && isDeviceSessionBlocked()) closeAccountSession();
    };
    const retry = window.setInterval(() => {
      if (document.visibilityState === 'visible') reconnect();
    }, 30_000);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', reconnect);
    window.addEventListener('storage', storageChanged);
    document.addEventListener('visibilitychange', reconnect);
    void flushPendingPushRevocations().catch(() => {});
    void initSessionAndData(true);

    const { data: authSub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted || signingOutRef.current) return;
      if (event === 'SIGNED_OUT') closeAccountSession('Your session ended. Sign in again.');
      else if (session && signedInUserIdRef.current &&
        (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED' ||
          (event === 'SIGNED_IN' && session.user.id !== signedInUserIdRef.current))) {
        // Supabase callbacks can run under the auth lock.
        window.setTimeout(() => { if (isMounted) void initSessionAndData(); }, 0);
      }
    });

    // Realtime changes listener
    const unsubRealtime = subscribeSupabaseRealtime({
      onSetlistsChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        const fresh = await fetchSetlists().catch(() => preserveOnRefreshFailure('setlists', current));
        if (isMounted && current()) { setSetlists(fresh); scheduleOfflineSync(); }
      },
      onSongsChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        const fresh = await fetchSongs().catch(() => preserveOnRefreshFailure('songs', current));
        if (isMounted && current()) { setSongs(previous => mergeSongSnapshot(previous, fresh)); scheduleOfflineSync(); }
      },
      onSpecialNumbersChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('special-numbers')) return;
        const fresh = await fetchSpecialNumbers().catch(() => preserveOnRefreshFailure('specialNumbers', current));
        if (isMounted && current()) { setSpecialNumbers(fresh); }
      },
      onChoirChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('special-numbers')) return;
        const fresh = await fetchChoirEntries().catch(() => preserveOnRefreshFailure('choirEntries', current));
        if (isMounted && current()) { setChoirEntries(fresh); }
      },
      onPracticeChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('special-numbers')) return;
        const fresh = await fetchPracticeEntries().catch(() => preserveOnRefreshFailure('practiceEntries', current));
        if (isMounted && current()) { setPracticeEntries(fresh); }
      },
      onBirthdaysChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('recognitions')) return;
        const fresh = await fetchBirthdays().catch(() => preserveOnRefreshFailure('birthdays', current));
        if (isMounted && current()) { setBirthdays(fresh); }
      },
      onAnniversariesChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('recognitions')) return;
        const fresh = await fetchAnniversaries().catch(() => preserveOnRefreshFailure('anniversaries', current));
        if (isMounted && current()) { setAnniversaries(fresh); }
      },
      onVisitorsChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        scheduleOfflineSync();
        if (!loadedSectionsRef.current.has('recognitions')) return;
        const fresh = await fetchVisitors().catch(() => preserveOnRefreshFailure('visitors', current));
        if (isMounted && current()) { setVisitors(fresh); }
      },
      onProfilesChange: async () => {
        const current = captureAccountScope();
        if (!current()) return;
        await initSessionAndData();
        if (!isMounted || !current() || !loadedSectionsRef.current.has('settings')) return;
        const accounts = await fetchAllProfiles().catch(() => preserveOnRefreshFailure('users', current));
        if (isMounted && current()) setUsers(accounts);
      },
      onStatusChange: (status) => {
        if (isMounted) setDbStatus(status);
      },
    });

    return () => {
      isMounted = false;
      window.clearInterval(retry);
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('storage', storageChanged);
      document.removeEventListener('visibilitychange', reconnect);
      authSub.subscription.unsubscribe();
      unsubRealtime();
    };
  }, [loadCoreData, setReadOnly, setCurrentUser, captureAccountScope, resetAccountData, closeAccountSession]);

  useEffect(() => {
    if (!currentUser || isLoadingInitialData || offlineReadOnly) return;
    if (!isLoadingCoreData && (failedSections.has(currentTab) ||
      (currentTab === 'special-numbers' && failedSections.has('home'))) &&
      ['home', 'songs', 'special-numbers'].includes(currentTab)) {
      void loadCoreData(currentUser, true);
    }
    void loadTabData(currentTab);
  }, [currentTab, currentUser?.id, isLoadingInitialData, loadTabData, loadCoreData, offlineReadOnly]);

  // Resolve shared links only after normal authentication and authorized data loading.
  useEffect(() => {
    const id = pendingSharedSetlist.current;
    if (!id || !currentUser || isLoadingInitialData || isLoadingCoreData || refreshError || !loadedSectionsRef.current.has('home')) return;
    pendingSharedSetlist.current = null;
    const found = setlists.some(item => item.id === id);
    rememberedSetlists.current = { ids: found ? [id] : [] };
    setInitialSelectedSetlistId(found ? id : null);
    returnSetlistIdRef.current = null;
    savedSetlistScrollPosRef.current = null;
    setSetlistJourney(null);
    setSharedSetlistError(found ? '' : 'This shared setlist is unavailable, or your account does not have access.');
    setCurrentTab('home');
    tabHistoryRef.current = ['home'];
    const clean = new URL(window.location.href);
    clean.searchParams.delete('setlist'); clean.hash = 'home';
    window.history.replaceState({ tab: 'home' }, '', clean.href);
  }, [currentUser, isLoadingInitialData, isLoadingCoreData, refreshError, setlists, sharedLinkRequest]);

  useEffect(() => {
    const receive = (url: string, native = false) => {
      const id = readSetlistShareId(url, native ? undefined : window.location.href);
      if (!id) return;
      pendingSharedSetlist.current = id;
      setSharedLinkRequest(value => value + 1);
    };
    const hashChanged = () => receive(window.location.href);
    window.addEventListener('hashchange', hashChanged);
    const listener = Capacitor.isNativePlatform()
      ? NativeApp.addListener('appUrlOpen', event => receive(event.url, true)) : null;
    if (Capacitor.isNativePlatform()) void NativeApp.getLaunchUrl().then(event => { if (event) receive(event.url, true); });
    return () => { window.removeEventListener('hashchange', hashChanged); if (listener) void listener.then(handle => handle.remove()); };
  }, []);

  const [isNotificationInboxOpen, setNotificationInboxOpen] = useState(false);
  const [songNumberRequest, setSongNumberRequest] = useState<{ id: string; edit?: boolean; newDate?: string } | null>(null);
  const [activityRequest, setActivityRequest] = useState<{id: string | null} | null>(null);
  const clearActivityRequest = useCallback(() => setActivityRequest(null), []);
  const openSongNumberNotification = useCallback((id: string, edit?: boolean) => {
    setSongNumberRequest(edit ? { id, edit } : { id });
    setNotificationInboxOpen(false);
    setCurrentTab('special-numbers');
    if (window.location.hash !== '#special-numbers') {
      window.history.pushState({ tab: 'special-numbers' }, '', '#special-numbers');
    }
  }, []);
  const clearSongNumberRequest = useCallback(() => setSongNumberRequest(null), []);
  const [scheduleEntryRequest, setScheduleEntryRequest] = useState<{ subtab: 'choir' | 'practice' | 'schedules'; id?: string; newDate?: string } | null>(null);
  const cancelFlashRef = useRef<() => void>(() => {});
  useEffect(() => () => cancelFlashRef.current(), []);
  const clearScheduleEntryRequest = useCallback(() => setScheduleEntryRequest(null), []);
  useEffect(() => { clearSongNumberRequest(); clearActivityRequest(); }, [currentUser?.id, clearSongNumberRequest, clearActivityRequest]);
  const [isNotepadOpen, setNotepadOpen] = useState(false);
  useEffect(() => { setNotepadOpen(false); }, [currentUser?.id]);
  const openAssignedSetlist = useCallback((id: string) => {
    const current = captureAccountScope();
    if (!current()) return;
    setCurrentTab('home');
    void fetchSetlists().then(rows => {
      if (!current()) return;
      setSetlists(rows);
      setNotificationInboxOpen(false);
      pendingSharedSetlist.current = id;
      setSharedLinkRequest(value => value + 1);
    }).catch(() => {
      if (current()) setSharedSetlistError('Unable to open the latest setlist. Please try again.');
    });
  }, [captureAccountScope]);
  /** Opens one sermon outline in the reader (This Sunday card, Setlist link). Back returns to where it was opened. */
  const openOutline = useCallback((id: string, fromSetlists = false) => {
    setOutlineOpenId(id);
    setOutlineFromSetlists(fromSetlists);
    setOutlinesSection('sermons');
    setIsPracticeDetailOpen(false);
    if (window.location.hash !== '#outlines') window.history.pushState({ tab: 'outlines' }, '', '#outlines');
    setCurrentTab('outlines');
  }, []);
  const openAnnouncementInbox = useCallback(() => setNotificationInboxOpen(true), []);
  const [supperRequest, setSupperRequest] = useState(0);
  const openSupper = useCallback(() => { setNotificationInboxOpen(false); setSupperRequest(n => n + 1); setNotepadOpen(true); }, []);
  const openCalendarNotification = useCallback((kind: 'birthday' | 'event' | 'anniversary' | 'lords_supper', activityId?: string | null) => {
    if (kind === 'lords_supper') { openSupper(); return; }
    if (kind === 'event') setActivityRequest({ id: activityId ?? null });
    const tab = kind === 'event' ? 'special-numbers' : 'recognitions';
    const recognitionSubtab = kind === 'anniversary' ? 'anniversaries' : 'birthdays';
    if (tab === 'recognitions') window.dispatchEvent(new CustomEvent('qnlbc-open-recognition', {detail:recognitionSubtab}));
    setNotificationInboxOpen(false);
    window.history.pushState({ tab, recognitionSubtab }, '', `#${tab}`); setCurrentTab(tab);
  }, [openSupper]);
  const openNotificationItem = useCallback((item: AssignmentNotification) => {
    if (item.user_id !== signedInUserIdRef.current || !captureAccountScope()()) return;
    if (item.kind === 'bible_verse' && item.bible_reference) {
      const ref = parseReference(item.bible_reference);
      if (!ref) return;
      setNotificationInboxOpen(false);
      setBibleRequest({ notificationId: item.id, ref, language: item.bible_language ?? 'both' });
      setOutlinesSection('bible');
      setIsPracticeDetailOpen(false);
      if (window.location.hash !== '#outlines') window.history.pushState({ tab: 'outlines' }, '', '#outlines');
      setCurrentTab('outlines');
    } else if (item.kind === 'missing_lyrics' && item.special_number_id) {
      openSongNumberNotification(item.special_number_id);
    } else if (item.setlist_id && item.kind !== 'removed') {
      openAssignedSetlist(item.setlist_id);
    } else {
      switch (item.kind) {
        case 'event': case 'birthday': case 'anniversary': case 'lords_supper':
          openCalendarNotification(item.kind, item.activity_id);
          break;
        default:
          setNotificationInboxOpen(true);
      }
    }
  }, [captureAccountScope, openAssignedSetlist, openCalendarNotification, openSongNumberNotification]);
  const openPushItem = useCallback((item: AssignmentNotification) => {
    openNotificationItem(item);
    if (!item.completed_at && item.user_id === signedInUserIdRef.current && captureAccountScope()()) {
      void completeNotifications([item.id]).catch(() => {});
    }
  }, [captureAccountScope, openNotificationItem]);
  const notifications = useAssignmentNotifications(offlineReadOnly ? undefined : currentUser?.id, openAssignedSetlist, openAnnouncementInbox, openCalendarNotification, isNotificationInboxOpen, openPushItem);

  // Reload data from Supabase
  const reloadAllData = async () => {
    if (!captureAccountScope()()) return;
    setRefreshError('');
    await Promise.all([
      loadCoreData(undefined, true), loadTabData('special-numbers', true),
      loadTabData('recognitions', true), loadTabData('settings', true),
    ]);
  };

  const pullRefresh = usePullToRefresh(async () => {
    setRefreshError('');
    await Promise.all([reloadAllData(), refreshLocalScreens(), notifications.refresh()]);
  }, Boolean(currentUser) && !offlineReadOnly && !isLoadingInitialData && !isLoadingCoreData && !isPracticeDetailOpen);

  // Tab Navigation
  // Tabs the admin turned off for this person (Settings → People & Accounts) are hidden and can't be opened.
  const isTabVisible = useCallback((tab: AppTab) => !currentUser || canSeeTab(currentUser, tab), [currentUser]);
  const visibleSwipeTabs = useMemo(() => swipeTabs.filter(isTabVisible), [isTabVisible]);
  const handleNavigateTab = useCallback(
    (newTab: AppTab, options?: { instantScroll?: boolean; preserveSongSelection?: boolean }) => {
      if (!isTabVisible(newTab)) return;
      if (newTab === 'outlines') {
        setOutlinesSection('bible');
      }
      if (newTab === currentTab) {
        setCollapseSignals((prev) => ({
          ...prev,
          [newTab]: (prev[newTab] || 0) + 1,
        }));
        return;
      }
      hasActiveSubViewRef.current = false;
      if (newTab === 'songs' && !options?.preserveSongSelection) {
        setSelectedSongIdForTab(null);
        setSongNavigationTrigger(null);
        returnSetlistIdRef.current = null;
      }
      const isReturningToSetlist =
        newTab === 'home' &&
        (Boolean(returnSetlistIdRef.current) ||
          Boolean(savedSetlistScrollPosRef.current) ||
          Boolean(setlistJourney) || Boolean(sessionStorage.getItem('nlbc_saved_setlist_scroll_y')));

      const shouldInstantScroll = Boolean(options?.instantScroll || isReturningToSetlist);

      if (newTab === 'home' && isReturningToSetlist) {
        const targetSetlistId =
          returnSetlistIdRef.current ||
          savedSetlistScrollPosRef.current?.setlistId || setlistJourney?.setlistId ||
          (() => {
            try {
              return sessionStorage.getItem('nlbc_saved_setlist_id');
            } catch {
              return null;
            }
          })();
        if (targetSetlistId) {
          setInitialSelectedSetlistId(targetSetlistId);
        }
      }

      window.history.pushState({ tab: newTab }, '', `#${newTab}`);
      tabHistoryRef.current.push(newTab);
      setCurrentTab(newTab);
      if (!shouldInstantScroll) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [currentTab, setlistJourney, isTabVisible]
  );
  useEffect(() => {
    if (currentUser && !isTabVisible(currentTab)) handleNavigateTab(visibleSwipeTabs[0] ?? 'settings');
  }, [currentUser, currentTab, isTabVisible, visibleSwipeTabs, handleNavigateTab]);

  // Popstate history listener
  useEffect(() => {
    if (!window.history.state || (!window.history.state.tab && !window.history.state.appRoot)) {
      window.history.replaceState({ tab: currentTab }, '', `#${currentTab}`);
    }

    const handlePopState = (event: PopStateEvent) => {
      if (event.state?.appRoot) return; // The exit guard owns this sentinel.
      if (event.state?.localScreen && !isBackLayerMounted(event.state.localScreen)) {
        window.history.back();
        return;
      }
      const targetTab: AppTab = event.state?.tab || 'home';
      if (currentTab === 'home' && hasActiveSubViewRef.current) return;
      if (currentTab !== 'home' || targetTab !== 'home') {
        const isReturningToSetlist =
          targetTab === 'home' &&
          (Boolean(returnSetlistIdRef.current) ||
            Boolean(savedSetlistScrollPosRef.current) ||
            Boolean(setlistJourney) || Boolean(sessionStorage.getItem('nlbc_saved_setlist_scroll_y')));

        if (targetTab === 'home' && isReturningToSetlist) {
          const targetSetlistId =
            returnSetlistIdRef.current ||
            savedSetlistScrollPosRef.current?.setlistId || setlistJourney?.setlistId ||
            (() => {
              try {
                return sessionStorage.getItem('nlbc_saved_setlist_id');
              } catch {
                return null;
              }
            })();
          if (targetSetlistId) {
            setInitialSelectedSetlistId(targetSetlistId);
          }
        }
        if (targetTab === 'outlines' && currentTab !== 'outlines') {
          setOutlinesSection('bible');
        }
        setCurrentTab(targetTab);
        if (!isReturningToSetlist) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [currentTab, setlistJourney]);

  // Auth Handlers
  const handleSignInSuccess = async (user: UserAccount) => {
    authCheckRef.current++;
    if (signedInUserIdRef.current !== user.id) {
      const sharedSetlist = pendingSharedSetlist.current;
      resetAccountData();
      pendingSharedSetlist.current = sharedSetlist;
      await clearOfflineLibrary().catch(console.warn);
    }
    signingOutRef.current = false;
    setAndroidSignedOut(false);
    verifiedAtRef.current = Date.now();
    setCurrentUser(user);
    setSessionNotice('');
    setIsLoadingInitialData(false);
    void loadCoreData(user);
    setCurrentTab('special-numbers');
    tabHistoryRef.current = ['special-numbers'];
    window.history.replaceState({ tab: 'special-numbers' }, '', '#special-numbers');
  };

  const handleSignOut = () => {
    closeAccountSession('', true);
    exitGuard.cancel();
    window.history.replaceState(null, '', window.location.pathname);
  };

  const handleToggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  const hasPermission = (permission: 'add' | 'edit' | 'delete' | 'upload') => {
    if (savedCopyShownRef.current) return false;
    if (isAndroidOfflineLibrary() && (offlineReadOnlyRef.current || !window.navigator.onLine || signingOutRef.current)) return false;
    if (currentUser?.role === 'admin') return true;
    const key = {
      add: 'canAdd',
      edit: 'canEdit',
      delete: 'canDelete',
      upload: 'canUpload',
    }[permission] as keyof NonNullable<UserAccount['permissions']>;
    return Boolean(currentUser?.active && currentUser.permissions?.[key]);
  };

  const requirePermission = (permission: 'add' | 'edit' | 'delete' | 'upload') => {
    if (hasPermission(permission)) return true;
    void showAppMessage(`Your account does not have ${permission.toUpperCase()} permission. Please contact an administrator.`);
    return false;
  };

  // Setlist Operations
  const handleReorderSetlists = useCallback(async (date: string, orderedIds: string[], revisions: Record<string, number>) => {
    if (!requirePermission('edit')) throw new Error('Setlist edit permission is required.');
    try {
      const saved = await supabaseSaveSetlistOrder(date, orderedIds, revisions);
      scheduleOfflineSync();
      const changes = new Map(saved.map(item => [item.id, item]));
      setSetlists(previous => previous.map(item => {
        const change = changes.get(item.id);
        return change ? { ...item, ...change, display_order: change.displayOrder, updated_at: change.updatedAt } : item;
      }));
    } catch (error) {
      const fresh = await fetchSetlists().catch(() => preserveOnRefreshFailure('setlists'));
      setSetlists(fresh);
      throw error;
    }
  }, [currentUser]);

  const handleSaveSetlist = useCallback(async (newOrUpdated: Setlist) => {
    const isNew = !setlists.some((s) => s.id === newOrUpdated.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return false;

    try {
      const saved = await supabaseSaveSetlist(newOrUpdated, isNew);
      scheduleOfflineSync();
      setSetlists((prev) =>
        isNew
          ? [saved, ...prev.filter((s) => s.id !== newOrUpdated.id && s.id !== saved.id)]
          : prev.map((s) => (s.id === newOrUpdated.id ? saved : s))
      );
      return true;
    } catch (err: any) {
      console.error('Failed to save setlist to Supabase:', err);
      // Refresh authoritative list
      const fresh = await fetchSetlists().catch(() => preserveOnRefreshFailure('setlists'));
      setSetlists(fresh);
      void showAppMessage('Unable to save setlist: ' + (err.message || 'Database error'));
      return false;
    }
  }, [setlists, currentUser]);

  const handleDeleteSetlist = useCallback(async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = setlists.find((s) => s.id === id);
    setSetlists((prev) => prev.filter((s) => s.id !== id));

    try {
      await supabaseDeleteSetlist(id, target?.revision || 1);
      scheduleOfflineSync();
    } catch (err: any) {
      console.error('Failed to delete setlist from Supabase:', err);
      const fresh = await fetchSetlists().catch(() => preserveOnRefreshFailure('setlists'));
      setSetlists(fresh);
      void showAppMessage('Unable to delete setlist: ' + (err.message || 'Database error'));
    }
  }, [setlists, currentUser]);

  // Song Operations
  const handleSaveSong = useCallback(async (newOrUpdated: Song) => {
    const isNew = !songs.some((s) => s.id === newOrUpdated.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) {
      throw new Error(`Your account does not have ${isNew ? 'ADD' : 'EDIT'} permission.`);
    }

    try {
      const saved = await supabaseSaveSong(newOrUpdated, isNew);
      scheduleOfflineSync();
      setSongs((prev) =>
        isNew
          ? [...prev.filter((s) => s.id !== newOrUpdated.id && s.id !== saved.id), saved]
          : prev.map((s) => (s.id === newOrUpdated.id ? newestSong(s, saved) : s))
      );
      return saved;
    } catch (err: any) {
      console.error('Failed to save song to Supabase:', err);
      const fresh = await fetchSongs().catch(() => preserveOnRefreshFailure('songs'));
      setSongs(previous => mergeSongSnapshot(previous, fresh));
      void showAppMessage('Unable to save song: ' + (err.message || 'Database error'));
      throw err;
    }
  }, [songs, currentUser]);

  const handleBatchSaveSongs = useCallback(async (updatedSongs: Song[]) => {
    for (const song of updatedSongs) {
      try {
        const isNew = !songs.some((existing) => existing.id === song.id);
        if (!requirePermission(isNew ? 'add' : 'edit')) return;
        const saved = await supabaseSaveSong(song, isNew);
        scheduleOfflineSync();
        setSongs((prev) => {
          const withoutDraft = prev.filter((s) => s.id !== song.id && s.id !== saved.id);
          return [...withoutDraft, newestSong(prev.find(song => song.id === saved.id), saved)];
        });
      } catch (err) {
        console.error('Failed to batch save song:', song.title, err);
      }
    }
  }, [songs, currentUser]);

  const handleDeleteSong = useCallback(async (id: string) => {
    if (!requirePermission('delete')) return false;
    const target = songs.find((s) => s.id === id);
    setSongs((prev) => prev.filter((s) => s.id !== id));

    try {
      await supabaseDeleteSong(id, target?.revision || 1);
      scheduleOfflineSync();
      return true;
    } catch (err: any) {
      console.error('Failed to delete song from Supabase:', err);
      const fresh = await fetchSongs().catch(() => preserveOnRefreshFailure('songs'));
      setSongs(previous => mergeSongSnapshot(previous, fresh));
      void showAppMessage('Unable to delete song: ' + (err.message || 'Database error'));
      return false;
    }
  }, [songs, currentUser]);

  const saveScheduledLibrarySong = async <T extends Partial<PracticeGroupEntry>,>(
    entry: T,
    songOptions: ScheduleSongSaveOptions,
    isNew: boolean,
    category: 'Special' | 'Choir',
  ): Promise<T> => {
    let song: Song;
    if (songOptions.mode === 'create') {
      const title = songTitleCase(entry.songTitle?.trim() ?? '');
      if (!title) throw new Error('Enter a song title.');
      if (songs.some(existing => existing.title.trim().toLowerCase() === title.toLowerCase())) {
        throw new Error('This song already exists. Use Select song.');
      }
      const draft = upsertSongFromSpecialNumber(title, entry.lyrics, 'minusOneLink' in entry ? String(entry.minusOneLink || '') : undefined);
      song = await handleSaveSong({ ...draft, category, categories: [category] });
      songOptions.onSongSaved(song);
    } else {
      const selected = songs.find(existing => existing.id === entry.songId);
      if (!selected) throw new Error('Select a song from the library, or use Create song.');
      song = selected;
      const lyricsChanged = songOptions.lyricsChanged && entry.lyrics !== song.lyrics;
      if (lyricsChanged && songOptions.songRevision !== undefined && songOptions.songRevision !== (song.revision ?? 1)) {
        throw new Error('This song changed while you were editing. Reopen the entry to review the latest lyrics.');
      }
      const currentCategories = song.categories?.length
        ? song.categories
        : song.category?.split(',').map(value => value.trim()).filter(Boolean) ?? [];
      const needsCategory = !currentCategories.includes(category);
      if (lyricsChanged || needsCategory) {
        const categories = needsCategory
          ? [...currentCategories.filter(value => value.trim().toLowerCase() !== category.toLowerCase()), category]
          : currentCategories;
        song = await handleSaveSong({
          ...song,
          lyrics: lyricsChanged ? entry.lyrics ?? '' : song.lyrics,
          ...(needsCategory && { category: song.category?.trim() || categories[0], categories }),
        });
        if (lyricsChanged) songOptions.onSongSaved(song);
      }
      if (category === 'Special' && 'minusOneLink' in entry) song = await attachSpecialMinusOne(song, String(entry.minusOneLink || ''));
    }
    const useSharedLyrics = isNew || songOptions.mode === 'create' || songOptions.lyricsChanged
      || (entry.lyricsMode ?? entry.lyrics_mode ?? 'live') === 'live';
    return { ...entry, songId: song.id, songTitle: song.title, ...(useSharedLyrics && {
      lyrics: song.lyrics, lyricsSnapshot: song.lyrics, lyricsMode: 'live' as const,
    }) };
  };

  // A minus-one link entered on a special number also shows on that song in Songs (Marius, Dec 15 2026).
  // Songs can hold several minus-one tracks, so a new link is added next to the existing ones.
  const attachSpecialMinusOne = async (song: Song, rawLink?: string): Promise<Song> => {
    const link = rawLink?.trim();
    if (!link || !hasPermission('edit')) return song;
    const existing = [song.minusOneLink, song.minus_one_link, ...(song.attachments || []).map(att => att.urlOrData || att.url)];
    if (existing.some(value => isSameTrackLink(value, link))) return song;
    const minusOnes = (song.attachments || []).filter(att => att.category === 'minus_one' || !att.category).length;
    const attachment: import('./types').SongAttachment = {
      id: generateUUID(),
      name: minusOnes ? `Minus One ${minusOnes + 1}` : 'Minus One',
      category: 'minus_one',
      type: directMediaKind(link) === 'audio' || isManagedMediaUrl(link) ? 'audio' : 'link',
      urlOrData: link,
      createdAt: new Date().toISOString().split('T')[0],
    };
    try {
      return await handleSaveSong({ ...song, attachments: [...(song.attachments || []), attachment], updatedAt: new Date().toISOString() });
    } catch (error) {
      console.error('Could not add the minus-one link to the song:', error);
      return song;
    }
  };

  // Special Number Operations
  const handleSaveSpecialNumber = async (entry: SpecialNumberEntry, songOptions?: ScheduleSongSaveOptions) => {
    const isNew = !specialNumbers.some((item) => item.id === entry.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return false;
    let entryToSave = { ...entry };

    try {
      if (songOptions && (songOptions.mode === 'create' || entry.songTitle?.trim())) {
        entryToSave = await saveScheduledLibrarySong(entryToSave, songOptions, isNew, 'Special');
      } else if (!songOptions && entry.songTitle?.trim()) {
        const existingSong = songs.find(song => song.id === entry.songId)
          || songs.find(song => song.title.trim().toLowerCase() === entry.songTitle!.trim().toLowerCase());
        if (existingSong) {
          await attachSpecialMinusOne(existingSong, entry.minusOneLink);
          entryToSave = { ...entryToSave, songId: existingSong.id, songTitle: existingSong.title };
        } else {
          const songDraft = { ...upsertSongFromSpecialNumber(songTitleCase(entry.songTitle), entry.lyrics, entry.minusOneLink), category: 'Special', categories: ['Special'] };
          const savedSong = await supabaseSaveSong(songDraft, true);
          setSongs(prev => [...prev.filter(song => song.id !== savedSong.id), newestSong(prev.find(song => song.id === savedSong.id), savedSong)]);
          entryToSave = { ...entryToSave, songId: savedSong.id, songTitle: savedSong.title };
        }
      }

      const saved = await supabaseSaveSpecialNumber(entryToSave, isNew);
      scheduleOfflineSync();
      setSpecialNumbers((prev) =>
        isNew
          ? [saved, ...prev.filter((item) => item.id !== entry.id && item.id !== saved.id)]
          : prev.map((item) => (item.id === entry.id ? saved : item))
      );
      return true;
    } catch (err: any) {
      console.error('Failed to save special number:', err);
      const fresh = await fetchSpecialNumbers().catch(() => preserveOnRefreshFailure('specialNumbers'));
      setSpecialNumbers(fresh);
      if (songOptions) throw err;
      return false;
    }
  };

  const handleDeleteSpecialNumber = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = specialNumbers.find((s) => s.id === id);
    setSpecialNumbers((prev) => prev.filter((s) => s.id !== id));
    try {
      await supabaseDeleteSpecialNumber(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete special number:', err);
      const fresh = await fetchSpecialNumbers().catch(() => preserveOnRefreshFailure('specialNumbers'));
      setSpecialNumbers(fresh);
    }
  };

  // Choir Operations
  const handleSaveChoirEntry = async (entry: ChoirEntry, songOptions?: ScheduleSongSaveOptions) => {
    const isNew = !choirEntries.some((item) => item.id === entry.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return false;
    let entryToSave = { ...entry };

    try {
      if (songOptions) {
        entryToSave = await saveScheduledLibrarySong(entryToSave, songOptions, isNew, 'Choir');
      } else {
        const existingSong = songs.find(song => song.id === entry.songId)
          || songs.find(song => song.title.trim().toLowerCase() === entry.songTitle.trim().toLowerCase());
        if (existingSong) {
          entryToSave = { ...entryToSave, songId: existingSong.id, songTitle: existingSong.title };
        } else if (entry.songTitle.trim()) {
          const songDraft = { ...upsertSongFromSpecialNumber(songTitleCase(entry.songTitle), entry.lyrics), categories: ['Choir'], category: 'Choir' };
          const savedSong = await supabaseSaveSong(songDraft, true);
          setSongs(prev => [...prev.filter(song => song.id !== savedSong.id), newestSong(prev.find(song => song.id === savedSong.id), savedSong)]);
          entryToSave = { ...entryToSave, songId: savedSong.id, songTitle: savedSong.title };
        }
      }

      const saved = await supabaseSaveChoirEntry(entryToSave, isNew);
      scheduleOfflineSync();
      setChoirEntries((prev) =>
        isNew
          ? [saved, ...prev.filter((item) => item.id !== entry.id && item.id !== saved.id)]
          : prev.map((item) => (item.id === entry.id ? saved : item))
      );
      return true;
    } catch (err: any) {
      console.error('Failed to save choir presentation:', err);
      const fresh = await fetchChoirEntries().catch(() => preserveOnRefreshFailure('choirEntries'));
      setChoirEntries(fresh);
      if (songOptions) throw err;
      return false;
    }
  };

  const handleDeleteChoirEntry = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = choirEntries.find((c) => c.id === id);
    setChoirEntries((prev) => prev.filter((c) => c.id !== id));
    try {
      await supabaseDeleteChoirEntry(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete choir presentation:', err);
      const fresh = await fetchChoirEntries().catch(() => preserveOnRefreshFailure('choirEntries'));
      setChoirEntries(fresh);
    }
  };

  // Practice Group Operations
  const handleSavePracticeEntry = async (
    entry: Partial<PracticeGroupEntry>,
    isNew?: boolean,
    songOptions?: ScheduleSongSaveOptions
  ): Promise<PracticeGroupEntry> => {
    const isActuallyNew = isNew ?? (!entry.id || !practiceEntries.some((p) => p.id === entry.id));
    if (!requirePermission(isActuallyNew ? 'add' : 'edit')) {
      throw new Error(`Your account does not have ${isActuallyNew ? 'ADD' : 'EDIT'} permission.`);
    }

    if (songOptions) {
      entry = await saveScheduledLibrarySong(entry, songOptions, isActuallyNew, 'Special');
    } else if (entry.songTitle?.trim()) {
      const existingSong = songs.find(song => song.id === entry.songId)
        || songs.find(song => song.title.trim().toLowerCase() === entry.songTitle!.trim().toLowerCase());
      if (existingSong) {
        entry = { ...entry, songId: existingSong.id, songTitle: existingSong.title };
      } else {
        const savedSong = await supabaseSaveSong(upsertSongFromSpecialNumber(songTitleCase(entry.songTitle), entry.lyrics), true);
        setSongs(prev => [...prev.filter(song => song.id !== savedSong.id), newestSong(prev.find(song => song.id === savedSong.id), savedSong)]);
        entry = { ...entry, songId: savedSong.id, songTitle: savedSong.title };
      }
    }

    if (isActuallyNew) {
      try {
        const saved = await supabaseCreatePracticeEntry(entry);
        scheduleOfflineSync();
        setPracticeEntries(prev => {
          const latest = prev.find(practice => practice.id === saved.id);
          if (latest && (latest.revision ?? 0) > (saved.revision ?? 0)) return prev;
          return [saved, ...prev.filter(practice => practice.id !== saved.id)];
        });
        return saved;
      } catch (err: any) {
        console.error('Failed to create practice entry:', formatSupabaseError(err), err);
        const fresh = await fetchPracticeEntries().catch(() => preserveOnRefreshFailure('practiceEntries'));
        setPracticeEntries(fresh);
        void showAppMessage('Unable to save practice: ' + (err.message || 'Database error'));
        throw err;
      }
    } else {
      try {
        const saved = await supabaseUpdatePracticeEntry(entry.id!, entry);
        scheduleOfflineSync();
        setPracticeEntries(prev => prev.map(practice =>
          practice.id === saved.id && (practice.revision ?? 0) <= (saved.revision ?? 0) ? saved : practice,
        ));
        return saved;
      } catch (err: any) {
        console.error('Failed to update practice entry:', formatSupabaseError(err), err);
        if (err.code === 'PGRST116' || err.message?.includes('no longer exists')) {
          setPracticeEntries((prev) => prev.filter((p) => p.id !== entry.id));
          const fresh = await fetchPracticeEntries().catch(() => preserveOnRefreshFailure('practiceEntries'));
          setPracticeEntries(fresh);
          void showAppMessage('Practice no longer exists or could not be accessed.');
          throw err;
        }
        const fresh = await fetchPracticeEntries().catch(() => preserveOnRefreshFailure('practiceEntries'));
        setPracticeEntries(fresh);
        void showAppMessage('Unable to save practice: ' + (err.message || 'Database error'));
        throw err;
      }
    }
  };

  const handleDeletePracticeEntry = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = practiceEntries.find((p) => p.id === id);
    setPracticeEntries((prev) => prev.filter((p) => p.id !== id));
    try {
      await supabaseDeletePracticeEntry(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete practice entry:', formatSupabaseError(err), err);
      const fresh = await fetchPracticeEntries().catch(() => preserveOnRefreshFailure('practiceEntries'));
      setPracticeEntries(fresh);
      void showAppMessage('Unable to delete practice: ' + (err.message || 'Database error'));
    }
  };

  const handleSavePracticeVocalPart = async (
    practiceId: string,
    part: import('./types').PracticePartTrack
  ) => {
    if (!requirePermission('upload')) {
      throw new Error('Your account does not have UPLOAD permission.');
    }
    const savedPart = await supabaseSavePracticeVocalPart(practiceId, part);
    setPracticeEntries((entries) => entries.map((entry) => {
      if (entry.id !== practiceId) return entry;
      const parts = [...(entry.vocalParts?.length ? entry.vocalParts : entry.parts || [])];
      const index = parts.findIndex((item) => item.id === savedPart.id);
      if (index >= 0) parts[index] = savedPart;
      else parts.push(savedPart);
      parts.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      return { ...entry, vocalParts: parts, parts };
    }));
    // Persistence is complete. A refresh must never turn it into a failed save.
    void fetchPracticeEntries().then(setPracticeEntries).catch((error) => {
      console.warn('Vocal part saved, but practice refresh failed:', error);
    });
    return savedPart;
  };

  const handleDeletePracticeVocalPart = async (part: import('./types').PracticePartTrack) => {
    if (!requirePermission('delete')) throw new Error('Delete permission is required.');
    if (!isUUID(part.id)) throw new Error('This vocal part is unavailable.');
    await executeSoftDelete('vocal_parts', part.id, part.revision || 1);
    setPracticeEntries(entries => entries.map(entry => {
      const parts = (entry.vocalParts || entry.parts || []).filter(item => item.id !== part.id);
      return { ...entry, vocalParts: parts, parts };
    }));
    void fetchPracticeEntries().then(setPracticeEntries).catch(console.warn);
  };

  const handleSavePracticeTrack = async (
    practiceId: string,
    attachment: import('./types').SongAttachment,
    position?: number
  ) => {
    if (!requirePermission('upload')) {
      throw new Error('Your account does not have UPLOAD permission.');
    }
    const saved = await supabaseSavePracticeAttachment(practiceId, attachment, position);
    setPracticeEntries((entries) => entries.map((entry) => {
      if (entry.id !== practiceId) return entry;
      const attachments = [...(entry.customAttachments || entry.attachments || [])];
      const index = attachments.findIndex((item) => item.id === saved.id);
      if (index >= 0) attachments[index] = saved;
      else attachments.push(saved);
      attachments.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
      return { ...entry, customAttachments: attachments, attachments };
    }));
    // Persistence is complete. A refresh must never turn it into a failed save.
    void fetchPracticeEntries().then(setPracticeEntries).catch((error) => {
      console.warn('Practice track saved, but practice refresh failed:', error);
    });
    return saved;
  };

  const handleDeletePracticeTrack = async (attachment: import('./types').SongAttachment) => {
    if (!requirePermission('delete')) throw new Error('Delete permission is required.');
    if (!isUUID(attachment.id)) throw new Error('This practice track is unavailable.');
    await executeSoftDelete('attachments', attachment.id, attachment.revision || 1);
    setPracticeEntries(entries => entries.map(entry => {
      const attachments = (entry.customAttachments || entry.attachments || []).filter(item => item.id !== attachment.id);
      return { ...entry, customAttachments: attachments, attachments };
    }));
    void fetchPracticeEntries().then(setPracticeEntries).catch(console.warn);
  };

  const handleSyncPracticeAudio = async (
    practiceId: string, kind: 'practice' | 'vocal_part', trackId: string, previousUrl: string, cloudUrl: string,
  ) => {
    const accountId = currentUser?.id;
    if (!accountId || accountId !== signedInUserIdRef.current) throw new Error('Sign in again to sync this track.');
    if (!requirePermission('upload')) throw new Error('Upload permission is required.');
    await replacePracticeAudioUrl(practiceId, kind, trackId, previousUrl, cloudUrl);
    void fetchPracticeEntries().then(entries => {
      if (signedInUserIdRef.current === accountId) setPracticeEntries(entries);
    }).catch(console.warn);
  };

  // Celebrant & Recognitions Operations
  const handleSaveBirthday = async (item: BirthdayCelebrant): Promise<boolean> => {
    const isNew = !birthdays.some((existing) => existing.id === item.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return false;

    try {
      const saved = await supabaseSaveBirthday(item, isNew);
      setBirthdays((prev) =>
        isNew
          ? [...prev.filter((existing) => existing.id !== item.id && existing.id !== saved.id), saved]
          : prev.map((existing) => (existing.id === item.id ? saved : existing))
      );
      return true;
    } catch (err: any) {
      console.error('Failed to save birthday celebrant:', err);
      const fresh = await fetchBirthdays().catch(() => preserveOnRefreshFailure('birthdays'));
      setBirthdays(fresh);
      void showAppMessage('Unable to save celebrant: ' + (err.message || 'Database error'));
      return false;
    }
  };

  const handleDeleteBirthday = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = birthdays.find((b) => b.id === id);
    setBirthdays((prev) => prev.filter((b) => b.id !== id));
    try {
      await supabaseDeleteBirthday(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete celebrant:', err);
      const fresh = await fetchBirthdays().catch(() => preserveOnRefreshFailure('birthdays'));
      setBirthdays(fresh);
    }
  };

  const handleSaveAnniversary = async (item: AnniversaryCelebrant) => {
    const isNew = !anniversaries.some((existing) => existing.id === item.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return false;

    try {
      const saved = await supabaseSaveAnniversary(item, isNew);
      setAnniversaries((prev) =>
        isNew
          ? [...prev.filter((existing) => existing.id !== item.id && existing.id !== saved.id), saved]
          : prev.map((existing) => (existing.id === item.id ? saved : existing))
      );
      return true;
    } catch (err: any) {
      console.error('Failed to save anniversary:', err);
      const fresh = await fetchAnniversaries().catch(() => preserveOnRefreshFailure('anniversaries'));
      setAnniversaries(fresh);
      void showAppMessage('Unable to save anniversary: ' + (err.message || 'Database error'));
      return false;
    }
  };

  const handleDeleteAnniversary = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = anniversaries.find((a) => a.id === id);
    setAnniversaries((prev) => prev.filter((a) => a.id !== id));
    try {
      await supabaseDeleteAnniversary(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete anniversary:', err);
      const fresh = await fetchAnniversaries().catch(() => preserveOnRefreshFailure('anniversaries'));
      setAnniversaries(fresh);
    }
  };

  const handleSaveVisitor = async (item: Visitor) => {
    const isNew = !visitors.some((existing) => existing.id === item.id);
    if (!requirePermission(isNew ? 'add' : 'edit')) return;

    try {
      const saved = await supabaseSaveVisitor(item, isNew);
      setVisitors((prev) =>
        isNew
          ? [saved, ...prev.filter((existing) => existing.id !== item.id && existing.id !== saved.id)]
          : prev.map((existing) => (existing.id === item.id ? saved : existing))
      );
    } catch (err: any) {
      console.error('Failed to save visitor:', err);
      const fresh = await fetchVisitors().catch(() => preserveOnRefreshFailure('visitors'));
      setVisitors(fresh);
      void showAppMessage('Unable to save visitor: ' + (err.message || 'Database error'));
    }
  };

  const handleDeleteVisitor = async (id: string) => {
    if (!requirePermission('delete')) return;
    const target = visitors.find((v) => v.id === id);
    setVisitors((prev) => prev.filter((v) => v.id !== id));
    try {
      await supabaseDeleteVisitor(id, target?.revision || 1);
    } catch (err: any) {
      console.error('Failed to delete visitor:', err);
      const fresh = await fetchVisitors().catch(() => preserveOnRefreshFailure('visitors'));
      setVisitors(fresh);
    }
  };

  // Cross-Navigation Helpers
  const handleOpenSongDetail = (songId: string, returnSetlistId?: string, repair?: SongNavigationRequest['repair']) => {
    returnSetlistIdRef.current = returnSetlistId || null;
    const currentScrollY = window.scrollY || document.documentElement.scrollTop || 0;
    savedSetlistScrollPosRef.current = returnSetlistId ? { setlistId: returnSetlistId, scrollY: currentScrollY } : null;

    if (returnSetlistId) {
      setInitialSelectedSetlistId(returnSetlistId);
      setSetlistJourney({ setlistId: returnSetlistId, scrollY: currentScrollY });
      try {
        sessionStorage.setItem('nlbc_saved_setlist_scroll_y', String(currentScrollY));
        sessionStorage.setItem('nlbc_saved_setlist_id', returnSetlistId);
      } catch {}
    }
    setSelectedSongIdForTab(songId);
    setSongNavigationTrigger({ songId, timestamp: Date.now(), repair });
    handleNavigateTab('songs', { instantScroll: true, preserveSongSelection: true });
  };

  const handleBackToSetlist = () => {
    const targetSetlistId =
      returnSetlistIdRef.current ||
      savedSetlistScrollPosRef.current?.setlistId || setlistJourney?.setlistId ||
      initialSelectedSetlistId ||
      (() => {
        try {
          return sessionStorage.getItem('nlbc_saved_setlist_id');
        } catch {
          return null;
        }
      })();
    if (targetSetlistId) {
      setInitialSelectedSetlistId(targetSetlistId);
    }
    handleNavigateTab('home', { instantScroll: true });
  };

  const handlePlayScheduledSong = (songId: string, mediaUrl: string) => {
    handleOpenSongDetail(songId);
    setSongNavigationTrigger({ songId, mediaUrl, timestamp: Date.now() });
  };

  const handleAddSongToNewSetlist = (song: Song) => {
    const nextSunday = getNextSundayStr();
    const newSetlist: Setlist = {
      id: generateUUID(),
      type: 'sunday',
      date: nextSunday,
      presider: 'TBA',
      welcomeSong: 'Napakaligaya',
      closingSong: 'Give Thanks',
      sundaySchool: {
        songLeader: 'TBA',
        songs: [
          { id: generateUUID(), title: 'Opening Song' },
          { id: generateUUID(), title: 'Response Song' },
        ],
      },
      worshipService: {
        songLeader: 'TBA',
        songs: [
          { id: generateUUID(), songId: isUUID(song.id) ? song.id : undefined, title: song.title },
          { id: generateUUID(), title: 'Song 2' },
          { id: generateUUID(), title: 'Song 3' },
        ],
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      revision: 1,
    };

    handleSaveSetlist(newSetlist);
    handleNavigateTab('home');
  };

  const handleAddSongToExistingUpcomingSetlist = (
    song: Song,
    targetSetlistId: string,
    part: 'sundaySchool' | 'worshipService'
  ) => {
    const targetSetlist = setlists.find((s) => s.id === targetSetlistId);
    if (!targetSetlist) return;

    const currentPart = targetSetlist[part] || { songLeader: '', songs: [] };
    const newItem: SetlistSongItem = {
      id: generateUUID(),
      songId: isUUID(song.id) ? song.id : undefined,
      title: song.title,
    };

    const updatedPartSongs = [...(currentPart.songs || []), newItem];

    const updatedSetlist: Setlist = {
      ...targetSetlist,
      [part]: {
        ...currentPart,
        songs: updatedPartSongs,
      },
      updatedAt: new Date().toISOString(),
    };

    handleSaveSetlist(updatedSetlist);
  };

  // Directory saved names
  const handleUpdateSavedNames = async (names: string[]) => {
    await supabaseSaveMinistrySavedNames(names);
    setSavedNames(names);
  };

  // Native launch stays on its single OS splash; web uses the same logo and church name.
  if (isLoadingInitialData) {
    return (
      <>
        <ExitConfirmation open={exitGuard.isOpen} busy={exitGuard.exiting} message={exitGuard.exitMessage} onCancel={exitGuard.cancel} onExit={() => void exitGuard.confirmExit()} />
        <div role="status" aria-label="Loading QNLBC" className="min-h-dvh bg-white dark:bg-slate-950 flex flex-col gap-3 items-center justify-center">
          {!nativeSplashVisible && <><ChurchLogo className="w-36 h-36 object-contain" /><p className="text-base font-medium text-slate-600 dark:text-slate-300">New Life Baptist Church</p></>}
        </div>
      </>
    );
  }

  // Unauthenticated Gate
  if (!currentUser) {
    return <><AuthScreen onSignInSuccess={handleSignInSuccess} notice={sessionNotice} /><ExitConfirmation open={exitGuard.isOpen} busy={exitGuard.exiting} message={exitGuard.exitMessage} onCancel={exitGuard.cancel} onExit={() => void exitGuard.confirmExit()} /></>;
  }

  const needsCore = currentTab === 'home' || currentTab === 'songs' || currentTab === 'special-numbers';
  const sectionFailed = !offlineReadOnly && (failedSections.has(currentTab) || (currentTab === 'special-numbers' && failedSections.has('home')));
  const sectionReady = loadedSectionsRef.current.has(currentTab) && (currentTab !== 'special-numbers' || loadedSectionsRef.current.has('home'));
  const retrySection = async () => {
    if (retryLock.current) return;
    const request = Symbol();
    retryLock.current = request;
    setRetryingSection(currentTab);
    try {
      await Promise.all([
        needsCore ? loadCoreData(currentUser, sectionReady) : Promise.resolve(),
        currentTab !== 'home' && currentTab !== 'songs' ? loadTabData(currentTab, true) : Promise.resolve(),
      ]);
    } finally {
      if (retryLock.current === request) { retryLock.current = null; setRetryingSection(null); }
    }
  };

  return (
    <SwipeNavigationProvider currentTab={currentTab} onNavigate={handleNavigateTab} tabs={visibleSwipeTabs}>
    <HeaderSearchProvider>
    <div className="qnlbc-app min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
      <PullToRefreshIndicator {...pullRefresh} />
      {/* Sticky Top Header */}
      {isPracticeDetailOpen ? (
        <header data-app-header data-practice-detail-header="true" className="sticky top-0 z-40 bg-white dark:bg-slate-950">
          <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-3.5 sm:px-6 py-0.5">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 dark:text-white">
              <Users className="h-4 w-4 text-slate-700 dark:text-slate-300" />
              <span>Practice</span>
            </h2>
            <button
              type="button"
              onClick={() => setPracticeCloseSignal((signal) => signal + 1)}
              className="grid size-11 place-items-center cursor-pointer text-slate-400 transition-colors hover:text-slate-600 dark:hover:text-slate-200"
              aria-label="Close saved practice"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>
      ) : hideMainHeader ? null : (
        <Navbar
          currentTab={currentTab}
          title={currentTab === 'settings' && profileView === 'settings' ? 'Settings' : currentTab === 'settings' && profileView === 'helps' ? 'Ministry Helps' : currentTab === 'outlines' && outlinesSection === 'sermons' ? 'Sermon outlines' : currentTab === 'outlines' && bibleMode !== 'Reader' ? bibleMode : undefined}
          onOpenSettings={currentTab === 'settings' && profileView === 'home' ? () => openSettingsPage() : undefined}
          onOpenNotifications={offlineReadOnly || currentTab === 'outlines' || (currentTab === 'settings' && profileView !== 'home') ? undefined : () => { setNotificationInboxOpen(true); void notifications.refresh(); }}
          onOpenNotepad={() => { setSupperRequest(0); setNotepadOpen(true); }}
          unreadNotifications={notifications.unreadCount}
          // Screens opened from Profile (or a Setlist) go back with the same history step as the phone's Back.
          onBack={currentTab === 'outlines' || (currentTab === 'settings' && profileView !== 'home') ? () => window.history.back() : undefined}
          backLabel={currentTab === 'outlines' && outlineFromSetlists ? 'Back to Setlists' : 'Back'}
        />
      )}

      {isNotificationInboxOpen && !offlineReadOnly && <NotificationInbox onOpenItem={openNotificationItem} key={currentUser.id} {...notifications} onComplete={notifications.markDone} onEnable={notifications.enable} onRefresh={notifications.refresh} onClose={() => setNotificationInboxOpen(false)} />}
      {isNotepadOpen && <Suspense fallback={<div role="status" className="fixed inset-0 z-[180] bg-white dark:bg-slate-950 p-6">Loading notepad…</div>}><Notepad supperRequest={supperRequest} key={currentUser.id} offlineNotes={offlineReadOnly ? offlineText?.notes ?? [] : undefined} onContentChanged={scheduleOfflineSync} userId={currentUser.id} onClose={() => setNotepadOpen(false)} /></Suspense>}

      {/* Main Content Area */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-3.5 sm:px-6 py-5 pb-28" style={hideMainHeader ? { paddingTop: 'calc(var(--app-safe-top, 0px) + 1.25rem)' } : isPracticeDetailOpen ? { paddingTop: 0 } : undefined}>
        {sharedSetlistError && currentTab === 'home' && <div role="alert" className="mb-4 rounded-xl border border-amber-300 p-3 text-sm">{sharedSetlistError}<button type="button" className="ml-3 underline" onClick={() => setSharedSetlistError('')}>Dismiss</button></div>}
        {refreshError && !sectionFailed && !offlineReadOnly && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300 p-3 text-sm"><span>{refreshError}</span><button type="button" className="ui-secondary" onClick={() => { setRefreshError(''); void reloadAllData(); }}>Retry</button></div>}
        {sectionFailed && <div role="alert" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400 p-3 text-sm">
          <span>{sectionReady ? 'Refresh failed. Showing previously loaded data.' : 'This section could not load. Check your connection and retry.'}</span>
          <button type="button" className="ui-secondary" disabled={retryingSection !== null} onClick={() => void retrySection()}>
            {retryingSection === currentTab ? 'Retrying…' : 'Retry'}
          </button>
          {!sectionReady && currentTab === 'settings' && profileView === 'settings' && <button type="button" className="ui-secondary" onClick={handleSignOut}>Sign out</button>}
        </div>}
        <SwipeTip tab={currentTab} />
        {currentTab === 'settings' && profileView === 'home' && <ProfileHome
          currentUser={currentUser}
          offline={offlineReadOnly}
          notifications={notifications.items}
          onOpenBible={() => { handleNavigateTab('outlines'); }}
          onOpenSermons={() => { handleNavigateTab('outlines'); setOutlinesSection('sermons'); }}
          onOpenNotepad={() => { setSupperRequest(0); setNotepadOpen(true); }}
          onOpenNotifications={offlineReadOnly ? undefined : () => { setNotificationInboxOpen(true); void notifications.refresh(); }}
          onOpenDuty={openNotificationItem}
          setlists={setlists}
          songs={songs}
          specialNumbers={loadedSectionsRef.current.has('special-numbers') ? linkedSpecialNumbers : null}
          choirEntries={loadedSectionsRef.current.has('special-numbers') ? linkedChoirEntries : null}
          onOpenSetlist={(id, songNames) => {
            setProfileReturnTab('home'); openAssignedSetlist(id);
            // Point out what the shortcut is about: the songs missing a Minus One, or the whole setlist (Marius, Dec 15).
            cancelFlashRef.current();
            cancelFlashRef.current = flashWhenReady(() => songNames?.length ? setlistSongRows(id, songNames) : document.getElementById(`setlist-card-${id}`));
          }}
          onOpenSetlists={() => { setProfileReturnTab('home'); handleNavigateTab('home'); }}
          onOpenSongNumbers={() => { setProfileReturnTab('special-numbers'); setScheduleEntryRequest({ subtab: 'schedules' }); handleNavigateTab('special-numbers'); }}
          onOpenSongNumber={(id, edit) => { setProfileReturnTab('special-numbers'); openSongNumberNotification(id, edit); }}
          onOpenNewSongNumber={date => { setProfileReturnTab('special-numbers'); setSongNumberRequest({ id: '', newDate: date }); handleNavigateTab('special-numbers'); }}
          onOpenChoir={(id, newDate) => { setProfileReturnTab('special-numbers'); setScheduleEntryRequest({ subtab: 'choir', id, newDate }); handleNavigateTab('special-numbers'); }}
          onOpenVerse={ref => { setBibleRequest({ notificationId: '', ref, language: 'both' }); handleNavigateTab('outlines'); }}
          onOpenBibleTool={mode => { handleNavigateTab('outlines'); setBibleModeRequest({ mode }); }}
          onOpenMinistryHelps={() => setProfileView('helps')}
        />}
        {currentTab === 'settings' && profileView === 'helps' && <Suspense fallback={<TabLoadingSkeleton />}><MinistryHelps
          userId={currentUser.id}
          onOpenVerse={ref => { setBibleRequest({ notificationId: '', ref, language: 'both' }); handleNavigateTab('outlines'); }}
        /></Suspense>}
        <Suspense fallback={<TabLoadingSkeleton />}>
        {(!sectionFailed || sectionReady) && <>
        {currentTab === 'home' && (isLoadingCoreData ? <TabLoadingSkeleton /> : (
          <SetlistsTab
            userId={currentUser.id}
            getStageSongs={item => setlistStageSongs(setlists.find(raw => raw.id === item.id) ?? item, resolveLibrarySong)}
            readOnly={offlineReadOnly}
            canAdd={hasPermission('add')}
            directoryAvatars={directoryAvatars}
            setlists={linkedSetlists}
            songs={songs}
            savedNames={savedNames}
            onSaveSetlist={handleSaveSetlist}
            onReorderSetlists={handleReorderSetlists}
            canReorder={hasPermission('edit')}
            onDeleteSetlist={handleDeleteSetlist}
            onOpenSongDetail={handleOpenSongDetail}
            onSubViewChange={(hasActive) => {
              hasActiveSubViewRef.current = hasActive;
            }}
            outlineIdByDate={outlineIdByDate}
            birthdays={birthdays}
            anniversaries={anniversaries}
            onOpenOutline={offlineReadOnly ? undefined : id => openOutline(id, true)}
            onOpenCelebrants={() => openCalendarNotification('birthday')}
            initialSelectedSetlistId={rememberedSetlists.current ? rememberedSetlists.current.ids.at(-1) || null : initialSelectedSetlistId || returnSetlistIdRef.current || savedSetlistScrollPosRef.current?.setlistId || setlistJourney?.setlistId}
            initialExpandedSetlistIds={rememberedSetlists.current?.ids}
            initialReadinessId={returnReadinessId}
            onReadinessRestored={() => setReturnReadinessId(null)}
            onExpandedSetlistsChange={ids => { rememberedSetlists.current = { ids }; }}
            initialScrollY={savedSetlistScrollPosRef.current?.scrollY}
            collapseSignal={collapseSignals.home}
          />
        ))}

        {currentTab === 'recognitions' && (!offlineReadOnly && !loadedSectionsRef.current.has('recognitions') ? <TabLoadingSkeleton /> : (
          <RecognitionsTab
            readOnly={offlineReadOnly}
            canAdd={hasPermission('add')}
            birthdays={offlineReadOnly ? offlineText?.birthdays ?? [] : birthdays}
            anniversaries={offlineReadOnly ? offlineText?.anniversaries ?? [] : anniversaries}
            visitors={offlineReadOnly ? offlineText?.visitors ?? [] : visitors}
            onSaveBirthday={handleSaveBirthday}
            onDeleteBirthday={handleDeleteBirthday}
            onSaveAnniversary={handleSaveAnniversary}
            onDeleteAnniversary={handleDeleteAnniversary}
            onSaveVisitor={handleSaveVisitor}
            onDeleteVisitor={handleDeleteVisitor}
            collapseSignal={collapseSignals.recognitions}
          />
        ))}

        {currentTab === 'special-numbers' && (!offlineReadOnly && (isLoadingCoreData || !loadedSectionsRef.current.has('special-numbers')) ? <TabLoadingSkeleton /> : (
          <SpecialNumberTab
            readOnly={offlineReadOnly}
            canAdd={hasPermission('add')}
            activityRequest={activityRequest}
            onActivityRequestHandled={clearActivityRequest}
            songNumberRequest={songNumberRequest}
            entryRequest={scheduleEntryRequest}
            returnsToProfile={profileReturnTab === 'special-numbers'}
            onEntryRequestHandled={clearScheduleEntryRequest}
            onSongNumberRequestHandled={clearSongNumberRequest}
            offlineActivities={offlineReadOnly ? offlineLibrary?.activities ?? [] : undefined}
            onActivitiesChanged={scheduleOfflineSync}
            birthdays={offlineReadOnly ? offlineText?.birthdays : birthdays}
            onLoadBirthdays={offlineReadOnly ? undefined : loadCalendarBirthdays}
            currentUser={currentUser}
            specialNumbers={linkedSpecialNumbers}
            practiceEntries={linkedPracticeEntries}
            choirEntries={linkedChoirEntries}
            songs={songs}
            setlists={linkedSetlists}
            savedNames={savedNames}
            onSaveSpecialNumber={handleSaveSpecialNumber}
            onDeleteSpecialNumber={handleDeleteSpecialNumber}
            onSavePracticeEntry={handleSavePracticeEntry}
            onSavePracticeVocalPart={handleSavePracticeVocalPart}
            onSyncPracticeAudio={handleSyncPracticeAudio}
            onDeletePracticeVocalPart={handleDeletePracticeVocalPart}
            onSavePracticeTrack={handleSavePracticeTrack}
            onDeletePracticeTrack={handleDeletePracticeTrack}
            onDeletePracticeEntry={handleDeletePracticeEntry}
            onSaveChoirMedia={async (entry) => {
              if (!requirePermission('edit')) throw new Error('You need edit permission to change choir attachments.');
              const saved = await supabaseSaveChoirEntry(entry, false);
              setChoirEntries(previous => previous.map(item => item.id === saved.id ? saved : item));
            }}
            onSaveChoirEntry={handleSaveChoirEntry}
            onDeleteChoirEntry={handleDeleteChoirEntry}
            onOpenSongDetail={handleOpenSongDetail}
            onSaveSong={handleSaveSong}
            collapseSignal={collapseSignals['special-numbers']}
            onPlaySongMedia={handlePlayScheduledSong}
            onPracticeDetailChange={handlePracticeDetailChange}
            practiceCloseSignal={practiceCloseSignal}
          />
        ))}

        {currentTab === 'songs' && (isLoadingCoreData ? <TabLoadingSkeleton /> : (
          <SongsTab
            readOnly={offlineReadOnly}
            canAdd={hasPermission('add')}
            canEdit={hasPermission('edit')}
            userId={currentUser.id}
              canManageCategories={currentUser?.role === 'admin'}
            songs={songs}
            setlists={linkedSetlists}
            onSaveSong={handleSaveSong}
            onBatchSaveSongs={handleBatchSaveSongs}
            onDeleteSong={handleDeleteSong}
            onAddSongToNewSetlist={handleAddSongToNewSetlist}
            onAddSongToExistingUpcomingSetlist={handleAddSongToExistingUpcomingSetlist}
            initialSelectedSongId={selectedSongIdForTab}
            songNavigationTrigger={songNavigationTrigger}
            onSongMediaConsumed={timestamp => setSongNavigationTrigger(request => request?.timestamp === timestamp ? { ...request, mediaUrl: undefined } : request)}
            onClearInitialSelectedSongId={() => setSelectedSongIdForTab(null)}
            collapseSignal={collapseSignals.songs}
            returnSetlistId={returnSetlistIdRef.current}
            onBackToSetlist={handleBackToSetlist}
            onFinishReadinessRepair={() => {
              setReturnReadinessId(returnSetlistIdRef.current);
              setSongNavigationTrigger(null);
              handleBackToSetlist();
            }}
          />
        ))}

        {currentTab === 'outlines' && <div key={currentUser.id} className="space-y-4">
          {outlinesSection === 'sermons' ? <SermonOutlines key={offlineReadOnly ? (offlineLibrary ? 'offline' : 'restoring') : 'online'} readOnly={offlineReadOnly} currentUser={currentUser} collapseSignal={collapseSignals.outlines}
            initialRows={offlineReadOnly ? offlineText?.outlines ?? [] : outlineCache.current?.userId === currentUser.id ? outlineCache.current.rows : undefined}
            onRowsChange={offlineReadOnly ? undefined : rows => { outlineCache.current = { userId: currentUser.id, rows }; }}
            openId={outlineOpenId} onOpenHandled={() => setOutlineOpenId(null)} onContentChanged={scheduleOfflineSync} />
            : <BibleReader userId={currentUser.id} isAdmin={currentUser.role === 'admin'} readOnly={offlineReadOnly} openRequest={bibleRequest} onRequestHandled={() => setBibleRequest(null)} modeRequest={bibleModeRequest} onModeHandled={() => setBibleModeRequest(null)} onExitTool={() => handleNavigateTab('settings')} onModeChange={setBibleMode} />}
        </div>}
        {currentTab === 'settings' && profileView === 'settings' && offlineReadOnly && <button type="button" className="ui-secondary" onClick={() => void handleSignOut()}>Sign out</button>}
        {currentTab === 'settings' && profileView === 'settings' && !offlineReadOnly && (!loadedSectionsRef.current.has('settings') ? <TabLoadingSkeleton /> : (
          <SettingsTab
            onSectionOpenChange={setIsSettingsSectionOpen}
            initialSection={settingsStartSection}
            onLeaveStartSection={settingsStartSection ? () => setProfileView('home') : undefined}
            currentUser={currentUser}
            onUpdateCurrentUser={setCurrentUser}
            users={users}
            onUpdateUsers={setUsers}
            savedNames={savedNames}
            onUpdateSavedNames={handleUpdateSavedNames}
            onDirectoryChanged={members => setSavedNames(members.filter(member => member.active).map(member => member.name))}
            theme={theme}
            appFont={appFont}
            onChangeAppFont={setAppFont}
            onToggleTheme={handleToggleTheme}
            onSignOut={handleSignOut}
            onDataReset={reloadAllData}
            databaseStatus={dbStatus}
            onOpenDatabaseStatusModal={() => setIsStatusModalOpen(true)}
            collapseSignal={collapseSignals.settings}
            appData={{
              songs,
              setlists,
              specialNumbers,
              practiceEntries,
              choirEntries,
              birthdays,
              anniversaries,
              visitors,
              savedNames,
              welcomeSongs: loadWelcomeSongs(),
            }}
          />
        ))}
        </>}
        </Suspense>
      </main>

      {/* Mobile-First Bottom Navigation */}
      <BottomNav
        activeTab={currentTab}
        onChangeTab={handleNavigateTab}
        isTabVisible={isTabVisible}
        avatarUrl={currentUser.avatar || currentUser.avatarUrl}
        name={currentUser.displayName || currentUser.username}
      />

      {/* Database Realtime Timestamps & Connection Status Modal */}
      <FirestoreStatusModal
        isOpen={isStatusModalOpen}
        onClose={() => setIsStatusModalOpen(false)}
        statusInfo={dbStatus}
      />

      <ExitConfirmation open={exitGuard.isOpen} busy={exitGuard.exiting} message={exitGuard.exitMessage} onCancel={exitGuard.cancel} onExit={() => void exitGuard.confirmExit()} />
    </div>
    </HeaderSearchProvider>
    </SwipeNavigationProvider>
  );
}
