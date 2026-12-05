import { notificationDone } from '../utils/notificationPresentation';
import { useLiveClock } from './useLiveClock';
import { useCallback, useEffect, useRef, useState } from 'react';
import { App as NativeApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { supabase } from '../supabase';
import { hasNewUnreadNotifications, notificationSoundEnabled, playNotificationSound, unlockNotificationSound } from '../utils/notificationSound';
import { fetchAssignmentNotifications, fetchUnreadNotificationCount, markNotificationsRead, completeNotifications, listenForAssignmentPush, enableAssignmentPush, refreshAssignmentPushPermission, type AssignmentNotification, type NotificationCursor, type PushStatus } from '../services/assignmentNotifications';
export function useAssignmentNotifications(userId: string | undefined, onOpen: (id: string) => void, onAnnouncement?: () => void, onCalendar?: (kind: 'birthday' | 'event' | 'anniversary' | 'recognition' | 'lords_supper') => void, inboxOpen = false, onOpenItem?: (item: AssignmentNotification) => void) {
  const clock = useLiveClock();
  const [items, setItems] = useState<AssignmentNotification[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [serverUnreadCount, setUnreadCount] = useState(0);
  const [pushStatus, setPushStatus] = useState<PushStatus>('prompt');
  const epoch = useRef(0);
  const refreshSequence = useRef(0);
  const refreshing = useRef<number | null>(null);
  const olderRequest = useRef<symbol | null>(null);
  const pagination = useRef<{ userId?: string; pages: number; next?: NotificationCursor }>({ pages: 1 });
  const viewingInbox = useRef(inboxOpen);
  viewingInbox.current = inboxOpen;
  const seen = useRef<Set<string> | null>(null);
  const startedAt = useRef(Date.now());
  const refresh = useCallback(async () => {
    if (!userId || pagination.current.userId !== userId) return;
    const own = epoch.current;
    const sequence = ++refreshSequence.current;
    const current = () => own === epoch.current && sequence === refreshSequence.current;
    const requestedPages = viewingInbox.current ? pagination.current.pages : 1;
    refreshing.current = sequence;
    olderRequest.current = null;
    setLoadingMore(false);
    setLoading(true);
    try {
      const [first, count] = await Promise.all([fetchAssignmentNotifications(userId), fetchUnreadNotificationCount(userId)]);
      if (!current()) return;
      const newest = first.items.filter(item => item.user_id === userId);
      if (hasNewUnreadNotifications(newest.filter(item => !notificationDone(item)), seen.current, startedAt.current)) void playNotificationSound(userId).catch(() => {});
      const nextSeen = seen.current || new Set<string>();
      newest.forEach(item => nextSeen.add(item.id)); seen.current = nextSeen;
      setUnreadCount(count);
      const rows = [...newest];
      let next = first.next;
      let pages = 1;
      // Re-read the loaded window so remote changes update older visible cards
      // and concurrent inserts cannot leave a gap between the head and history.
      if (requestedPages > 1) {
        for (; pages < requestedPages && next; pages++) {
          const page = await fetchAssignmentNotifications(userId, next);
          if (!current()) return;
          rows.push(...page.items.filter(item => item.user_id === userId));
          next = page.next;
        }
      }
      pagination.current = { userId, pages, next };
      setItems(rows);
      setHasMore(!!next);
      setMoreError('');
      setError('');
    } catch (e) { if (current()) setError((e as Error).message); }
    finally {
      if (current()) { refreshing.current = null; setLoading(false); }
    }
  }, [userId]);
  const loadMore = useCallback(async () => {
    const { next, pages, userId: owner } = pagination.current;
    if (!userId || owner !== userId || !next || refreshing.current !== null || olderRequest.current) return;
    const own = epoch.current;
    const request = Symbol();
    olderRequest.current = request;
    const current = () => epoch.current === own && olderRequest.current === request;
    setLoadingMore(true);
    setMoreError('');
    try {
      const page = await fetchAssignmentNotifications(userId, next);
      if (!current()) return;
      pagination.current = { userId, pages: pages + 1, next: page.next };
      setHasMore(!!page.next);
      setItems(previous => {
        const ids = new Set(previous.map(item => item.id));
        return [...previous, ...page.items.filter(item => item.user_id === userId && !ids.has(item.id))];
      });
    } catch {
      if (current()) setMoreError('Could not load older notifications. Please try again.');
    } finally {
      if (current()) { olderRequest.current = null; setLoadingMore(false); }
    }
  }, [userId]);
  useEffect(() => {
    epoch.current++;
    pagination.current = { userId, pages: 1 };
    refreshing.current = null;
    olderRequest.current = null;
    seen.current = null; startedAt.current = Date.now();
    setItems([]); setUnreadCount(0); setError('');
    setHasMore(false); setLoading(false); setLoadingMore(false); setMoreError('');
    if (!userId) return;
    let disposed = false;
    let stopPush: (() => void) | undefined;
    void refresh();
    const channel = supabase.channel(`notification-sound-${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'assignment_notifications', filter: `user_id=eq.${userId}` }, () => void refresh()).subscribe();
    const unlock = () => { if (notificationSoundEnabled(userId)) void unlockNotificationSound(); };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    void listenForAssignmentPush(userId, onOpen, () => void refresh(), status => { if (!disposed) setPushStatus(status); }, onAnnouncement, onCalendar, onOpenItem).then(stop => { if (disposed) stop(); else stopPush = stop; });
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 60000);
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', visible);
    const native = Capacitor.isNativePlatform() ? NativeApp.addListener('appStateChange', state => { if (state.isActive) { void refresh(); void refreshAssignmentPushPermission().then(status => { if (!disposed && status) setPushStatus(status); }).catch(() => { if (!disposed) setPushStatus('error'); }); } }) : null;
    return () => { disposed = true; epoch.current++; stopPush?.(); void supabase.removeChannel(channel); window.clearInterval(timer); document.removeEventListener('visibilitychange', visible); document.removeEventListener('pointerdown', unlock); document.removeEventListener('keydown', unlock); if (native) void native.then(handle => handle.remove()); };
  }, [userId, onOpen, onAnnouncement, onCalendar, onOpenItem, refresh]);
  const enable = async () => { try { const status = await enableAssignmentPush(); if (status !== 'prompt') setPushStatus(status); } catch { setPushStatus('error'); } };
  const markRead = useCallback(async (ids?: string[]) => {
    const own = epoch.current;
    await markNotificationsRead(ids);
    if (own !== epoch.current) return;
    setItems(rows => rows.map(item => !ids || ids.includes(item.id) ? { ...item, read_at: item.read_at || new Date().toISOString() } : item));
    await refresh();
  }, [refresh]);
  const markDone = useCallback(async (ids?: string[]) => {
    const own = epoch.current;
    await completeNotifications(ids);
    if (own !== epoch.current) return;
    setItems(rows => rows.map(item => !ids || ids.includes(item.id) ? { ...item, completed_at: item.completed_at || new Date().toISOString() } : item));
    await refresh();
  }, [refresh]);
  const unreadCount = pagination.current.userId === userId
    ? Math.max(0, serverUnreadCount - items.filter(item => !item.read_at && !item.completed_at && notificationDone(item, clock)).length)
    : 0;
  return { items: items.filter(item => item.user_id === userId), unreadCount, markRead, markDone, error, loading, refresh,
    hasMore: pagination.current.userId === userId && hasMore, loadMore, loadingMore, moreError, pushStatus, enable };
}
