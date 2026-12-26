import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const songsTab = readFileSync(new URL('../src/components/SongsTab.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

/** Run the open-request callbacks and the refresh effect exactly as SongsTab declares them. */
function openSong(expandedCardId: string | null) {
  const callbacks = songsTab.slice(songsTab.indexOf('  const revealSong ='), songsTab.indexOf('\n  useEffect(', songsTab.indexOf('  const openRequestedSong =')));
  const refreshStart = songsTab.lastIndexOf('  useLayoutEffect(', songsTab.indexOf('const songId = pendingInstantSongIdRef.current;'));
  const refresh = songsTab.slice(refreshStart, songsTab.indexOf('\n\n', refreshStart));
  const aligned: string[] = [];
  const context: any = {
    pendingInstantSongIdRef: { current: 'song' },
    expandedItemRef: { current: expandedCardId ? { id: expandedCardId } : null },
    selectedSongId: 'song', isEditing: false, deferredSearchQuery: '', visibleSongSearchResults: [],
    alignSongCardBelowHeader: (id: string) => aligned.push(id),
    setCategoryFilter() {}, setSearchQuery() {}, setSelectedSongId() {},
    useCallback: <T>(callback: T) => callback,
    useLayoutEffect: (effect: () => void) => { context.libraryRefreshed = effect; },
  };
  runInNewContext(ts.transpileModule(`${callbacks}\n${refresh}\nthis.open = openRequestedSong;`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  context.open('song');
  return { aligned, context };
}

test('a library refresh does not return an open setlist song to its top', () => {
  const { aligned, context } = openSong('song-card-song');
  assert.deepEqual(aligned, ['song']);
  context.libraryRefreshed();
  assert.deepEqual(aligned, ['song']);
});

test('a song hidden when requested is still positioned once its card appears', () => {
  const { aligned, context } = openSong(null);
  context.expandedItemRef.current = { id: 'song-card-song' };
  context.libraryRefreshed();
  context.libraryRefreshed();
  assert.deepEqual(aligned, ['song', 'song']);
});

test('lyrics being read stay on the same line when songs above them change', () => {
  const exports: any = {};
  let lyricsTop = -738;
  const scrolls: number[] = [];
  runInNewContext(ts.transpileModule(readFileSync(new URL('../src/components/KeepReadingPlace.tsx', import.meta.url), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, {
    exports,
    require: () => ({ Component: class { props: unknown; constructor(props: unknown) { this.props = props; } } }),
    document: { querySelector: (selector: string) => ({ getBoundingClientRect: () => selector === '[data-open-lyrics]' ? { top: lyricsTop } : { height: 56 } }) },
    window: { scrollY: 4000, scrollTo: ({ top }: { top: number }) => scrolls.push(top) },
  });
  const props = { songId: 'song', children: null };
  const keeper = new exports.KeepReadingPlace(props);
  const update = (previous: typeof props | { songId: string | null }, after: number) => {
    const before = keeper.getSnapshotBeforeUpdate(previous);
    lyricsTop = after;
    keeper.componentDidUpdate(previous, null, before);
  };
  update(props, -646);
  assert.deepEqual(scrolls, [4092]);

  lyricsTop = -738;
  update({ songId: 'another' }, -646); // Opening a different song has its own positioning.
  lyricsTop = 200;
  update(props, 292); // Lyrics start below the header, so nothing is being read past.
  assert.deepEqual(scrolls, [4092]);
});
