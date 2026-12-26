import { readFileSync } from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const source = (path: string) =>
  readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const songsTab = source('../src/components/SongsTab.tsx');
const appTsx = source('../src/App.tsx');

test('saving a new song opens the persisted card even when a search and category filter are active', async () => {
  const reveal = songsTab.slice(songsTab.indexOf('  const revealSong ='), songsTab.indexOf('\n  useEffect(', songsTab.indexOf('  const revealSong =')));
  const submit = songsTab.slice(songsTab.indexOf('  const handleSaveSongForm ='), songsTab.indexOf('  const handleOpenAddAttachment ='));
  let selected = 'previous-song';
  let category = 'Starred';
  let search = 'previous title';
  let editorOpen = true;
  let fail = true;
  const context = {
    readOnly: false,
    editingSong: { id: 'draft-id', title: 'New Song', lyrics: 'Verse 1\nLyrics' },
    selectedSongId: selected,
    songs: [{ id: selected }],
    savingSongRef: { current: false },
    pendingInstantSongIdRef: { current: null },
    expandedItemRef: { current: null },
    alignSongCardBelowHeader: () => {},
    setIsSavingSong: () => {},
    setEditingSong: () => {},
    setActiveMedia: () => {},
    setIsEditing: (open: boolean) => { editorOpen = open; },
    setCategoryFilter: (value: string) => { category = value; },
    setSearchQuery: (value: string) => { search = value; },
    setSelectedSongId: (value: string) => { selected = value; },
    formatDuplicateTitle: (title: string) => title,
    isUUID: () => true,
    useCallback: <T>(callback: T) => callback,
    onSaveSong: async () => {
      if (fail) throw new Error('Save failed');
      return { id: 'saved-id' };
    },
    submit: async (_event: { preventDefault(): void }) => {},
  };
  runInNewContext(ts.transpileModule(reveal + submit + '\nthis.submit = handleSaveSongForm;', {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  const event = { preventDefault() {} };
  await context.submit(event);
  assert.equal(editorOpen, true);
  assert.equal(selected, 'previous-song');
  assert.equal(context.pendingInstantSongIdRef.current, null);

  fail = false;
  await context.submit(event);
  assert.equal(editorOpen, false);
  assert.equal(selected, 'saved-id');
  assert.equal(context.pendingInstantSongIdRef.current, 'saved-id');
  assert.equal(category, 'all');
  assert.equal(search, '');
});

test('SongsTab positions opened song directly below sticky header instantly without scroll transitions', () => {
  // Verify that smooth scroll into view has been completely removed
  assert.doesNotMatch(
    songsTab,
    /scrollIntoView\(\{\s*behavior:\s*['"]smooth['"]/g,
    'SongsTab should not have smooth scrollIntoView transitions when opening a song'
  );

  // Verify instant positioning below header
  assert.match(
    songsTab,
    /alignSongCardBelowHeader/,
    'SongsTab must define alignSongCardBelowHeader'
  );
  assert.match(
    songsTab,
    /behavior:\s*['"]instant['"]/,
    'SongsTab must scroll instantly without transition animations'
  );
  assert.match(
    songsTab,
    /targetScrollY\s*=\s*Math\.max\(0,\s*Math\.round\(cardTopDoc\s*-\s*headerHeight\s*-\s*8\)\)/,
    'SongsTab must position the top outline of the card directly below the header with padding'
  );
});

test('App.tsx uses instantScroll when opening song detail from setlists or other tabs', () => {
  assert.match(
    appTsx,
    /handleNavigateTab\('songs',\s*\{\s*instantScroll:\s*true,\s*preserveSongSelection:\s*true\s*\}\)/,
    'handleOpenSongDetail must navigate to songs tab with instantScroll: true'
  );
  assert.match(
    appTsx,
    /options\?:\s*\{\s*instantScroll\?:\s*boolean;\s*preserveSongSelection\?:\s*boolean\s*\}/,
    'handleNavigateTab must accept instantScroll option'
  );
});
