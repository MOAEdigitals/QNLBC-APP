import { supabase } from '../../supabase';
import type { AnnouncementRecipient } from '../../services/adminAnnouncements';
import { chapterVerses, referenceLabel, type BibleText, type VerseRef } from './model';

export type BibleLanguage = 'tl' | 'en' | 'both';
export type BibleReminder = { enabled: boolean; local_time: string; language: BibleLanguage };
export type BibleOpenRequest = { notificationId: string; ref: VerseRef; language: BibleLanguage };
export const defaultBibleReminder: BibleReminder = { enabled: false, local_time: '07:00', language: 'both' };

export function bilingualVerse(books: Record<string, BibleText>, ref: VerseRef) {
  const en = chapterVerses(books.kjv, ref).find(([number]) => number === ref.verse)?.[1];
  const tl = chapterVerses(books.adb1905, ref).find(([number]) => number === ref.verse)?.[1];
  return en && tl ? { en, tl, en_label: referenceLabel(ref), tl_label: referenceLabel(ref, 'tl') } : null;
}

export async function loadBibleReminder(userId: string): Promise<BibleReminder> {
  const { data, error } = await supabase.from('bible_reminder_settings').select('enabled, local_time, language').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data ? { ...data, local_time: data.local_time.slice(0, 5) } : defaultBibleReminder;
}

export async function saveBibleReminder(userId: string, reminder: BibleReminder) {
  const { error } = await supabase.from('bible_reminder_settings').upsert({ user_id: userId, ...reminder });
  if (error) throw error;
}

export async function syncSavedBibleVerse(userId: string, ref: VerseRef, text: ReturnType<typeof bilingualVerse> | null) {
  const record = { user_id: userId, ...ref };
  const { error } = text
    ? await supabase.from('bible_saved_verses').upsert({ ...record, ...text })
    : await supabase.from('bible_saved_verses').delete().match(record);
  if (error) throw error;
}

export async function loadBibleRecipients(): Promise<AnnouncementRecipient[]> {
  const { data, error } = await supabase.rpc('list_announcement_recipients');
  if (error) throw error;
  return data ?? [];
}

export async function sendBibleVerse(requestId: string, key: string, language: BibleLanguage, verse: string, message: string, recipients: string[] | null): Promise<number> {
  const { data, error } = await supabase.rpc('send_bible_verse', { request_id: requestId, reference: key, language, verse_body: verse, message, recipients });
  if (error) throw error;
  return data;
}
