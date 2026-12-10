import { referenceKey, type VerseRef } from './model.ts';

export const markColors = ['yellow', 'green', 'pink', 'blue'] as const;
export type MarkColor = typeof markColors[number];
export type LocalMark = {
  ref: VerseRef; bookmark?: boolean; color?: MarkColor; note?: string; tags?: string; collections?: string[];
  /** Milliseconds since the epoch of the last change made on this device or received from the server. */
  updatedAt?: number;
};
export type RemoteMark = VerseRef & {
  bookmark: boolean; color: string | null; note: string; tags: string; collections: string[]; updated_at: string;
};
/** Verse keys with changes still to upload, each with the id of its latest change. */
export type DirtyMarks = Record<string, string>;

export function isEmptyMark(mark: LocalMark | undefined) {
  return !mark || (!mark.bookmark && !mark.color && !mark.note?.trim() && !mark.tags?.trim() && !mark.collections?.length);
}

export function toRemoteMark(mark: LocalMark) {
  return {
    ...mark.ref,
    bookmark: !!mark.bookmark,
    color: mark.color ?? null,
    note: mark.note ?? '',
    tags: mark.tags ?? '',
    collections: mark.collections ?? [],
    updated_at: new Date(mark.updatedAt ?? Date.now()).toISOString(),
  };
}

function fromRemote(remote: RemoteMark): LocalMark {
  const color = markColors.find(item => item === remote.color);
  return {
    ref: { book: remote.book, chapter: remote.chapter, verse: remote.verse },
    ...(remote.bookmark ? { bookmark: true } : {}),
    ...(color ? { color } : {}),
    ...(remote.note ? { note: remote.note } : {}),
    ...(remote.tags ? { tags: remote.tags } : {}),
    ...(remote.collections?.length ? { collections: [...remote.collections] } : {}),
    updatedAt: Date.parse(remote.updated_at) || 0,
  };
}

/**
 * Combines the marks this device holds with the server copy.
 * A local change that is not uploaded yet wins unless the server copy is newer.
 * On a device's first sync every local mark is kept and queued for upload, so nothing saved before sync existed is lost.
 * After that, a mark the server no longer has was removed on another device and is removed here too.
 */
export function mergeRemoteMarks(local: Record<string, LocalMark>, dirty: DirtyMarks, remote: RemoteMark[], firstSync: boolean, newId: () => string) {
  const marks: Record<string, LocalMark> = {};
  const queue: DirtyMarks = {};
  const seen = new Set<string>();
  for (const item of remote) {
    const key = referenceKey(item);
    seen.add(key);
    const mine = local[key];
    const remoteMark = fromRemote(item);
    const pending = dirty[key] || firstSync;
    if (mine && pending && (mine.updatedAt ?? 0) >= (remoteMark.updatedAt ?? 0)) {
      marks[key] = mine;
      queue[key] = dirty[key] ?? newId();
    } else {
      marks[key] = remoteMark;
    }
  }
  for (const [key, mine] of Object.entries(local)) {
    if (seen.has(key)) continue;
    if (dirty[key]) {
      marks[key] = mine;
      queue[key] = dirty[key];
    } else if (firstSync && !isEmptyMark(mine)) {
      marks[key] = mine;
      queue[key] = newId();
    }
  }
  return { marks, dirty: queue };
}
