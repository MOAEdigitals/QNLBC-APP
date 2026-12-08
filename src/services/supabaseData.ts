import { readAllPages, readRelatedPages } from './readAllPages';
import { latestRead, beginReadMutation } from './latestRead';
import { cleanLeadingSongTitle, cleanEmptySectionLabels, cleanDuplicateChorusSections, uppercaseSectionLabels } from '../utils/songLyrics';
import { songTitleCase } from '../utils/songTitleCase';
import { supabase, isSupabaseConfigured } from '../supabase';
import {
  Song,
  Setlist,
  SetlistSongItem,
  SpecialNumberEntry,
  ChoirEntry,
  PracticeGroupEntry,
  PracticePartTrack,
  SongAttachment,
  BirthdayCelebrant,
  AnniversaryCelebrant,
  Visitor,
  SpecialRecognition,
  UserAccount,
  DatabaseStatusInfo,
  TableSyncStatus,
  LyricsMode,
} from '../types';

export class ConcurrencyConflictError extends Error {
  constructor(message = 'Conflict: The record has been modified by another user. Your draft has been preserved.') {
    super(message);
    this.name = 'ConcurrencyConflictError';
  }
}

// Helper to check for standard valid UUID
export function isUUID(str?: string | null): boolean {
  if (!str || typeof str !== 'string') return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str.trim());
}

// Helper to generate standard UUID v4
export function generateUUID(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// -------------------------------------------------------------
// Linked Lyrics Resolution (Requirement 15)
// Live lyrics resolve from songs through song_id
// Snapshot/custom lyrics use lyrics_snapshot
// Never overwrite catalog lyrics from schedule edits
// Never match or merge songs only by title
// -------------------------------------------------------------
export function resolveItemLyrics(
  item: {
    songId?: string | null;
    lyricsMode?: LyricsMode;
    lyricsSnapshot?: string | null;
    lyrics?: string;
  },
  songsCatalog: Song[] | Map<string, Song>
): string {
  const mode = item.lyricsMode || 'live';
  if (mode === 'live' && item.songId) {
    let song: Song | undefined;
    if (songsCatalog instanceof Map) {
      song = songsCatalog.get(item.songId);
    } else {
      song = songsCatalog.find((s) => s.id === item.songId);
    }
    if (song) {
      return song.lyrics || '';
    }
  }
  return item.lyricsSnapshot || item.lyrics || '';
}

// -------------------------------------------------------------
// PROFILES & AUTHENTICATION
// -------------------------------------------------------------
export async function fetchCurrentUserProfile(userId: string, surfaceConnectionError = false): Promise<UserAccount | null> {
  if (!isSupabaseConfigured() || !userId) return null;

  const { data, error, status } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .abortSignal(AbortSignal.timeout(15000))
    .maybeSingle();

  if (error || !data) {
    if (surfaceConnectionError && error) throw Object.assign(new Error('Could not verify your account.'), { status });
    console.warn('Failed to load profile for user', userId, error);
    return null;
  }

  return {
    id: data.id,
    username: data.username,
    directoryMemberId: data.directory_member_id || null,
    name: data.display_name || data.username,
    displayName: data.display_name || data.username,
    display_name: data.display_name || data.username,
    role: data.role as 'admin' | 'user',
    active: Boolean(data.active),
    permissions: {
      canAdd: data.role === 'admin' || Boolean(data.can_add),
      canEdit: data.role === 'admin' || Boolean(data.can_edit),
      canDelete: data.role === 'admin' || Boolean(data.can_delete),
      canUpload: data.role === 'admin' || data.can_upload !== false,
    },
    avatar: data.avatar_url || undefined,
    avatarUrl: data.avatar_url || undefined,
    avatar_url: data.avatar_url || null,
    revision: Number(data.revision) || 1,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
  };
}

export async function fetchAllProfiles(): Promise<UserAccount[]> {
  return latestRead('profiles', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('profiles')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: true }).order('id'));

    if (error || !data) {
      throw error || new Error('Unable to load accounts.');
    }

    return data.map((d) => ({
      id: d.id,
      username: d.username,
      directoryMemberId: d.directory_member_id || null,
      name: d.display_name || d.username,
      displayName: d.display_name || d.username,
      display_name: d.display_name || d.username,
      role: d.role as 'admin' | 'user',
      active: Boolean(d.active),
      permissions: {
        canAdd: d.role === 'admin' || Boolean(d.can_add),
        canEdit: d.role === 'admin' || Boolean(d.can_edit),
        canDelete: d.role === 'admin' || Boolean(d.can_delete),
        canUpload: d.role === 'admin' || d.can_upload !== false,
      },
      avatar: d.avatar_url || undefined,
      avatarUrl: d.avatar_url || undefined,
      avatar_url: d.avatar_url || null,
      revision: Number(d.revision) || 1,
      createdAt: d.created_at,
      updatedAt: d.updated_at,
    }));

    });
}

export async function updateUserProfile(
  targetUserId: string,
  updates: {
    displayName?: string;
    display_name?: string;
    avatarUrl?: string | null;
    avatar_url?: string | null;
    avatar?: string | null;
    role?: 'admin' | 'user';
    active?: boolean;
    canAdd?: boolean;
    canEdit?: boolean;
    canDelete?: boolean;
    canUpload?: boolean;
  },
  expectedRevision?: number
): Promise<UserAccount> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const payload: Record<string, any> = {};
    if (updates.displayName !== undefined) payload.display_name = updates.displayName;
    if (updates.display_name !== undefined) payload.display_name = updates.display_name;
    if (updates.avatarUrl !== undefined) payload.avatar_url = updates.avatarUrl;
    if (updates.avatar_url !== undefined) payload.avatar_url = updates.avatar_url;
    if (updates.avatar !== undefined) payload.avatar_url = updates.avatar;
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.active !== undefined) payload.active = updates.active;
    if (updates.canAdd !== undefined) payload.can_add = updates.canAdd;
    if (updates.canEdit !== undefined) payload.can_edit = updates.canEdit;
    if (updates.canDelete !== undefined) payload.can_delete = updates.canDelete;
    if (updates.canUpload !== undefined) payload.can_upload = updates.canUpload;

    let query = supabase
      .from('profiles')
      .update(payload)
      .eq('id', targetUserId);

    if (typeof expectedRevision === 'number') {
      query = query.eq('revision', expectedRevision);
    }

    const { error } = await query;

    if (error) {
      throw new ConcurrencyConflictError(
        error.message || 'Profile update conflict: user has been modified by another administrator.'
      );
    }

    // Read the authoritative profile separately. PostgREST can return a successful
    // update with no embedded row, which made `.single()` report a false failure.
    const { data, error: readError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', targetUserId)
      .maybeSingle();
    if (readError || !data) {
      throw new Error(readError?.message || 'Profile updated but could not be reloaded.');
    }

    return {
      id: data.id,
      username: data.username,
      directoryMemberId: data.directory_member_id || null,
      name: data.display_name || data.username,
      displayName: data.display_name || data.username,
      display_name: data.display_name || data.username,
      role: data.role as 'admin' | 'user',
      active: Boolean(data.active),
      permissions: {
        canAdd: data.role === 'admin' || Boolean(data.can_add),
        canEdit: data.role === 'admin' || Boolean(data.can_edit),
        canDelete: data.role === 'admin' || Boolean(data.can_delete),
        canUpload: data.role === 'admin' || data.can_upload !== false,
      },
      avatar: data.avatar_url || undefined,
      avatarUrl: data.avatar_url || undefined,
      avatar_url: data.avatar_url || null,
      revision: Number(data.revision) || 1,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
    };

    } finally { finishReadMutation(); }
}

export async function updateMyAvatar(avatar: string | null): Promise<UserAccount> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error('Please sign in again.');
    const { error } = await supabase.rpc('update_my_avatar', { new_avatar: avatar });
    if (error) throw new Error(error.message || 'Could not update profile picture.');
    const profile = await fetchCurrentUserProfile(auth.user.id);
    if (!profile || (profile.avatar || null) !== avatar) throw new Error('Profile picture could not be verified. Please refresh.');
    window.dispatchEvent(new Event('qnlbc-avatar-updated'));
    return profile;

    } finally { finishReadMutation(); }
}

export type IssuedAccountAccess = { code: string; expiresAt: string };

function readAccountCode(value: any): IssuedAccountAccess | null {
  return typeof value?.code === 'string' && /^[a-f0-9]{48}$/.test(value.code)
    && typeof value.expiresAt === 'string' && Date.parse(value.expiresAt) > Date.now()
    ? { code: value.code, expiresAt: value.expiresAt } : null;
}

export async function createManagedUser(input: { username: string; displayName: string; directoryMemberId?: string | null }): Promise<{ id: string; access: IssuedAccountAccess | null }> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    const result = await invokeAdminFunction('admin-create-user', input, 'Could not create account.');
    return { id: result.id, access: readAccountCode(result.access) };

    } finally { finishReadMutation(); }
}

export async function updateManagedUser(input: { userId: string; username: string; displayName: string; directoryMemberId?: string | null }): Promise<void> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    await invokeAdminFunction('admin-update-user', input, 'Could not update account.');

    } finally { finishReadMutation(); }
}

export async function issueManagedAccountCode(userId: string): Promise<IssuedAccountAccess> {
  const result = await invokeAdminFunction('admin-issue-account-code', { userId }, 'Could not issue a reset code.');
  const access = readAccountCode(result);
  if (!access) throw new Error('The reset code could not be confirmed. Please try again.');
  return access;
}

export async function deleteManagedUser(userId: string): Promise<void> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    await invokeAdminFunction('admin-delete-user', { userId }, 'Could not delete account.');

    } finally { finishReadMutation(); }
}

async function invokeAdminFunction(name: string, body: unknown, fallback: string): Promise<any> {
  let { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    const refreshed = await supabase.auth.refreshSession();
    sessionData = refreshed.data;
  }
  const token = sessionData.session?.access_token;
  if (!token) throw new Error('Your session expired. Please sign in again.');

  const { data, error } = await supabase.functions.invoke(name, {
    body,
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!error && !data?.error) {
    const confirmed = name === 'admin-create-user' ? isUUID(data?.id) : data?.success === true;
    if (!confirmed) throw new Error('The account service returned an unexpected response. The operation could not be confirmed.');
    return data;
  }

  let message = data?.error || '';
  const context = (error as { context?: Response } | null)?.context;
  if (!message && context) {
    try {
      const responseBody = await context.clone().json();
      message = responseBody?.error || responseBody?.message || '';
    } catch {
      // Keep the normal SDK error below when the response is not JSON.
    }
  }
  throw new Error(message || error?.message || fallback);
}

export async function setProfileRole(userId: string, role: 'admin' | 'user'): Promise<void> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    if (!isSupabaseConfigured()) return;
    const { error } = await supabase.from('profiles').update({ role }).eq('id', userId);
    if (error) {
      throw new Error(error.message);
    }

    } finally { finishReadMutation(); }
}

export async function toggleProfileActive(userId: string, active: boolean): Promise<void> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    if (!isSupabaseConfigured()) return;
    const { error } = await supabase.from('profiles').update({ active }).eq('id', userId);
    if (error) {
      throw new Error(error.message);
    }

    } finally { finishReadMutation(); }
}

export async function setProfilePermissions(
  userId: string,
  permissions: { canAdd: boolean; canEdit: boolean; canDelete: boolean; canUpload: boolean }
): Promise<UserAccount> {
  const finishReadMutation = beginReadMutation('profiles');
  try {
    return updateUserProfile(userId, permissions);

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// GENERIC RPC SOFT DELETE & RESTORE
// -------------------------------------------------------------
export async function executeSoftDelete(
  targetTable: string,
  targetId: string,
  expectedRevision: number
): Promise<number> {
  if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.rpc('soft_delete_record', {
    target_table: targetTable,
    target_id: targetId,
    expected_revision: expectedRevision,
  });

  if (error) {
    throw new ConcurrencyConflictError(
      error.message || `Failed to delete record in ${targetTable}: revision conflict or already removed.`
    );
  }

  return Number(data);
}

export async function executeRestore(
  targetTable: string,
  targetId: string,
  expectedRevision: number
): Promise<number> {
  if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

  const { data, error } = await supabase.rpc('restore_record', {
    target_table: targetTable,
    target_id: targetId,
    expected_revision: expectedRevision,
  });

  if (error) {
    throw new ConcurrencyConflictError(
      error.message || `Failed to restore record in ${targetTable}: revision conflict.`
    );
  }

  return Number(data);
}

// -------------------------------------------------------------
// SONGS DATA ACCESS
// -------------------------------------------------------------
export function mapSongFromDB(row: any): Song {
  const metadata = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
  return {
    id: row.id,
    title: row.title,
    previousTitles: Array.isArray(metadata.previousTitles) ? metadata.previousTitles.filter((title: unknown) => typeof title === 'string') : [],
    artist: row.artist || undefined,
    lyrics: cleanDuplicateChorusSections(cleanEmptySectionLabels(cleanLeadingSongTitle(row.title || '', row.lyrics || ''))),
    attachments: Array.isArray(metadata.attachments) ? metadata.attachments : [],
    category: row.category || undefined,
    categories: Array.isArray(row.categories) ? row.categories : [],
    minusOneLink: row.minus_one_link || undefined,
    minus_one_link: row.minus_one_link || undefined,
    isStarred: Boolean(row.is_starred),
    is_starred: Boolean(row.is_starred),
    starred: Boolean(row.is_starred),
    isWelcomeSong: Boolean(row.is_welcome_song),
    is_welcome_song: Boolean(row.is_welcome_song),
    isClosingSong: Boolean(row.is_closing_song),
    is_closing_song: Boolean(row.is_closing_song),
    isThemeSong: Boolean(row.is_theme_song),
    is_theme_song: Boolean(row.is_theme_song),
    revision: Number(row.revision) || 1,
    createdAt: row.created_at,
    created_at: row.created_at,
    updatedAt: row.updated_at || new Date().toISOString(),
    updated_at: row.updated_at,
    deletedAt: row.deleted_at || null,
    deleted_at: row.deleted_at || null,
  };
}

export async function fetchSongs(): Promise<Song[]> {
  return latestRead('songs', async () => {
    if (!isSupabaseConfigured()) return [];
    const read = (offset: number, pageSize: number, counted = false) => {
      let query = supabase.from('songs').select('*', counted ? { count: 'exact' } : undefined)
        .is('deleted_at', null).order('title', { ascending: true }).order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (typeof query.abortSignal === 'function') query = query.abortSignal(AbortSignal.timeout(30000));
      return query;
    };
    const first = await read(0, 500, true);
    if (first.error) throw first.error;
    const rows: any[] = [...(first.data || [])];
    const seen = new Set(rows.map(row => row.id));
    const changed = () => new Error('Song library changed while loading. Please refresh.');
    if (seen.size !== rows.length) throw changed();
    const append = (page: typeof first) => {
      if (page.error) throw page.error;
      const batch = page.data || [];
      for (const row of batch) {
        if (seen.has(row.id)) throw changed();
        seen.add(row.id);
        rows.push(row);
      }
      return batch.length;
    };

    const count = first.count;
    if (typeof count === 'number') {
      const pageSize = rows.length;
      if (!pageSize && count > 0) throw changed();
      for (let offset = pageSize; offset < count; offset += 4 * pageSize) {
        const starts = Array.from({ length: Math.min(4, Math.ceil((count - offset) / pageSize)) }, (_, index) => offset + index * pageSize);
        const pages = await Promise.all(starts.map(start => read(start, pageSize)));
        pages.forEach(append);
      }
      if (rows.length !== count) throw changed();
    } else if (rows.length) {
      while (append(await read(rows.length, 500))) { /* A short page can still precede more rows. */ }
    }
    return rows.map(mapSongFromDB);
  });
}

export async function saveSong(song: Partial<Song>, isNew = false): Promise<Song> {
  const finishReadMutation = beginReadMutation('songs');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    // Preserve rename history for older setlists that stored only a title.
    let existingMetadata: Record<string, any> = {};
    let previousTitle: string | undefined;
    const creating = isNew || !isUUID(song.id);
    if (!creating) {
      const { data: existing, error } = await supabase.from('songs').select('title,metadata').eq('id', song.id).single();
      if (error || !existing) throw error || new Error('Song not found');
      existingMetadata = existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {};
      previousTitle = existing.title;
    }
    const previousTitles = [...new Set([
      ...(Array.isArray(existingMetadata.previousTitles) ? existingMetadata.previousTitles : []),
      ...(previousTitle && previousTitle !== song.title?.trim() ? [previousTitle] : []),
    ].filter((title): title is string => typeof title === 'string' && Boolean(title.trim())))];

    const payload = {
      title: (creating ? songTitleCase(song.title || '') : song.title?.trim()) || 'Untitled Song',
      artist: song.artist?.trim() || null,
      lyrics: uppercaseSectionLabels(cleanDuplicateChorusSections(cleanEmptySectionLabels(cleanLeadingSongTitle(song.title || '', song.lyrics || '')))),
      category: song.category?.trim() || null,
      categories: song.categories || [],
      minus_one_link: (song.minusOneLink || song.minus_one_link)?.trim() || null,
      is_starred: Boolean(song.isStarred ?? song.is_starred ?? song.starred),
      is_welcome_song: Boolean(song.isWelcomeSong ?? song.is_welcome_song),
      is_closing_song: Boolean(song.isClosingSong ?? song.is_closing_song),
      is_theme_song: Boolean(song.isThemeSong ?? song.is_theme_song),
      metadata: {
        ...existingMetadata,
        previousTitles,
        attachments: Array.isArray(song.attachments) ? song.attachments : [],
      },
    };

    if (creating) {
      const { data, error } = await supabase
        .from('songs')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create song');
      return mapSongFromDB(data);
    }

    const expectedRev = song.revision || 1;
    const { data, error } = await supabase
      .from('songs')
      .update(payload)
      .eq('id', song.id)
      .eq('revision', expectedRev)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) {
      // Some API responses omit the updated row. Confirm the intended write before
      // reporting failure; never treat a zero-row/stale-revision update as success.
      const { data: reloaded, error: reloadError } = await supabase.from('songs').select('*').eq('id', song.id).maybeSingle();
      if (reloadError) throw reloadError;
      const same = (a: unknown, b: unknown): boolean => {
        if (a === b) return true;
        if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
        if (Array.isArray(a) !== Array.isArray(b)) return false;
        const keys = Object.keys(a);
        return keys.length === Object.keys(b).length && keys.every(key => same((a as any)[key], (b as any)[key]));
      };
      if (reloaded && !reloaded.deleted_at && Number(reloaded.revision) === expectedRev + 1 && Object.entries(payload).every(([key, value]) => same(reloaded[key], value))) return mapSongFromDB(reloaded);
      throw new ConcurrencyConflictError('This song changed while you were editing. Please review the refreshed song and try again.');
    }

    return mapSongFromDB(data);

    } finally { finishReadMutation(); }
}

export async function deleteSong(songId: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('songs');
  try {
    await executeSoftDelete('songs', songId, expectedRevision);

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// SETLISTS & SETLIST ITEMS DATA ACCESS
// -------------------------------------------------------------
export async function fetchSetlists(): Promise<Setlist[]> {
  return latestRead('setlists', async () => {
    if (!isSupabaseConfigured()) return [];

    // Query setlists and active setlist_items
    const { data: setlistsData, error: setlistErr } = await readAllPages(() => supabase
      .from('setlists')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('service_date', { ascending: false }).order('id'));

    if (setlistErr) throw setlistErr;
    if (!setlistsData || setlistsData.length === 0) return [];

    const setlistIds = setlistsData.map((s) => s.id);
    const { data: itemsData, error: itemsErr } = await readRelatedPages(setlistIds, batch => supabase
      .from('setlist_items')
      .select('*', { count: 'exact' })
      .in('setlist_id', batch)
      .is('deleted_at', null)
      .order('position', { ascending: true }).order('id'));

    if (itemsErr) throw itemsErr;

    const itemsBySetlistId = new Map<string, any[]>();
    for (const item of itemsData || []) {
      const list = itemsBySetlistId.get(item.setlist_id) || [];
      list.push(item);
      itemsBySetlistId.set(item.setlist_id, list);
    }

    return setlistsData.map(row => mapSavedSetlist(row, itemsBySetlistId.get(row.id) || []));

    });
}

function mapSavedSetlist(row: any, items: any[]): Setlist {
    const mapItems = (section: string): SetlistSongItem[] =>
      items
        .filter((i) => i.section === section)
        .sort((a, b) => a.position - b.position)
        .map((i) => ({
          id: i.id,
          songId: i.song_id || undefined,
          song_id: i.song_id || undefined,
          title: i.song_title,
          keyNote: i.key_note || undefined,
          key_note: i.key_note || undefined,
          notes: i.notes || undefined,
          lyricsMode: i.lyrics_mode as LyricsMode,
          lyrics_mode: i.lyrics_mode as LyricsMode,
          lyricsSnapshot: i.lyrics_snapshot || null,
          lyrics_snapshot: i.lyrics_snapshot || null,
          sourceSongRevision: i.source_song_revision ? Number(i.source_song_revision) : null,
          source_song_revision: i.source_song_revision ? Number(i.source_song_revision) : null,
          revision: Number(i.revision) || 1,
        }));

    return {
      id: row.id,
      type: row.type,
      title: row.title || undefined,
      date: row.service_date,
      service_date: row.service_date,
      displayOrder: row.display_order ?? undefined,
      display_order: row.display_order ?? null,
      presider: row.presider || undefined,
      welcomeSong: row.welcome_song || undefined,
      welcome_song: row.welcome_song || undefined,
      closingSong: row.closing_song || undefined,
      closing_song: row.closing_song || undefined,
      themeSong: row.theme_song || undefined,
      theme_song: row.theme_song || undefined,
      sundaySchool: {
        songLeader: row.sunday_school_leader || '',
        songs: mapItems('sunday_school'),
        notes: row.sunday_school_notes || undefined,
      },
      worshipService: {
        songLeader: row.worship_leader || '',
        songs: mapItems('worship'),
        notes: row.worship_notes || undefined,
      },
      program: {
        songLeader: row.program_leader || '',
        songs: mapItems('program'),
        notes: row.program_notes || undefined,
      },
      generalNotes: row.general_notes || undefined,
      general_notes: row.general_notes || undefined,
      revision: Number(row.revision) || 1,
      createdAt: row.created_at,
      created_at: row.created_at,
      updatedAt: row.updated_at || new Date().toISOString(),
      updated_at: row.updated_at,
      deletedAt: row.deleted_at || null,
      deleted_at: row.deleted_at || null,
    };
}

const pendingSetlistRequests = new Map<string, string>();

export async function saveSetlist(setlist: Partial<Setlist>, isNew = false): Promise<Setlist> {
  const finishReadMutation = beginReadMutation('setlists');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const setlistPayload = {
      type: setlist.type || 'sunday',
      title: setlist.title?.trim() || null,
      service_date: setlist.date || setlist.service_date || new Date().toISOString().slice(0, 10),
      presider: setlist.presider?.trim() || null,
      welcome_song: (setlist.welcomeSong || setlist.welcome_song)?.trim() || null,
      closing_song: (setlist.closingSong || setlist.closing_song)?.trim() || null,
      theme_song: (setlist.themeSong || setlist.theme_song)?.trim() || null,
      sunday_school_leader: setlist.sundaySchool?.songLeader?.trim() || null,
      sunday_school_notes: setlist.sundaySchool?.notes?.trim() || null,
      worship_leader: setlist.worshipService?.songLeader?.trim() || null,
      worship_notes: setlist.worshipService?.notes?.trim() || null,
      program_leader: setlist.program?.songLeader?.trim() || null,
      program_notes: setlist.program?.notes?.trim() || null,
      general_notes: (setlist.generalNotes || setlist.general_notes)?.trim() || null,
    };

    const items = [
      ['sunday_school', setlist.sundaySchool?.songs || []],
      ['worship', setlist.worshipService?.songs || []],
      ['program', setlist.program?.songs || []],
    ].flatMap(([section, entries]) => (entries as SetlistSongItem[]).map((item, position) => ({
      id: isUUID(item.id) ? item.id : null, section, position,
      song_id: isUUID(item.songId || item.song_id) ? (item.songId || item.song_id) : null,
      song_title: item.title?.trim() || 'Untitled', key_note: (item.keyNote || item.key_note)?.trim() || null,
      notes: item.notes?.trim() || null, lyrics_mode: item.lyricsMode || item.lyrics_mode || 'live',
      lyrics_snapshot: item.lyricsSnapshot || item.lyrics_snapshot || null,
      source_song_revision: item.sourceSongRevision || item.source_song_revision || null,
    })));
    const payload = { target_id: isUUID(setlist.id) ? setlist.id : null,
      expected_revision: setlist.revision || 1, creating: isNew || !isUUID(setlist.id),
      parent_payload: setlistPayload, items_payload: items };
    const key = JSON.stringify(payload);
    const requestId = pendingSetlistRequests.get(key) || generateUUID();
    pendingSetlistRequests.set(key, requestId);
    const { data, error } = await supabase.rpc('save_setlist_atomic', { request_id: requestId, ...payload });
    if (error || !data?.parent || !Array.isArray(data.items)) {
      throw new Error(error?.message || 'Setlist save could not be confirmed. Your draft is preserved.');
    }
    pendingSetlistRequests.delete(key);
    return mapSavedSetlist(data.parent, data.items);

    } finally { finishReadMutation(); }
}
export async function deleteSetlist(setlistId: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('setlists');
  try {
    await executeSoftDelete('setlists', setlistId, expectedRevision);

    } finally { finishReadMutation(); }
}

export async function saveSetlistOrder(date: string, orderedIds: string[], expectedRevisions: Record<string, number>) {
  const finishReadMutation = beginReadMutation('setlists');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.rpc('reorder_setlist_cards', {
      p_service_date: date, p_ordered_ids: orderedIds, p_expected_revisions: expectedRevisions,
    });
    if (error) throw new Error(error.message);
    if (!Array.isArray(data) || data.length !== orderedIds.length || data.some((row, index) => row.id !== orderedIds[index] || row.display_order !== index || !Number.isFinite(Number(row.revision)))) {
      throw new Error('The saved order could not be confirmed. Reload before trying again.');
    }
    return data.map(row => ({ id: row.id as string, displayOrder: Number(row.display_order), revision: Number(row.revision), updatedAt: row.updated_at as string }));

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// SPECIAL NUMBERS DATA ACCESS
// -------------------------------------------------------------
export function mapSpecialNumberFromDB(row: any): SpecialNumberEntry {
  return {
    id: row.id,
    performerName: row.performer_name,
    performer_name: row.performer_name,
    scheduledDate: row.scheduled_date,
    scheduled_date: row.scheduled_date,
    songId: row.song_id || undefined,
    song_id: row.song_id || undefined,
    songTitle: row.song_title || undefined,
    song_title: row.song_title || undefined,
    lyricsMode: row.lyrics_mode as LyricsMode,
    lyrics_mode: row.lyrics_mode as LyricsMode,
    lyricsSnapshot: row.lyrics_snapshot || null,
    lyrics_snapshot: row.lyrics_snapshot || null,
    sourceSongRevision: row.source_song_revision ? Number(row.source_song_revision) : null,
    source_song_revision: row.source_song_revision ? Number(row.source_song_revision) : null,
    minusOneLink: row.minus_one_link || undefined,
    minus_one_link: row.minus_one_link || undefined,
    notes: row.notes || undefined,
    lyrics: row.lyrics_snapshot || undefined,
    status: row.status || 'scheduled',
    revision: Number(row.revision) || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export async function fetchSpecialNumbers(): Promise<SpecialNumberEntry[]> {
  return latestRead('specialNumbers', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('special_numbers')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('scheduled_date', { ascending: false }).order('id'));

    if (error) throw error;
    return (data || []).map(mapSpecialNumberFromDB);

    });
}

export async function saveSpecialNumber(
  entry: Partial<SpecialNumberEntry>,
  isNew = false
): Promise<SpecialNumberEntry> {
  const finishReadMutation = beginReadMutation('specialNumbers');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const rawSongId = (entry.songId || entry.song_id)?.trim();
    const validSongId = isUUID(rawSongId) ? rawSongId : null;

    const payload = {
      performer_name: (entry.performerName || entry.performer_name)?.trim() || 'Performer',
      scheduled_date: entry.scheduledDate || entry.scheduled_date || new Date().toISOString().slice(0, 10),
      song_id: validSongId,
      song_title: (entry.songTitle || entry.song_title)?.trim() || null,
      lyrics_mode: entry.lyricsMode || entry.lyrics_mode || 'live',
      lyrics_snapshot: entry.lyricsSnapshot || entry.lyrics_snapshot || entry.lyrics || null,
      source_song_revision: entry.sourceSongRevision || entry.source_song_revision || null,
      minus_one_link: (entry.minusOneLink || entry.minus_one_link)?.trim() || null,
      notes: entry.notes?.trim() || null,
      status: entry.status || 'scheduled',
    };

    const hasValidUUID = isUUID(entry.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('special_numbers')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create special number');
      return mapSpecialNumberFromDB(data);
    }

    const expectedRev = entry.revision || 1;
    const { data, error } = await supabase
      .from('special_numbers')
      .update(payload)
      .eq('id', entry.id)
      .eq('revision', expectedRev)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(
        error?.message || 'Special number update conflict: modified by another user.'
      );
    }

    return mapSpecialNumberFromDB(data);

    } finally { finishReadMutation(); }
}

export async function deleteSpecialNumber(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('specialNumbers');
  try {
    await executeSoftDelete('special_numbers', id, expectedRevision);

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// CHOIR ENTRIES DATA ACCESS
// -------------------------------------------------------------
export function mapChoirEntryFromDB(row: any): ChoirEntry {
  return {
    id: row.id,
    mediaAttachments: row.media_attachments || [],
    date: row.service_date,
    service_date: row.service_date,
    choirGroup: row.choir_group,
    choir_group: row.choir_group,
    songId: row.song_id || undefined,
    song_id: row.song_id || undefined,
    songTitle: row.song_title,
    song_title: row.song_title,
    lyricsMode: row.lyrics_mode as LyricsMode,
    lyrics_mode: row.lyrics_mode as LyricsMode,
    lyricsSnapshot: row.lyrics_snapshot || null,
    lyrics_snapshot: row.lyrics_snapshot || null,
    sourceSongRevision: row.source_song_revision ? Number(row.source_song_revision) : null,
    source_song_revision: row.source_song_revision ? Number(row.source_song_revision) : null,
    lyrics: row.lyrics_snapshot || undefined,
    notes: row.notes || undefined,
    isDone: Boolean(row.is_done),
    is_done: Boolean(row.is_done),
    revision: Number(row.revision) || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

export async function fetchChoirEntries(): Promise<ChoirEntry[]> {
  return latestRead('choir', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('choir_entries')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('service_date', { ascending: false }).order('id'));

    if (error) throw error;
    return (data || []).map(mapChoirEntryFromDB);

    });
}

export async function saveChoirEntry(entry: Partial<ChoirEntry>, isNew = false): Promise<ChoirEntry> {
  const finishReadMutation = beginReadMutation('choir');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const rawSongId = (entry.songId || entry.song_id)?.trim();
    const validSongId = isUUID(rawSongId) ? rawSongId : null;

    const payload = {
      media_attachments: entry.mediaAttachments || [],
      choir_group: (entry.choirGroup || entry.choir_group)?.trim() || 'Church Choir',
      service_date: entry.date || entry.service_date || new Date().toISOString().slice(0, 10),
      song_id: validSongId,
      song_title: (entry.songTitle || entry.song_title)?.trim() || 'Untitled',
      lyrics_mode: entry.lyricsMode || entry.lyrics_mode || 'live',
      lyrics_snapshot: entry.lyricsSnapshot || entry.lyrics_snapshot || entry.lyrics || null,
      source_song_revision: entry.sourceSongRevision || entry.source_song_revision || null,
      notes: entry.notes?.trim() || null,
      is_done: Boolean(entry.isDone ?? entry.is_done),
    };

    const hasValidUUID = isUUID(entry.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('choir_entries')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create choir entry');
      return mapChoirEntryFromDB(data);
    }

    const expectedRev = entry.revision || 1;
    const { data, error } = await supabase
      .from('choir_entries')
      .update(payload)
      .eq('id', entry.id)
      .eq('revision', expectedRev)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(
        error?.message || 'Choir entry update conflict: modified by another user.'
      );
    }

    return mapChoirEntryFromDB(data);

    } finally { finishReadMutation(); }
}

export async function deleteChoirEntry(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('choir');
  try {
    await executeSoftDelete('choir_entries', id, expectedRevision);

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// PRACTICE ENTRIES & VOCAL PARTS DATA ACCESS
// -------------------------------------------------------------
export function formatSupabaseError(error: any): string {
  if (!error) return 'Unknown database error';
  const parts: string[] = [];
  if (error.message) parts.push(`message: ${error.message}`);
  if (error.code) parts.push(`code: ${error.code}`);
  if (error.details) parts.push(`details: ${error.details}`);
  if (error.hint) parts.push(`hint: ${error.hint}`);
  return parts.length > 0 ? parts.join(' | ') : String(error);
}

function mapAttachmentFromDB(row: any): SongAttachment {
  return {
    id: row.id,
    name: row.name,
    category: row.category || undefined,
    type: row.kind,
    url: row.external_url || undefined,
    urlOrData: row.external_url || undefined,
    uploadedAt: row.created_at,
    createdAt: row.created_at,
    revision: Number(row.revision) || 1,
    position: row.position,
  };
}

function mapPracticeRowToEntry(
  row: any,
  parts: PracticePartTrack[] = [],
  attachments: SongAttachment[] = []
): PracticeGroupEntry {
  return {
    id: row.id,
    groupName: row.group_name,
    group_name: row.group_name,
    targetDate: row.target_date || undefined,
    target_date: row.target_date || undefined,
    practiceDate: row.practice_date || undefined,
    practice_date: row.practice_date || undefined,
    practiceTime: row.practice_time || undefined,
    practice_time: row.practice_time || undefined,
    assignedEvent: row.assigned_event || undefined,
    assigned_event: row.assigned_event || undefined,
    songId: row.song_id || undefined,
    song_id: row.song_id || undefined,
    songTitle: row.song_title,
    song_title: row.song_title,
    lyrics: row.lyrics_snapshot || '',
    lyricsMode: row.lyrics_mode as LyricsMode,
    lyrics_mode: row.lyrics_mode as LyricsMode,
    lyricsSnapshot: row.lyrics_snapshot || null,
    lyrics_snapshot: row.lyrics_snapshot || null,
    sourceSongRevision: row.source_song_revision ? Number(row.source_song_revision) : null,
    source_song_revision: row.source_song_revision ? Number(row.source_song_revision) : null,
    notes: row.notes || undefined,
    parts,
    vocalParts: parts,
    attachments,
    customAttachments: attachments,
    isDone: Boolean(row.is_done),
    is_done: Boolean(row.is_done),
    revision: Number(row.revision) || 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at || new Date().toISOString(),
  };
}

function mapPracticeSnapshot(practices: any[], vocalParts: any[], attachments: any[]): PracticeGroupEntry[] {
  const practiceAttachmentsByOwner = new Map<string, SongAttachment[]>();
  for (const attachment of attachments.filter(row => row.owner_type === 'practice')) {
    const list = practiceAttachmentsByOwner.get(attachment.owner_id) || [];
    list.push(mapAttachmentFromDB(attachment));
    practiceAttachmentsByOwner.set(attachment.owner_id, list);
  }

  const audioAttachmentByPart = new Map<string, any>();
  for (const attachment of attachments.filter(row => row.owner_type === 'vocal_part')) {
    if (!audioAttachmentByPart.has(attachment.owner_id)) {
      audioAttachmentByPart.set(attachment.owner_id, attachment);
    }
  }

  const partsByPracticeId = new Map<string, PracticePartTrack[]>();
  for (const part of vocalParts) {
    const list = partsByPracticeId.get(part.practice_id) || [];
    const audioAttachment = audioAttachmentByPart.get(part.id);
    list.push({
      id: part.id,
      partLabel: part.label === 'Custom' ? part.custom_label || 'Custom' : part.label,
      customLabel: part.custom_label || undefined,
      custom_label: part.custom_label || undefined,
      name: part.name || undefined,
      notes: part.notes || undefined,
      type: audioAttachment?.kind || undefined,
      audioUrl: audioAttachment?.external_url || undefined,
      urlOrData: audioAttachment?.external_url || undefined,
      position: part.position,
      revision: Number(part.revision) || 1,
      createdAt: part.created_at,
    });
    partsByPracticeId.set(part.practice_id, list);
  }

  return practices.map((row) => {
    const parts = partsByPracticeId.get(row.id) || [];
    const attachments = practiceAttachmentsByOwner.get(row.id) || [];
    return mapPracticeRowToEntry(row, parts, attachments);
  });
}

export async function fetchPracticeEntries(): Promise<PracticeGroupEntry[]> {
  return latestRead('practice', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data: practices, error: practiceErr } = await readAllPages(() => supabase
      .from('practice_entries')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('practice_date', { ascending: false }).order('id'));

    if (practiceErr) {
      console.error('Error fetching practice entries from Supabase:', formatSupabaseError(practiceErr), practiceErr);
      throw practiceErr;
    }
    if (!practices || practices.length === 0) return [];

    const practiceIds = practices.map((p) => p.id);
    const { data: vocalParts, error: partsErr } = await readRelatedPages(practiceIds, batch => supabase
      .from('vocal_parts')
      .select('*', { count: 'exact' })
      .in('practice_id', batch)
      .is('deleted_at', null)
      .order('position', { ascending: true }).order('id'));

    if (partsErr) throw partsErr;

    const partIds = (vocalParts || []).map((part) => part.id);
    const [{ data: practiceAttachments, error: practiceAttachmentsErr }, { data: partAttachments, error: partAttachmentsErr }] =
      await Promise.all([
        readRelatedPages(practiceIds, batch => supabase
          .from('attachments')
          .select('*', { count: 'exact' })
          .eq('owner_type', 'practice')
          .in('owner_id', batch)
          .is('deleted_at', null)
          .order('position', { ascending: true }).order('id')),
        partIds.length > 0
          ? readRelatedPages(partIds, batch => supabase
              .from('attachments')
              .select('*', { count: 'exact' })
              .eq('owner_type', 'vocal_part')
              .in('owner_id', batch)
              .is('deleted_at', null)
              .order('position', { ascending: true }).order('id'))
          : Promise.resolve({ data: [], error: null }),
      ]);

    if (practiceAttachmentsErr) throw practiceAttachmentsErr;
    if (partAttachmentsErr) throw partAttachmentsErr;

    return mapPracticeSnapshot(practices, vocalParts || [], [...(practiceAttachments || []), ...(partAttachments || [])]);

    });
}

function buildPracticePayload(entry: Partial<PracticeGroupEntry>) {
  const rawSongId = (entry.songId || entry.song_id)?.trim();
  const validSongId = rawSongId && isUUID(rawSongId) ? rawSongId : null;

  return {
    group_name: (entry.groupName ?? entry.group_name ?? '').trim(),
    target_date: entry.targetDate || entry.target_date || null,
    practice_date: entry.practiceDate || entry.practice_date || null,
    practice_time: (entry.practiceTime || entry.practice_time)?.trim() || null,
    assigned_event: (entry.assignedEvent || entry.assigned_event)?.trim() || null,
    song_id: validSongId,
    song_title: (entry.songTitle || entry.song_title)?.trim() || 'Untitled',
    lyrics_mode: entry.lyricsMode || entry.lyrics_mode || 'live',
    lyrics_snapshot: entry.lyricsSnapshot || entry.lyrics_snapshot || entry.lyrics || null,
    source_song_revision:
      entry.sourceSongRevision !== undefined && entry.sourceSongRevision !== null
        ? Number(entry.sourceSongRevision)
        : entry.source_song_revision !== undefined && entry.source_song_revision !== null
        ? Number(entry.source_song_revision)
        : null,
    notes: entry.notes?.trim() || null,
    is_done: Boolean(entry.isDone ?? entry.is_done ?? false),
  };
}

async function syncOwnerAttachments(
  ownerType: 'practice' | 'vocal_part',
  ownerId: string,
  attachments: SongAttachment[]
): Promise<void> {
  const { data: existingRows, error: fetchError } = await supabase
    .from('attachments')
    .select('id, position, revision')
    .eq('owner_type', ownerType)
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .order('position', { ascending: true });

  if (fetchError) throw fetchError;

  const keptIds = new Set<string>();
  const usableAttachments = attachments.filter((attachment) =>
    Boolean((attachment.url || attachment.urlOrData || '').trim())
  );

  for (let position = 0; position < usableAttachments.length; position++) {
    const attachment = usableAttachments[position];
    const externalUrl = (attachment.url || attachment.urlOrData || '').trim();
    const match =
      (isUUID(attachment.id)
        ? existingRows?.find((row) => row.id === attachment.id)
        : undefined) || existingRows?.find((row) => row.position === position);

    const payload = {
      owner_type: ownerType,
      owner_id: ownerId,
      name: attachment.name?.trim() || 'Audio Track',
      category: attachment.category || null,
      kind: attachment.type || 'audio',
      media_id: null,
      external_url: externalUrl,
      text_content: null,
      position,
    };

    if (match) {
      const { data, error } = await supabase
        .from('attachments')
        .update(payload)
        .eq('id', match.id)
        .select('id')
        .single();
      if (error || !data) throw error || new Error('Failed to update attachment metadata');
      keptIds.add(data.id);
    } else {
      const { data, error } = await supabase
        .from('attachments')
        .insert(payload)
        .select('id')
        .single();
      if (error || !data) throw error || new Error('Failed to create attachment metadata');
      keptIds.add(data.id);
    }
  }

  for (const existing of existingRows || []) {
    if (!keptIds.has(existing.id)) {
      await executeSoftDelete('attachments', existing.id, Number(existing.revision) || 1);
    }
  }
}

function vocalPartDatabaseFields(part: PracticePartTrack) {
  const standardLabels = ['Soprano', 'Alto', 'Tenor', 'Bass', 'Baritone', 'Lead', 'Harmony', 'Choir / All', 'Custom'];
  const displayLabel = part.partLabel?.trim() || 'Custom';
  const label = standardLabels.includes(displayLabel) ? displayLabel : 'Custom';
  const customLabel = (part.customLabel || part.custom_label)?.trim() || (label === 'Custom' && displayLabel !== 'Custom' ? displayLabel : '');
  if (label === 'Custom' && !customLabel) throw new Error('Enter a name for the custom vocal part.');
  return { label, custom_label: label === 'Custom' ? customLabel : null };
}

async function insertPracticeVocalPart(payload: { practice_id: string; label: string; custom_label: string | null; name: string | null; notes: string | null; id?: string }) {
  let position = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    // Deleted rows also occupy their positions under the database constraint.
    const { data: latest, error: lookupError } = await supabase
      .from('vocal_parts')
      .select('position')
      .eq('practice_id', payload.practice_id)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;
    position = Math.max(position, latest ? Number(latest.position) + 1 : 0);

    const { data, error } = await supabase
      .from('vocal_parts').insert({ ...payload, position }).select('*').single();
    if (data && !error) return data;
    if (error?.code !== '23505' || !error.message.includes('vocal_parts_practice_id_position_key')) {
      throw error || new Error('No vocal part returned after insert');
    }
    // A concurrent insert or a row hidden by RLS can occupy the candidate.
    position++;
  }
  throw new Error('Could not save this vocal part. Your recording is ready. Tap Save to retry.');
}

/**
 * Saves one vocal contribution without updating its parent practice. This is the
 * member-safe path used for recorded/uploaded vocal parts; RLS restricts regular
 * members to rows they created while administrators retain full access.
 */
export async function savePracticeVocalPart(
  practiceId: string,
  part: PracticePartTrack
): Promise<PracticePartTrack> {
  const finishReadMutation = beginReadMutation('practice');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');
    if (!practiceId || !isUUID(practiceId)) {
      throw new Error('Invalid practice ID for vocal part: ' + practiceId);
    }
    if (!isUUID(part.id)) throw new Error('A stable vocal part ID is required.');

    const { data: parent, error: parentError } = await supabase
      .from('practice_entries')
      .select('id')
      .eq('id', practiceId)
      .is('deleted_at', null)
      .maybeSingle();
    if (parentError) throw parentError;
    if (!parent) throw new Error('Practice no longer exists or could not be accessed.');

    const existingResult = await supabase
      .from('vocal_parts')
      .select('id')
      .eq('id', part.id)
      .eq('practice_id', practiceId)
      .is('deleted_at', null)
      .maybeSingle();
    if (existingResult.error) throw existingResult.error;

    const payload = {
      practice_id: practiceId,
      ...vocalPartDatabaseFields(part),
      name: part.name?.trim() || null,
      notes: part.notes?.trim() || null,
    };

    const { data: savedPart, error: saveError } = existingResult.data
      ? await supabase
          .from('vocal_parts')
          .update(payload)
          .eq('id', existingResult.data.id)
          .select('*')
          .single()
      // Reuse the modal's UUID even if a previous attempt saved the row but failed
      // while syncing attachments (or the insert response was lost).
      : { data: await insertPracticeVocalPart({ ...payload, id: part.id }), error: null };

    if (saveError || !savedPart) {
      throw saveError || new Error('No vocal part returned after save');
    }

    const audioUrl = (part.audioUrl || part.urlOrData || '').trim();
    await syncOwnerAttachments(
      'vocal_part',
      savedPart.id,
      audioUrl
        ? [
            {
              id: part.id,
              name: part.name || `${part.partLabel || 'Vocal'} Practice Track`,
              type: part.type || 'audio',
              url: audioUrl,
              urlOrData: audioUrl,
            },
          ]
        : []
    );

    return {
      ...part,
      id: savedPart.id,
      partLabel: savedPart.label === 'Custom' ? savedPart.custom_label || 'Custom' : savedPart.label,
      customLabel: savedPart.custom_label || undefined,
      custom_label: savedPart.custom_label || undefined,
      name: savedPart.name || undefined,
      notes: savedPart.notes || undefined,
      audioUrl,
      urlOrData: audioUrl,
      position: savedPart.position,
      revision: Number(savedPart.revision) || 1,
      createdAt: savedPart.created_at,
    };

    } finally { finishReadMutation(); }
}

/** Save one rehearsal-track attachment without updating the parent practice. */
export async function savePracticeAttachment(
  practiceId: string,
  attachment: SongAttachment,
  requestedPosition?: number
): Promise<SongAttachment> {
  const finishReadMutation = beginReadMutation('practice');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');
    if (!practiceId || !isUUID(practiceId)) {
      throw new Error('Invalid practice ID for attachment: ' + practiceId);
    }

    const existingResult = isUUID(attachment.id)
      ? await supabase
          .from('attachments')
          .select('*')
          .eq('id', attachment.id)
          .eq('owner_type', 'practice')
          .eq('owner_id', practiceId)
          .is('deleted_at', null)
          .maybeSingle()
      : { data: null, error: null };
    if (existingResult.error) throw existingResult.error;

    let position = requestedPosition;
    if (position === undefined || position < 0) {
      const { data: positions, error: positionError } = await supabase
        .from('attachments')
        .select('position')
        .eq('owner_type', 'practice')
        .eq('owner_id', practiceId)
        .is('deleted_at', null)
        .order('position', { ascending: false })
        .limit(1);
      if (positionError) throw positionError;
      position = positions?.length ? Number(positions[0].position) + 1 : 0;
    }

    const externalUrl = (attachment.url || attachment.urlOrData || '').trim();
    if (!externalUrl) throw new Error('A cloud media URL is required before saving the track.');
    const payload = {
      owner_type: 'practice',
      owner_id: practiceId,
      name: attachment.name?.trim() || 'Practice Track',
      category: attachment.category || null,
      kind: attachment.type || 'audio',
      media_id: null,
      external_url: externalUrl,
      text_content: null,
      position,
    };

    const { data, error } = existingResult.data
      ? await supabase
          .from('attachments')
          .update(payload)
          .eq('id', existingResult.data.id)
          .select('*')
          .single()
      // Reuse the modal's stable UUID so retrying after a lost response updates
      // the same attachment instead of inserting a duplicate row.
      : await supabase.from('attachments').insert({ ...payload, id: attachment.id }).select('*').single();
    if (error || !data) throw error || new Error('No attachment returned after save');
    return mapAttachmentFromDB(data);

    } finally { finishReadMutation(); }
}

export async function replacePracticeAudioUrl(
  practiceId: string,
  kind: 'practice' | 'vocal_part',
  trackId: string,
  previousUrl: string,
  cloudUrl: string,
): Promise<void> {
  const finishReadMutation = beginReadMutation('practice');
  try {
    if (kind === 'vocal_part') {
      const { data, error } = await supabase.from('vocal_parts').select('id')
        .eq('id', trackId).eq('practice_id', practiceId).is('deleted_at', null).maybeSingle();
      if (error) throw error;
      if (!data) throw new ConcurrencyConflictError('This vocal part is no longer available.');
    }
    const reference = supabase.from('attachments').select('id')
      .eq('owner_type', kind).eq('external_url', previousUrl).is('deleted_at', null);
    const matching = kind === 'practice'
      ? reference.eq('owner_id', practiceId).eq('id', trackId)
      : reference.eq('owner_id', trackId);
    const { data: target, error: lookupError } = await matching.order('position').order('id').limit(1).maybeSingle();
    if (lookupError) throw lookupError;
    if (!target) throw new ConcurrencyConflictError('This track changed. Refresh before syncing it.');

    const { data, error } = await supabase.from('attachments').update({ external_url: cloudUrl })
      .eq('id', target.id).eq('owner_type', kind).eq('owner_id', kind === 'practice' ? practiceId : trackId)
      .eq('external_url', previousUrl).is('deleted_at', null).select('id').maybeSingle();
    if (error) throw error;
    if (!data) throw new ConcurrencyConflictError('This track changed or could not be updated. Refresh before syncing it.');
  } finally {
    finishReadMutation();
  }
}

function practiceAttachmentPayload(attachments: SongAttachment[]) {
  return attachments.flatMap(attachment => {
    const externalUrl = (attachment.url || attachment.urlOrData || '').trim();
    if (!externalUrl) return [];
    return [{
      id: isUUID(attachment.id) ? attachment.id : null,
      name: attachment.name?.trim() || 'Audio Track',
      category: attachment.category || null,
      kind: attachment.type || 'audio',
      external_url: externalUrl,
    }];
  });
}

async function persistPracticeEntry(
  practiceId: string,
  revision: number,
  entry: Partial<PracticeGroupEntry>
): Promise<PracticeGroupEntry> {
  if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');
  if (!isUUID(practiceId)) throw new Error('Invalid practice ID.');
  const parts = entry.parts || entry.vocalParts;
  const attachments = entry.customAttachments || entry.attachments;
  const partPayload = parts?.map(part => ({
    id: isUUID(part.id) ? part.id : null,
    ...vocalPartDatabaseFields(part),
    name: part.name?.trim() || null,
    notes: part.notes?.trim() || null,
    audio: practiceAttachmentPayload([{
      id: '', name: part.name || `${part.partLabel || 'Vocal'} Practice Track`,
      url: part.audioUrl || part.urlOrData, type: part.type || 'audio',
    }]),
  }));
  const finishReadMutation = beginReadMutation('practice');
  try {
    const { data, error } = await supabase.rpc('save_practice_atomic', {
      p_target_id: practiceId.trim(),
      p_expected_revision: revision,
      p_parent: buildPracticePayload(entry),
      p_parts: partPayload ?? null,
      p_attachments: attachments ? practiceAttachmentPayload(attachments) : null,
    });
    if (error?.code === 'PT409') throw new ConcurrencyConflictError(error.message);
    if (error?.code === '40P01') throw new ConcurrencyConflictError('A practice track is changing. Try saving again.');
    if (error) throw error;
    if (!data?.parent || !Array.isArray(data.parts) || !Array.isArray(data.attachments)) {
      throw new Error('The practice save could not be confirmed. Try saving again.');
    }
    const [savedEntry] = mapPracticeSnapshot([data.parent], data.parts, data.attachments);
    return savedEntry;
  } finally {
    finishReadMutation();
  }
}

export async function createPracticeEntry(entry: Partial<PracticeGroupEntry>): Promise<PracticeGroupEntry> {
  return persistPracticeEntry(entry.id && isUUID(entry.id) ? entry.id : generateUUID(), 0, entry);
}

export async function updatePracticeEntry(
  practiceId: string,
  entry: Partial<PracticeGroupEntry>
): Promise<PracticeGroupEntry> {
  const revision = entry.revision;
  if (!revision || !Number.isSafeInteger(revision) || revision < 1) {
    throw new ConcurrencyConflictError('Reopen the practice to load its current version before editing.');
  }
  return persistPracticeEntry(practiceId, revision, entry);
}

export async function savePracticeEntry(
  entry: Partial<PracticeGroupEntry>,
  isNew = false
): Promise<PracticeGroupEntry> {
  if (isNew || !entry.id || !isUUID(entry.id)) {
    return createPracticeEntry(entry);
  }
  if (entry.revision) return updatePracticeEntry(entry.id, entry);
  // Legacy imports can carry a saved ID without revision metadata.
  const { data, error } = await supabase.from('practice_entries').select('revision')
    .eq('id', entry.id).is('deleted_at', null).maybeSingle();
  if (error) throw error;
  return data
    ? updatePracticeEntry(entry.id, { ...entry, revision: data.revision })
    : createPracticeEntry(entry);
}

export async function deletePracticeEntry(id: string, expectedRevision?: number): Promise<void> {
  const finishReadMutation = beginReadMutation('practice');
  try {
    if (!isSupabaseConfigured()) return;
    try {
      if (expectedRevision !== undefined && expectedRevision > 0) {
        await executeSoftDelete('practice_entries', id, expectedRevision);
        return;
      }
    } catch (rpcErr) {
      console.warn('RPC soft delete fallback to direct soft delete for practice_entries:', rpcErr);
    }

    const { error } = await supabase
      .from('practice_entries')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) {
      const errorDetails = formatSupabaseError(error);
      console.error('Failed to delete practice entry:', errorDetails, error);
      throw error;
    }

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// RECOGNITIONS: BIRTHDAYS, ANNIVERSARIES, VISITORS, SPECIALS
// -------------------------------------------------------------
export async function fetchBirthdays(): Promise<BirthdayCelebrant[]> {
  return latestRead('birthdays', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('birthdays')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('birth_date', { ascending: true }).order('id'));

    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      name: row.name,
      birthDate: row.birth_date,
      birth_date: row.birth_date,
      ministryOrGroup: row.ministry_or_group || undefined,
      ministry_or_group: row.ministry_or_group || undefined,
      notes: row.notes || undefined,
      revision: Number(row.revision) || 1,
      createdAt: row.created_at || undefined,
    }));

    });
}

export async function saveBirthday(item: Partial<BirthdayCelebrant>, isNew = false): Promise<BirthdayCelebrant> {
  const finishReadMutation = beginReadMutation('birthdays');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const payload = {
      name: item.name?.trim() || 'Celebrant',
      birth_date: item.birthDate || item.birth_date || new Date().toISOString().slice(0, 10),
      ministry_or_group: (item.ministryOrGroup || item.ministry_or_group)?.trim() || null,
      notes: item.notes?.trim() || null,
    };

    const hasValidUUID = isUUID(item.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('birthdays')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create birthday');
      return {
        id: data.id,
        name: data.name,
        birthDate: data.birth_date,
        ministryOrGroup: data.ministry_or_group || undefined,
        notes: data.notes || undefined,
        revision: Number(data.revision) || 1,
        createdAt: data.created_at || undefined,
      };
    }

    const { data, error } = await supabase
      .from('birthdays')
      .update(payload)
      .eq('id', item.id)
      .eq('revision', item.revision || 1)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(error?.message || 'Birthday record update conflict.');
    }

    return {
      id: data.id,
      name: data.name,
      birthDate: data.birth_date,
      ministryOrGroup: data.ministry_or_group || undefined,
      notes: data.notes || undefined,
      revision: Number(data.revision) || 1,
      createdAt: data.created_at || undefined,
    };

    } finally { finishReadMutation(); }
}

export async function deleteBirthday(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('birthdays');
  try {
    await executeSoftDelete('birthdays', id, expectedRevision);

    } finally { finishReadMutation(); }
}

export async function fetchAnniversaries(): Promise<AnniversaryCelebrant[]> {
  return latestRead('anniversaries', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('anniversaries')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('anniversary_date', { ascending: true }).order('id'));

    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      title: row.title,
      anniversaryDate: row.anniversary_date,
      anniversary_date: row.anniversary_date,
      type: row.type,
      yearsCount: row.years_count ?? undefined,
      years_count: row.years_count ?? undefined,
      notes: row.notes || undefined,
      revision: Number(row.revision) || 1,
      createdAt: row.created_at || undefined,
    }));

    });
}

export async function saveAnniversary(
  item: Partial<AnniversaryCelebrant>,
  isNew = false
): Promise<AnniversaryCelebrant> {
  const finishReadMutation = beginReadMutation('anniversaries');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const payload = {
      title: item.title?.trim() || 'Anniversary',
      anniversary_date: item.anniversaryDate || item.anniversary_date || new Date().toISOString().slice(0, 10),
      type: item.type || 'Wedding',
      years_count: item.yearsCount ?? item.years_count ?? null,
      notes: item.notes?.trim() || null,
    };

    const hasValidUUID = isUUID(item.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('anniversaries')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create anniversary');
      return {
        id: data.id,
        title: data.title,
        anniversaryDate: data.anniversary_date,
        type: data.type,
        yearsCount: data.years_count ?? undefined,
        notes: data.notes || undefined,
        revision: Number(data.revision) || 1,
        createdAt: data.created_at || undefined,
      };
    }

    const { data, error } = await supabase
      .from('anniversaries')
      .update(payload)
      .eq('id', item.id)
      .eq('revision', item.revision || 1)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(error?.message || 'Anniversary record update conflict.');
    }

    return {
      id: data.id,
      title: data.title,
      anniversaryDate: data.anniversary_date,
      type: data.type,
      yearsCount: data.years_count ?? undefined,
      notes: data.notes || undefined,
      revision: Number(data.revision) || 1,
      createdAt: data.created_at || undefined,
    };

    } finally { finishReadMutation(); }
}

export async function deleteAnniversary(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('anniversaries');
  try {
    await executeSoftDelete('anniversaries', id, expectedRevision);

    } finally { finishReadMutation(); }
}

export async function fetchVisitors(): Promise<Visitor[]> {
  return latestRead('visitors', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('visitors')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('date_visited', { ascending: false }).order('id'));

    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      name: row.name,
      barangay: row.barangay || '',
      tier: row.tier,
      dateVisited: row.date_visited,
      date_visited: row.date_visited,
      contactNumber: row.contact_number || undefined,
      contact_number: row.contact_number || undefined,
      notes: row.notes || undefined,
      revision: Number(row.revision) || 1,
    }));

    });
}

export async function saveVisitor(item: Partial<Visitor>, isNew = false): Promise<Visitor> {
  const finishReadMutation = beginReadMutation('visitors');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const payload = {
      name: item.name?.trim() || 'Visitor',
      barangay: item.barangay?.trim() || null,
      tier: item.tier || '1st timer',
      date_visited: item.dateVisited || item.date_visited || new Date().toISOString().slice(0, 10),
      contact_number: (item.contactNumber || item.contact_number)?.trim() || null,
      notes: item.notes?.trim() || null,
    };

    const hasValidUUID = isUUID(item.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('visitors')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create visitor');
      return {
        id: data.id,
        name: data.name,
        barangay: data.barangay || '',
        tier: data.tier,
        dateVisited: data.date_visited,
        contactNumber: data.contact_number || undefined,
        notes: data.notes || undefined,
        revision: Number(data.revision) || 1,
      };
    }

    const { data, error } = await supabase
      .from('visitors')
      .update(payload)
      .eq('id', item.id)
      .eq('revision', item.revision || 1)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(error?.message || 'Visitor record update conflict.');
    }

    return {
      id: data.id,
      name: data.name,
      barangay: data.barangay || '',
      tier: data.tier,
      dateVisited: data.date_visited,
      contactNumber: data.contact_number || undefined,
      notes: data.notes || undefined,
      revision: Number(data.revision) || 1,
    };

    } finally { finishReadMutation(); }
}

export async function deleteVisitor(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('visitors');
  try {
    await executeSoftDelete('visitors', id, expectedRevision);

    } finally { finishReadMutation(); }
}

export async function fetchSpecialRecognitions(): Promise<SpecialRecognition[]> {
  return latestRead('recognitions', async () => {
    if (!isSupabaseConfigured()) return [];

    const { data, error } = await readAllPages(() => supabase
      .from('recognitions')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('recognition_date', { ascending: false }).order('id'));

    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      name: row.name,
      recognitionType: row.recognition_type,
      recognition_type: row.recognition_type,
      customType: row.custom_type || undefined,
      custom_type: row.custom_type || undefined,
      date: row.recognition_date,
      recognition_date: row.recognition_date,
      description: row.description || undefined,
      revision: Number(row.revision) || 1,
    }));

    });
}

export async function saveSpecialRecognition(
  item: Partial<SpecialRecognition>,
  isNew = false
): Promise<SpecialRecognition> {
  const finishReadMutation = beginReadMutation('recognitions');
  try {
    if (!isSupabaseConfigured()) throw new Error('Supabase is not configured');

    const payload = {
      name: item.name?.trim() || 'Honoree',
      recognition_type: item.recognitionType || item.recognition_type || 'Newly Graduated',
      custom_type: (item.customType || item.custom_type)?.trim() || null,
      recognition_date: item.date || item.recognition_date || new Date().toISOString().slice(0, 10),
      description: item.description?.trim() || null,
    };

    const hasValidUUID = isUUID(item.id);

    if (isNew || !hasValidUUID) {
      const { data, error } = await supabase
        .from('recognitions')
        .insert(payload)
        .select('*')
        .single();

      if (error || !data) throw error || new Error('Failed to create recognition');
      return {
        id: data.id,
        name: data.name,
        recognitionType: data.recognition_type,
        customType: data.custom_type || undefined,
        date: data.recognition_date,
        description: data.description || undefined,
        revision: Number(data.revision) || 1,
      };
    }

    const { data, error } = await supabase
      .from('recognitions')
      .update(payload)
      .eq('id', item.id)
      .eq('revision', item.revision || 1)
      .select('*')
      .single();

    if (error || !data) {
      throw new ConcurrencyConflictError(error?.message || 'Recognition record update conflict.');
    }

    return {
      id: data.id,
      name: data.name,
      recognitionType: data.recognition_type,
      customType: data.custom_type || undefined,
      date: data.recognition_date,
      description: data.description || undefined,
      revision: Number(data.revision) || 1,
    };

    } finally { finishReadMutation(); }
}

export async function deleteSpecialRecognition(id: string, expectedRevision: number): Promise<void> {
  const finishReadMutation = beginReadMutation('recognitions');
  try {
    await executeSoftDelete('recognitions', id, expectedRevision);

    } finally { finishReadMutation(); }
}

// -------------------------------------------------------------
// APP SETTINGS DATA ACCESS
// -------------------------------------------------------------
export async function fetchAppSettings<T = any>(key: string, defaultValue: T, surfaceError = false): Promise<T> {
  if (!isSupabaseConfigured()) return defaultValue;

  const { data, error } = await supabase
    .from('app_settings')
    .select('value')
    .eq('key', key)
    .abortSignal(AbortSignal.timeout(15000))
    .maybeSingle();

  if (error && surfaceError) throw error;
  if (error || !data) return defaultValue;
  return (data.value as T) ?? defaultValue;
}

export async function saveAppSettings(key: string, value: any): Promise<void> {
  if (!isSupabaseConfigured()) return;

  const { error } = await supabase
    .from('app_settings')
    .upsert({ key, value }, { onConflict: 'key' });

  if (error) {
    throw new Error(error.message || `Failed to save ${key}.`);
  }
}

export async function fetchMinistrySavedNames(): Promise<string[]> {
  return fetchAppSettings<string[]>('ministry_saved_names', [], true);
}

export async function saveMinistrySavedNames(names: string[]): Promise<void> {
  const { error } = await supabase.rpc('save_directory_names', { names });
  if (error) throw new Error(error.message);
}

export function getDatabaseConnectionStatus(): DatabaseStatusInfo {
  return {
    status: isSupabaseConfigured() ? 'connected' : 'disconnected',
    provider: 'supabase',
    projectUrl: (import.meta.env.VITE_SUPABASE_URL as string) || '',
    tableLogs: {},
    lastSyncTime: Date.now(),
  };
}

// -------------------------------------------------------------
// REALTIME SUBSCRIPTIONS (Requirement 10)
// Subscribe once to Supabase Realtime changes for the necessary tables
// Handles INSERT, UPDATE, and soft-delete updates
// Cleans up all channel subscriptions when unmounting
// -------------------------------------------------------------
export interface RealtimeSyncCallbacks {
  onSongsChange?: (action: 'insert' | 'update' | 'delete', song: Song) => void;
  onSetlistsChange?: () => void;
  onSpecialNumbersChange?: (action: 'insert' | 'update' | 'delete', entry: SpecialNumberEntry) => void;
  onChoirChange?: (action: 'insert' | 'update' | 'delete', entry: ChoirEntry) => void;
  onPracticeChange?: () => void;
  onBirthdaysChange?: () => void;
  onAnniversariesChange?: () => void;
  onVisitorsChange?: () => void;
  onRecognitionsChange?: () => void;
  onProfilesChange?: () => void;
  onStatusChange?: (status: DatabaseStatusInfo) => void;
}

export function subscribeSupabaseRealtime(callbacks: RealtimeSyncCallbacks): () => void {
  if (!isSupabaseConfigured()) {
    callbacks.onStatusChange?.({
      status: 'disconnected',
      provider: 'supabase',
      projectUrl: '',
      tableLogs: {},
      lastSyncTime: null,
      errorMessage: 'Supabase credentials missing in environment variables',
    });
    return () => {};
  }

  const tableLogs: Record<string, TableSyncStatus> = {
    songs: { table: 'songs', displayName: 'Songs Catalog', itemCount: 0, lastEventTime: null, status: 'synced' },
    setlists: { table: 'setlists', displayName: 'Service Setlists', itemCount: 0, lastEventTime: null, status: 'synced' },
    special_numbers: { table: 'special_numbers', displayName: 'Special Numbers', itemCount: 0, lastEventTime: null, status: 'synced' },
    choir_entries: { table: 'choir_entries', displayName: 'Choir Presentations', itemCount: 0, lastEventTime: null, status: 'synced' },
    practice_entries: { table: 'practice_entries', displayName: 'Practices & Stems', itemCount: 0, lastEventTime: null, status: 'synced' },
    birthdays: { table: 'birthdays', displayName: 'Birthdays', itemCount: 0, lastEventTime: null, status: 'synced' },
    anniversaries: { table: 'anniversaries', displayName: 'Anniversaries', itemCount: 0, lastEventTime: null, status: 'synced' },
    visitors: { table: 'visitors', displayName: 'Visitors', itemCount: 0, lastEventTime: null, status: 'synced' },
    recognitions: { table: 'recognitions', displayName: 'Special Recognitions', itemCount: 0, lastEventTime: null, status: 'synced' },
    profiles: { table: 'profiles', displayName: 'Team Profiles', itemCount: 0, lastEventTime: null, status: 'synced' },
  };

  const updateTableEvent = (table: string) => {
    if (tableLogs[table]) {
      tableLogs[table].lastEventTime = Date.now();
      tableLogs[table].status = 'synced';
    }
    callbacks.onStatusChange?.({
      status: 'connected',
      provider: 'supabase',
      projectUrl: (import.meta.env.VITE_SUPABASE_URL as string) || '',
      tableLogs: { ...tableLogs },
      lastSyncTime: Date.now(),
    });
  };

  callbacks.onStatusChange?.({
    status: 'connecting',
    provider: 'supabase',
    projectUrl: (import.meta.env.VITE_SUPABASE_URL as string) || '',
    tableLogs: { ...tableLogs },
    lastSyncTime: null,
  });

  const channel = supabase
    .channel('qnlbc_database_realtime')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'songs' },
      (payload) => {
        updateTableEvent('songs');
        if (payload.eventType === 'INSERT') {
          if (!payload.new.deleted_at) {
            callbacks.onSongsChange?.('insert', mapSongFromDB(payload.new));
          }
        } else if (payload.eventType === 'UPDATE') {
          if (payload.new.deleted_at) {
            callbacks.onSongsChange?.('delete', mapSongFromDB(payload.new));
          } else {
            callbacks.onSongsChange?.('update', mapSongFromDB(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          callbacks.onSongsChange?.('delete', { id: payload.old.id } as Song);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'setlists' },
      () => {
        updateTableEvent('setlists');
        callbacks.onSetlistsChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'setlist_items' },
      () => {
        updateTableEvent('setlists');
        callbacks.onSetlistsChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'special_numbers' },
      (payload) => {
        updateTableEvent('special_numbers');
        if (payload.eventType === 'INSERT') {
          if (!payload.new.deleted_at) {
            callbacks.onSpecialNumbersChange?.('insert', mapSpecialNumberFromDB(payload.new));
          }
        } else if (payload.eventType === 'UPDATE') {
          if (payload.new.deleted_at) {
            callbacks.onSpecialNumbersChange?.('delete', mapSpecialNumberFromDB(payload.new));
          } else {
            callbacks.onSpecialNumbersChange?.('update', mapSpecialNumberFromDB(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          callbacks.onSpecialNumbersChange?.('delete', { id: payload.old.id } as SpecialNumberEntry);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'choir_entries' },
      (payload) => {
        updateTableEvent('choir_entries');
        if (payload.eventType === 'INSERT') {
          if (!payload.new.deleted_at) {
            callbacks.onChoirChange?.('insert', mapChoirEntryFromDB(payload.new));
          }
        } else if (payload.eventType === 'UPDATE') {
          if (payload.new.deleted_at) {
            callbacks.onChoirChange?.('delete', mapChoirEntryFromDB(payload.new));
          } else {
            callbacks.onChoirChange?.('update', mapChoirEntryFromDB(payload.new));
          }
        } else if (payload.eventType === 'DELETE') {
          callbacks.onChoirChange?.('delete', { id: payload.old.id } as ChoirEntry);
        }
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'practice_entries' },
      () => {
        updateTableEvent('practice_entries');
        callbacks.onPracticeChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'vocal_parts' },
      () => {
        updateTableEvent('practice_entries');
        callbacks.onPracticeChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'attachments' },
      () => {
        updateTableEvent('practice_entries');
        callbacks.onPracticeChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'birthdays' },
      () => {
        updateTableEvent('birthdays');
        callbacks.onBirthdaysChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'anniversaries' },
      () => {
        updateTableEvent('anniversaries');
        callbacks.onAnniversariesChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'visitors' },
      () => {
        updateTableEvent('visitors');
        callbacks.onVisitorsChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'recognitions' },
      () => {
        updateTableEvent('recognitions');
        callbacks.onRecognitionsChange?.();
      }
    )
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'profiles' },
      () => {
        updateTableEvent('profiles');
        callbacks.onProfilesChange?.();
      }
    )
    .subscribe((status) => {
      const isConnected = status === 'SUBSCRIBED';
      callbacks.onStatusChange?.({
        status: isConnected ? 'connected' : status === 'CHANNEL_ERROR' ? 'error' : 'connecting',
        provider: 'supabase',
        projectUrl: (import.meta.env.VITE_SUPABASE_URL as string) || '',
        tableLogs: { ...tableLogs },
        lastSyncTime: isConnected ? Date.now() : null,
        errorMessage: status === 'CHANNEL_ERROR' ? 'Supabase Realtime channel error' : undefined,
      });
    });

  return () => {
    supabase.removeChannel(channel);
  };
}

