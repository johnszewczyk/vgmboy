// Exercise the shipped desktop column layout without a browser or account.
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const source = readFileSync(`${__dirname}/../static/accounts/spcboy.js`, 'utf8');
const layout = source.slice(source.indexOf('  function updatePlaylistColumnLayout()'), source.indexOf('  function syncPlaylistHeaderScroll()'));

function fixture({ view = 'all', rowValues = [], columnWidths = {}, width = 900, favorite = false } = {}) {
  const definitions = [
    { id: 'index', label: '#', weight: 0.15 },
    { id: 'title', label: 'TITLE', weight: 1.45 },
    { id: 'game', label: 'GAME', weight: 1.05 },
    { id: 'timestamp', label: 'DATE/TIME', weight: 1 },
  ];
  const order = definitions.map(({ id }) => id);
  const headers = new Map(definitions.map(column => [column.id, {
    dataset: { column: column.id, label: column.label },
    hidden: false,
    style: {},
    getBoundingClientRect: () => ({ height: 14 }),
  }]));
  const favoriteHeader = {
    dataset: { column: 'favorite', label: 'Favorites' },
    hidden: !favorite,
    style: {},
    getBoundingClientRect: () => ({ width: 27, height: 14 }),
  };
  const rows = rowValues.map(values => {
    const cells = new Map(definitions.map(column => [column.id, {
      dataset: { column: column.id },
      textContent: values[column.id] || '',
      hidden: false,
      style: {},
    }]));
    return {
      getClientRects: () => [{}],
      querySelector: selector => cells.get(selector.match(/data-column="([^"]+)/)[1]),
      querySelectorAll: () => [...cells.values()],
      cells,
    };
  });
  const style = new Map();
  const playlistContent = {
    clientWidth: width,
    scrollLeft: 0,
    querySelectorAll: () => rows,
  };
  const headCells = {
    querySelector: selector => headers.get(selector.match(/data-column="([^"]+)/)[1]),
  };
  const context = vm.createContext({
    page: { isConnected: true },
    isDesktop: () => true,
    playlistPane: { hidden: false },
    playlistContent,
    playlistColumnHeadCells: headCells,
    playlistColumnHead: { querySelector: () => favoriteHeader },
    playlistColumnOrder: order,
    PLAYLIST_COLUMN_DEFINITIONS: definitions,
    playlistColumnVisibility: { index: true, title: true, game: true, timestamp: true, favorite },
    playlistColumnWidths: columnWidths,
    view,
    library: { style: { setProperty: (key, value) => style.set(key, value) } },
    getComputedStyle: element => element === headCells ? { columnGap: '4px' }
      : element === playlistContent ? { paddingLeft: '5px' } : {},
    measurePlaylistColumnText: (_element, text) => text.length * 6,
    window: { SBPresentation: {} },
    syncPlaylistHeaderScroll() {},
  });
  vm.runInContext(layout, context);
  return { context, headers, rows, style, playlistContent };
}

test('empty metadata headings hide while row number and populated columns remain', () => {
  const { context, headers, rows } = fixture({ rowValues: [{ index: '1', title: 'Song', game: '—', timestamp: '-' }] });
  context.updatePlaylistColumnLayout();
  assert.equal(headers.get('index').hidden, false);
  assert.equal(headers.get('title').hidden, false);
  assert.equal(headers.get('game').hidden, true);
  assert.equal(headers.get('timestamp').hidden, true);
  assert.equal(rows[0].cells.get('game').hidden, true);
});

test('Favorites and Recent keep the Date/Time heading when timestamps are missing', () => {
  for (const view of ['favorites', 'recent']) {
    const { context, headers } = fixture({ view, rowValues: [{ index: '1', title: '', game: 'Game', timestamp: '—' }] });
    context.updatePlaylistColumnLayout();
    assert.equal(headers.get('timestamp').hidden, false, `${view} timestamp heading`);
    assert.equal(headers.get('title').hidden, true, `${view} empty title heading`);
  }
});

test('an empty playlist leaves every configured column heading visible', () => {
  const { context, headers } = fixture();
  context.updatePlaylistColumnLayout();
  for (const header of headers.values()) assert.equal(header.hidden, false);
});

test('auto-resize widths shrink to largest item and saved manual widths still apply', () => {
  const readWidths = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  };
  const shared = { index: '1', game: 'Game', timestamp: 'Date' };
  const short = readWidths({ rowValues: [{ ...shared, title: 'Short' }] });
  const long = readWidths({ rowValues: [{ ...shared, title: 'A much longer song title' }] });
  // Column shrinks to largest item: long title is wider than short title
  assert.ok(long[1] > short[1], `long (${long[1]}) should be wider than short (${short[1]})`);

  // Tight viewports match baseline largest items snugly (1rem each side = 32px)
  const tightShort = readWidths({ rowValues: [{ ...shared, title: 'Short' }], width: 240 });
  const tightLong = readWidths({ rowValues: [{ ...shared, title: 'A much longer song title' }], width: 386 });
  assert.equal(tightShort[1], 62, 'short title column should shrink to largest item (62px)');
  assert.equal(tightLong[1], 176, 'long title column should size to largest item (176px)');

  const manuallySized = readWidths({ rowValues: [{ ...shared, title: 'Short' }], columnWidths: { title: 220 } });
  assert.equal(manuallySized[1], 220);
});

test('auto-resize shrinks flexible columns to fit visible screen when total exceeds available space', () => {
  const readWidths = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  };
  const shared = { index: '1', game: 'A Game with very long title text', timestamp: 'Date' };
  // Large screen: widths expand to fit visible space
  const wide = readWidths({ rowValues: [{ ...shared, title: 'A very long song title in this playlist' }], width: 1200 });
  // Small screen: flexible columns shrink to fit visible screen
  const compact = readWidths({ rowValues: [{ ...shared, title: 'A very long song title in this playlist' }], width: 300 });
  assert.ok(compact[1] < wide[1], `compact title (${compact[1]}) should shrink compared to wide (${wide[1]})`);
  assert.ok(compact[2] < wide[2], `compact game (${compact[2]}) should shrink compared to wide (${wide[2]})`);
  // Fixed index column (#) remains at minimum
  assert.equal(compact[0], wide[0]);
});

test('auto-resize dynamically adjusts columns to fit visible screen on window resize', () => {
  const shared = { index: '1', game: 'Game Title', timestamp: 'Date' };
  const { context, style, playlistContent } = fixture({ rowValues: [{ ...shared, title: 'Song Title' }], width: 900 });
  const readWidths = () => style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  context.updatePlaylistColumnLayout();
  const initialWidths = readWidths();
  assert.ok(Math.abs(initialWidths.reduce((sum, width) => sum + width, 0) - 870) < 0.05);

  // Resize window wider: flexible columns expand to fit new visible screen
  playlistContent.clientWidth = 1200;
  context.updatePlaylistColumnLayout();
  const expandedWidths = readWidths();
  assert.ok(expandedWidths[1] > initialWidths[1]);
  assert.ok(Math.abs(expandedWidths.reduce((sum, width) => sum + width, 0) - 1170) < 0.05);
  // Fixed column remains at minimum
  assert.equal(expandedWidths[0], 38);

  // Resize window narrower: columns shrink to fit visible screen
  playlistContent.clientWidth = 600;
  context.updatePlaylistColumnLayout();
  const compactWidths = readWidths();
  assert.ok(compactWidths[1] < expandedWidths[1]);
  assert.ok(Math.abs(compactWidths.reduce((sum, width) => sum + width, 0) - 570) < 0.05);
  assert.equal(compactWidths[0], 38);
});

test('saved manual column widths keep their proportions when the viewport changes', () => {
  const columnWidths = { index: 40, title: 300, game: 220, timestamp: 180 };
  const { context, style, playlistContent } = fixture({ columnWidths, width: 900 });
  const readWidths = () => style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  context.updatePlaylistColumnLayout();
  const initialWidths = readWidths();
  playlistContent.clientWidth = 1200;
  context.updatePlaylistColumnLayout();
  const expandedWidths = readWidths();
  assert.ok(expandedWidths[1] > initialWidths[1]);
  assert.ok(Math.abs(expandedWidths.reduce((sum, width) => sum + width, 0) - 1170) < 0.01);
  playlistContent.clientWidth = 600;
  context.updatePlaylistColumnLayout();
  const compactWidths = readWidths();
  assert.ok(compactWidths[1] < expandedWidths[1]);
  assert.ok(Math.abs(compactWidths.reduce((sum, width) => sum + width, 0) - 570) < 0.01);
});

test('favorite column width is included in the playlist sizing calculation', () => {
  const { context, style } = fixture({ favorite: true });
  context.updatePlaylistColumnLayout();
  assert.equal(Number.parseFloat(style.get('--sb-playlist-width')), 900);
});

test('narrow desktop playlist with saved column widths preserves minimums without negative widths', () => {
  const readWidths = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  };
  const shared = { index: '1', game: 'Game', timestamp: 'Date' };
  // Narrow viewport with a large saved column width (e.g. game: 220)
  const widths = readWidths({
    rowValues: [{ ...shared, title: 'A much longer song title' }],
    columnWidths: { game: 220 },
    width: 260,
  });
  // Title column must preserve its header minimum (62px) and never turn negative (e.g. -68px)
  assert.ok(widths.every(w => w > 0), `all widths must be positive: ${widths}`);
  assert.equal(widths[0], 38, 'index column at minimum');
  assert.equal(widths[1], 62, 'title column keeps header minimum');
  assert.equal(widths[2], 220, 'game column keeps saved width');
  assert.equal(widths[3], 86, 'timestamp column at minimum');
});

test('partial saved columnWidths do not cause a single newly-visible column to fill the width', () => {
  const definitions = [
    { id: 'index', label: '#', weight: 0.15 },
    { id: 'title', label: 'TITLE', weight: 1.45 },
    { id: 'game', label: 'GAME', weight: 1.05 },
    { id: 'artist', label: 'ARTIST', weight: 1.0 },
  ];
  const order = definitions.map(({ id }) => id);
  const headers = new Map(definitions.map(column => [column.id, {
    dataset: { column: column.id, label: column.label },
    hidden: false,
    style: {},
    getBoundingClientRect: () => ({ height: 14 }),
  }]));
  const rows = [{
    getClientRects: () => [{}],
    querySelector: sel => ({
      dataset: { column: sel.match(/data-column="([^"]+)/)[1] },
      textContent: { index: '1', title: 'Opening Theme', game: 'Chrono Trigger', artist: 'Yasunori Mitsuda' }[sel.match(/data-column="([^"]+)/)[1]],
      hidden: false,
      style: {},
    }),
    querySelectorAll: () => [],
  }];
  const style = new Map();
  const headCells = { querySelector: sel => headers.get(sel.match(/data-column="([^"]+)/)[1]) };
  const context = vm.createContext({
    page: { isConnected: true },
    isDesktop: () => true,
    playlistPane: { hidden: false },
    playlistContent: { clientWidth: 1200, scrollLeft: 0, querySelectorAll: () => rows },
    playlistColumnHeadCells: headCells,
    playlistColumnHead: { querySelector: () => ({ getBoundingClientRect: () => ({ width: 0, height: 14 }) }) },
    playlistColumnOrder: order,
    PLAYLIST_COLUMN_DEFINITIONS: definitions,
    playlistColumnVisibility: { index: true, title: true, game: true, artist: true, favorite: false },
    // Previously saved widths for 3 columns, missing newly-shown artist
    playlistColumnWidths: { index: 45, title: 180, game: 150 },
    view: 'all',
    library: { style: { setProperty: (key, value) => style.set(key, value) } },
    getComputedStyle: el => el === headCells ? { columnGap: '4px' } : {},
    measurePlaylistColumnText: (_el, text) => text.length * 6,
    window: { SBPresentation: {} },
    syncPlaylistHeaderScroll() {},
  });
  vm.runInContext(layout, context);
  context.updatePlaylistColumnLayout();
  const widths = style.get('--sb-column-template').split(' ').map(v => Number.parseFloat(v));
  // Title and Game must share the expanded viewport instead of dumping all space into Artist
  assert.ok(widths[1] > 180, `title (${widths[1]}) should expand proportionally`);
  assert.ok(widths[2] > 150, `game (${widths[2]}) should expand proportionally`);
  assert.ok(widths[1] > widths[3], `title (${widths[1]}) should stay wider than artist (${widths[3]})`);
});
