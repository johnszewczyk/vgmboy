// Exercise the shipped desktop column layout without a browser or account.
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');

const source = readFileSync(`${__dirname}/../static/accounts/spcboy.js`, 'utf8');
const layout = source.slice(source.indexOf('  function columnHorizontalPad('), source.indexOf('  function syncPlaylistHeaderScroll()'));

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

test('auto-resize widths size to largest item on any viewport and saved manual widths still apply', () => {
  const readWidths = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  };
  const shared = { index: '1', game: 'Game', timestamp: 'Date' };
  const short = readWidths({ rowValues: [{ ...shared, title: 'Short' }], width: 1200 });
  const long = readWidths({ rowValues: [{ ...shared, title: 'A much longer song title' }], width: 1200 });
  // Columns shrink cleanly to exact content + CSS padding (38px for 'TITLE' header, 152px for long title; no 32px trailing gap)
  assert.deepEqual(short, [14, 38, 32, 62]);
  assert.deepEqual(long, [14, 152, 32, 62]);

  const manuallySized = readWidths({ rowValues: [{ ...shared, title: 'Short' }], columnWidths: { title: 220 }, width: 1200 });
  assert.deepEqual(manuallySized, [14, 220, 32, 62]);
});

test('auto-resize reads real header and cell CSS padding without adding a phantom trailing gap', () => {
  const definitions = [
    { id: 'index', label: '#', weight: 0.15 },
    { id: 'title', label: 'TITLE', weight: 1.45 },
    { id: 'dumper', label: 'DUMPER', weight: 1.0 },
  ];
  const order = definitions.map(({ id }) => id);
  const headers = new Map(definitions.map(column => [column.id, {
    dataset: { column: column.id, label: column.label },
    hidden: false,
    style: {},
    getBoundingClientRect: () => ({ height: 24 }),
  }]));
  const rows = [{
    getClientRects: () => [{}],
    querySelector: sel => ({
      dataset: { column: sel.match(/data-column="([^"]+)/)[1] },
      textContent: { index: '01', title: 'Title', dumper: 'Death Adder' }[sel.match(/data-column="([^"]+)/)[1]],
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
    playlistContent: { clientWidth: 1400, scrollLeft: 0, querySelectorAll: () => rows },
    playlistColumnHeadCells: headCells,
    playlistColumnHead: { querySelector: () => ({ getBoundingClientRect: () => ({ width: 24, height: 24 }) }) },
    playlistColumnOrder: order,
    PLAYLIST_COLUMN_DEFINITIONS: definitions,
    playlistColumnVisibility: { index: true, title: true, dumper: true, favorite: true },
    playlistColumnWidths: {},
    view: 'all',
    library: { style: { setProperty: (key, value) => style.set(key, value) } },
    getComputedStyle: el => el === headCells ? { columnGap: '3px' } : { paddingLeft: '3px', paddingRight: '3px' },
    measurePlaylistColumnText: (_el, text) => text.length * 6,
    window: { SBPresentation: {} },
    syncPlaylistHeaderScroll() {},
  });
  vm.runInContext(layout, context);
  context.updatePlaylistColumnLayout();
  const widths = style.get('--sb-column-template').split(' ').map(v => Number.parseFloat(v));
  // # keeps exact 24px square min; TITLE & DUMPER equal longest text (5*6=30, 11*6=66) + exact 6px CSS padding
  assert.deepEqual(widths, [24, 36, 72]);
});

test('auto-resize does not stretch or share extra viewport space and matches SB2 horizontal scroll on compact viewports', () => {
  const readResult = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return {
      widths: style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value)),
      total: Number.parseFloat(style.get('--sb-playlist-width')),
    };
  };
  const shared = { index: '1', game: 'A Game with very long title text', timestamp: 'Date' };
  const wide = readResult({ rowValues: [{ ...shared, title: 'A very long song title in this playlist' }], width: 1400 });
  const compact = readResult({ rowValues: [{ ...shared, title: 'A very long song title in this playlist' }], width: 300 });
  // Content width stays identical regardless of viewport width
  assert.deepEqual(wide.widths, compact.widths);
  assert.equal(wide.total, compact.total);
  assert.ok(wide.total < 1400, `wide total (${wide.total}) stays snug to content instead of filling 1400px`);
});

test('auto-resize keeps content widths stable across window resizes', () => {
  const shared = { index: '1', game: 'Game Title', timestamp: 'Date' };
  const { context, style, playlistContent } = fixture({ rowValues: [{ ...shared, title: 'Song Title' }], width: 900 });
  const readWidths = () => style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  context.updatePlaylistColumnLayout();
  const initialWidths = readWidths();
  assert.deepEqual(initialWidths, [14, 68, 68, 62]);

  playlistContent.clientWidth = 1400;
  context.updatePlaylistColumnLayout();
  assert.deepEqual(readWidths(), initialWidths);

  playlistContent.clientWidth = 600;
  context.updatePlaylistColumnLayout();
  assert.deepEqual(readWidths(), initialWidths);
});

test('saved manual column widths keep their exact values without stretching across wider viewports', () => {
  const columnWidths = { index: 40, title: 300, game: 220, timestamp: 180 };
  const { context, style, playlistContent } = fixture({ columnWidths, width: 900 });
  const readWidths = () => style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  context.updatePlaylistColumnLayout();
  assert.deepEqual(readWidths(), [40, 300, 220, 180]);

  playlistContent.clientWidth = 1200;
  context.updatePlaylistColumnLayout();
  assert.deepEqual(readWidths(), [40, 300, 220, 180]);

  playlistContent.clientWidth = 600;
  context.updatePlaylistColumnLayout();
  assert.deepEqual(readWidths(), [40, 300, 220, 180]);
});

test('favorite column width is included in the playlist sizing calculation without bloating empty headings', () => {
  const withoutFav = fixture({ favorite: false });
  withoutFav.context.updatePlaylistColumnLayout();
  const withFav = fixture({ favorite: true });
  withFav.context.updatePlaylistColumnLayout();
  const totalWithout = Number.parseFloat(withoutFav.style.get('--sb-playlist-width'));
  const totalWith = Number.parseFloat(withFav.style.get('--sb-playlist-width'));
  // Empty playlist sizes columns to header text + padding (14+38+32+62 = 146) plus gaps/insets
  assert.equal(totalWithout, 146 + 4 * 3 + 2 * 4 + 2 * 5);
  assert.equal(totalWith - totalWithout, 27);
});

test('narrow desktop playlist with saved column widths preserves minimums without negative widths', () => {
  const readWidths = options => {
    const { context, style } = fixture(options);
    context.updatePlaylistColumnLayout();
    return style.get('--sb-column-template').split(' ').map(value => Number.parseFloat(value));
  };
  const shared = { index: '1', game: 'Game', timestamp: 'Date' };
  const widths = readWidths({
    rowValues: [{ ...shared, title: 'A much longer song title' }],
    columnWidths: { game: 220 },
    width: 260,
  });
  assert.ok(widths.every(w => w > 0), `all widths must be positive: ${widths}`);
  assert.equal(widths[0], 14, 'index column at minimum');
  assert.equal(widths[1], 152, 'title column keeps longest content width');
  assert.equal(widths[2], 220, 'game column keeps saved width');
  assert.equal(widths[3], 62, 'timestamp column at minimum');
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
  assert.equal(widths[0], 45);
  assert.equal(widths[1], 180);
  assert.equal(widths[2], 150);
  // Artist shrinks to 'Yasunori Mitsuda' (16 chars * 6px + 8px pad = 104px) instead of filling remaining viewport
  assert.equal(widths[3], 104);
});

test('column resize ignores 0px handle clicks, suppresses transition while dragging, and centers # cells', () => {
  const desktopCss = readFileSync(`${__dirname}/../static/accounts/spcboy-desktop.css`, 'utf8');
  const sbonlineCss = readFileSync(`${__dirname}/../static/accounts/sbonline.css`, 'utf8');
  const themeCss = readFileSync(`${__dirname}/../static/accounts/sb-theme.css`, 'utf8');

  assert.match(desktopCss, /\.spcboy-track-number,\.spcboy-track-length\)\s*\{\s*text-align:\s*center;\s*\}/);
  assert.match(themeCss, /--column-resize-duration:\s*var\(--site-motion-duration,\s*200ms\)/);
  assert.match(sbonlineCss, /transition:\s*grid-template-columns\s+var\(--column-resize-duration/);
  assert.match(sbonlineCss, /body\.spcboy-body\.sb-columns-resizing\s+\.spcboy-column-head/);

  const layoutAndResize = `${source.slice(source.indexOf('  function columnHorizontalPad('), source.indexOf('  function updatePlaylistColumnLayout()'))}\n${source.slice(
    source.indexOf('  function beginPlaylistColumnResize(event, header)'),
    source.indexOf('  if (playlistColumnHeadCells)')
  )}`;
  const windowListeners = new Map();
  const handleListeners = new Map();
  const bodyClasses = new Set();
  const saved = [];
  const header = {
    dataset: { column: 'title', label: 'TITLE' },
    hidden: false,
    getBoundingClientRect: () => ({ width: 80, height: 14 }),
  };
  const handle = {
    addEventListener: (type, fn) => handleListeners.set(type, fn),
    removeEventListener: (type) => handleListeners.delete(type),
    setPointerCapture: () => {},
    hasPointerCapture: () => false,
    releasePointerCapture: () => {},
  };
  const context = vm.createContext({
    isDesktop: () => true,
    playlistColumnResize: null,
    playlistColumnHeadCells: { querySelectorAll: () => [header] },
    playlistColumnWidths: {},
    document: {
      body: {
        classList: {
          add: name => bodyClasses.add(name),
          remove: name => bodyClasses.delete(name),
        },
      },
    },
    window: {
      addEventListener: (type, fn) => windowListeners.set(type, fn),
      removeEventListener: (type) => windowListeners.delete(type),
    },
    getComputedStyle: el => el === header ? { paddingLeft: '14px', paddingRight: '14px' } : { columnGap: '3.5px' },
    measurePlaylistColumnText: (_el, text) => text.length * 7,
    schedulePlaylistColumnLayout() {},
    applyPlaylistColumnVisibility() {},
    savePlaylistColumnSettings: () => saved.push({ ...context.playlistColumnWidths }),
  });
  vm.runInContext(layoutAndResize, context);

  // Also check sb-interface.js includes column headers in selector and sbonline.css rounds tab buttons
  const sbInterfaceJs = readFileSync(`${__dirname}/../static/accounts/sb-interface.js`, 'utf8');
  assert.match(sbInterfaceJs, /\.spcboy-column-head > div > \[data-column\]:not\(\[hidden\]\)/);
  assert.match(sbonlineCss, /\.sbonline-workspace-tab button\s*\{[^}]*border-radius:\s*var\(--sb-radius\)/);

  // 0px click on the handle must not lock column widths or suppress auto-resize
  context.beginPlaylistColumnResize({
    button: 0, clientX: 100, pointerId: 1, currentTarget: handle,
    preventDefault() {}, stopPropagation() {},
  }, header);
  assert.equal(bodyClasses.has('sb-columns-resizing'), false);
  windowListeners.get('pointerup')({ type: 'pointerup', pointerId: 1, clientX: 100 });
  assert.deepEqual(context.playlistColumnWidths, {});
  assert.equal(saved.length, 0);

  // Real drag >= 3px adds resizing class during drag and commits width cleanly on release
  context.beginPlaylistColumnResize({
    button: 0, clientX: 100, pointerId: 2, currentTarget: handle,
    preventDefault() {}, stopPropagation() {},
  }, header);
  windowListeners.get('pointermove')({ pointerId: 2, clientX: 140 });
  assert.equal(bodyClasses.has('sb-columns-resizing'), true);
  assert.equal(context.playlistColumnWidths.title, 120);
  windowListeners.get('pointerup')({ type: 'pointerup', pointerId: 2, clientX: 145 });
  assert.equal(bodyClasses.has('sb-columns-resizing'), false);
  assert.equal(context.playlistColumnWidths.title, 125);
  assert.equal(saved.length, 1);
});
