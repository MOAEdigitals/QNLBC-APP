import { supabase } from '../supabase';
import { saveSong } from '../services/supabaseData';
import { mediaHash, uploadVerifiedR2, verifiedMediaHash } from '../services/r2Media';
import type { SongAttachment } from '../types';
import { trackDownloadName } from '../utils/trackName';
import { missingTracks, readTrackPack, titleKey, withoutReplaced, type PackSong, type PackTrack } from '../utils/trackPack';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const input = $<HTMLInputElement>('packs');
const start = $<HTMLButtonElement>('start');
const status = $('status');
const bar = $<HTMLProgressElement>('bar');
const log = $('log');

interface Ready { song: PackSong; uploads: { track: PackTrack; url: string }[] }
interface LibrarySong { id: string; title: string; metadata: Record<string, any> | null; revision: number }

const label = (track: PackTrack) => track.category === 'plus_one' ? 'plus one' : 'minus one';
const attached = (song?: LibrarySong): SongAttachment[] => Array.isArray(song?.metadata?.attachments) ? song.metadata.attachments : [];
const count = (amount: number) => `${amount} ${amount === 1 ? 'track' : 'tracks'}`;
const message = (error: unknown) => (error as { message?: string })?.message || 'Something went wrong.';

function report(title: string, note: string, problem = false) {
  const row = document.createElement('li');
  if (problem) row.className = 'problem';
  const name = document.createElement('b');
  name.textContent = title;
  row.append(name, ` ${note}`);
  log.append(row);
}

async function requireAdmin() {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error('Open the app in this browser and sign in first, then reload this page.');
  const { data: profile } = await supabase.from('profiles').select('role,active').eq('id', data.user.id).single();
  if (!profile?.active || profile.role !== 'admin') throw new Error('Only an admin can import tracks.');
}

async function library(): Promise<LibrarySong[]> {
  const songs: LibrarySong[] = [];
  for (;;) {
    const { data, error } = await supabase.from('songs').select('id,title,metadata,revision')
      .is('deleted_at', null).order('id').range(songs.length, songs.length + 499);
    if (error) throw error;
    if (!data?.length) return songs;
    songs.push(...data as LibrarySong[]);
  }
}

const findSong = (songs: LibrarySong[], song: PackSong) => song.songId
  ? songs.find(item => item.id === song.songId)
  : songs.find(item => titleKey(item.title) === titleKey(song.title));

async function attach({ song, uploads }: Ready, current?: LibrarySong): Promise<PackTrack[]> {
  if (song.songId && !current) throw new Error('is no longer in the library.');
  const adding = missingTracks(attached(current), uploads.map(item => item.track), verifiedMediaHash);
  if (!adding.length) return adding;
  const createdAt = new Date().toISOString().slice(0, 10);
  const attachments: SongAttachment[] = [...withoutReplaced(attached(current), adding, verifiedMediaHash), ...adding.map(track => ({
    id: crypto.randomUUID(), name: track.name || current?.title || song.title, category: track.category, type: 'audio' as const,
    urlOrData: uploads.find(item => item.track === track)!.url, createdAt,
  }))];
  if (!current) {
    await saveSong({ title: song.title, lyrics: '', attachments }, true);
    return adding;
  }
  // Only the track list changes; lyrics and everything else stay as they are.
  const { data, error } = await supabase.from('songs').update({ metadata: { ...current.metadata, attachments } })
    .eq('id', current.id).eq('revision', current.revision).is('deleted_at', null).select('id').maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('changed while importing. Press the button again to finish it.');
  return adding;
}

async function importPack(pack: File) {
  const { songs, files } = await readTrackPack(pack);
  const before = await library();
  const ready: Ready[] = [];
  const total = songs.reduce((sum, song) => sum + song.tracks.length, 0);
  let done = 0;
  let added = 0;
  let problems = 0;
  const problem = (title: string, note: string) => { report(title, note, true); problems++; };
  bar.max = total;
  for (const song of songs) {
    const current = findSong(before, song);
    if (song.songId && !current) {
      problem(song.title, 'is no longer in the library, skipped.');
      done += song.tracks.length;
      continue;
    }
    const wanted = missingTracks(attached(current), song.tracks, verifiedMediaHash);
    for (const track of song.tracks) if (!wanted.includes(track)) report(song.title, `already has a ${label(track)}, nothing added.`);
    done += song.tracks.length - wanted.length;
    const uploads: Ready['uploads'] = [];
    for (const track of wanted) {
      bar.value = done;
      status.textContent = `${pack.name}: uploading ${done + 1} of ${total}. ${song.title}, ${label(track)}`;
      try {
        const blob = files.get(track.file)!.slice(0, undefined, 'audio/mpeg');
        if (await mediaHash(blob) !== track.sha256) throw new Error('the file is damaged. Download the pack again.');
        const saved = await uploadVerifiedR2(blob, `${trackDownloadName(song.title, track)}.mp3`);
        if (verifiedMediaHash(saved.url) !== track.sha256) throw new Error('the upload could not be checked.');
        uploads.push({ track, url: saved.url });
      } catch (error) {
        problem(song.title, `${label(track)}: ${message(error)}`);
      }
      done++;
    }
    if (uploads.length) ready.push({ song, uploads });
  }
  bar.value = total;
  // Every saved song refreshes the song list in all open apps, so the saves happen together at the end.
  const latest = ready.length ? await library() : [];
  for (const [index, item] of ready.entries()) {
    status.textContent = `${pack.name}: saving song ${index + 1} of ${ready.length}`;
    try {
      const tracks = await attach(item, findSong(latest, item.song));
      added += tracks.length;
      if (tracks.length) report(item.song.title, `added ${tracks.map(label).join(' and ')}.`);
    } catch (error) {
      problem(item.song.title, message(error));
    }
  }
  return { added, problems };
}

input.onchange = () => { start.disabled = !input.files?.length; };
start.onclick = async () => {
  start.disabled = input.disabled = true;
  log.replaceChildren();
  let added = 0;
  let problems = 0;
  const stay = (event: BeforeUnloadEvent) => event.preventDefault();
  window.addEventListener('beforeunload', stay);
  try {
    status.textContent = 'Checking your account';
    await requireAdmin();
    for (const pack of [...input.files!].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))) {
      const result = await importPack(pack);
      added += result.added;
      problems += result.problems;
    }
    status.textContent = problems
      ? `Added ${count(added)}. Anything in red below still needs attention. Press the button again to retry.`
      : `Done. Added ${count(added)}.`;
  } catch (error) {
    status.textContent = `Stopped: ${message(error)} Tracks already added are safe. You can press the button again.`;
  } finally {
    window.removeEventListener('beforeunload', stay);
    start.disabled = input.disabled = false;
  }
};
