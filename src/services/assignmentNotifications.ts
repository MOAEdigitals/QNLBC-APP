import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications, type PermissionStatus } from '@capacitor/push-notifications';
import { supabase } from '../supabase';
export interface AssignmentNotification {
  id: string; user_id: string; setlist_id: string | null; kind: 'assigned' | 'updated' | 'removed' | 'practice' | 'announcement' | 'birthday' | 'event' | 'anniversary' | 'recognition' | 'lords_supper' | 'backup_setlist' | 'missing_lyrics' | 'bible_verse';
  activity_id?: string | null;
  bible_reference?: string | null;
  bible_language?: 'tl' | 'en' | 'both' | null;
  slot?: string | null;
  completed_at?: string | null; expires_at?: string | null; source_title?: string | null; special_number_id?: string | null;
  title: string; body: string; service_date: string | null; read_at: string | null; created_at: string;
}
export type PushStatus = 'web' | 'setup' | 'prompt' | 'denied' | 'enabled' | 'error';
const android = () => Capacitor.getPlatform() === 'android';
const configured = () => import.meta.env.VITE_ANDROID_PUSH_CONFIGURED === 'true';
let generation = 0;
let registrationWork: Promise<void> = Promise.resolve();
let nativeCleanup: Promise<unknown> = Promise.resolve();
let revocationWork: Promise<void> | undefined;
const installationKey = 'qnlbc_push_installation';
const logoutProofKey = 'qnlbc_push_logout_proof';
const revocationsKey = 'qnlbc_push_pending_revocations';
const secretPattern = /^[a-f0-9]{64}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

type PushRevocation = { id: string; proof: string };

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function pendingRevocations(): PushRevocation[] {
  try {
    const queued = JSON.parse(localStorage.getItem(revocationsKey) || '[]');
    return Array.isArray(queued) ? queued.filter(entry => uuidPattern.test(entry?.id) && secretPattern.test(entry?.proof)) : [];
  } catch { return []; }
}

export async function flushPendingPushRevocations(): Promise<void> {
  if (!android() || !configured() || !navigator.onLine) return;
  if (revocationWork) return revocationWork;
  revocationWork = (async () => {
    await registrationWork.catch(() => {});
    for (const { id, proof } of pendingRevocations()) {
      const { error } = await supabase.rpc('revoke_push_device_after_logout', { p_device_id: id, p_logout_proof: proof })
        .abortSignal(AbortSignal.timeout(10000));
      if (!error) localStorage.setItem(revocationsKey, JSON.stringify(pendingRevocations().filter(entry => entry.id !== id)));
    }
  })();
  try { await revocationWork; } finally { revocationWork = undefined; }
}
let permissionWork: Promise<PermissionStatus> | undefined;
async function pushPermission(automatic: boolean): Promise<PermissionStatus> {
  if (permissionWork) return permissionWork;
  const permission = await PushNotifications.checkPermissions();
  if (permissionWork) return permissionWork;
  if (permission.receive !== 'prompt' && permission.receive !== 'prompt-with-rationale') return permission;
  if (automatic && localStorage.getItem('qnlbc_notification_permission_asked')) return permission;
  if (permissionWork) return permissionWork;
  localStorage.setItem('qnlbc_notification_permission_asked', '1');
  permissionWork = PushNotifications.requestPermissions();
  try { return await permissionWork; } finally { permissionWork = undefined; }
}
/** Ask on first Android launch; account registration waits for authenticated listeners. */
export async function requestInitialPushPermission(): Promise<PushStatus> {
  if (!android()) return 'web';
  if (!configured()) return 'setup';
  const permission = await pushPermission(true);
  return permission.receive === 'denied' ? 'denied' : 'prompt';
}
function pushInstallation(): PushRevocation {
  const id = localStorage.getItem(installationKey) || crypto.randomUUID();
  const proof = localStorage.getItem(logoutProofKey) || hex(crypto.getRandomValues(new Uint8Array(32)));
  localStorage.setItem(logoutProofKey, proof);
  localStorage.setItem(installationKey, id);
  return { id, proof };
}
export function notificationSetlist(data: unknown, userId: string): string | null {
  if (!data || typeof data !== 'object') return null;
  const value = data as Record<string, unknown>;
  return value.userId === userId && typeof value.setlistId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.setlistId) ? value.setlistId : null;
}
export function isAnnouncementPush(data: unknown, userId: string): boolean {
  if (!data || typeof data !== 'object') return false;
  const value = data as Record<string, unknown>;
  return value.userId === userId && (value.kind === 'announcement' || value.kind === 'missing_lyrics' || value.kind === 'bible_verse') && typeof value.notificationId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.notificationId);
}
export function calendarPushKind(data: unknown, userId: string): 'birthday' | 'event' | 'anniversary' | 'lords_supper' | null {
  if (!data || typeof data !== 'object') return null;
  const value = data as Record<string, unknown>;
  return value.userId === userId && typeof value.notificationId === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.notificationId)
    && (value.kind === 'birthday' || value.kind === 'event' || value.kind === 'anniversary' || value.kind === 'lords_supper') ? value.kind : null;
}
export async function dismissNotification(id: string, dismissed = true): Promise<void> {
  const { error } = await supabase.rpc('set_notification_dismissed', { notification_id: id, dismissed });
  if (error) throw new Error('Could not update this notification. Please try again.');
}
const inboxPageSize = 50;
export type NotificationCursor = Pick<AssignmentNotification, 'created_at' | 'id'>;

export async function fetchAssignmentNotifications(userId: string, cursor?: NotificationCursor): Promise<{
  items: AssignmentNotification[];
  next: NotificationCursor | undefined;
}> {
  let query = supabase.from('assignment_notifications').select('*')
    .eq('user_id', userId).neq('kind', 'recognition').is('dismissed_at', null)
    .order('created_at', { ascending: false }).order('id', { ascending: false });
  if (cursor) {
    const { created_at: stamp, id } = cursor;
    // Preserve PostgreSQL's fractional seconds and allow only valid filter values.
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(stamp) || !uuidPattern.test(id)) {
      throw new Error('Could not load older notifications. Refresh the inbox and try again.');
    }
    query = query.or(`created_at.lt."${stamp}",and(created_at.eq."${stamp}",id.lt.${id})`);
  }
  const { data, error } = await query.limit(inboxPageSize + 1).abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error('Notifications could not be loaded. Please try again.');
  const items: AssignmentNotification[] = (data || []).slice(0, inboxPageSize);
  const last = items.at(-1);
  const next = last && (data?.length ?? 0) > inboxPageSize ? { created_at: last.created_at, id: last.id } : undefined;
  return { items, next };
}
export async function markAssignmentNotificationRead(id: string): Promise<void> {
  const { error } = await supabase.rpc('mark_assignment_notification_read', { notification_id: id });
  if (error) throw new Error('Could not mark notification as read.');
}
export async function fetchUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await supabase.from('assignment_notifications').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).neq('kind', 'recognition').is('dismissed_at', null).is('read_at', null).is('completed_at', null)
    .abortSignal(AbortSignal.timeout(15000));
  if (error) throw new Error('Unread notification count could not be loaded.');
  return count || 0;
}
export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const { error } = await supabase.rpc('mark_notifications_read', { notification_ids: ids ?? null });
  if (error) throw new Error('Could not mark notifications as read. Please try again.');
}
export async function completeNotifications(ids?: string[]): Promise<void> {
  const { error } = await supabase.rpc('complete_notifications', { notification_ids: ids ?? null });
  if (error) throw new Error('Could not mark notification as done. Please try again.');
}
export async function enableAssignmentPush(): Promise<PushStatus> {
  if (!android()) return 'web';
  if (!configured()) return 'setup';
  await nativeCleanup;
  const permission = await pushPermission(false);
  if (permission.receive !== 'granted') return 'denied';
  await PushNotifications.register();
  // 'enabled' is set only when the registration token has been persisted.
  return 'prompt';
}
export async function refreshAssignmentPushPermission(): Promise<PushStatus | undefined> {
  if (!android()) return 'web';
  if (!configured()) return 'setup';
  const permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'granted') { await PushNotifications.register(); return undefined; }
  return permission.receive === 'denied' ? 'denied' : 'prompt';
}
export async function disableAssignmentPush(accessToken?: string): Promise<void> {
  generation++;
  if (!android() || !configured()) return;
  nativeCleanup = Promise.allSettled([PushNotifications.unregister(), PushNotifications.removeAllDeliveredNotifications()]);
  const id = localStorage.getItem(installationKey);
  const proof = localStorage.getItem(logoutProofKey);
  if (id && proof && uuidPattern.test(id) && secretPattern.test(proof)) {
    localStorage.setItem(revocationsKey, JSON.stringify([...pendingRevocations().filter(entry => entry.id !== id), { id, proof }]));
  }
  localStorage.removeItem(installationKey);
  localStorage.removeItem(logoutProofKey);
  await registrationWork.catch(() => {});
  const tasks = [nativeCleanup, flushPendingPushRevocations()];
  if (id && !proof && accessToken && navigator.onLine) {
    tasks.push(Promise.resolve(supabase.rpc('unregister_push_device', { installation_id: id })
      .setHeader('Authorization', `Bearer ${accessToken}`).abortSignal(AbortSignal.timeout(10000)))
      .then(({ error }) => { if (error) throw error; }));
  }
  const results = await Promise.allSettled(tasks);
  if (results.some(result => result.status === 'rejected' ||
    (Array.isArray(result.value) && result.value.some(task => task.status === 'rejected')))) {
    throw new Error('Could not fully disconnect Android notifications.');
  }
}
export async function listenForAssignmentPush(userId: string, onOpen: (id: string) => void, onRefresh: () => void, onStatus: (status: PushStatus) => void, onAnnouncement?: () => void, onCalendar?: (kind: 'birthday' | 'event' | 'anniversary' | 'lords_supper') => void, onOpenItem?: (item: AssignmentNotification) => void): Promise<() => void> {
  const ownGeneration = ++generation;
  let stopped = false;
  const handles: PluginListenerHandle[] = [];
  const live = () => !stopped && generation === ownGeneration;
  const stop = () => { stopped = true; handles.forEach(handle => void handle.remove()); };
  if (!android()) { onStatus('web'); return stop; }
  if (!configured()) { onStatus('setup'); return stop; }
  try {
    await nativeCleanup;
    if (!live()) return stop;
    void flushPendingPushRevocations().catch(() => {});
    handles.push(await PushNotifications.addListener('registration', token => {
      registrationWork = registrationWork.catch(() => {}).then(async () => {
        if (!live()) return;
        const { data } = await supabase.auth.getUser();
        if (!live() || data.user?.id !== userId) return;
        const { id, proof } = pushInstallation();
        const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(proof))));
        if (!live()) return;
        const { error } = await supabase.rpc('register_push_device_with_logout', {
          p_device_id: id, p_registration_token: token.value, p_logout_hash: hash,
        }).abortSignal(AbortSignal.timeout(10000));
        if (live()) onStatus(error ? 'error' : 'enabled');
      }).catch(() => { if (live()) onStatus('error'); });
    }));
    handles.push(await PushNotifications.addListener('registrationError', () => { if (live()) onStatus('error'); }));
    handles.push(await PushNotifications.addListener('pushNotificationReceived', notification => {
      if (live() && (notificationSetlist(notification.data, userId) || isAnnouncementPush(notification.data, userId) || calendarPushKind(notification.data, userId))) onRefresh();
    }));
    handles.push(await PushNotifications.addListener('pushNotificationActionPerformed', async action => {
      if (!live()) return;
      const payload = action.notification.data;
      if (payload?.kind === 'recognition') return;
      if (onOpenItem && payload?.userId === userId && typeof payload.notificationId === 'string' && uuidPattern.test(payload.notificationId)) {
        try {
          const { data } = await supabase.from('assignment_notifications').select('*')
            .eq('user_id', userId).eq('id', payload.notificationId).is('dismissed_at', null)
            .abortSignal(AbortSignal.timeout(10000)).maybeSingle();
          if (!live()) return;
          if (data) {
            onOpenItem(data);
            onRefresh();
            return;
          }
        } catch { if (!live()) return; }
        // The inbox can retry loading the notification if connectivity failed.
        if (live()) { onRefresh(); onAnnouncement?.(); }
        return;
      }
      const id = notificationSetlist(action.notification.data, userId);
      if (id) { onRefresh(); onOpen(id); } else if (isAnnouncementPush(action.notification.data, userId)) { onRefresh(); onAnnouncement?.(); }
      else { const kind = calendarPushKind(action.notification.data, userId); if (kind) { onRefresh(); onCalendar?.(kind); } }
    }));
    if (!live()) { stop(); return stop; }
    await PushNotifications.createChannel({ id: 'assignments', name: 'Church notifications', description: 'Assignments, announcements, birthdays and special events', importance: 4, sound: 'default' });
    const permission = await pushPermission(true);
    if (!live()) { stop(); return stop; }
    if (permission.receive === 'granted') await PushNotifications.register();
    else if (live()) onStatus(permission.receive === 'denied' ? 'denied' : 'prompt');
  } catch { if (live()) onStatus('error'); }
  return stop;
}
