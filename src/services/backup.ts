import { supabase } from '../supabase';
import { getAudioFromStorage } from '../utils/audioStorage';
import { getMediaPlaybackUrl, isManagedMediaUrl } from './r2Media';
import { readAllPages } from './readAllPages';

// Preserve database IDs and relationships, including records in tabs never opened.
export const BACKUP_TABLES = ['profiles', 'directory_members', 'songs', 'setlists', 'setlist_items',
  'special_numbers', 'choir_entries', 'practice_entries', 'vocal_parts',
  'vocal_part_assignments', 'media', 'attachments', 'birthdays', 'anniversaries',
  'visitors', 'recognitions', 'app_settings', 'church_activities', 'sermon_outlines'] as const;

async function readTable(table: string): Promise<Record<string, any>[]> {
  const { data, error } = await readAllPages(() => supabase.from(table)
    .select('*', { count: 'exact' }).order(table === 'app_settings' ? 'key' : 'id'));
  if (error || !data) throw new Error(`Export stopped at ${table}. Please try again.`);
  return data;
}

function asDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Unable to read backup attachment.'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(blob);
  });
}

export async function exportChurchArchive(progress: (message: string) => void) {
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) throw new Error('Please sign in again.');
  const { data: profile, error: profileError } = await supabase.from('profiles')
    .select('role, active').eq('id', auth.user.id).single();
  if (profileError || !profile?.active || profile.role !== 'admin') throw new Error('Administrator access required.');
  const startedAt = new Date().toISOString();
  const tables: Record<string, Record<string, any>[]> = {};
  for (const table of BACKUP_TABLES) {
    progress(`Backing up ${table.replaceAll('_', ' ')}…`);
    tables[table] = await readTable(table);
  }
  const assets: Record<string, string> = {};
  const externalLinks = new Set<string>();
  const references = new Set<string>();
  const collect = (value: unknown) => {
    if (typeof value === 'string') {
      if (/^(firestore:media:|indexeddb:)/.test(value) || isManagedMediaUrl(value)) references.add(value);
      else if (/^https?:\/\//.test(value)) externalLinks.add(value);
    } else if (Array.isArray(value)) value.forEach(collect);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect(tables);
  let mediaIndex = 0;
  for (const reference of references) {
    mediaIndex++;
    progress(`Exporting media file ${mediaIndex} of ${references.size}…`);
    let data: string | null;
    if (isManagedMediaUrl(reference)) {
      let response: Response;
      try {
        response = await fetch(await getMediaPlaybackUrl(reference), { signal: AbortSignal.timeout(180000) });
      } catch {
        throw new Error(`Could not download media file ${mediaIndex} of ${references.size}. Check your connection and retry.`);
      }
      if (!response.ok) throw new Error('Recording download failed. The export stopped.');
      data = await asDataUrl(await response.blob());
    } else {
      if (reference.startsWith('firestore:')) throw new Error('An unmigrated recording remains. Complete recording migration before exporting.');
      data = await getAudioFromStorage(reference.replace(/^indexeddb:/, ''));
    }
    if (!data?.startsWith('data:')) throw new Error('Recording unavailable. The export stopped.');
    assets[reference] = data;
  }
  for (const sermon of tables.sermon_outlines) {
    for (const file of sermon.attachments || []) {
      const reference = `storage:sermon-files:${file.path}`;
      if (assets[reference]) continue;
      progress(`Backing up ${file.name || 'outline attachment'}…`);
      const { data, error } = await supabase.storage.from('sermon-files').download(file.path);
      if (error || !data) throw new Error(`Attachment unavailable: ${file.name || file.path}`);
      assets[reference] = await asDataUrl(data);
    }
  }
  // Detect changes during the export instead of silently exporting mixed revisions.
  for (const table of BACKUP_TABLES) {
    progress('Verifying backup…');
    if (JSON.stringify(await readTable(table)) !== JSON.stringify(tables[table])) {
      throw new Error('Church data changed during backup. Please export again when editing has finished.');
    }
  }
  return { format: 'qnlbc-database-archive', version: 1, startedAt,
    exportedAt: new Date().toISOString(), tables, assets,
    externalLinks: [...externalLinks],
    scope: 'Selected church tables and referenced recordings and sermon attachments. External links are preserved as links. Auth accounts, personal notes, notifications, and provider configuration are excluded.' };
}

