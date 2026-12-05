(() => {
const uiApp = window.SB2App;
const { state, refs, persistSettings, loadSettings, targetPlaybackSeconds, COLUMN_DEFS } = uiApp;
const isStandaloneOptionsWindow = window.spcBoySB2?.isOptionsWindow === true;
const sidebarStats = document.getElementById("sidebar-stats");
let optionsReturnFocusTarget = null;
if (document.body.classList.contains("sb2-frontend") && !isStandaloneOptionsWindow) {
  const optionsOverlay = refs.optionsOverlay;
  const content = document.querySelector(".content");
  if (optionsOverlay && content) content.append(optionsOverlay);
}
const expandedFolders = new Set();
let columnDragController = null;
let metadataRefreshFrame = 0;
const metadataRefreshTrackIds = new Set();
let columnMenu = null;
let autoSizedPlaylistSignature = null;
let playlistRenderGeneration = 0;
let playlistMarqueeGesture = null;
let playlistMarqueeSuppressClick = false;
let playlistMarqueeScrollFrame = 0;
const displayedPathHintCache = new WeakMap();
let columnMinimumWidths = new Map();
let columnMinimumWidthsSignature = null;
let renderedDatabaseGames = null;
let databaseVisibleGameIDs = null;
let databaseGamesByName = new Map();
let galleryVisibleQuery = null;
let galleryVisibleGallerySource = null;
let galleryVisibleDatabaseResults = [];
let databaseGamesByID = new Map();
let galleryGamesByID = new Map();
let galleryConsoleGroups = [];
let databaseGameButtons = [];
let databaseGameButtonsByID = new Map();
let databaseConsoleGroups = [];
let collapsedDatabaseConsoles = new Set();
let databaseRowRenderGeneration = 0;
let treeRenderGeneration = 0;
let databaseSearchVisibilityGeneration = 0;
let databaseSearchVisibilityFrame = 0;
let browserClickTimer = 0;
let databaseGameClickTimer = 0;
let sidebarContextMenuGeneration = 0;
let databaseGameSearchRecords = [];
let sidebarSearchWorker = null;
let sidebarSearchWorkerFailed = false;
let sidebarSearchWorkerReady = new Map();
let sidebarSearchWorkerRequestID = 0;
let sidebarSearchIndexRevisionByScope = new Map();
let pendingSidebarSearchByScope = new Map();
let pendingSidebarSearchRequests = new Map();
let latestSidebarSearchByScope = new Map();
let sidebarSearchFallbackRequestByScope = new Map();
let galleryGameSearchRecords = [];
let sidebarSearchFrame = 0;
let sidebarSearchGeneration = 0;
let databaseSearchConsoleMatchCounts = new Map();
let databaseSearchExpandedConsoles = new Set();
const SIDEBAR_SEARCH_INDEX_BATCH_SIZE = 512;
const SIDEBAR_SEARCH_FALLBACK_BUDGET_MS = 4;
const SIDEBAR_SEARCH_INLINE_RESULT_LIMIT = 250;
let catalogGeneration = 0;
let databaseGamesLoaded = false;
let databaseFilesLoaded = false;
let databaseSourceCount = 0;
let databaseGamesLoadPromise = null;
let databaseFilesLoadPromise = null;
let columnResizePointerId = null;
let columnResizeFrame = 0;
let playlistColumnAutoSizeFrame = 0;
let playlistColumnAutoSizeObserver = null;
let lastPlaylistAutoSizeAvailableWidth = 0;
const PLAYLIST_VIRTUALIZATION_THRESHOLD = 200;
const PLAYLIST_VIRTUAL_OVERSCAN = 12;
const EMPTY_DATABASE_GAMES = [];
let playlistVirtualRowHeight = 28;
let playlistViewportFrame = 0;
let playlistTabsSaveTimer = 0;
let playlistTabsReady = false;
let playlistTabsSaveChain = Promise.resolve();
let playlistTabTransitionChain = Promise.resolve();
let playlistContentRequestGeneration = 0;
let playlistSortGeneration = 0;
const treeSearchText = new WeakMap();
let treeSearchSource = null;
let treeSearchRecords = [];
let treeSearchResultsQuery = "";
let treeSearchMatchedRecords = [];
let startupStartedAt = 0;
let startupRevealTimer = 0;
let startupElapsedTimer = 0;
let startupDismissTimer = 0;
let startupHasAppeared = false;
let galleryLoadPromise = null;
let galleryStaleRetryTimer = 0;
let galleryStaleRetryCount = 0;
let galleryRenderSignature = null;
let galleryArtworkObserver = null;
let galleryArtworkInFlight = 0;
const galleryArtworkQueue = [];
const galleryArtworkCache = new Map();
const gallerySpacingTokens = [0, 0.1, 0.2, 0.25, 0.33, 0.5, 0.66, 0.75, 0.9, 1];

function isGalleryActive() {
  return state.activePlaylistTabKind === "gallery";
}

function applyGallerySettings() {
  const root = document.documentElement;
  root.style.setProperty("--sb-gallery-tile-min-width", `${9 * state.gallerySizeScale}rem`);
  root.style.setProperty("--sb-gallery-gap", `${state.galleryGapRem}rem`);
  root.style.setProperty("--sb-gallery-radius", `${state.galleryRadiusRem}rem`);
  refs.galleryGrid?.classList.toggle("is-pad-to-square", state.galleryFitMode === "pad");
  if (refs.gallerySizeInput) refs.gallerySizeInput.value = String(state.gallerySizeScale);
  if (refs.galleryGapInput) refs.galleryGapInput.value = String(state.galleryGapRem);
  if (refs.galleryRadiusInput) refs.galleryRadiusInput.value = String(state.galleryRadiusRem);
  refs.galleryFitButtons?.forEach((button) => {
    const selected = button.dataset.galleryFitMode === state.galleryFitMode;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  });
  if (refs.gallerySizeValue) refs.gallerySizeValue.value = `${state.gallerySizeScale.toFixed(2)}×`;
  if (refs.galleryGapValue) refs.galleryGapValue.value = `${Number(state.galleryGapRem.toFixed(2))}rem`;
  if (refs.galleryRadiusValue) refs.galleryRadiusValue.value = `${Number(state.galleryRadiusRem.toFixed(2))}rem`;
  syncAnimatedRanges();
}

function bindGallerySetting(input, key, minimum, maximum) {
  if (!input) return;
  input.addEventListener("input", () => {
    const value = Number(input.value);
    const bounded = Math.max(minimum, Math.min(maximum, Number.isFinite(value) ? value : minimum));
    state[key] = key === "galleryGapRem" || key === "galleryRadiusRem"
      ? gallerySpacingTokens.reduce((closest, token) => Math.abs(token - bounded) < Math.abs(closest - bounded) ? token : closest, gallerySpacingTokens[0])
      : bounded;
    applyGallerySettings();
  });
  input.addEventListener("change", () => {
    persistSettings();
  });
}

bindGallerySetting(refs.gallerySizeInput, "gallerySizeScale", 0.65, 1.6);
bindGallerySetting(refs.galleryGapInput, "galleryGapRem", 0, 1);
bindGallerySetting(refs.galleryRadiusInput, "galleryRadiusRem", 0, 1);
refs.galleryFitButtons?.forEach((button) => button.addEventListener("click", () => {
  state.galleryFitMode = button.dataset.galleryFitMode === "pad" ? "pad" : "crop";
  applyGallerySettings();
  persistSettings();
}));
applyGallerySettings();

function makePlaylistTabID() {
  return globalThis.crypto?.randomUUID?.()
    || `playlist-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function findActivePlaylistTab() {
  return state.playlistTabs?.find((tab) => tab.id === state.activePlaylistTabId) || null;
}

function beginPlaylistContentRequest({
  targetTabID = state.activePlaylistTabId,
  interactionGeneration = null,
  browserGeneration = null
} = {}) {
  return {
    generation: ++playlistContentRequestGeneration,
    targetTabID,
    interactionGeneration,
    browserGeneration
  };
}

function isCurrentPlaylistContentRequest(request) {
  return Boolean(request)
    && request.generation === playlistContentRequestGeneration
    && request.targetTabID === state.activePlaylistTabId
    && (request.interactionGeneration === null
      || request.interactionGeneration === sidebarInteractionGeneration)
    && (request.browserGeneration === null
      || request.browserGeneration === browserSelectionGeneration);
}

refs.playlistTabs?.addEventListener("click", (event) => {
  const item = event.target.closest?.(".playlist-tab[data-playlist-tab-id]");
  if (!item || !refs.playlistTabs.contains(item)) return;
  const tabID = item.dataset.playlistTabId;
  if (!state.playlistTabs?.some((tab) => tab.id === tabID)) return;
  if (event.target.closest?.(".playlist-tab-close")) {
    event.preventDefault();
    event.stopPropagation();
    void closePlaylistTab(tabID).catch((error) => console.error("[SPCBoy] playlist tab close failed", error));
    return;
  }
  void activatePlaylistTab(tabID).catch((error) => console.error("[SPCBoy] playlist tab activation failed", error));
});

function syncActivePlaylistTab() {
  const tab = findActivePlaylistTab();
  if (!tab) return null;
  tab.title = String(state.playlistTitle || "Playlist");
  tab.kind = state.activePlaylistTabKind === "gallery" ? "gallery" : "playlist";
  tab.playlist = state.playlist;
  tab.selectedTrackId = state.selectedTrackId || null;
  tab.selectedTrackIds = [...(state.selectedTrackIds || [])];
  tab.playlistSelectionAnchorId = state.playlistSelectionAnchorId || null;
  tab.scrollTop = Math.max(0, Number(refs.playlistBodyWrap?.scrollTop) || 0);
  tab.catalogPlaylistColumnContentHints = state.catalogPlaylistColumnContentHints;
  tab.catalogPlaylistSortSessionId = state.catalogPlaylistSortSessionId;
  return tab;
}

function persistPlaylistTabs() {
  if (!playlistTabsReady || window.spcBoySB2?.isOptionsWindow || !window.spcBoySB2?.playlistTabsSave) return;
  syncActivePlaylistTab();
  window.clearTimeout(playlistTabsSaveTimer);
  playlistTabsSaveTimer = window.setTimeout(() => {
    void flushPlaylistTabs().catch((error) => console.error("[SPCBoy] playlist tabs save failed", error));
  }, 500);
}

async function flushPlaylistTabs() {
  window.clearTimeout(playlistTabsSaveTimer);
  playlistTabsSaveTimer = 0;
  if (!playlistTabsReady || window.spcBoySB2?.isOptionsWindow || !window.spcBoySB2?.playlistTabsSave) return playlistTabsSaveChain;
  await playlistTabTransitionChain;
  syncActivePlaylistTab();
  const payload = {
    version: 1,
    activeID: state.activePlaylistTabId,
    tabs: (state.playlistTabs || []).map((tab) => ({
      id: tab.id, title: tab.title,
      kind: tab.kind === "gallery" ? "gallery" : "playlist",
      playlist: tab.playlist || [],
      catalogPlaylistColumnContentHints: tab.catalogPlaylistColumnContentHints || null,
      selectedTrackId: tab.selectedTrackId || null,
      selectedTrackIds: [...(tab.selectedTrackIds || [])],
      playlistSelectionAnchorId: tab.playlistSelectionAnchorId || null,
      scrollTop: Math.max(0, Number(tab.scrollTop) || 0)
    }))
  };
  playlistTabsSaveChain = playlistTabsSaveChain.catch(() => {})
    .then(() => window.spcBoySB2.playlistTabsSave(payload));
  return playlistTabsSaveChain;
}

function restorePlaylistTabView(tab, { loadMissingGames = true, loadGalleryData = true } = {}) {
  state.activePlaylistTabId = tab.id;
  state.activePlaylistTabKind = tab.kind === "gallery" ? "gallery" : "playlist";
  if (state.activePlaylistTabKind === "gallery") {
    cancelPendingSidebarSearch();
    const sidebarModeChanged = state.sidebarMode !== "consoles";
    state.sidebarMode = "consoles";
    state.sidebarQuery = "";
    state.databaseSearchGames = null;
    refs.sidebarSearchInput.value = "";
    void syncSidebarView();
    if (sidebarModeChanged) persistSettings();
  }
  state.playlistTitle = String(tab.title || "Playlist");
  state.playlist = Array.isArray(tab.playlist) ? [...tab.playlist] : [];
  state.selectedTrackId = tab.selectedTrackId || null;
  state.selectedTrackIds = Array.isArray(tab.selectedTrackIds) ? [...tab.selectedTrackIds] : [];
  state.playlistSelectionAnchorId = tab.playlistSelectionAnchorId || null;
  lastPlaylistSelectionID = state.selectedTrackId;
  state.catalogPlaylistColumnContentHints = tab.catalogPlaylistColumnContentHints || null;
  state.catalogPlaylistSortSessionId = tab.catalogPlaylistSortSessionId || null;
  // Column widths are shared UI state, but the content that determines an
  // automatic fit belongs to the restored tab.
  autoSizedPlaylistSignature = null;
  if (refs.playlistBodyWrap) refs.playlistBodyWrap.scrollTop = Math.max(0, Number(tab.scrollTop) || 0);
  updateDatabaseSidebarLoading();
  renderPlaylistTabs();
  renderPlaylist();
  renderSidebar();
  const activeTabTarget = refs.playlistTabs?.querySelector(".playlist-tab-select[aria-selected='true']");
  if (isAvailableInteractionTarget(activeTabTarget)) selectInteractionTarget(activeTabTarget);
  else if (isAvailableInteractionTarget(selectedPlaylistRow)) selectInteractionTarget(selectedPlaylistRow);
  else syncInteractionSelectionTarget();
  if (state.activePlaylistTabKind === "gallery" && loadGalleryData) void loadGalleryGames();
  if (state.activePlaylistTabKind !== "gallery" && loadMissingGames) {
    const load = state.sidebarMode === "paths" ? loadDatabaseFiles() : loadDatabaseGames();
    void load.catch((error) => console.error("[SPCBoy] sidebar load failed", error));
  }
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
}

async function ensurePlaylistTab() {
  if (!Array.isArray(state.playlistTabs)) state.playlistTabs = [];
  let active = findActivePlaylistTab();
  if (active) return active;
  active = {
    id: makePlaylistTabID(),
    title: state.playlistTitle || "Playlist",
    kind: "playlist",
    playlist: state.playlist || [],
    selectedTrackId: state.selectedTrackId || null,
    selectedTrackIds: [...(state.selectedTrackIds || [])],
    playlistSelectionAnchorId: state.playlistSelectionAnchorId || null,
    scrollTop: Math.max(0, Number(refs.playlistBodyWrap?.scrollTop) || 0),
    catalogPlaylistColumnContentHints: state.catalogPlaylistColumnContentHints,
    catalogPlaylistSortSessionId: state.catalogPlaylistSortSessionId
  };
  await transitionPlaylistTabs(
    { kind: "insert", id: active.id, activate: true },
    { additionalTabs: [active] }
  );
  renderPlaylistTabs();
  return active;
}

function renderPlaylistTabs() {
  // Playlist state is the source of truth for the active tab. Several flows
  // update the playlist before rendering tabs; sync here so its label and
  // restored contents cannot lag behind the visible playlist.
  syncActivePlaylistTab();
  updateSB2Titlebar();
  const tabs = Array.isArray(state.playlistTabs) ? state.playlistTabs : [];
  const hasTabs = tabs.length >= 1;
  refs.playlistTabsToolbar?.classList.toggle("is-hidden", !hasTabs);
  refs.playlistTabsToolbar?.closest(".content")?.classList.toggle("has-playlist-tabs", hasTabs);
  if (refs.playlistAddTabButton) refs.playlistAddTabButton.disabled = tabs.length >= 64;
  if (!refs.playlistTabs) return;
  if (!hasTabs) {
    refs.playlistTabs.replaceChildren();
    syncInteractionSelectionTarget();
    return;
  }

  const remainingItems = new Map([...refs.playlistTabs.children].map((item) => [item.dataset.playlistTabId, item]));

  for (const [index, tab] of tabs.entries()) {
    const active = tab.id === state.activePlaylistTabId;
    let item = remainingItems.get(tab.id);
    if (!item) {
      item = document.createElement("div");
      item.className = "playlist-tab";

      const select = document.createElement("button");
      select.type = "button";
      select.className = "playlist-tab-select";
      select.setAttribute("role", "tab");
      item.appendChild(select);

      const close = document.createElement("button");
      close.type = "button";
      close.className = "playlist-tab-close";
      close.textContent = "×";
      item.appendChild(close);
    }

    item.dataset.playlistTabId = tab.id;
    const select = item.querySelector(".playlist-tab-select");
    const close = item.querySelector(".playlist-tab-close");
    const title = String(tab.title || "Playlist");
    item.classList.toggle("is-active", active);
    select.classList.toggle("is-active", active);
    select.setAttribute("aria-selected", String(active));
    select.tabIndex = active ? 0 : -1;
    select.title = title;
    select.textContent = title;
    close.title = `Close ${title}`;
    close.setAttribute("aria-label", `Close ${title}`);

    remainingItems.delete(tab.id);
    const currentAtIndex = refs.playlistTabs.children[index];
    if (currentAtIndex !== item) refs.playlistTabs.insertBefore(item, currentAtIndex || null);
  }

  for (const item of remainingItems.values()) item.remove();
  syncInteractionSelectionTarget();
}

async function transitionPlaylistTabs(action, { additionalTabs = [], updateActive = true } = {}) {
  const operation = playlistTabTransitionChain.catch(() => {}).then(async () => {
    const result = await window.spcBoySB2.playlistTabsReduce({
      state: {
        orderedIDs: (state.playlistTabs || []).map((tab) => tab.id),
        activeID: state.activePlaylistTabId
      },
      action
    });
    if (!result || !Array.isArray(result.orderedIDs)) {
      throw new Error("Shared tab transition returned invalid state.");
    }
    const tabsByID = new Map([...(state.playlistTabs || []), ...additionalTabs]
      .map((tab) => [tab.id, tab]));
    state.playlistTabs = result.orderedIDs.map((id) => tabsByID.get(id)).filter(Boolean);
    if (updateActive) state.activePlaylistTabId = result.activeID || null;
    return result;
  });
  playlistTabTransitionChain = operation.catch(() => {});
  return operation;
}

async function activatePlaylistTab(tabID, { syncOutgoing = true } = {}) {
  const tab = state.playlistTabs?.find((entry) => entry.id === tabID);
  if (!tab || tab.id === state.activePlaylistTabId) return false;
  if (syncOutgoing) syncActivePlaylistTab();
  const next = await transitionPlaylistTabs(
    { kind: "activate", id: tabID },
    { updateActive: false }
  );
  if (next.activeID !== tabID) return false;
  state.activePlaylistTabId = tabID;
  playlistContentRequestGeneration += 1;
  playlistSortGeneration += 1;
  browserSelectionGeneration += 1;
  invalidateSidebarInteractions();
  void invalidatePlaylistCatalogSession().catch((error) => console.error("[SPCBoy] playlist request invalidation failed", error));
  restorePlaylistTabView(tab);
  persistPlaylistTabs();
  return true;
}

async function activatePlaylistTabAtIndex(index) {
  if (!Number.isInteger(index) || index < 0) return false;
  const tab = state.playlistTabs?.[index];
  return tab ? activatePlaylistTab(tab.id) : false;
}

async function createPlaylistTab({ duplicateActive = true, title = null } = {}) {
  const source = await ensurePlaylistTab();
  syncActivePlaylistTab();
  if ((state.playlistTabs?.length || 0) >= 64) {
    console.warn("[SPCBoy] playlist tab limit reached");
    return null;
  }
  const tab = {
    id: makePlaylistTabID(),
    title: String(title || (duplicateActive ? source.title : "Playlist")),
    kind: "playlist",
    playlist: duplicateActive ? [...source.playlist] : [],
    selectedTrackId: duplicateActive ? source.selectedTrackId : null,
    selectedTrackIds: duplicateActive ? [...source.selectedTrackIds] : [],
    playlistSelectionAnchorId: duplicateActive ? source.playlistSelectionAnchorId : null,
    scrollTop: duplicateActive ? source.scrollTop : 0,
    catalogPlaylistColumnContentHints: duplicateActive ? source.catalogPlaylistColumnContentHints : null,
    catalogPlaylistSortSessionId: duplicateActive ? source.catalogPlaylistSortSessionId : null
  };
  await transitionPlaylistTabs(
    { kind: "insert", id: tab.id, activate: false },
    { additionalTabs: [tab], updateActive: false }
  );
  await activatePlaylistTab(tab.id, { syncOutgoing: false });
  renderPlaylistTabs();
  persistPlaylistTabs();
  return tab;
}

async function activateOrCreateProjectionTab(title) {
  if (findActivePlaylistTab()?.title === title) return true;
  const existing = state.playlistTabs?.find((tab) => tab.title === title);
  if (existing) return activatePlaylistTab(existing.id);
  return Boolean(await createPlaylistTab({ duplicateActive: false, title }));
}

async function closePlaylistTab(tabID = state.activePlaylistTabId) {
  const tabs = state.playlistTabs || [];
  const closingIndex = tabs.findIndex((tab) => tab.id === tabID);
  if (closingIndex < 0) return false;
  if (tabs.length <= 1) {
    window.spcBoySB2?.closeMainWindow?.().catch((error) => console.error("[SPCBoy] close window failed", error));
    return false;
  }
  const wasActive = tabs[closingIndex].id === state.activePlaylistTabId;
  if (wasActive) syncActivePlaylistTab();
  const next = await transitionPlaylistTabs(
    { kind: "close", id: tabID },
    { updateActive: false }
  );
  if (wasActive) {
    state.activePlaylistTabId = null;
    if (next.activeID) await activatePlaylistTab(next.activeID, { syncOutgoing: false });
  } else {
    renderPlaylistTabs();
  }
  persistPlaylistTabs();
  return true;
}

async function restorePlaylistTabs(value, { loadMissingGames = true, loadGalleryData = true } = {}) {
  if (value?.version !== 1 || !Array.isArray(value.tabs) || !value.tabs.length) return false;
  playlistContentRequestGeneration += 1;
  playlistSortGeneration += 1;
  browserSelectionGeneration += 1;
  invalidateSidebarInteractions();
  const identifiers = new Set();
  let tabs = value.tabs.slice(0, 64).filter((tab) => {
    if (!tab || typeof tab.id !== "string" || !tab.id || identifiers.has(tab.id)) return false;
    identifiers.add(tab.id);
    return true;
  }).map((tab) => ({
    id: tab.id,
    title: typeof tab.title === "string"
      ? (tab.title === "History" ? "Recent" : tab.title)
      : "Playlist",
    kind: tab.kind === "gallery" ? "gallery" : "playlist",
    playlist: Array.isArray(tab.playlist) ? tab.playlist : [],
    selectedTrackId: typeof tab.selectedTrackId === "string" ? tab.selectedTrackId : null,
    selectedTrackIds: Array.isArray(tab.selectedTrackIds) ? tab.selectedTrackIds.filter((id) => typeof id === "string") : [],
    playlistSelectionAnchorId: typeof tab.playlistSelectionAnchorId === "string" ? tab.playlistSelectionAnchorId : null,
    scrollTop: Math.max(0, Number(tab.scrollTop) || 0),
    // Sort sessions are process-local; content hints are safe to retain with
    // their playlist snapshot so restored columns fit the full projection.
    catalogPlaylistColumnContentHints: normalizePlaylistColumnContentHints(tab.catalogPlaylistColumnContentHints),
    catalogPlaylistSortSessionId: null
  }));
  if (!tabs.length) return false;
  let restoredActiveID = value.activeID;
  const legacyGalleryIndex = tabs.findIndex((tab) =>
    tab.kind === "gallery" && tab.title === "Gallery" && tab.playlist.length === 0);
  if (legacyGalleryIndex >= 0) {
    const legacyGallery = tabs[legacyGalleryIndex];
    const adjacentPlaylist = tabs.slice(0, legacyGalleryIndex).reverse().find((tab) => tab.kind !== "gallery")
      || tabs.slice(legacyGalleryIndex + 1).find((tab) => tab.kind !== "gallery");
    if (adjacentPlaylist) {
      if (restoredActiveID === legacyGallery.id) {
        adjacentPlaylist.kind = "gallery";
        restoredActiveID = adjacentPlaylist.id;
      }
      tabs = tabs.filter((tab) => tab.id !== legacyGallery.id);
      identifiers.delete(legacyGallery.id);
    } else {
      // A previous version could persist Gallery as the only tab. Keep its
      // selected view, but give the tab a normal playlist identity.
      legacyGallery.title = "Playlist";
    }
  }
  state.playlistTabs = tabs;
  const restored = await transitionPlaylistTabs({
    kind: "restore",
    orderedIDs: tabs.map((tab) => tab.id),
    activeID: identifiers.has(restoredActiveID) ? restoredActiveID : tabs[0].id
  });
  state.activePlaylistTabId = restored.activeID || tabs[0].id;
  restorePlaylistTabView(findActivePlaylistTab(), { loadMissingGames, loadGalleryData });
  renderPlaylistTabs();
  persistPlaylistTabs();
  return true;
}

function syncCollapsedConsolePersistence() {
  state.collapsedConsoleNames = [...collapsedDatabaseConsoles];
  persistSettings();
}

function currentSidebarView() {
  return state.sidebarView;
}

function localSidebarView(mode, query) {
  const normalizedQuery = String(query || "").trim();
  const view = normalizedQuery ? "search" : mode;
  return {
    storedMode: mode,
    query: normalizedQuery,
    view,
    contentMode: mode === "paths" ? "tree" : "database",
    resultSource: mode === "paths" ? "catalog-path-index" : "catalog-console-index",
    isTemporary: view === "search"
  };
}

function rebuildDatabaseGameSearchIndex(games = state.databaseGames) {
  databaseGameSearchRecords = (Array.isArray(games) ? games : []).map((game) => ({
    game,
    // CatalogBrowserCore publishes this complete normalized search projection.
    // The WebKit list only filters it locally so typing never reopens SQLite.
    searchText: String(game.searchText || ""),
    consoleName: databaseConsoleName(game)
  }));
  databaseGamesByID = new Map(databaseGameSearchRecords.map(({ game }) => [databaseGameKey(game), game]));
  databaseGamesByName = new Map();
  for (const { game } of databaseGameSearchRecords) {
    const key = normalizeAlbumLookup(game.name);
    if (!key) continue;
    const candidates = databaseGamesByName.get(key) || [];
    candidates.push(game);
    databaseGamesByName.set(key, candidates);
  }
  if (databaseGameSearchRecords.length) {
    if (sidebarSearchWorker) refreshSidebarSearchWorkerIndex("catalog", databaseGameSearchRecords);
    else ensureSidebarSearchWorker();
  }
  else refreshSidebarSearchWorkerIndex("catalog", databaseGameSearchRecords);
}

function rebuildGalleryGameSearchIndex(games = state.galleryGames) {
  galleryGameSearchRecords = (Array.isArray(games) ? games : []).map((game) => ({
    game,
    searchText: String(game.searchText || ""),
    consoleName: databaseConsoleName(game)
  }));
  galleryGamesByID = new Map(galleryGameSearchRecords.map(({ game }) => [databaseGameKey(game), game]));
  galleryVisibleQuery = null;
  galleryVisibleGallerySource = null;
  refreshSidebarSearchWorkerIndex("gallery", galleryGameSearchRecords);
}

function normalizedSidebarQuery(query) {
  return String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean).join(" ");
}

function invalidateDatabaseGames() {
  cancelPendingSidebarSearch();
  catalogGeneration += 1;
  window.clearTimeout(galleryStaleRetryTimer);
  galleryStaleRetryTimer = 0;
  galleryStaleRetryCount = 0;
  databaseGamesLoaded = false;
  databaseFilesLoaded = false;
  databaseSourceCount = 0;
  databaseGamesLoadPromise = null;
  databaseFilesLoadPromise = null;
  galleryLoadPromise = null;
  state.databaseFiles = [];
  state.databaseFileTree = [];
  state.databaseGames = [];
  databaseAlbumTrackIDs.clear();
  state.databaseGameGroups = [];
  state.databaseSearchGames = null;
  databaseSearchConsoleMatchCounts = new Map();
  databaseSearchExpandedConsoles = new Set();
  rebuildDatabaseGameSearchIndex([]);
  state.galleryGames = [];
  galleryConsoleGroups = [];
  rebuildGalleryGameSearchIndex([]);
  state.galleryGamesLoaded = false;
  state.galleryGamesError = "";
  galleryRenderSignature = null;
}

function sidebarSearchRecordsForScope(scope) {
  return scope === "gallery" ? galleryGameSearchRecords : databaseGameSearchRecords;
}

function dispatchSidebarSearch(request) {
  const worker = sidebarSearchWorker;
  if (!worker || sidebarSearchWorkerReady.get(request.scope) !== request.indexRevision) {
    pendingSidebarSearchByScope.set(request.scope, request);
    return;
  }
  pendingSidebarSearchByScope.delete(request.scope);
  pendingSidebarSearchRequests.set(request.requestID, request);
  try {
    worker.postMessage({
      type: "search",
      scope: request.scope,
      revision: request.indexRevision,
      requestID: request.requestID,
      query: request.query
    });
  } catch (error) {
    handleSidebarSearchWorkerFailure(error);
  }
}

function handleSidebarSearchWorkerFailure(error) {
  if (sidebarSearchWorkerFailed) return;
  console.warn("[SPCBoy] sidebar search worker unavailable; using sliced local search", error);
  sidebarSearchWorkerFailed = true;
  sidebarSearchWorker?.terminate();
  sidebarSearchWorker = null;
  sidebarSearchWorkerReady.clear();
  pendingSidebarSearchByScope.clear();
  pendingSidebarSearchRequests.clear();
  for (const request of latestSidebarSearchByScope.values()) {
    if (request.generation === sidebarSearchGeneration) runSidebarSearchFallback(request);
  }
}

function ensureSidebarSearchWorker() {
  if (sidebarSearchWorker || sidebarSearchWorkerFailed) return sidebarSearchWorker;
  try {
    sidebarSearchWorker = new Worker(new URL("./sidebar-search-worker.js", document.baseURI));
    sidebarSearchWorker.addEventListener("message", (event) => {
      const message = event.data || {};
      if (message.type === "ready") {
        if (sidebarSearchIndexRevisionByScope.get(message.scope) !== message.revision) return;
        sidebarSearchWorkerReady.set(message.scope, message.revision);
        const pending = pendingSidebarSearchByScope.get(message.scope);
        if (pending?.indexRevision === message.revision) dispatchSidebarSearch(pending);
        return;
      }
      if (message.type !== "results") return;
      const request = pendingSidebarSearchRequests.get(message.requestID);
      pendingSidebarSearchRequests.delete(message.requestID);
      if (!request
          || latestSidebarSearchByScope.get(request.scope)?.requestID !== request.requestID
          || request.generation !== sidebarSearchGeneration
          || request.indexRevision !== message.revision) return;
      applySidebarSearch(
        request.query,
        Array.isArray(message.ids) ? message.ids : [],
        Array.isArray(message.consoleCounts) ? message.consoleCounts : [],
        request.generation
      );
    });
    sidebarSearchWorker.addEventListener("error", (event) => handleSidebarSearchWorkerFailure(event.message || event));
    for (const scope of ["catalog", "gallery"]) {
      refreshSidebarSearchWorkerIndex(scope, sidebarSearchRecordsForScope(scope));
    }
  } catch (error) {
    handleSidebarSearchWorkerFailure(error);
  }
  return sidebarSearchWorker;
}

function refreshSidebarSearchWorkerIndex(scope, records) {
  if (!sidebarSearchWorker || sidebarSearchWorkerFailed) return;
  const worker = sidebarSearchWorker;
  const revision = (sidebarSearchIndexRevisionByScope.get(scope) || 0) + 1;
  sidebarSearchIndexRevisionByScope.set(scope, revision);
  sidebarSearchWorkerReady.delete(scope);
  const pending = pendingSidebarSearchByScope.get(scope);
  if (pending) pendingSidebarSearchByScope.delete(scope);
  for (const [requestID, request] of pendingSidebarSearchRequests) {
    if (request.scope === scope) pendingSidebarSearchRequests.delete(requestID);
  }
  const sourceRecords = Array.isArray(records) ? records : [];
  let offset = 0;
  try {
    worker.postMessage({
      type: "index-start",
      scope,
      revision,
      recordCount: sourceRecords.length
    });
  } catch (error) {
    handleSidebarSearchWorkerFailure(error);
    return;
  }

  const sendBatch = () => {
    if (worker !== sidebarSearchWorker
        || sidebarSearchWorkerFailed
        || sidebarSearchIndexRevisionByScope.get(scope) !== revision) return;
    const batch = [];
    const startedAt = performance.now();
    while (offset < sourceRecords.length
        && batch.length < SIDEBAR_SEARCH_INDEX_BATCH_SIZE
        && performance.now() - startedAt < 4) {
      const { game, searchText, consoleName } = sourceRecords[offset++];
      batch.push({ id: databaseGameKey(game), searchText, consoleName });
    }
    try {
      if (batch.length) worker.postMessage({ type: "index-batch", scope, revision, records: batch });
      if (offset < sourceRecords.length) {
        window.setTimeout(sendBatch, 0);
      } else {
        worker.postMessage({ type: "index-complete", scope, revision });
      }
    } catch (error) {
      handleSidebarSearchWorkerFailure(error);
    }
  };
  sendBatch();
}

function prepareSidebarSearch() {
  window.setTimeout(ensureSidebarSearchWorker, 0);
}

function requestSidebarSearch(query, scope, generation) {
  const worker = ensureSidebarSearchWorker();
  const request = {
    requestID: ++sidebarSearchWorkerRequestID,
    scope,
    query,
    generation,
    indexRevision: sidebarSearchIndexRevisionByScope.get(scope) || 0
  };
  latestSidebarSearchByScope.set(scope, request);
  if (!worker || sidebarSearchWorkerFailed) {
    runSidebarSearchFallback(request);
    return;
  }
  dispatchSidebarSearch(request);
}

function cancelPendingSidebarSearch() {
  sidebarSearchGeneration += 1;
  if (sidebarSearchFrame) window.cancelAnimationFrame(sidebarSearchFrame);
  sidebarSearchFrame = 0;
  pendingSidebarSearchByScope.clear();
  pendingSidebarSearchRequests.clear();
  latestSidebarSearchByScope.clear();
  sidebarSearchFallbackRequestByScope.clear();
}

function sidebarSearchRequestIsCurrent(request) {
  return request.generation === sidebarSearchGeneration
    && latestSidebarSearchByScope.get(request.scope)?.requestID === request.requestID;
}

function runSidebarSearchFallback(request) {
  if (sidebarSearchFallbackRequestByScope.get(request.scope) === request.requestID) return;
  sidebarSearchFallbackRequestByScope.set(request.scope, request.requestID);
  const records = sidebarSearchRecordsForScope(request.scope);
  const terms = normalizedSidebarQuery(request.query).split(/\s+/).filter(Boolean);
  const ids = [];
  const consoleCounts = new Map();
  let offset = 0;

  const processBatch = () => {
    if (!sidebarSearchRequestIsCurrent(request)) {
      if (sidebarSearchFallbackRequestByScope.get(request.scope) === request.requestID) {
        sidebarSearchFallbackRequestByScope.delete(request.scope);
      }
      return;
    }
    const startedAt = performance.now();
    while (offset < records.length && performance.now() - startedAt < SIDEBAR_SEARCH_FALLBACK_BUDGET_MS) {
      const record = records[offset++];
      if (!terms.every((term) => record.searchText.includes(term))) continue;
      const id = databaseGameKey(record.game);
      ids.push(id);
      const consoleName = record.consoleName;
      if (consoleName) consoleCounts.set(consoleName, (consoleCounts.get(consoleName) || 0) + 1);
    }
    if (offset < records.length) {
      window.requestAnimationFrame(processBatch);
      return;
    }
    sidebarSearchFallbackRequestByScope.delete(request.scope);
    applySidebarSearch(request.query, ids, [...consoleCounts], request.generation);
  };

  processBatch();
}

function applySidebarSearch(query, matchingIDs = null, matchingConsoleCounts = null, generation = sidebarSearchGeneration) {
  if (generation !== sidebarSearchGeneration) return;
  const normalizedQuery = normalizedSidebarQuery(query);
  const queryChanged = normalizedQuery !== normalizedSidebarQuery(state.sidebarQuery);
  if (!queryChanged && !Array.isArray(matchingIDs)) {
    state.sidebarQuery = String(query || "");
    state.sidebarView = Object.freeze(localSidebarView(state.sidebarMode, state.sidebarQuery));
    return;
  }
  if (queryChanged) databaseSearchExpandedConsoles = new Set();
  invalidateSidebarInteractions();
  state.sidebarQuery = String(query || "");
  state.databaseSidebarError = "";
  if (state.sidebarMode === "consoles" && !isGalleryActive() && normalizedQuery) {
    state.databaseSearchGames = Array.isArray(matchingIDs)
      ? matchingIDs.map((id) => databaseGamesByID.get(id)).filter(Boolean)
      : [];
    databaseSearchConsoleMatchCounts = new Map(Array.isArray(matchingConsoleCounts) ? matchingConsoleCounts : []);
  } else {
    state.databaseSearchGames = null;
    databaseSearchConsoleMatchCounts = new Map();
  }
  if (isGalleryActive() && normalizedQuery && Array.isArray(matchingIDs)) {
    galleryVisibleDatabaseResults = matchingIDs.map((id) => galleryGamesByID.get(id)).filter(Boolean);
    galleryVisibleQuery = normalizedQuery;
    galleryVisibleGallerySource = state.galleryGames;
  }
  state.sidebarView = Object.freeze(localSidebarView(state.sidebarMode, state.sidebarQuery));
  renderSidebar();
}

function updateSidebarSearch(query) {
  const requestedQuery = String(query || "");
  sidebarSearchGeneration += 1;
  treeRenderGeneration += 1;
  const generation = sidebarSearchGeneration;
  if (sidebarSearchFrame) window.cancelAnimationFrame(sidebarSearchFrame);
  sidebarSearchFrame = window.requestAnimationFrame(() => {
    sidebarSearchFrame = 0;
    if (generation !== sidebarSearchGeneration) return;
    const normalizedQuery = normalizedSidebarQuery(requestedQuery);
    if (normalizedQuery && state.sidebarMode === "consoles") {
      requestSidebarSearch(requestedQuery, isGalleryActive() ? "gallery" : "catalog", generation);
    } else {
      applySidebarSearch(requestedQuery, null, null, generation);
    }
  });
}

async function syncSidebarView() {
  state.sidebarMode = state.sidebarMode === "paths" ? "paths" : "consoles";
  state.sidebarView = Object.freeze(localSidebarView(state.sidebarMode, state.sidebarQuery));
  return state.sidebarView;
}

const favoritePresentationIDs = new Set();
let favoriteAlbumsByMetadata = new Map();
const databaseAlbumFavoriteButtons = new Map();
const databaseAlbumTrackIDs = new Map();

function albumMetadataKey(game, system) {
  return JSON.stringify([String(game || ""), String(system || "")]);
}

function syncDatabaseAlbumFavorite(button, game) {
  const knownIDs = databaseAlbumTrackIDs.get(databaseGameKey(game));
  const root = String(game.rootPath || "").replace(/\/+$/, "") + "/";
  const matches = favoriteAlbumsByMetadata.get(albumMetadataKey(game.name, game.system)) || [];
  const complete = knownIDs
    ? knownIDs.length > 0 && knownIDs.every(id => favoritePresentationIDs.has(id))
    : Number(game.trackCount) > 0 && matches.filter(track => String(track.archivePath || track.path || "").startsWith(root)).length >= Number(game.trackCount);
  button.classList.toggle("is-favorite", complete);
  button.setAttribute("aria-pressed", String(complete));
  button.setAttribute("aria-label", `${complete ? "Remove" : "Add"} ${game.displayName || game.name} ${complete ? "from" : "to"} favorites`);
  button.title = complete ? "Remove album from Favorites" : "Favorite entire album";
}

function applyFavoriteSnapshot(favorites) {
  state.favorites = (Array.isArray(favorites) ? favorites : []).map((track) => {
    const addedAtMilliseconds = Number(track.addedAtMilliseconds);
    return {
      ...track,
      timestampMilliseconds: Number.isFinite(addedAtMilliseconds) && addedAtMilliseconds > 0
        ? addedAtMilliseconds
        : null,
      timestamp: Number.isFinite(addedAtMilliseconds) && addedAtMilliseconds > 0
        ? formatHistoryTimestamp(addedAtMilliseconds)
        : "—"
    };
  });
  state.favoriteIds = state.favorites.map((track) => track.favoriteId).filter(Boolean);
  favoritePresentationIDs.clear();
  state.favoriteIds.forEach(id => favoritePresentationIDs.add(id));
  favoriteAlbumsByMetadata = new Map();
  for (const track of state.favorites) {
    const key = albumMetadataKey(track.game, track.system);
    if (!favoriteAlbumsByMetadata.has(key)) favoriteAlbumsByMetadata.set(key, []);
    favoriteAlbumsByMetadata.get(key).push(track);
  }
  if (state.playlistTitle === "Favorites") state.playlist = [...state.favorites];
  for (const { button, game } of databaseAlbumFavoriteButtons.values()) syncDatabaseAlbumFavorite(button, game);
}

function isFavoritePresentation(track) {
  return Boolean(track?.favoriteId) && favoritePresentationIDs.has(track.favoriteId);
}

async function refreshFavorites() {
  const favorites = await window.spcBoySB2.favoritesList(state.favoriteSortOrder);
  applyFavoriteSnapshot(favorites);
  return state.favorites;
}

async function toggleFavorites(tracks) {
  applyFavoriteSnapshot(await window.spcBoySB2.favoritesToggle(tracks, state.favoriteSortOrder));
}

function playVisibleTrack(trackId, startSeconds = 0) {
  return uiApp.playback.playTrack(trackId, startSeconds, false, { replaceQueue: true });
}
let browserSelectionGeneration = 0;
let selectedBrowserButton = null;
let selectedDatabaseSidebarButton = null;
let renderedBrowserNodes = [];
let renderedBrowserNodesByPath = new Map();
let renderedBrowserNodeIndexByPath = new Map();
const playlistRowsByTrackId = new Map();
let selectedPlaylistRow = null;
let currentPlaylistRow = null;
let selectionIndicatorFrame = 0;
let lastPlaylistSelectionID = null;
const interactionTargetSelector = [
  "button:not(:disabled)",
  "input:not([type='hidden']):not(:disabled)",
  "select:not(:disabled)",
  "textarea:not(:disabled)",
  "a[href]",
  "[role='button']",
  "[tabindex]:not([tabindex='-1'])"
].join(", ");
const interactionScopeElement = isStandaloneOptionsWindow
  ? refs.optionsOverlay?.querySelector(".options-panel")
  : document.querySelector(".app-shell");
const optionsInteractionScopeElement = isStandaloneOptionsWindow
  ? interactionScopeElement
  : refs.optionsOverlay?.querySelector(".options-panel");
const mainInteractionIndicator = isStandaloneOptionsWindow ? null : document.getElementById("sb2-selection-indicator");
const optionsInteractionIndicator = refs.optionsOverlay?.querySelector(".sb2-options-selection-indicator");
let selectedInteractionTarget = null;
let hoveredInteractionTarget = null;
let interactionClassTarget = null;
let interactionInstantFrame = 0;
const interactionTargetResizeObserver = typeof ResizeObserver === "function"
  ? new ResizeObserver(() => {
    const active = currentInteractionTarget();
    if (active && active === interactionClassTarget) {
      positionInteractionIndicator(active, { instant: true });
    }
  })
  : null;

function interactionTargetFrom(node) {
  return node instanceof Element ? node.closest(interactionTargetSelector) : null;
}

function isAvailableInteractionTarget(target) {
  const activeScope = (isStandaloneOptionsWindow || state.optionsOpen)
    ? optionsInteractionScopeElement || interactionScopeElement
    : interactionScopeElement;
  return target instanceof HTMLElement
    && activeScope?.contains(target)
    && target.matches(interactionTargetSelector)
    && !target.disabled
    && target.getAttribute("aria-disabled") !== "true"
    && !target.closest("[hidden], .is-hidden")
    && getComputedStyle(target).visibility !== "hidden"
    && target.getClientRects().length > 0;
}

function fallbackInteractionTarget() {
  const activeOptionsTab = (state.optionsOpen || isStandaloneOptionsWindow)
    ? optionsInteractionScopeElement?.querySelector(".options-nav-item.is-selected")
    : null;
  if (isAvailableInteractionTarget(activeOptionsTab)) return activeOptionsTab;
  const activeTab = refs.playlistTabs?.querySelector(".playlist-tab-select[aria-selected='true']");
  if (isAvailableInteractionTarget(activeTab)) return activeTab;
  if (isAvailableInteractionTarget(selectedPlaylistRow)) return selectedPlaylistRow;
  const sidebarTarget = sidebarSelectionTarget();
  if (isAvailableInteractionTarget(sidebarTarget)) return sidebarTarget;
  return null;
}

function currentInteractionTarget() {
  if (isAvailableInteractionTarget(hoveredInteractionTarget)) return hoveredInteractionTarget;
  if (isAvailableInteractionTarget(selectedInteractionTarget)) return selectedInteractionTarget;
  return fallbackInteractionTarget();
}

function interactionPresentation() {
  if (isStandaloneOptionsWindow || state.optionsOpen) {
    return {
      scope: optionsInteractionScopeElement || interactionScopeElement,
      indicator: optionsInteractionIndicator || mainInteractionIndicator
    };
  }
  return { scope: interactionScopeElement, indicator: mainInteractionIndicator };
}

function positionInteractionIndicator(target, { instant = false } = {}) {
  const { scope, indicator } = interactionPresentation();
  if (!indicator || !scope) return false;
  for (const otherIndicator of [mainInteractionIndicator, optionsInteractionIndicator]) {
    if (otherIndicator && otherIndicator !== indicator) otherIndicator.classList.add("is-hidden");
  }
  if (!isAvailableInteractionTarget(target)) {
    indicator.classList.add("is-hidden");
    indicator.classList.remove("is-clipped");
    interactionClassTarget?.classList.remove("sb2-selection-current");
    interactionClassTarget = null;
    return false;
  }

  const scopeRect = scope.getBoundingClientRect();
  const bounds = target.getBoundingClientRect();
  let targetRect = { left: bounds.left, top: bounds.top, right: bounds.right, bottom: bounds.bottom };
  let radius = getComputedStyle(target).borderRadius;
  if (target.matches(".sidebar-resize-handle")) {
    const width = Math.max(3, bounds.width);
    const height = Math.min(40, bounds.height);
    targetRect = {
      left: bounds.left + (bounds.width - width) / 2,
      top: bounds.top + (bounds.height - height) / 2,
      right: bounds.left + (bounds.width + width) / 2,
      bottom: bounds.top + (bounds.height + height) / 2
    };
    radius = "999px";
  }

  const clip = { left: scopeRect.left, top: scopeRect.top, right: scopeRect.right, bottom: scopeRect.bottom };
  for (let ancestor = target.parentElement; ancestor && ancestor !== scope; ancestor = ancestor.parentElement) {
    const style = getComputedStyle(ancestor);
    const rect = ancestor.getBoundingClientRect();
    if (["auto", "scroll", "hidden", "clip"].includes(style.overflowX)) {
      clip.left = Math.max(clip.left, rect.left);
      clip.right = Math.min(clip.right, rect.right);
    }
    if (["auto", "scroll", "hidden", "clip"].includes(style.overflowY)) {
      clip.top = Math.max(clip.top, rect.top);
      clip.bottom = Math.min(clip.bottom, rect.bottom);
    }
  }

  const left = Math.max(targetRect.left, clip.left);
  const top = Math.max(targetRect.top, clip.top);
  const right = Math.min(targetRect.right, clip.right);
  const bottom = Math.min(targetRect.bottom, clip.bottom);
  if (right <= left || bottom <= top) {
    indicator.classList.add("is-clipped");
    indicator.classList.remove("is-hidden");
    interactionClassTarget?.classList.remove("sb2-selection-current");
    interactionClassTarget = null;
    return false;
  }

  const isFirstPosition = !indicator.classList.contains("is-ready");
  if (instant || isFirstPosition) {
    window.cancelAnimationFrame(interactionInstantFrame);
    indicator.classList.add("is-instant");
  }
  indicator.style.width = `${right - left}px`;
  indicator.style.height = `${bottom - top}px`;
  indicator.style.borderRadius = radius;
  indicator.style.transform = `translate3d(${left - scopeRect.left}px, ${top - scopeRect.top}px, 0)`;
  indicator.classList.remove("is-hidden", "is-clipped");
  indicator.classList.add("is-ready");
  if (interactionClassTarget && interactionClassTarget !== target) {
    interactionClassTarget.classList.remove("sb2-selection-current");
  }
  if (interactionClassTarget !== target) {
    interactionTargetResizeObserver?.disconnect();
    interactionTargetResizeObserver?.observe(target);
  }
  interactionClassTarget = target;
  target.classList.add("sb2-selection-current");
  if (instant || isFirstPosition) {
    interactionInstantFrame = window.requestAnimationFrame(() => {
      interactionInstantFrame = 0;
      indicator.classList.remove("is-instant");
    });
  }
  return true;
}

function selectInteractionTarget(target) {
  if (!isAvailableInteractionTarget(target)) return false;
  hoveredInteractionTarget = null;
  selectedInteractionTarget = target;
  return positionInteractionIndicator(target);
}

function syncInteractionSelectionTarget() {
  if (isAvailableInteractionTarget(selectedInteractionTarget)) return;
  const target = fallbackInteractionTarget();
  if (target) {
    selectedInteractionTarget = target;
    positionInteractionIndicator(currentInteractionTarget(), { instant: true });
  }
  else positionInteractionIndicator(null);
}

document.addEventListener("pointerover", (event) => {
  const target = interactionTargetFrom(event.target);
  if (!isAvailableInteractionTarget(target) || target === interactionTargetFrom(event.relatedTarget)) return;
  hoveredInteractionTarget = target;
  positionInteractionIndicator(target);
});
document.addEventListener("pointerout", (event) => {
  const target = interactionTargetFrom(event.target);
  if (!target || target === interactionTargetFrom(event.relatedTarget)) return;
  if (!interactionTargetFrom(event.relatedTarget)) {
    hoveredInteractionTarget = null;
    positionInteractionIndicator(currentInteractionTarget());
  }
});
document.addEventListener("focusin", (event) => {
  const target = interactionTargetFrom(event.target);
  if (!isAvailableInteractionTarget(target)) return;
  selectInteractionTarget(target);
});
document.addEventListener("scroll", () => {
  positionInteractionIndicator(currentInteractionTarget(), { instant: true });
}, true);
document.addEventListener("pointermove", (event) => {
  if (interactionTargetFrom(event.target)?.matches(".sidebar-resize-handle")) {
    positionInteractionIndicator(currentInteractionTarget(), { instant: true });
  }
}, { passive: true });
window.addEventListener("resize", () => {
  positionInteractionIndicator(currentInteractionTarget(), { instant: true });
  schedulePlaylistColumnAutoSize();
}, { passive: true });
if (typeof ResizeObserver === "function" && refs.playlistScrollWrap) {
  playlistColumnAutoSizeObserver = new ResizeObserver(schedulePlaylistColumnAutoSize);
  playlistColumnAutoSizeObserver.observe(refs.playlistScrollWrap);
}

function playlistUsesVirtualRows() {
  return state.playlist.length > PLAYLIST_VIRTUALIZATION_THRESHOLD;
}

function schedulePlaylistViewportRender() {
  if (!playlistUsesVirtualRows() || playlistViewportFrame) return;
  playlistViewportFrame = window.requestAnimationFrame(() => {
    playlistViewportFrame = 0;
    renderPlaylistViewport();
  });
}

// Measure directly after synchronous row insertion so calibration cannot move
// a scrolled viewport in a later frame, during the next pointer interaction.
function measurePlaylistRowHeight() {
  if (!playlistUsesVirtualRows()) return;
  const row = refs.playlistBody.querySelector(".playlist-row");
  const measuredHeight = row?.getBoundingClientRect?.().height || 0;
  const previousHeight = playlistVirtualRowHeight;
  if (!measuredHeight || Math.abs(measuredHeight - previousHeight) < 0.01) return;

  const scrollTop = Math.max(0, Number(refs.playlistBodyWrap?.scrollTop) || 0);
  const viewportHeight = Math.max(0, Number(refs.playlistBodyWrap?.clientHeight) || 0);
  const oldMaxScrollTop = Math.max(0, (refs.playlistBodyWrap?.scrollHeight || 0) - viewportHeight);
  const wasAtBottom = oldMaxScrollTop - scrollTop <= Math.max(previousHeight, 1);
  const anchorIndex = Math.floor(scrollTop / previousHeight);
  const offsetWithinAnchorRow = scrollTop - (anchorIndex * previousHeight);
  const adjustedScrollTop = wasAtBottom
    ? Math.max(0, state.playlist.length * measuredHeight + (parseFloat(getComputedStyle(refs.playlistBodyWrap).paddingBottom) || 0) - viewportHeight)
    : (anchorIndex * measuredHeight) + Math.min(offsetWithinAnchorRow, measuredHeight);

  playlistVirtualRowHeight = measuredHeight;
  renderPlaylistViewport({ scrollTop: adjustedScrollTop });
  if (refs.playlistBodyWrap) refs.playlistBodyWrap.scrollTop = adjustedScrollTop;
  const tab = findActivePlaylistTab();
  if (tab) tab.scrollTop = Math.max(0, Number(refs.playlistBodyWrap?.scrollTop) || 0);
  persistPlaylistTabs();
}

function makePlaylistVirtualSpacer(height, side) {
  const row = document.createElement("tr");
  row.className = "playlist-virtual-spacer";
  row.dataset.virtualSpacer = side;
  row.setAttribute("aria-hidden", "true");
  const cell = document.createElement("td");
  cell.colSpan = Math.max(1, orderedColumns().length);
  cell.style.height = `${Math.max(0, height)}px`;
  row.appendChild(cell);
  return row;
}

function updatePlaylistVirtualSpacer(spacer, height) {
  if (!spacer) return;
  const cell = spacer.firstElementChild;
  if (cell) cell.style.height = `${Math.max(0, height)}px`;
}

function reconcilePlaylistVirtualRows(startIndex, endIndex) {
  // Keep rows in the overlapping viewport mounted so an in-flight pointer click
  // still lands on its original track while scrolling updates the virtual window.
  const body = refs.playlistBody;
  const wantedIDs = new Set(state.playlist.slice(startIndex, endIndex).map((track) => track.id));
  for (const [trackId, row] of playlistRowsByTrackId) {
    if (wantedIDs.has(trackId)) continue;
    row.remove();
    playlistRowsByTrackId.delete(trackId);
  }

  selectedPlaylistRow = null;
  currentPlaylistRow = null;
  let topSpacer = body.querySelector('.playlist-virtual-spacer[data-virtual-spacer="top"]');
  let bottomSpacer = body.querySelector('.playlist-virtual-spacer[data-virtual-spacer="bottom"]');
  if (startIndex > 0) {
    if (!topSpacer) topSpacer = makePlaylistVirtualSpacer(0, "top");
    if (body.firstElementChild !== topSpacer) body.insertBefore(topSpacer, body.firstElementChild);
    updatePlaylistVirtualSpacer(topSpacer, startIndex * playlistVirtualRowHeight);
  } else {
    topSpacer?.remove();
    topSpacer = null;
  }
  if (endIndex < state.playlist.length) {
    if (!bottomSpacer) bottomSpacer = makePlaylistVirtualSpacer(0, "bottom");
    if (!bottomSpacer.isConnected) body.appendChild(bottomSpacer);
    updatePlaylistVirtualSpacer(bottomSpacer, (state.playlist.length - endIndex) * playlistVirtualRowHeight);
  } else {
    bottomSpacer?.remove();
    bottomSpacer = null;
  }

  let cursor = topSpacer?.nextSibling || body.firstElementChild;
  for (let index = startIndex; index < endIndex; index += 1) {
    const track = state.playlist[index];
    let row = playlistRowsByTrackId.get(track.id);
    if (!row) {
      row = createPlaylistRow(track, index);
      playlistRowsByTrackId.set(track.id, row);
    } else {
      row.dataset.playlistIndex = String(index);
      updatePlaylistRowState(row, track.id);
    }
    if (row !== cursor) body.insertBefore(row, cursor && cursor !== bottomSpacer ? cursor : bottomSpacer);
    cursor = row.nextSibling;
    if (state.selectedTrackId === track.id) selectedPlaylistRow = row;
    if (state.activePlaylistTabId === state.playbackTabId && state.currentTrackId === track.id) currentPlaylistRow = row;
  }
  if (bottomSpacer && bottomSpacer !== body.lastElementChild) body.appendChild(bottomSpacer);
  schedulePlaylistSelectionIndicator();
}

refs.playlistBodyWrap?.addEventListener("scroll", schedulePlaylistViewportRender, { passive: true });
refs.playlistBodyWrap?.addEventListener("scroll", () => {
  const tab = findActivePlaylistTab();
  if (!tab) return;
  tab.scrollTop = Math.max(0, Number(refs.playlistBodyWrap.scrollTop) || 0);
  persistPlaylistTabs();
}, { passive: true });

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  }[character]));
}

function resetSidebarContent() {
  databaseAlbumFavoriteButtons.clear();
  treeRenderGeneration += 1;
  databaseRowRenderGeneration += 1;
  databaseSearchVisibilityGeneration += 1;
  if (databaseSearchVisibilityFrame) window.cancelAnimationFrame(databaseSearchVisibilityFrame);
  databaseSearchVisibilityFrame = 0;
  refs.treeRoot.replaceChildren();
  databaseGameButtonsByID = new Map();
  selectedBrowserButton = null;
  selectedDatabaseSidebarButton = null;
  renderedBrowserNodes = [];
  renderedBrowserNodesByPath = new Map();
  renderedBrowserNodeIndexByPath = new Map();
}

function hideSelectionIndicator(indicator) {
  if (!indicator) return;
  indicator.classList.add("is-hidden");
  indicator.style.opacity = "0";
}

function positionSelectionIndicator(container, indicator, target) {
  if (!container || !indicator || !target) return false;
  const containerBounds = container.getBoundingClientRect();
  const targetBounds = target.getBoundingClientRect();
  // A row can briefly have no layout box while a virtualized viewport is
  // rebuilding. Keep the last underline frame until the new target is measurable.
  if (!targetBounds.width || !targetBounds.height) return false;
  const left = targetBounds.left - containerBounds.left + container.scrollLeft;
  const top = targetBounds.bottom - containerBounds.top + container.scrollTop - 1;
  const height = 1;
  const transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
  if (indicator.classList.contains("is-hidden")) {
    // First appearance after an explicit clear/source change should land at
    // the selected row. Later row-to-row changes use the CSS transform ease.
    const previousTransition = indicator.style.transition;
    indicator.style.transition = "none";
    indicator.style.width = `${targetBounds.width}px`;
    indicator.style.height = `${height}px`;
    indicator.style.transform = transform;
    indicator.style.opacity = "1";
    indicator.classList.remove("is-hidden");
    indicator.getBoundingClientRect();
    indicator.style.transition = previousTransition;
    return true;
  }
  indicator.style.width = `${targetBounds.width}px`;
  indicator.style.height = `${height}px`;
  indicator.style.transform = transform;
  return true;
}

function sidebarSelectionTarget() {
  const view = currentSidebarView();
  if (view.contentMode === "tree") {
    return state.selectedBrowserPath
      ? refs.treeRoot.querySelector(`.tree-node[data-browser-path="${CSS.escape(state.selectedBrowserPath)}"]`)
      : null;
  }
  if (state.selectedDatabaseGameKey) {
    return refs.treeRoot.querySelector(`.database-game-row[data-database-game-key="${CSS.escape(state.selectedDatabaseGameKey)}"]`);
  }
  if (state.selectedDatabaseConsoleName) {
    return refs.treeRoot.querySelector(`.database-console-row[data-database-console-name="${CSS.escape(state.selectedDatabaseConsoleName)}"]`);
  }
  return null;
}

function syncSidebarSelectionRowClass(target = sidebarSelectionTarget(), { forceInteraction = false } = {}) {
  const previousTargets = [selectedBrowserButton, selectedDatabaseSidebarButton].filter(Boolean);
  for (const previous of previousTargets) {
    if (!previous || previous === target) continue;
    previous.classList.remove("is-selected");
    if (previous.hasAttribute("aria-selected")) previous.setAttribute("aria-selected", "false");
    previous.removeAttribute("aria-current");
  }
  target?.classList.add("is-selected");
  if (target) target.setAttribute("aria-current", target.classList.contains("tree-node") ? "location" : "true");
  selectedBrowserButton = target?.classList.contains("tree-node") ? target : null;
  selectedDatabaseSidebarButton = target?.classList.contains("database-game-row")
    || target?.classList.contains("database-console-row") ? target : null;
  if (isAvailableInteractionTarget(target)) {
    const interactionTargetIsSidebar = selectedInteractionTarget instanceof Element
      && selectedInteractionTarget.matches(".tree-node, .database-game-row, .database-console-row");
    if (forceInteraction || !isAvailableInteractionTarget(selectedInteractionTarget) || interactionTargetIsSidebar) {
      selectedInteractionTarget = target;
      positionInteractionIndicator(currentInteractionTarget());
    }
  } else if (previousTargets.includes(selectedInteractionTarget)
      || (selectedInteractionTarget instanceof Element
        && selectedInteractionTarget.matches(".tree-node, .database-game-row, .database-console-row"))) {
    selectedInteractionTarget = null;
    syncInteractionSelectionTarget();
  } else if (!isAvailableInteractionTarget(selectedInteractionTarget)) {
    syncInteractionSelectionTarget();
  }
  return target;
}

function syncPlaylistSelectionIndicator() {
  selectionIndicatorFrame = 0;
  const hasPlaylistSelection = Boolean(state.selectedTrackId || state.selectedTrackIds?.length);
  const playlistTargetIsMounted = selectedPlaylistRow && selectedPlaylistRow.isConnected !== false;
  if (playlistTargetIsMounted) {
    positionSelectionIndicator(refs.playlistBodyWrap, refs.playlistSelectionIndicator, selectedPlaylistRow);
  } else if (!hasPlaylistSelection) {
    hideSelectionIndicator(refs.playlistSelectionIndicator);
  }
}

function schedulePlaylistSelectionIndicator() {
  if (selectionIndicatorFrame) return;
  selectionIndicatorFrame = window.requestAnimationFrame(syncPlaylistSelectionIndicator);
}

function clearPlaylistSelection() {
  // A sidebar source is a playlist preview, not a row-selection action. Keep
  // its visible list unselected so the prior source cannot leave an indicator
  // at a matching track ID or a fallback row in the replacement playlist.
  state.selectedTrackId = null;
  state.selectedTrackIds = [];
  state.playlistSelectionAnchorId = null;
  selectedPlaylistRow = null;
  lastPlaylistSelectionID = null;
  const activeTabTarget = refs.playlistTabs?.querySelector(".playlist-tab-select[aria-selected='true']");
  if (isAvailableInteractionTarget(activeTabTarget)) selectInteractionTarget(activeTabTarget);
  else {
    selectedInteractionTarget = null;
    syncInteractionSelectionTarget();
  }
  schedulePlaylistSelectionIndicator();
}

function showStartupFailure(message) {
  failStartup(message);
  refs.treeRoot.innerHTML = "";
  updateSidebarStats(message, { error: true });

  refs.playlistBody.innerHTML = "";
  const row = document.createElement("tr");
  row.innerHTML = `<td colspan="7" class="empty-row">${message}</td>`;
  refs.playlistBody.appendChild(row);
}

const SB2_STARTUP_STEPS = window.spcBoySB2?.startupStages || [];
const SB2_STARTUP_TIMING = window.spcBoySB2?.startupTiming || {
  revealDelayMilliseconds: 350,
  readyConfirmationMilliseconds: 650,
};

function setStartupStage(index, detail = null) {
  if (window.spcBoySB2?.isOptionsWindow) return;
  setStartupStatus("STARTING");
  const notice = document.getElementById("sb2-startup-notice");
  if (!notice) return;
  const step = Math.max(0, Math.min(SB2_STARTUP_STEPS.length - 1, Number(index) || 0));
  const message = SB2_STARTUP_STEPS[step];
  const heading = document.getElementById("sb2-startup-title");
  const description = document.getElementById("sb2-startup-detail");
  if (heading) heading.textContent = message?.heading || "Restoring SPCBOY SB2";
  if (description) description.textContent = String(detail || message?.detail || "Preparing your library and saved playlists.");
  notice.querySelectorAll("[data-sb2-startup-step]").forEach((item) => {
    const itemIndex = Number(item.dataset.sb2StartupStep);
    const state = itemIndex < step ? "done" : itemIndex === step ? "active" : "pending";
    item.dataset.state = state;
    const mark = item.querySelector(".sb2-startup-step-mark");
    if (mark) mark.textContent = state === "done" ? "✓" : String(itemIndex + 1);
  });
  notice.classList.remove("is-error", "is-ready");
  notice.setAttribute("aria-busy", "true");
  notice.querySelector("[role='progressbar']")?.setAttribute("aria-valuetext", "In progress");
}

function setStartupStatus(status) {
  const indicator = document.querySelector(".sb-status-state");
  const label = document.getElementById("sb2-app-status-label");
  if (!indicator || !label) return;
  label.textContent = status;
  indicator.dataset.startupState = status.toLowerCase();
}

function beginStartup() {
  if (window.spcBoySB2?.isOptionsWindow) return;
  startupStartedAt = performance.now();
  startupHasAppeared = false;
  window.clearTimeout(startupDismissTimer);
  document.querySelectorAll("[data-sb2-startup-step]").forEach((item) => {
    const index = Number(item.dataset.sb2StartupStep);
    const stage = SB2_STARTUP_STEPS[index];
    const label = item.querySelector(".sb2-startup-step-label");
    if (label && stage?.label) label.textContent = stage.label;
  });
  setStartupStage(0);
  const notice = document.getElementById("sb2-startup-notice");
  if (!notice) return;
  window.clearTimeout(startupRevealTimer);
  startupRevealTimer = window.setTimeout(() => {
    startupRevealTimer = 0;
    startupHasAppeared = true;
    notice.classList.remove("is-hidden");
    const elapsed = document.getElementById("sb2-startup-elapsed");
    const updateElapsed = () => {
      if (elapsed) elapsed.textContent = `Working ${Math.max(1, Math.floor((performance.now() - startupStartedAt) / 1000))}s`;
    };
    updateElapsed();
    window.clearInterval(startupElapsedTimer);
    startupElapsedTimer = window.setInterval(updateElapsed, 1000);
  }, SB2_STARTUP_TIMING.revealDelayMilliseconds);
}

function finishStartup() {
  if (window.spcBoySB2?.isOptionsWindow) return;
  setStartupStatus("READY");
  const notice = document.getElementById("sb2-startup-notice");
  if (!notice) return;
  window.clearTimeout(startupRevealTimer);
  startupRevealTimer = 0;
  window.clearInterval(startupElapsedTimer);
  startupElapsedTimer = 0;
  if (!startupHasAppeared) {
    notice.classList.add("is-hidden");
    return;
  }
  notice.querySelectorAll("[data-sb2-startup-step]").forEach((item) => {
    item.dataset.state = "done";
    const mark = item.querySelector(".sb2-startup-step-mark");
    if (mark) mark.textContent = "✓";
  });
  const heading = document.getElementById("sb2-startup-title");
  const description = document.getElementById("sb2-startup-detail");
  const elapsed = document.getElementById("sb2-startup-elapsed");
  if (heading) heading.textContent = "SPCBOY SB2 is ready";
  if (description) description.textContent = "Your library and saved playlists are ready.";
  if (elapsed) elapsed.textContent = "Ready";
  notice.classList.add("is-ready");
  notice.setAttribute("aria-busy", "false");
  notice.querySelector("[role='progressbar']")?.setAttribute("aria-valuetext", "Ready");
  window.clearTimeout(startupDismissTimer);
  startupDismissTimer = window.setTimeout(
    () => notice.classList.add("is-hidden"),
    SB2_STARTUP_TIMING.readyConfirmationMilliseconds
  );
}

function failStartup(message) {
  if (window.spcBoySB2?.isOptionsWindow) return;
  setStartupStatus("ERROR");
  const notice = document.getElementById("sb2-startup-notice");
  if (!notice) return;
  window.clearTimeout(startupRevealTimer);
  startupRevealTimer = 0;
  window.clearInterval(startupElapsedTimer);
  startupElapsedTimer = 0;
  window.clearTimeout(startupDismissTimer);
  startupHasAppeared = true;
  notice.classList.remove("is-hidden", "is-ready");
  notice.classList.add("is-error");
  notice.setAttribute("aria-busy", "false");
  notice.querySelector("[role='progressbar']")?.setAttribute("aria-valuetext", "Startup paused");
  const heading = document.getElementById("sb2-startup-title");
  const description = document.getElementById("sb2-startup-detail");
  const elapsed = document.getElementById("sb2-startup-elapsed");
  if (heading) heading.textContent = "SPCBOY SB2 could not finish starting";
  if (description) description.textContent = String(message || "The library could not be opened.");
  if (elapsed) elapsed.textContent = "Startup paused";
}

function pathToNode(nodes, targetPath, lineage = []) {
  for (const node of nodes) {
    const nextLineage = [...lineage, node.path];
    if (node.path === targetPath) {
      return nextLineage;
    }

    const nested = pathToNode(node.children, targetPath, nextLineage);
    if (nested) {
      return nested;
    }
  }

  return null;
}

function ensureExpandedToSelection(tree = state.tree, selectedPath = state.selectedBrowserPath) {
  if (!selectedPath) {
    return;
  }

  const lineage = pathToNode(tree, selectedPath) ?? [];
  // Expand ancestors only. The selected folder itself must remain foldable.
  lineage.slice(0, -1).forEach((folderPath) => expandedFolders.add(folderPath));
}

function isNodeExpanded(node) {
  // The active filesystem root is the Folder View anchor. It must remain
  // expanded so folding descendants can never make the browser disappear.
  if (node.path === state.rootPath || node.alwaysExpanded) return true;
  if (state.sidebarQuery.trim()) {
    return true;
  }

  if (!node.children.length) {
    return false;
  }

  return expandedFolders.has(node.path);
}

function scrollSelectedBrowserItemIntoView() {
  if (!state.selectedBrowserPath) return;
  const button = refs.treeRoot.querySelector(`[data-browser-path="${CSS.escape(state.selectedBrowserPath)}"]`);
  button?.scrollIntoView({ block: "nearest" });
}

async function loadBrowserChildren(node) {
  return false;
}

async function invalidatePlaylistCatalogSession() {
  await window.spcBoySB2.catalogSessionInvalidate("playlist");
}

async function loadBrowserSelection(node) {
  if (node.catalogFile) {
    return catalogPlaylistSelection(
      await window.spcBoySB2.databaseFileTracks([node.catalogFile]),
      node.catalogFile.path
    );
  }
  if (node.catalogFolder) {
    return catalogPlaylistSelection(
      await window.spcBoySB2.databaseFolderTracks([node.catalogFolder]),
      node.catalogFolder.folderPath
    );
  }
  return null;
}

function catalogPlaylistSelection(response, selectedPath) {
  if (response?.stale === true) return null;
  return {
    selectedFolderPath: selectedPath,
    selectedBrowserPath: state.selectedBrowserPath,
    // Defer active-tab projection updates until the async selection passes
    // applyFolderSelection's active-tab guard.
    playlist: databaseRowsToPlaylistTracks(response, { adoptProjection: false }),
    columnContentHints: response?.columnContentHints,
    sortSessionId: response?.sortSessionId || null
  };
}

function hideSidebarContextMenu() {
  sidebarContextMenuGeneration += 1;
  refs.sidebarContextMenu?.classList.add("is-hidden");
  if (refs.sidebarContextMenu) refs.sidebarContextMenu.innerHTML = "";
}

function showContextMenu(event, actions) {
  const menu = refs.sidebarContextMenu;
  if (!menu) return;
  const menuGeneration = ++sidebarContextMenuGeneration;
  const targetTabID = state.activePlaylistTabId;
  const interactionGeneration = sidebarInteractionGeneration;
  event.preventDefault();
  event.stopPropagation();
  menu.innerHTML = "";
  for (const [label, action] of actions) {
    const button = document.createElement("button");
    button.type = "button";
    button.role = "menuitem";
    button.textContent = label;
    button.addEventListener("click", () => {
      if (menuGeneration !== sidebarContextMenuGeneration
          || targetTabID !== state.activePlaylistTabId
          || interactionGeneration !== sidebarInteractionGeneration) return;
      hideSidebarContextMenu();
      Promise.resolve(action({ targetTabID, interactionGeneration })).catch((error) => console.error("[SPCBoy] sidebar context action failed", error));
    });
    menu.appendChild(button);
  }
  menu.classList.remove("is-hidden");
  const margin = 6;
  const left = Math.min(event.clientX, window.innerWidth - menu.offsetWidth - margin);
  const top = Math.min(event.clientY, window.innerHeight - menu.offsetHeight - margin);
  menu.style.left = `${Math.max(margin, left)}px`;
  menu.style.top = `${Math.max(margin, top)}px`;
}

function showSidebarContextMenu(node, event) {
  state.selectedBrowserPath = node.path;
  persistSettings();
  syncTreeSelection();
  const finderPath = node.catalogFile?.path || node.catalogFolder?.folderPath || node.path;
  showContextMenu(event, [
    ["Open in New Playlist", async () => {
      const tab = await createPlaylistTab({ duplicateActive: false, title: node.name || "Playlist" });
      if (tab) await activateBrowserNode(node, { playNow: false });
    }],
    ["Show in Finder", async () => window.spcBoySB2.showInFinder(finderPath)],
    ["Play Now", async () => activateBrowserNode(node)],
    ["Queue", async (request) => queueBrowserNode(node, request)]
  ]);
}

async function activateBrowserNode(node, { playNow = true } = {}) {
  const generation = ++browserSelectionGeneration;
  const targetTabID = state.activePlaylistTabId;
  const request = beginPlaylistContentRequest({
    targetTabID,
    interactionGeneration: sidebarInteractionGeneration,
    browserGeneration: generation
  });
  try {
    state.selectedBrowserPath = node.path;
    persistSettings();
    syncTreeSelection();
    if (node.kind === "folder") {
      expandedFolders.add(node.path);
      await loadBrowserChildren(node);
    }
    const selection = await loadBrowserSelection(node);
    if (!selection
        || !isCurrentPlaylistContentRequest(request)
        || state.selectedBrowserPath !== node.path) return;
    const applied = await applyFolderSelection(selection, targetTabID, node.name, request);
    if (!applied || !isCurrentPlaylistContentRequest(request)) return;
    const target = selection.playlist?.[0];
    if (playNow && target) await playVisibleTrack(target.id, 0);
  } catch (error) {
    console.error(error);
  }
}

async function previewBrowserLeaf(node) {
  const generation = ++browserSelectionGeneration;
  const targetTabID = state.activePlaylistTabId;
  const request = beginPlaylistContentRequest({
    targetTabID,
    interactionGeneration: sidebarInteractionGeneration,
    browserGeneration: generation
  });
  try {
    const selection = await loadBrowserSelection(node);
    if (!selection || !isCurrentPlaylistContentRequest(request)
        || state.selectedBrowserPath !== node.path) return;
    await applyFolderSelection(selection, targetTabID, node.name, request);
  } catch (error) {
    console.error(error);
  }
}

async function handleBrowserPrimaryClick(node) {
  const gesture = node.kind === "file" ? "preview" : "primaryClick";
  await handleBrowserGesture(node, gesture, state.selectedBrowserPath === node.path);
}

async function handleBrowserGesture(node, gesture, wasSelected = false) {
  if (gesture === "disclosureClick" || (gesture === "primaryClick" && node.kind === "folder" && wasSelected)) {
    await toggleBrowserNode(node);
    return true;
  }
  if (gesture === "preview") {
    await previewBrowserLeaf(node);
    return true;
  }
  if (gesture === "activate" || gesture === "primaryClick") {
    await activateBrowserNode(node);
    return true;
  }
  return false;
}

function selectBrowserNode(node, { focus = false, previewLeaf = true } = {}) {
  lastPlaylistSelectionID = null;
  if (state.selectedBrowserPath !== node.path) {
    browserSelectionGeneration += 1;
    playlistContentRequestGeneration += 1;
  }
  state.selectedBrowserPath = node.path;
  persistSettings();
  syncTreeSelection();
  if (focus) refs.treeRoot.querySelector(`[data-browser-path="${CSS.escape(node.path)}"]`)?.focus();
  if (previewLeaf && node.kind === "file") void previewBrowserLeaf(node);
}

function visibleBrowserNodes() {
  return renderedBrowserNodes;
}

function moveBrowserSelection(delta) {
  const nodes = visibleBrowserNodes();
  if (!nodes.length) return;
  const currentIndex = renderedBrowserNodeIndexByPath.get(state.selectedBrowserPath) ?? -1;
  const nextIndex = currentIndex < 0
    ? (delta >= 0 ? 0 : nodes.length - 1)
    : Math.max(0, Math.min(nodes.length - 1, currentIndex + delta));
  selectBrowserNode(nodes[nextIndex], { focus: true });
}

function jumpFocusedListToEdge(toEnd, focused = document.activeElement) {
  if (refs.treeRoot.contains(focused)) {
    if (currentSidebarView().contentMode === "tree") {
      const nodes = visibleBrowserNodes();
      if (nodes.length) selectBrowserNode(nodes[toEnd ? nodes.length - 1 : 0], { focus: true });
      return true;
    }
    const games = [...refs.treeRoot.querySelectorAll(".database-console-games:not(.is-hidden) .database-game-row")];
    const target = games[toEnd ? games.length - 1 : 0];
    target?.focus();
    return Boolean(target);
  }
  if (refs.playlistBody.contains(focused) && state.playlist.length) {
    const track = state.playlist[toEnd ? state.playlist.length - 1 : 0];
    selectPlaylistTrack(track.id, { focus: true });
    uiApp.playback.updateTimingSummary();
    return true;
  }
  return false;
}

function appendPlaylistTracks(additions, selectedBrowserPath = state.selectedBrowserPath, {
  targetTabID = state.activePlaylistTabId,
  interactionGeneration = sidebarInteractionGeneration
} = {}) {
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration
      || !Array.isArray(additions) || !additions.length) return false;
  const existingIds = new Set(state.playlist.map((track) => track.id));
  const uniqueAdditions = additions.filter((track) => !existingIds.has(track.id));
  if (!uniqueAdditions.length) return false;
  state.selectedBrowserPath = selectedBrowserPath;
  state.playlist = [...state.playlist, ...uniqueAdditions];
  autoSizedPlaylistSignature = null;
  state.catalogPlaylistColumnContentHints = null;
  state.catalogPlaylistSortSessionId = null;
  state.selectedTrackId = uniqueAdditions[0].id;
  lastPlaylistSelectionID = state.selectedTrackId;
  persistSettings();
  renderTree();
  syncTreeSelection();
  renderPlaylist();
  uiApp.playback.updateTimingSummary();
  return true;
}

async function queueBrowserNode(node, {
  targetTabID = state.activePlaylistTabId,
  interactionGeneration = sidebarInteractionGeneration
} = {}) {
  const generation = ++browserSelectionGeneration;
  const request = beginPlaylistContentRequest({ targetTabID, interactionGeneration, browserGeneration: generation });
  const selection = await loadBrowserSelection(node);
  if (!selection || !isCurrentPlaylistContentRequest(request)) return false;
  return appendPlaylistTracks(Array.isArray(selection.playlist) ? selection.playlist : [], node.path, {
    targetTabID,
    interactionGeneration
  });
}

async function toggleBrowserNode(node) {
  if (node.kind !== "folder") return;
  if (node.path === state.rootPath) return;
  const expanded = expandedFolders.has(node.path);
  if (expanded) {
    expandedFolders.delete(node.path);
  } else {
    expandedFolders.add(node.path);
    await loadBrowserChildren(node);
  }
  renderTree();
  syncTreeSelection();
  refs.treeRoot.querySelector(`[data-browser-path="${CSS.escape(node.path)}"]`)?.focus();
}

function renderTreeNode(node, container) {
  renderedBrowserNodeIndexByPath.set(node.path, renderedBrowserNodes.length);
  renderedBrowserNodes.push(node);
  renderedBrowserNodesByPath.set(node.path, node);
  const wrapper = document.createElement("div");
  wrapper.className = "tree-item";
  const button = document.createElement("button");
  const expanded = isNodeExpanded(node);
  button.dataset.browserPath = node.path;
  button.className = `tree-node${state.selectedBrowserPath === node.path ? " is-selected" : ""}`;
  if (state.selectedBrowserPath === node.path) selectedBrowserButton = button;
  button.classList.toggle("tree-file", node.kind === "file");
  button.setAttribute("aria-expanded", node.kind === "folder" ? String(expanded) : "false");
  button.innerHTML = `
    ${node.kind === "folder"
      ? `<span class="tree-disclosure">${expanded ? "▾" : "▸"}</span>`
      : `<span class="tree-indent" aria-hidden="true"></span>`}<span class="tree-label">${escapeHtml(node.name)}</span>
  `;
  button.addEventListener("click", (event) => {
    window.clearTimeout(browserClickTimer);
    selectBrowserNode(node, { focus: true, previewLeaf: false });
    if (event.detail > 1) return;
    browserClickTimer = window.setTimeout(() => void handleBrowserPrimaryClick(node), 220);
  });
  button.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    window.clearTimeout(browserClickTimer);
    void handleBrowserGesture(node, "activate", true);
  });
  button.addEventListener("contextmenu", (event) => showSidebarContextMenu(node, event));
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveBrowserSelection(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Enter") void handleBrowserGesture(node, "activate", true);
    else if (node.kind === "folder") void handleBrowserGesture(node, "disclosureClick", true);
  });

  wrapper.appendChild(button);

  let childContainer = null;
  if (node.kind === "folder" && node.children.length && expanded) {
    const group = document.createElement("div");
    group.className = "tree-group";
    wrapper.appendChild(group);
    childContainer = group;
  }

  container.appendChild(wrapper);
  return childContainer;
}

function renderTreeNodes(tree) {
  const stack = [{ nodes: tree, container: refs.treeRoot, index: 0 }];
  while (stack.length) {
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.nodes.length) {
      stack.pop();
      continue;
    }
    const node = frame.nodes[frame.index++];
    const childContainer = renderTreeNode(node, frame.container);
    if (childContainer) stack.push({ nodes: node.children, container: childContainer, index: 0 });
  }
}

function nextTreeRenderFrame() {
  return new Promise((resolve) => window.requestAnimationFrame(resolve));
}

async function yieldSidebarWorkIfNeeded(generation, budget) {
  if (performance.now() - budget.startedAt < 8) return true;
  await nextTreeRenderFrame();
  budget.startedAt = performance.now();
  return generation === treeRenderGeneration;
}

async function filteredTreeForSearch(generation) {
  const candidateTree = currentSidebarView().contentMode === "tree" ? state.databaseFileTree : state.tree;
  const baseTree = Array.isArray(candidateTree) ? candidateTree : [];
  let sourceTree = baseTree;
  const budget = { startedAt: performance.now() };

  if (isGalleryActive() && currentSidebarView().contentMode === "tree") {
    if (!state.galleryGamesLoaded) return [];
    const artworkPaths = new Set(state.galleryGames.map((game) => game.sourcePath));
    const filteredByNode = new Map();
    const stack = [];
    for (let index = baseTree.length - 1; index >= 0; index -= 1) stack.push({ node: baseTree[index], visited: false });
    while (stack.length) {
      const frame = stack.pop();
      const node = frame.node;
      if (!frame.visited && Array.isArray(node.children) && node.children.length) {
        stack.push({ node, visited: true });
        for (let index = node.children.length - 1; index >= 0; index -= 1) {
          stack.push({ node: node.children[index], visited: false });
        }
      } else if ((Array.isArray(node.children) && node.children.length) || node.kind === "folder") {
        const children = (node.children || []).map((child) => filteredByNode.get(child)).filter(Boolean);
        filteredByNode.set(node, children.length ? { ...node, children } : null);
      } else {
        const sourcePath = node.catalogFile?.path || node.path;
        filteredByNode.set(node, artworkPaths.has(sourcePath) ? node : null);
      }
      if (performance.now() - budget.startedAt >= 8
          && !await yieldSidebarWorkIfNeeded(generation, budget)) return null;
    }
    sourceTree = baseTree.map((node) => filteredByNode.get(node)).filter(Boolean);
  }

  let records;
  if (treeSearchSource === sourceTree) {
    records = treeSearchRecords;
  } else {
    records = [];
    const stack = [];
    for (let index = sourceTree.length - 1; index >= 0; index -= 1) {
      stack.push({ node: sourceTree[index], parent: null });
    }
    while (stack.length) {
      const { node, parent } = stack.pop();
      let searchText = treeSearchText.get(node);
      if (searchText === undefined) {
        searchText = `${node.name || ""} ${node.path || ""}`.toLowerCase();
        treeSearchText.set(node, searchText);
      }
      const record = { node, parent, searchText };
      records.push(record);
      if (Array.isArray(node.children)) {
        for (let index = node.children.length - 1; index >= 0; index -= 1) {
          stack.push({ node: node.children[index], parent: record });
        }
      }
      if (performance.now() - budget.startedAt >= 8
          && !await yieldSidebarWorkIfNeeded(generation, budget)) return null;
    }
    treeSearchSource = sourceTree;
    treeSearchRecords = records;
  }

  const terms = normalizedSidebarQuery(state.sidebarQuery).split(/\s+/).filter(Boolean);
  const matches = [];
  for (const record of records) {
    if (terms.every((term) => record.searchText.includes(term))) matches.push(record);
    if (performance.now() - budget.startedAt >= 8
        && !await yieldSidebarWorkIfNeeded(generation, budget)) return null;
  }
  if (!matches.length) return [];

  const included = new Set();
  for (const match of matches) {
    for (let record = match; record && !included.has(record); record = record.parent) included.add(record);
    if (performance.now() - budget.startedAt >= 8
        && !await yieldSidebarWorkIfNeeded(generation, budget)) return null;
  }

  const clones = new Map();
  const roots = [];
  for (const record of records) {
    if (!included.has(record)) continue;
    const clone = { ...record.node, children: [] };
    clones.set(record, clone);
    const parent = record.parent ? clones.get(record.parent) : null;
    if (parent) parent.children.push(clone);
    else roots.push(clone);
    if (performance.now() - budget.startedAt >= 8
        && !await yieldSidebarWorkIfNeeded(generation, budget)) return null;
  }
  return roots;
}

async function renderTreeNodesIncrementally(tree, generation) {
  const stack = [{ nodes: tree, container: refs.treeRoot, index: 0 }];
  const budget = { startedAt: performance.now() };
  while (stack.length) {
    if (generation !== treeRenderGeneration) return false;
    const frame = stack[stack.length - 1];
    if (frame.index >= frame.nodes.length) {
      stack.pop();
      continue;
    }
    const node = frame.nodes[frame.index++];
    const childContainer = renderTreeNode(node, frame.container);
    if (childContainer) stack.push({ nodes: node.children, container: childContainer, index: 0 });
    if (performance.now() - budget.startedAt >= 8
        && !await yieldSidebarWorkIfNeeded(generation, budget)) return false;
  }
  return true;
}

document.addEventListener("pointerdown", (event) => {
  if (!refs.sidebarContextMenu?.contains(event.target)) hideSidebarContextMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") hideSidebarContextMenu();
});

function filteredTree() {
  const terms = state.sidebarQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const isCatalogPathView = currentSidebarView().contentMode === "tree";
  let sourceTree = isCatalogPathView ? state.databaseFileTree : state.tree;

  if (isGalleryActive() && isCatalogPathView) {
    if (!state.galleryGamesLoaded) {
      sourceTree = [];
    } else {
      const artworkPaths = new Set(state.galleryGames.map((game) => game.sourcePath));
      const keepArtworkSources = (node) => {
        const children = Array.isArray(node.children) ? node.children : [];
        if (children.length || node.kind === "folder") {
          const filteredChildren = children.map(keepArtworkSources).filter(Boolean);
          return filteredChildren.length ? { ...node, children: filteredChildren } : null;
        }
        const sourcePath = node.catalogFile?.path || node.path;
        return artworkPaths.has(sourcePath) ? node : null;
      };
      sourceTree = sourceTree.map(keepArtworkSources).filter(Boolean);
    }
  }

  if (!terms.length) return sourceTree;

  if (treeSearchSource !== sourceTree) {
    treeSearchSource = sourceTree;
    treeSearchRecords = [];
    const indexNodes = (nodes, parent = null) => {
      for (const node of nodes || []) {
        let searchText = treeSearchText.get(node);
        if (searchText === undefined) {
          searchText = `${node.name || ""} ${node.path || ""}`.toLowerCase();
          treeSearchText.set(node, searchText);
        }
        const record = { node, parent, searchText };
        treeSearchRecords.push(record);
        if (Array.isArray(node.children) && node.children.length) indexNodes(node.children, record);
      }
    };
    indexNodes(sourceTree);
    treeSearchResultsQuery = "";
    treeSearchMatchedRecords = treeSearchRecords;
  }

  const query = normalizedSidebarQuery(state.sidebarQuery);
  const candidates = treeSearchMatchedRecords
      && query.startsWith(treeSearchResultsQuery)
    ? treeSearchMatchedRecords
    : treeSearchRecords;
  const matches = candidates.filter(({ searchText }) => terms.every((term) => searchText.includes(term)));
  treeSearchResultsQuery = query;
  treeSearchMatchedRecords = matches;
  if (!matches.length) return [];

  const included = new Set();
  for (const match of matches) {
    const chain = [];
    for (let record = match; record && !included.has(record); record = record.parent) chain.push(record);
    for (let index = chain.length - 1; index >= 0; index -= 1) included.add(chain[index]);
  }

  const clones = new Map();
  const roots = [];
  for (const record of included) {
    const clone = { ...record.node, children: [] };
    clones.set(record, clone);
    const parent = record.parent ? clones.get(record.parent) : null;
    if (parent) parent.children.push(clone);
    else roots.push(clone);
  }
  return roots;
}

function renderTree() {
  renderedDatabaseGames = null;
  databaseVisibleGameIDs = null;
  databaseGameButtons = [];
  databaseConsoleGroups = [];
  selectedBrowserButton = null;
  resetSidebarContent();
  const query = state.sidebarQuery.trim();
  if (query) {
    const generation = treeRenderGeneration;
    updateSidebarStats("Searching paths…");
    void (async () => {
      const visibleTree = await filteredTreeForSearch(generation);
      if (generation !== treeRenderGeneration || !visibleTree) return;
      if (visibleTree.length === 0) {
        if (state.databaseSidebarError) {
          updateSidebarStats(state.databaseSidebarError, { error: true });
        } else if (isGalleryActive() && !state.galleryGamesLoaded) {
          updateSidebarStats("Loading artwork index…");
        } else if (isGalleryActive() && state.galleryGamesError) {
          updateSidebarStats(state.galleryGamesError, { error: true });
        } else if (isGalleryActive() && !state.galleryGames.length) {
          updateSidebarStats("No Title Snap artwork is indexed.", {
            title: "No Title Snap artwork is indexed. Scan the library with ScanSong."
          });
        } else {
          updateSidebarStats("No catalog paths match this search.");
        }
        syncSidebarFoldButton();
        return;
      }

      if (!await renderTreeNodesIncrementally(visibleTree, generation)) return;
      if (generation !== treeRenderGeneration) return;
      updateSidebarStats();
      syncSidebarFoldButton();
      syncTreeSelection();
    })();
    return;
  }

  const visibleTree = filteredTree();
  if (visibleTree.length === 0) {
    if (state.databaseSidebarError) {
      updateSidebarStats(state.databaseSidebarError, { error: true });
    } else if (isGalleryActive() && !state.galleryGamesLoaded) {
      updateSidebarStats("Loading artwork index…");
    } else if (isGalleryActive() && state.galleryGamesError) {
      updateSidebarStats(state.galleryGamesError, { error: true });
    } else if (isGalleryActive() && !state.galleryGames.length) {
      updateSidebarStats("No Title Snap artwork is indexed.", {
        title: "No Title Snap artwork is indexed. Scan the library with ScanSong."
      });
    } else if (state.sidebarQuery.trim()) {
      updateSidebarStats("No catalog paths match this search.");
    } else {
      updateSidebarStats("No database tree is available.");
    }
    syncSidebarFoldButton();
    return;
  }

  ensureExpandedToSelection(visibleTree);
  renderTreeNodes(visibleTree);
  updateSidebarStats();
  syncSidebarFoldButton();
}

function databaseGameKey(game) {
  return game.id;
}

function databaseConsoleName(game) {
  return typeof game.consoleGroupName === "string" ? game.consoleGroupName : "";
}

function visibleDatabaseSidebarRows() {
  return [...refs.treeRoot.querySelectorAll(
    ".database-console-group:not(.is-hidden) > .database-console-row:not(.is-hidden), .database-console-games:not(.is-hidden) .database-game-row:not(.is-hidden)"
  )];
}

function selectDatabaseSidebarRow(button, { focus = true, preview = false } = {}) {
  if (!button) return false;
  const interactionGeneration = invalidateSidebarInteractions();
  const targetTabID = state.activePlaylistTabId;
  lastPlaylistSelectionID = null;

  const gameID = button.dataset.databaseGameKey;
  let consoleSelection = null;
  if (gameID) {
    const game = visibleDatabaseGames().find((entry) => databaseGameKey(entry) === gameID);
    if (!game) return false;
    state.selectedDatabaseGameKey = gameID;
    state.selectedDatabaseConsoleName = databaseConsoleName(game);
    void applySharedDatabaseGroupAction("selectGame", state.selectedDatabaseConsoleName, gameID)
      .catch((error) => reportDatabaseSidebarError("select the database game", error));
  } else {
    const consoleName = button.dataset.databaseConsoleName;
    if (!consoleName) return false;
    state.selectedDatabaseConsoleName = consoleName;
    state.selectedDatabaseGameKey = null;
    consoleSelection = applySharedDatabaseGroupAction("select", consoleName);
    if (!isGalleryActive()) {
      void consoleSelection.catch((error) => reportDatabaseSidebarError("select the database console", error));
    }
  }

  syncSidebarSelectionRowClass(button, { forceInteraction: true });
  if (focus) button.focus();
  persistSettings();

  if (isGalleryActive() && !gameID && consoleSelection) {
    void consoleSelection.then((selected) => {
      if (!selected
          || interactionGeneration !== sidebarInteractionGeneration
          || targetTabID !== state.activePlaylistTabId
          || !isGalleryActive()) return;
      galleryRenderSignature = null;
      renderDatabaseGames();
      renderGalleryView();
    }).catch((error) => reportDatabaseSidebarError("select the Gallery console", error));
  }

  if (gameID && preview) {
    const game = visibleDatabaseGames().find((entry) => databaseGameKey(entry) === gameID);
    if (game) {
      databaseGameClickTimer = window.setTimeout(() => {
        databaseGameClickTimer = 0;
        if (interactionGeneration !== sidebarInteractionGeneration
            || targetTabID !== state.activePlaylistTabId
            || !button.isConnected) return;
        loadDatabaseGame(game, { targetTabID, interactionGeneration }).catch((error) => reportDatabaseSidebarError("preview the selected game", error));
      }, 220);
    }
  }
  return true;
}

function moveDatabaseSidebarSelection(currentButton, delta) {
  const rows = visibleDatabaseSidebarRows();
  if (!rows.length) return false;
  const currentIndex = rows.indexOf(currentButton);
  const nextIndex = currentIndex < 0
    ? (delta >= 0 ? 0 : rows.length - 1)
    : Math.max(0, Math.min(rows.length - 1, currentIndex + delta));
  const nextButton = rows[nextIndex];
  if (nextButton === currentButton) {
    currentButton?.focus();
    return true;
  }
  return selectDatabaseSidebarRow(nextButton, { focus: true, preview: true });
}

let databaseGroupTransitionGeneration = 0;
let sidebarInteractionGeneration = 0;

function invalidateSidebarInteractions() {
  sidebarInteractionGeneration += 1;
  playlistContentRequestGeneration += 1;
  databaseGroupTransitionGeneration += 1;
  window.clearTimeout(databaseGameClickTimer);
  databaseGameClickTimer = 0;
  hideSidebarContextMenu();
  return sidebarInteractionGeneration;
}

function databaseGroupStateSnapshot() {
  return {
    expandedGroupNames: databaseConsoleGroups
      .map(({ consoleName }) => consoleName)
      .filter((name) => !collapsedDatabaseConsoles.has(name)),
    selectedGroupName: state.selectedDatabaseConsoleName || null,
    selectedGameID: state.selectedDatabaseGameKey || null
  };
}

async function applySharedDatabaseGroupAction(action, groupName = null, gameID = null, { collapsed = false } = {}) {
  const generation = ++databaseGroupTransitionGeneration;
  const knownGroupNames = databaseConsoleGroups.map(({ consoleName }) => consoleName);
  const next = await window.spcBoySB2.databaseGroupState(
    {
      state: databaseGroupStateSnapshot(),
      action: {
        kind: action,
        groupName,
        gameId: gameID,
        collapsed,
        knownGroupNames
      }
    }
  );
  if (generation !== databaseGroupTransitionGeneration || !next) return false;
  const expanded = new Set(Array.isArray(next.expandedGroupNames) ? next.expandedGroupNames : []);
  for (const knownName of databaseConsoleGroups.map(({ consoleName }) => consoleName)) {
    if (expanded.has(knownName)) collapsedDatabaseConsoles.delete(knownName);
    else collapsedDatabaseConsoles.add(knownName);
  }
  state.selectedDatabaseConsoleName = next.selectedGroupName || null;
  state.selectedDatabaseGameKey = next.selectedGameID || null;
  syncCollapsedConsolePersistence();
  syncSidebarSelectionRowClass();
  return true;
}

function visibleDatabaseGames() {
  if (!isGalleryActive()) {
    return Array.isArray(state.databaseSearchGames) ? state.databaseSearchGames : state.databaseGames;
  }
  if (!state.galleryGamesLoaded) return EMPTY_DATABASE_GAMES;
  const query = normalizedSidebarQuery(state.sidebarQuery);
  if (query !== galleryVisibleQuery || state.galleryGames !== galleryVisibleGallerySource) {
    const terms = query ? query.split(" ") : [];
    galleryVisibleDatabaseResults = state.galleryGames.filter((game) =>
      terms.every((term) => String(game.searchText || "").includes(term)));
    galleryVisibleQuery = query;
    galleryVisibleGallerySource = state.galleryGames;
  }
  return galleryVisibleDatabaseResults;
}

function databaseSearchIsBroad() {
  return !isGalleryActive()
    && Boolean(normalizedSidebarQuery(state.sidebarQuery))
    && Array.isArray(state.databaseSearchGames)
    && state.databaseSearchGames.length > SIDEBAR_SEARCH_INLINE_RESULT_LIMIT;
}

function syncDatabaseSearchMatchCount(heading, consoleName, broadSearch) {
  if (!heading) return;
  let count = heading.querySelector(".database-search-match-count");
  const matchCount = broadSearch ? databaseSearchConsoleMatchCounts.get(consoleName) || 0 : 0;
  if (!matchCount) {
    count?.remove();
    return;
  }
  if (!count) {
    count = document.createElement("span");
    count.className = "database-search-match-count";
    count.setAttribute("aria-hidden", "true");
    heading.appendChild(count);
  }
  count.textContent = matchCount.toLocaleString();
}

function databaseGameGroupsFor(games, sourceGroups) {
  const gamesByKey = new Map(games.map((game) => [databaseGameKey(game), game]));
  return (Array.isArray(sourceGroups) ? sourceGroups : [])
    .map((group) => ({
      consoleName: String(group?.name || ""),
      gameItems: (Array.isArray(group?.gameIDs) ? group.gameIDs : [])
        .map((gameID) => gamesByKey.get(gameID))
        .filter(Boolean)
    }))
    .filter(({ consoleName, gameItems }) => consoleName && gameItems.length > 0);
}

function databaseLoadedSelectionID() {
  return state.selectedTrackId || state.playlist[0]?.id || null;
}

function makeDatabaseGameButton(game) {
  const button = document.createElement("button");
  button.type = "button";
  const isSelected = state.selectedDatabaseGameKey === databaseGameKey(game);
  button.className = `database-game-row${isSelected ? " is-selected" : ""}`;
  button.classList.toggle("is-hidden", Boolean(databaseVisibleGameIDs && !databaseVisibleGameIDs.has(databaseGameKey(game))));
  if (isSelected) {
    selectedDatabaseSidebarButton = button;
  }
  button.dataset.databaseGameKey = databaseGameKey(game);
  button.dataset.searchText = String(game.searchText || `${game.name} ${game.rootName || ""}`).toLowerCase();
  button.insertAdjacentHTML("beforeend", `<span class="database-indent" aria-hidden="true"></span><span class="database-game-name">${escapeHtml(game.displayName || game.name)}</span><span class="database-game-meta${state.sidebarPathCounts ? "" : " is-hidden"}">${game.trackCount}</span>`);
  button.addEventListener("click", (event) => {
    if (event.detail > 1) return;
    selectDatabaseSidebarRow(button, { focus: true, preview: !isGalleryActive() });
  });
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      moveDatabaseSidebarSelection(button, event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    if (isGalleryActive()) {
      void openGalleryGame(game).catch((error) => reportDatabaseSidebarError("play the selected artwork title", error));
      return;
    }
    selectDatabaseSidebarRow(button, { focus: true });
    loadDatabaseGame(game).then((loaded) => {
      const targetID = loaded ? databaseLoadedSelectionID() : null;
      if (targetID) return playVisibleTrack(targetID, 0);
      return undefined;
    }).catch((error) => reportDatabaseSidebarError("play the selected game", error));
  });
  button.addEventListener("dblclick", (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (isGalleryActive()) {
      void openGalleryGame(game).catch((error) => reportDatabaseSidebarError("play the selected artwork title", error));
      return;
    }
    selectDatabaseSidebarRow(button, { focus: true });
    loadDatabaseGame(game).then((loaded) => {
      const targetID = loaded ? databaseLoadedSelectionID() : null;
      if (targetID) return playVisibleTrack(targetID, 0);
      return undefined;
    }).catch((error) => reportDatabaseSidebarError("play the selected game", error));
  });
  button.addEventListener("contextmenu", (event) => {
    selectDatabaseSidebarRow(button, { focus: false });
    showContextMenu(event, [
      ["Open in New Playlist", async () => {
        const tab = await createPlaylistTab({ duplicateActive: false, title: game.displayName || game.name });
        if (tab) await loadDatabaseGame(game);
      }],
      ["Show in Finder", async () => {
        const rows = await window.spcBoySB2.databaseGameTracks([game]);
        if (rows?.stale === true) return;
        const row = rows.rows[0];
        if (row) await window.spcBoySB2.showInFinder(row.archivePath || row.path);
      }],
      ["Play Now", async ({ targetTabID, interactionGeneration }) => {
        if (targetTabID === state.activePlaylistTabId && isGalleryActive()) {
          await openGalleryGame(game);
          return;
        }
        const loaded = await loadDatabaseGame(game, { targetTabID, interactionGeneration });
        const targetID = loaded ? databaseLoadedSelectionID() : null;
        if (targetID) await playVisibleTrack(targetID, 0);
      }],
      ["Queue", async ({ targetTabID, interactionGeneration }) => {
        const rows = await window.spcBoySB2.databaseGameTracks([game]);
        if (rows?.stale === true
            || targetTabID !== state.activePlaylistTabId
            || interactionGeneration !== sidebarInteractionGeneration) return;
        appendPlaylistTracks(databaseRowsToPlaylistTracks(rows, { adoptProjection: false }));
      }]
    ]);
  });
  const item = document.createElement("div");
  item.className = "database-game-item";
  const favorite = document.createElement("button");
  favorite.type = "button";
  favorite.className = "favorite-toggle database-album-favorite";
  favorite.innerHTML = '<svg class="ui-icon" aria-hidden="true"><use href="#icon-star"></use></svg>';
  syncDatabaseAlbumFavorite(favorite, game);
  databaseAlbumFavoriteButtons.set(databaseGameKey(game), { button: favorite, game });
  favorite.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (favorite.disabled) return;
    favorite.disabled = true;
    try {
      const rows = await window.spcBoySB2.databaseGameTracks([game]);
      if (rows?.stale === true) return;
      const tracks = databaseRowsToPlaylistTracks(rows, { adoptProjection: false });
      databaseAlbumTrackIDs.set(databaseGameKey(game), tracks.map(track => track.favoriteId).filter(Boolean));
      await toggleFavorites(tracks);
      refreshPlaylistFavoriteRows();
    } catch (error) {
      reportDatabaseSidebarError("update album favorites", error);
    } finally {
      favorite.disabled = false;
      syncDatabaseAlbumFavorite(favorite, game);
    }
  });
  item.append(button, favorite);
  // Selection/navigation continues to target the label button, never a nested control.
  button.albumSidebarItem = item;
  return button;
}

function appendDatabaseGameRowsInBatches() {
  const generation = databaseRowRenderGeneration;
  const pendingRows = databaseConsoleGroups.flatMap(({ games, gameItems }) =>
    gameItems.map((game) => ({ games, game }))
  );
  let offset = 0;

  const appendBatch = () => {
    if (generation !== databaseRowRenderGeneration) return;
    const startedAt = performance.now();
    while (offset < pendingRows.length && performance.now() - startedAt < 8) {
      const { games, game } = pendingRows[offset++];
      const button = makeDatabaseGameButton(game);
      games.appendChild(button.albumSidebarItem || button);
      databaseGameButtons.push(button);
      databaseGameButtonsByID.set(databaseGameKey(game), button);
    }
    if (offset < pendingRows.length) {
      window.requestAnimationFrame(appendBatch);
    }
  };

  window.requestAnimationFrame(appendBatch);
}

function applyDatabaseGameSearchVisibility(nextVisibleIDs) {
  databaseVisibleGameIDs = nextVisibleIDs;
  const generation = ++databaseSearchVisibilityGeneration;
  if (databaseSearchVisibilityFrame) window.cancelAnimationFrame(databaseSearchVisibilityFrame);
  databaseSearchVisibilityFrame = 0;
  const buttons = databaseGameButtonsByID.entries();

  const applyBatch = () => {
    if (generation !== databaseSearchVisibilityGeneration) return;
    const startedAt = performance.now();
    let result = buttons.next();
    while (!result.done && performance.now() - startedAt < 7) {
      const [gameID, button] = result.value;
      const shouldHide = Boolean(nextVisibleIDs && !nextVisibleIDs.has(gameID));
      if (button.classList.contains("is-hidden") !== shouldHide) {
        button.classList.toggle("is-hidden", shouldHide);
      }
      result = buttons.next();
    }
    if (result.done) {
      databaseSearchVisibilityFrame = 0;
    } else {
      databaseSearchVisibilityFrame = window.requestAnimationFrame(applyBatch);
    }
  };

  applyBatch();
}

function renderDatabaseGames() {
  const galleryActive = isGalleryActive();
  refs.treeRoot.classList.toggle("is-gallery-view", galleryActive);
  if (state.databaseSidebarLoading) {
    renderedDatabaseGames = null;
    databaseVisibleGameIDs = null;
    resetSidebarContent();
    updateSidebarStats("Loading catalog…");
    return;
  }
  const gamesForView = visibleDatabaseGames();
  const renderSourceGames = galleryActive ? state.galleryGames : state.databaseGames;
  const query = state.sidebarQuery.trim();
  const broadSearch = !galleryActive && Boolean(query)
    && gamesForView.length > SIDEBAR_SEARCH_INLINE_RESULT_LIMIT;
  databaseVisibleGameIDs = !galleryActive && query
    ? new Set(gamesForView.map(databaseGameKey))
    : null;
  const visibleConsoleNames = !query
    ? null
    : broadSearch
      ? new Set(databaseSearchConsoleMatchCounts.keys())
      : new Set(gamesForView.map(databaseConsoleName));
  if (renderedDatabaseGames !== renderSourceGames) {
    resetSidebarContent();
    databaseConsoleGroups = [];
    const groupsForView = galleryActive
      ? databaseGameGroupsFor(state.galleryGames, galleryConsoleGroups)
      : databaseGameGroupsFor(state.databaseGames, state.databaseGameGroups);
    databaseGameButtons = [];
    groupsForView.forEach(({ consoleName, gameItems }) => {
      const group = document.createElement("div");
      group.className = "database-console-group";
      const heading = document.createElement("button");
      heading.type = "button";
      const isSelected = state.selectedDatabaseConsoleName === consoleName
        && (galleryActive || !state.selectedDatabaseGameKey);
      heading.className = `database-console-row${isSelected ? " is-selected" : ""}`;
      if (heading.classList.contains("is-selected")) selectedDatabaseSidebarButton = heading;
      heading.dataset.databaseConsoleName = consoleName;
      heading.tabIndex = 0;
      const expanded = !collapsedDatabaseConsoles.has(consoleName);
      let games = null;
      if (galleryActive) {
        heading.setAttribute("aria-pressed", String(isSelected));
        heading.innerHTML = `<span class="database-disclosure" aria-hidden="true">•</span><span class="database-console-label">${escapeHtml(consoleName)}</span>`;
      } else {
        heading.setAttribute("aria-expanded", String(expanded));
        heading.innerHTML = `<span class="database-disclosure">${expanded ? "▾" : "▸"}</span><span class="database-console-label">${escapeHtml(consoleName)}</span>`;
        games = document.createElement("div");
        games.className = "database-console-games";
        games.classList.toggle("is-hidden", !expanded);
      }
      heading.addEventListener("click", async () => {
        const preserveFocus = document.activeElement === heading;
        if (galleryActive) {
          selectDatabaseSidebarRow(heading, { focus: preserveFocus });
          return;
        }
        if (databaseSearchIsBroad()) {
          selectDatabaseSidebarRow(heading, { focus: preserveFocus });
          if (databaseSearchExpandedConsoles.has(consoleName)) databaseSearchExpandedConsoles.delete(consoleName);
          else databaseSearchExpandedConsoles.add(consoleName);
          renderDatabaseGames();
          if (preserveFocus) {
            refs.treeRoot.querySelector(`[data-database-console-name="${CSS.escape(consoleName)}"]`)?.focus();
          }
          return;
        }
        try {
          await applySharedDatabaseGroupAction("toggle", consoleName);
          renderDatabaseGames();
          if (preserveFocus) {
            refs.treeRoot.querySelector(`[data-database-console-name="${CSS.escape(consoleName)}"]`)?.focus();
          }
        } catch (error) {
          reportDatabaseSidebarError("toggle the database console", error);
        }
      });
      heading.addEventListener("keydown", (event) => {
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          event.stopPropagation();
          moveDatabaseSidebarSelection(heading, event.key === "ArrowDown" ? 1 : -1);
          return;
        }
        if (galleryActive && (event.key === " " || event.key === "Enter")) {
          event.preventDefault();
          event.stopPropagation();
          selectDatabaseSidebarRow(heading, { focus: true });
          return;
        }
        if (event.key === " ") {
          event.preventDefault();
          heading.click();
          return;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          event.stopPropagation();
          void (async () => {
            const selected = await applySharedDatabaseGroupAction("select", consoleName);
            if (!selected) return;
            await activateDatabaseSelection();
          })().catch((error) => reportDatabaseSidebarError("play the selected console", error));
        }
      });
      heading.addEventListener("dblclick", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (galleryActive) {
          selectDatabaseSidebarRow(heading, { focus: true });
          return;
        }
        void (async () => {
          const selected = await applySharedDatabaseGroupAction("select", consoleName);
          if (!selected) return;
          await activateDatabaseSelection();
        })().catch((error) => reportDatabaseSidebarError("play the selected console", error));
      });
      heading.addEventListener("contextmenu", (event) => {
        showContextMenu(event, [
          ["Open in New Playlist", async () => {
            const tab = await createPlaylistTab({ duplicateActive: false, title: consoleName });
            if (tab) await loadDatabaseGamesIntoPlaylist(gameItems, { title: consoleName });
          }],
          ["Play Now", async () => {
            if (isGalleryActive()) {
              if (gameItems[0]) await openGalleryGame(gameItems[0]);
              return;
            }
            const loaded = await loadDatabaseGamesIntoPlaylist(gameItems, { title: consoleName });
            const targetID = loaded ? databaseLoadedSelectionID() : null;
            if (targetID) await playVisibleTrack(targetID, 0);
          }]
        ]);
      });
      group.appendChild(heading);
      if (games) group.appendChild(games);
      refs.treeRoot.appendChild(group);
      databaseConsoleGroups.push({ group, games, consoleName, gameItems });
    });

    renderedDatabaseGames = renderSourceGames;
    if (!galleryActive) appendDatabaseGameRowsInBatches();
  }

  applyDatabaseGameSearchVisibility(databaseVisibleGameIDs);

  for (const { group, games, consoleName } of databaseConsoleGroups) {
    const heading = group.querySelector(".database-console-row");
    const groupIsVisible = !visibleConsoleNames || visibleConsoleNames.has(consoleName);
    group.classList.toggle("is-hidden", !groupIsVisible);
    syncDatabaseSearchMatchCount(heading, consoleName, broadSearch && groupIsVisible);
    const isSelected = groupIsVisible
      && state.selectedDatabaseConsoleName === consoleName
      && (galleryActive || !state.selectedDatabaseGameKey);
    heading?.classList.toggle("is-selected", isSelected);
    if (galleryActive) {
      heading?.setAttribute("aria-pressed", String(isSelected));
      continue;
    }
    if (broadSearch) {
      games.classList.toggle("is-hidden", !databaseSearchExpandedConsoles.has(consoleName));
    } else if (query && groupIsVisible) {
      games.classList.remove("is-hidden");
    } else {
      games.classList.toggle("is-hidden", collapsedDatabaseConsoles.has(consoleName));
    }
    const disclosure = group.querySelector(".database-console-row .database-disclosure");
    if (disclosure) {
      disclosure.textContent = games.classList.contains("is-hidden") ? "▸" : "▾";
      heading?.setAttribute("aria-expanded", String(!games.classList.contains("is-hidden")));
    }
  }

  if (state.databaseSidebarError) {
    updateSidebarStats(state.databaseSidebarError, { error: true });
  } else if (galleryActive && !state.galleryGamesLoaded) {
    updateSidebarStats("Loading artwork index…");
  } else if (galleryActive && state.galleryGamesError) {
    updateSidebarStats(state.galleryGamesError, { error: true });
  } else if (galleryActive && gamesForView.length === 0) {
    updateSidebarStats(state.galleryGames.length
      ? "No artwork titles match this search."
      : "No Title Snap artwork is indexed.", {
      title: state.galleryGames.length
        ? "No artwork titles match this search."
        : "No Title Snap artwork is indexed. Scan the library with ScanSong."
    });
  } else if (broadSearch) {
    const matchCount = gamesForView.length.toLocaleString();
    const consoleCount = databaseSearchConsoleMatchCounts.size.toLocaleString();
    updateSidebarStats(`${matchCount} matches across ${consoleCount} systems. Expand a system or refine your search.`);
  } else if (!galleryActive && state.sidebarQuery.trim() && gamesForView.length === 0) {
    updateSidebarStats("No database games match this search.");
  } else if (!galleryActive && state.databaseGames.length === 0) {
    updateSidebarStats("Use ScanSong to populate the selected database.");
  } else {
    updateSidebarStats();
  }
  syncSidebarFoldButton();
}

async function setAllDatabaseConsolesCollapsed(collapsed) {
  if (isGalleryActive()) return;
  if (databaseSearchIsBroad()) {
    databaseSearchExpandedConsoles = collapsed
      ? new Set()
      : new Set(databaseSearchConsoleMatchCounts.keys());
    renderDatabaseGames();
    return;
  }
  await applySharedDatabaseGroupAction("allCollapsed", null, null, { collapsed });
  renderDatabaseGames();
}

async function setAllSidebarNodesCollapsed(collapsed) {
  if (currentSidebarView().contentMode === "database") {
    void setAllDatabaseConsolesCollapsed(collapsed).catch((error) => reportDatabaseSidebarError("change database console disclosure", error));
    return;
  }
  if (collapsed) {
    expandedFolders.clear();
    state.selectedBrowserPath = state.databaseFileTree[0]?.path || null;
    persistSettings();
    renderTree();
    syncTreeSelection();
    return;
  }
  const pendingFolders = [...state.databaseFileTree];
  while (pendingFolders.length > 0) {
    const node = pendingFolders.pop();
    if (node.kind !== "folder") continue;
    expandedFolders.add(node.path);
    for (const child of node.children || []) {
      if (child.kind === "folder") pendingFolders.push(child);
    }
  }
  renderTree();
  syncTreeSelection();
}

function updateDatabaseSidebarLoading() {
  state.databaseSidebarLoading = !isGalleryActive() && Boolean(state.sidebarMode === "paths"
    ? databaseFilesLoadPromise : databaseGamesLoadPromise);
}

function loadDatabaseGames() {
  if (databaseGamesLoaded) return Promise.resolve(true);
  if (databaseGamesLoadPromise) return databaseGamesLoadPromise;
  const generation = catalogGeneration;
  databaseGamesLoadPromise = (async () => {
    try {
      return await readDatabaseGames(generation);
    } finally {
      if (generation === catalogGeneration) {
        databaseGamesLoadPromise = null;
        updateDatabaseSidebarLoading();
        renderAll();
      }
    }
  })();
  updateDatabaseSidebarLoading();
  renderAll();
  return databaseGamesLoadPromise;
}

function loadDatabaseFiles() {
  if (databaseFilesLoaded) return Promise.resolve(true);
  if (databaseFilesLoadPromise) return databaseFilesLoadPromise;
  const generation = catalogGeneration;
  databaseFilesLoadPromise = (async () => {
    try {
      const fileTree = await window.spcBoySB2.databaseFileTree();
      if (generation !== catalogGeneration || fileTree?.stale === true) return false;
      state.databaseFileTree = Array.isArray(fileTree) ? fileTree : [];
      state.databaseFiles = state.databaseFileTree;
      databaseSourceCount = 0;
      const nodes = [...state.databaseFileTree];
      while (nodes.length) {
        const node = nodes.pop();
        if (node.kind === "file") databaseSourceCount += 1;
        if (Array.isArray(node.children)) nodes.push(...node.children);
      }
      databaseFilesLoaded = true;
      state.databaseSidebarError = "";
      return true;
    } catch (error) {
      if (generation === catalogGeneration) reportDatabaseSidebarError("read the catalog paths", error);
      throw error;
    } finally {
      if (generation === catalogGeneration) {
        databaseFilesLoadPromise = null;
        updateDatabaseSidebarLoading();
        renderAll();
      }
    }
  })();
  updateDatabaseSidebarLoading();
  renderAll();
  return databaseFilesLoadPromise;
}

async function setSidebarMode(mode) {
  if (!["paths", "consoles"].includes(mode)) return false;
  if (isGalleryActive() && mode !== "consoles") return false;
  cancelPendingSidebarSearch();
  const targetTabID = state.activePlaylistTabId;
  const interactionGeneration = invalidateSidebarInteractions();
  await invalidatePlaylistCatalogSession();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration
      || (isGalleryActive() && mode !== "consoles")) return false;
  state.sidebarMode = mode;
  state.sidebarQuery = "";
  await syncSidebarView();
  refs.sidebarSearchInput.value = "";
  state.databaseSearchGames = null;
  if (mode === "paths" && !databaseFilesLoaded) await loadDatabaseFiles();
  if (mode === "consoles" && !databaseGamesLoaded) await loadDatabaseGames();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration) return false;
  persistSettings();
  renderAll();
  syncTreeSelection();
  return true;
}

const SIDEBAR_VIEW_CYCLE = ["consoles", "paths"];
async function cycleSidebarMode() {
  // Gallery and the playlist table are two views of the active workspace tab.
  // The database button returns to that tab's playlist instead of opening a
  // separate playlist or trying to cycle a Gallery-only sidebar mode.
  if (isGalleryActive()) return showPlaylistFromGallery();
  const current = currentSidebarView().storedMode;
  const currentIndex = SIDEBAR_VIEW_CYCLE.indexOf(current);
  const next = SIDEBAR_VIEW_CYCLE[(currentIndex + 1 + SIDEBAR_VIEW_CYCLE.length) % SIDEBAR_VIEW_CYCLE.length];
  return setSidebarMode(next);
}

async function showFavoritesPlaylist() {
  if (!await activateOrCreateProjectionTab("Favorites")) return false;
  const targetTabID = state.activePlaylistTabId;
  const request = beginPlaylistContentRequest({ targetTabID, interactionGeneration: sidebarInteractionGeneration });
  const favorites = await window.spcBoySB2.favoritesList(state.favoriteSortOrder);
  if (!isCurrentPlaylistContentRequest(request)) return false;
  applyFavoriteSnapshot(favorites);
  await invalidatePlaylistCatalogSession();
  if (!isCurrentPlaylistContentRequest(request)) return false;
  state.playlist = [...state.favorites];
  autoSizedPlaylistSignature = null;
  state.playlistTitle = "Favorites";
  state.playlistSortEnabled = state.favoriteSortOrder !== "alphabetical";
  state.sortColumn = state.playlistSortEnabled ? "timestamp" : null;
  state.sortDirection = "ascending";
  state.catalogPlaylistColumnContentHints = null;
  state.catalogPlaylistSortSessionId = null;
  clearPlaylistSelection();
  persistSettings();
  persistPlaylistTabs();
  renderPlaylistTabs();
  renderPlaylist();
  renderSidebar();
  return true;
}

function formatHistoryTimestamp(milliseconds) {
  const date = new Date(Number(milliseconds));
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (value, width = 2) => String(value).padStart(width, "0");
  return `${pad(date.getFullYear(), 4)}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}-${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

function historyRecordToPlaylistTrack(record) {
  const snapshot = record?.snapshot || {};
  const identity = snapshot.identity || {};
  const sourcePath = String(identity.sourcePath || "");
  if (!sourcePath) return null;

  const archiveEntry = identity.archiveEntry || null;
  const trackIndex = Math.max(0, Number(identity.trackIndex) || 0);
  const trackCount = Math.max(1, Number(identity.trackCount) || 1);
  const filename = String(snapshot.filename || sourcePath.split(/[\\/]/).at(-1) || "Track");
  const timestampMilliseconds = Number(record.timestampMilliseconds);
  const playLengthMilliseconds = Math.max(0, Number(snapshot.playLengthMilliseconds) || 0);
  const seconds = playLengthMilliseconds / 1_000;
  return {
    id: String(record.id || `${sourcePath}|${timestampMilliseconds}`),
    path: sourcePath,
    archivePath: archiveEntry ? sourcePath : null,
    archiveEntry,
    trackIndex,
    trackCount,
    trackNumber: trackCount > 1 ? trackIndex + 1 : null,
    rootPath: sourcePath.split(/[\\/]/).slice(0, -1).join("/"),
    sourceFilename: filename,
    filename,
    displayName: String(snapshot.title || filename),
    title: String(snapshot.title || ""),
    game: String(snapshot.game || ""),
    artist: String(snapshot.author || ""),
    system: String(snapshot.system || ""),
    basePlaybackSeconds: seconds,
    lengthLabel: seconds > 0 ? uiApp.formatTime(Math.round(seconds)) : "",
    timestampMilliseconds,
    timestamp: formatHistoryTimestamp(timestampMilliseconds),
    catalogRow: false
  };
}

async function showPlaybackHistory() {
  if (!await activateOrCreateProjectionTab("Recent")) return false;
  const targetTabID = state.activePlaylistTabId;
  const request = beginPlaylistContentRequest({ targetTabID, interactionGeneration: sidebarInteractionGeneration });
  const records = await window.spcBoySB2.playbackHistoryList();
  if (!isCurrentPlaylistContentRequest(request)) return false;
  await invalidatePlaylistCatalogSession();
  if (!isCurrentPlaylistContentRequest(request)) return false;
  state.playlist = (Array.isArray(records) ? records : [])
    .map(historyRecordToPlaylistTrack)
    .filter(Boolean);
  autoSizedPlaylistSignature = null;
  state.playlistTitle = "Recent";
  state.catalogPlaylistColumnContentHints = null;
  state.catalogPlaylistSortSessionId = null;
  state.playlistSortEnabled = true;
  state.sortColumn = "timestamp";
  state.sortDirection = "descending";
  clearPlaylistSelection();
  state.selectedTrackId = state.playlist[0]?.id || null;
  state.selectedTrackIds = state.selectedTrackId ? [state.selectedTrackId] : [];
  state.playlistSelectionAnchorId = state.selectedTrackId;
  persistSettings();
  persistPlaylistTabs();
  renderPlaylistTabs();
  renderPlaylist();
  renderSidebar();
  return true;
}

async function openGalleryGame(game) {
  const title = String(game.displayName || game.name || "Playlist");
  const tab = await createPlaylistTab({ duplicateActive: false, title });
  if (!tab) return false;
  const loaded = await loadDatabaseGame(game);
  const targetID = loaded ? databaseLoadedSelectionID() : null;
  if (targetID) await playVisibleTrack(targetID, 0);
  return Boolean(targetID);
}

function cacheGalleryArtwork(key, value) {
  galleryArtworkCache.delete(key);
  galleryArtworkCache.set(key, value);
  while (galleryArtworkCache.size > 48) {
    galleryArtworkCache.delete(galleryArtworkCache.keys().next().value);
  }
}

function pumpGalleryArtworkQueue() {
  while (galleryArtworkInFlight < 3 && galleryArtworkQueue.length) {
    const { image, sourcePath, titleSnap, cacheKey } = galleryArtworkQueue.shift();
    if (!image.isConnected) continue;
    galleryArtworkInFlight += 1;
    Promise.resolve(window.spcBoySB2?.galleryArtworkRead?.(sourcePath, titleSnap))
      .then((dataURL) => {
        if (typeof dataURL !== "string" || !dataURL.startsWith("data:image/png;base64,")) {
          throw new Error("No PNG preview was returned.");
        }
        cacheGalleryArtwork(cacheKey, dataURL);
        if (image.isConnected) {
          image.src = dataURL;
          image.parentElement?.classList.add("has-art");
        }
      })
      .catch(() => {
        if (image.isConnected) {
          image.parentElement?.classList.add("is-missing");
          image.remove();
        }
      })
      .finally(() => {
        galleryArtworkInFlight -= 1;
        pumpGalleryArtworkQueue();
      });
  }
}

function requestGalleryArtwork(image) {
  const sourcePath = image.dataset.sourcePath || "";
  const titleSnap = image.dataset.titleSnap || "";
  const cacheKey = `${sourcePath}\u0000${titleSnap}`;
  const cached = galleryArtworkCache.get(cacheKey);
  if (cached) {
    image.src = cached;
    image.parentElement?.classList.add("has-art");
    return;
  }
  galleryArtworkQueue.push({ image, sourcePath, titleSnap, cacheKey });
  pumpGalleryArtworkQueue();
}

function renderGalleryView() {
  if (!refs.galleryGrid) return;
  if (!state.galleryGamesLoaded) {
    galleryRenderSignature = "loading";
    refs.galleryGrid.replaceChildren();
    updateSidebarStats("Reading the artwork index…");
    void loadGalleryGames();
    return;
  }

  const allRecords = visibleDatabaseGames();
  const selectedConsole = String(state.selectedDatabaseConsoleName || "");
  const selectedGroup = selectedConsole
    ? galleryConsoleGroups.find((group) => String(group?.name || "") === selectedConsole)
    : null;
  const selectedGameIDs = selectedGroup
    ? new Set(Array.isArray(selectedGroup.gameIDs) ? selectedGroup.gameIDs : [])
    : null;
  const records = selectedConsole
    ? allRecords.filter((record) => selectedGameIDs?.has(record.id))
    : allRecords;
  const signature = JSON.stringify([
    state.galleryGamesError,
    selectedConsole,
    records.map(({ id, sourcePath, titleSnap }) => [id, sourcePath, titleSnap])
  ]);
  if (galleryRenderSignature === signature) return;
  galleryRenderSignature = signature;
  galleryArtworkObserver?.disconnect();
  galleryArtworkObserver = null;
  galleryArtworkQueue.length = 0;
  refs.galleryGrid.replaceChildren();

  if (!records.length) {
    updateSidebarStats(state.galleryGamesError || "No Title Snap artwork is indexed.", {
      error: Boolean(state.galleryGamesError),
      title: state.galleryGamesError || "No Title Snap artwork is indexed. Scan the library with ScanSong to add covers."
    });
    return;
  }

  if (typeof IntersectionObserver === "function") {
    galleryArtworkObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        galleryArtworkObserver?.unobserve(entry.target);
        const image = entry.target.querySelector(".gallery-artwork-image");
        if (image) requestGalleryArtwork(image);
      }
    }, { root: refs.galleryView, rootMargin: "180px" });
  }

  const databaseGamesByID = new Map(state.databaseGames.map((game) => [databaseGameKey(game), game]));
  for (const artwork of records) {
    const game = { ...artwork, ...(databaseGamesByID.get(artwork.id) || {}) };
    const card = document.createElement("article");
    card.className = "gallery-card";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "gallery-card-button";
    button.setAttribute("aria-label", `Open ${game.displayName || game.name}`);
    button.title = `${game.displayName || game.name}${game.system ? ` · ${game.system}` : ""}`;
    button.addEventListener("click", (event) => {
      if (event.detail === 0) {
        void openGalleryGame(game).catch((error) => reportDatabaseSidebarError("open the gallery title", error));
        return;
      }
      if (event.detail > 1) return;
      refs.galleryGrid.querySelector(".gallery-card-button.is-selected")?.classList.remove("is-selected");
      button.classList.add("is-selected");
    });
    button.addEventListener("dblclick", (event) => {
      event.preventDefault();
      void openGalleryGame(game).catch((error) => reportDatabaseSidebarError("open the gallery title", error));
    });

    const artworkFrame = document.createElement("span");
    artworkFrame.className = "gallery-artwork-frame is-missing";
    const placeholder = document.createElement("span");
    placeholder.className = "gallery-artwork-placeholder";
    placeholder.textContent = "NO PREVIEW";
    const image = document.createElement("img");
    image.className = "gallery-artwork-image";
    image.alt = "";
    image.loading = "lazy";
    image.decoding = "async";
    image.dataset.sourcePath = artwork.sourcePath;
    image.dataset.titleSnap = artwork.titleSnap;
    image.addEventListener("load", () => artworkFrame.classList.add("has-art"), { once: true });

    const title = document.createElement("span");
    title.className = "gallery-card-title";
    title.textContent = String(game.displayName || game.name || "Untitled");
    const caption = document.createElement("span");
    caption.className = "gallery-card-caption";
    caption.append(title);
    artworkFrame.append(placeholder, image);
    button.append(artworkFrame, caption);
    card.appendChild(button);
    refs.galleryGrid.appendChild(card);

    if (galleryArtworkObserver) galleryArtworkObserver.observe(artworkFrame);
    else requestGalleryArtwork(image);
  }
}

async function showGalleryPlaylist() {
  const tab = await ensurePlaylistTab();
  if (!tab) return false;
  if (isGalleryActive()) {
    void loadGalleryGames({ force: Boolean(state.galleryGamesError) });
    return true;
  }
  const targetTabID = state.activePlaylistTabId;
  cancelPendingSidebarSearch();
  const interactionGeneration = invalidateSidebarInteractions();
  playlistContentRequestGeneration += 1;
  playlistSortGeneration += 1;
  browserSelectionGeneration += 1;

  tab.kind = "gallery";
  state.activePlaylistTabKind = "gallery";
  state.selectedDatabaseGameKey = null;
  state.selectedDatabaseConsoleName = null;
  state.sidebarMode = "consoles";
  state.sidebarQuery = "";
  state.databaseSearchGames = null;
  refs.sidebarSearchInput.value = "";
  await invalidatePlaylistCatalogSession();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration) return false;
  await syncSidebarView();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration) return false;
  persistSettings();
  galleryRenderSignature = null;
  renderPlaylistTabs();
  persistPlaylistTabs();
  renderPlaylist();
  renderSidebar();
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
  void loadGalleryGames({ force: Boolean(state.galleryGamesError) });
  return true;
}

async function showPlaylistFromGallery() {
  if (!isGalleryActive()) return false;
  const tab = findActivePlaylistTab();
  if (!tab) return false;

  const targetTabID = state.activePlaylistTabId;
  cancelPendingSidebarSearch();
  const interactionGeneration = invalidateSidebarInteractions();
  playlistContentRequestGeneration += 1;
  playlistSortGeneration += 1;
  browserSelectionGeneration += 1;
  await invalidatePlaylistCatalogSession();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration) return false;

  tab.kind = "playlist";
  state.activePlaylistTabKind = "playlist";
  state.sidebarMode = "consoles";
  state.sidebarQuery = "";
  state.databaseSearchGames = null;
  refs.sidebarSearchInput.value = "";
  await syncSidebarView();
  if (targetTabID !== state.activePlaylistTabId
      || interactionGeneration !== sidebarInteractionGeneration) return false;
  if (!databaseGamesLoaded) {
    void loadDatabaseGames().catch((error) => console.error("[SPCBOY] sidebar load failed", error));
  }

  persistSettings();
  renderPlaylistTabs();
  persistPlaylistTabs();
  renderPlaylist();
  renderSidebar();
  syncTreeSelection();
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
  return true;
}

function refreshDatabaseGamesForVisibleRoots() {
  return loadDatabaseGames();
}

async function readDatabaseGames(generation) {
  const previousSelection = state.selectedDatabaseGameKey;
  try {
    const projection = await window.spcBoySB2.databaseGames();
    if (generation !== catalogGeneration || projection?.stale === true) return false;
    state.databaseGames = Array.isArray(projection?.games) ? projection.games : [];
    state.databaseGameGroups = Array.isArray(projection?.groups) ? projection.groups : [];
    rebuildDatabaseGameSearchIndex(state.databaseGames);
    databaseGamesLoaded = true;
  } catch (error) {
    if (generation === catalogGeneration) reportDatabaseSidebarError("read the database sidebar", error);
    throw error;
  }
  state.databaseSidebarError = "";
  state.databaseSearchGames = null;
  if (state.sidebarQuery.trim() && state.sidebarMode === "consoles" && !isGalleryActive()) {
    requestSidebarSearch(state.sidebarQuery, "catalog", sidebarSearchGeneration);
  }
  if (previousSelection && state.selectedDatabaseGameKey === previousSelection
      && !state.databaseGames.some((game) => databaseGameKey(game) === previousSelection)) {
    state.selectedDatabaseGameKey = null;
    persistSettings();
  }
  return true;
}

async function loadGalleryGames({ force = false } = {}) {
  if (!force && state.galleryGamesLoaded) return state.galleryGames;
  if (force) {
    state.galleryGamesLoaded = false;
    state.galleryGamesError = "";
    galleryConsoleGroups = [];
    galleryStaleRetryCount = 0;
  }
  if (galleryLoadPromise) return galleryLoadPromise;
  if (typeof window.spcBoySB2?.databaseGalleryGames !== "function") {
    state.galleryGames = [];
    galleryConsoleGroups = [];
    rebuildGalleryGameSearchIndex([]);
    state.galleryGamesLoaded = true;
    state.galleryGamesError = "Artwork indexing is unavailable in this build.";
    galleryRenderSignature = null;
    if (isGalleryActive()) {
      renderGalleryView();
      renderSidebar();
    }
    return [];
  }

  const generation = catalogGeneration;
  galleryLoadPromise = (async () => {
    try {
      const projection = await window.spcBoySB2.databaseGalleryGames();
      if (generation !== catalogGeneration) return false;
      if (projection?.stale === true) {
        galleryStaleRetryCount += 1;
        return false;
      }
      state.galleryGames = Array.isArray(projection)
        ? projection
        : (Array.isArray(projection?.games) ? projection.games : []);
      galleryConsoleGroups = Array.isArray(projection?.groups) ? projection.groups : [];
      rebuildGalleryGameSearchIndex(state.galleryGames);
      state.galleryGamesError = "";
      state.galleryGamesLoaded = true;
      galleryStaleRetryCount = 0;
      galleryRenderSignature = null;
      return state.galleryGames;
    } catch (error) {
      if (generation !== catalogGeneration) return false;
      state.galleryGames = [];
      galleryConsoleGroups = [];
      rebuildGalleryGameSearchIndex([]);
      state.galleryGamesError = `Artwork index unavailable · ${error.message}`;
      state.galleryGamesLoaded = true;
      galleryRenderSignature = null;
      return [];
    } finally {
      if (generation === catalogGeneration) {
        galleryLoadPromise = null;
        if (isGalleryActive() && !state.galleryGamesLoaded) {
          if (galleryStaleRetryCount < 3) {
            window.clearTimeout(galleryStaleRetryTimer);
            galleryStaleRetryTimer = window.setTimeout(() => {
              galleryStaleRetryTimer = 0;
              if (!galleryLoadPromise && !state.galleryGamesLoaded) void loadGalleryGames();
            }, 80);
          } else {
            state.galleryGamesLoaded = true;
            state.galleryGamesError = "The library changed while Gallery was loading. Select Gallery to retry.";
          }
        }
        if (isGalleryActive()) {
          renderGalleryView();
          renderSidebar();
        }
      }
    }
  })();
  return galleryLoadPromise;
}

async function loadDatabaseGame(game, options = {}) {
  return loadDatabaseGamesIntoPlaylist([game], options);
}

async function toggleSelectedFavorites() {
  const focusedInSidebar = refs.treeRoot.contains(document.activeElement);
  if (!focusedInSidebar && state.selectedTrackIds.length) {
    const tracks = state.playlist.filter((entry) => state.selectedTrackIds.includes(entry.id));
    if (tracks.length) {
      await toggleFavorites(tracks);
      renderSidebar();
      renderPlaylist();
      return;
    }
  }
  const games = state.selectedDatabaseGameKey
    ? visibleDatabaseGames().filter((game) => databaseGameKey(game) === state.selectedDatabaseGameKey)
    : state.selectedDatabaseConsoleName
      ? visibleDatabaseGames().filter((game) => databaseConsoleName(game) === state.selectedDatabaseConsoleName)
      : [];
  if (!games.length) return;
  const rows = await window.spcBoySB2.databaseGameTracks(games);
  if (rows?.stale === true) return;
  await toggleFavorites(databaseRowsToPlaylistTracks(rows, { adoptProjection: false }));
  renderSidebar();
  renderPlaylist();
}

function reportDatabaseSidebarError(action, error) {
  const detail = String(error?.message || error || "Unknown database error");
  state.databaseSidebarError = `Could not ${action}: ${detail}`;
  console.error(`[SPCBoy] could not ${action}`, error);
  renderSidebar();
}

function databaseRowsToPlaylistTracks(response, { adoptProjection = true } = {}) {
  const rows = response.rows;
  if (adoptProjection) {
    state.catalogPlaylistColumnContentHints = response.columnContentHints;
    state.catalogPlaylistSortSessionId = response.sortSessionId || null;
  }
  return rows.map((row, index) => ({
    id: row.playlistId,
    favoriteId: row.favoriteId || null,
    index: index + 1,
    path: row.path,
    rootPath: row.rootPath || state.rootPath,
    sourceFilename: row.filename,
    trackIndex: Number(row.trackIndex) || 0,
    trackCount: Math.max(1, Number(row.trackCount) || 1),
    archivePath: row.archivePath || null,
    archiveEntry: row.archiveEntry || null,
    modifiedAt: Number(row.modifiedAt) || 0,
    sourceSignature: row.sourceSignature || null,
    scanVersion: Number(row.scanVersion) || 0,
    // CatalogPlaylistPresentationCore supplies all visible catalog text. The
    // renderer only lays out the projection it received.
    filename: row.fileText,
    displayName: row.displayName,
    title: row.titleText,
    game: row.gameText,
    artist: row.authorText,
    system: row.systemText,
    year: row.yearText || row.year || "",
    dumper: row.dumperText || row.dumper || "",
    lengthLabel: row.lengthText,
    basePlaybackSeconds: row.playLengthMs > 0 ? row.playLengthMs / 1000 : 0,
    metadataLoaded: row.metadataLoaded === true,
    catalogRow: true
  }));
}

async function loadDatabaseGamesIntoPlaylist(games, {
  title = null,
  targetTabID = state.activePlaylistTabId,
  interactionGeneration = sidebarInteractionGeneration
} = {}) {
  const request = beginPlaylistContentRequest({ targetTabID, interactionGeneration });
  if (!isCurrentPlaylistContentRequest(request)) return false;
  await invalidatePlaylistCatalogSession();
  if (!isCurrentPlaylistContentRequest(request)) return false;
  const rows = await window.spcBoySB2.databaseGameTracks(games);
  if (rows?.stale === true
      || !isCurrentPlaylistContentRequest(request)) return false;
  const playlist = databaseRowsToPlaylistTracks(rows, { adoptProjection: false });
  const playlistTitle = String(title || (games.length === 1
    ? String(games[0].displayName || games[0].name || "Playlist")
    : `${databaseConsoleName(games[0]) || "Playlist"} (${games.length})`));
  const sortedPlaylist = await sortPlaylistCandidate(playlist, {
    title: playlistTitle,
    columnContentHints: rows.columnContentHints,
    sortSessionId: rows.sortSessionId || null,
    shouldContinue: () => isCurrentPlaylistContentRequest(request)
  });
  if (!sortedPlaylist || !isCurrentPlaylistContentRequest(request)) return false;
  state.databaseSidebarError = "";
  state.selectedDatabaseGameKey = games.length === 1 ? databaseGameKey(games[0]) : null;
  state.playlist = sortedPlaylist;
  autoSizedPlaylistSignature = null;
  state.playlistTitle = playlistTitle;
  state.catalogPlaylistColumnContentHints = rows.columnContentHints || null;
  state.catalogPlaylistSortSessionId = rows.sortSessionId || null;
  renderPlaylistTabs();
  // Sidebar selection is a preview operation. It must not replace the
  // playback queue or clear the active track; explicit Play/Enter adopts this
  // visible playlist through playTrack({ replaceQueue: true }).
  clearPlaylistSelection();
  persistSettings();
  // Database rows already contain their catalog metadata. Keep playlist
  // hydration independent from the 21k-entry sidebar redraw; rebuilding the
  // sidebar here made a small indexed query wait on every database row DOM
  // update before the playlist could paint.
  renderPlaylist();
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
  uiApp.playback.updateNativeDiagnostics();
  return true;
}

async function activateDatabaseSelection() {
  if (isGalleryActive()) return false;
  const gamesForView = visibleDatabaseGames();
  const selectedGame = gamesForView.find((entry) => databaseGameKey(entry) === state.selectedDatabaseGameKey);
  if (selectedGame) {
    const loaded = await loadDatabaseGame(selectedGame);
    const targetID = loaded ? databaseLoadedSelectionID() : null;
    if (targetID) await playVisibleTrack(targetID, 0);
    return;
  }
  if (state.selectedDatabaseConsoleName) {
    const games = gamesForView.filter((game) => databaseConsoleName(game) === state.selectedDatabaseConsoleName);
    if (games.length) {
      const loaded = await loadDatabaseGamesIntoPlaylist(games, { title: state.selectedDatabaseConsoleName });
      const targetID = loaded ? databaseLoadedSelectionID() : null;
      if (targetID) await playVisibleTrack(targetID, 0);
      return;
    }
  }
}

async function activateFocusedItem(focusTarget = document.activeElement) {
  const focused = focusTarget?.closest?.(".playlist-row, .tree-node, .database-game-row, .database-console-row") || document.activeElement;
  const playlistRow = focused?.closest?.(".playlist-row")
    || (refs.playlistBody.contains(focusTarget) && state.selectedTrackId
      ? refs.playlistBody.querySelector(`[data-track-id="${CSS.escape(state.selectedTrackId)}"]`)
      : null);
  if (playlistRow?.dataset.trackId) {
    // Enter on a playlist row activates that row. Never substitute the
    // previously selected or playing track when DOM focus has moved.
    const track = selectPlaylistTrack(playlistRow.dataset.trackId, { focus: true });
    if (!track) return false;
    await playVisibleTrack(track.id, 0);
    return true;
  }

  const browserButton = focused?.closest?.(".tree-node");
  if (browserButton?.dataset.browserPath) {
    const node = renderedBrowserNodesByPath.get(browserButton.dataset.browserPath);
    if (node) {
      await activateBrowserNode(node);
      return true;
    }
  }

  const databaseGameButton = focused?.closest?.(".database-game-row");
  if (databaseGameButton?.dataset.databaseGameKey) {
    const game = visibleDatabaseGames().find((entry) => databaseGameKey(entry) === databaseGameButton.dataset.databaseGameKey);
    if (game) {
      if (isGalleryActive()) {
        await openGalleryGame(game);
        return true;
      }
      selectDatabaseSidebarRow(databaseGameButton, { focus: true });
      const loaded = await loadDatabaseGame(game);
      const targetID = loaded ? databaseLoadedSelectionID() : null;
      if (targetID) await playVisibleTrack(targetID, 0);
      return true;
    }
  }

  const databaseConsoleButton = focused?.closest?.(".database-console-row");
  if (databaseConsoleButton?.dataset.databaseConsoleName) {
    selectDatabaseSidebarRow(databaseConsoleButton, { focus: true });
    if (isGalleryActive()) return true;
    await activateDatabaseSelection();
    return true;
  }

  return false;
}

function renderSidebar() {
  updateDatabaseSidebarLoading();
  updateSidebarStats();
  const view = currentSidebarView();
  const galleryActive = isGalleryActive();
  const modeLabels = { consoles: "Console View", paths: "Path View" };
  const modeIcons = { consoles: "#icon-database", paths: "#icon-folder-tree" };
  if (refs.sidebarViewToggleButton) {
    const actionLabel = galleryActive ? "Disk View" : modeLabels[view.storedMode] || "Library view";
    refs.sidebarViewToggleButton.title = actionLabel;
    refs.sidebarViewToggleButton.setAttribute("aria-label", actionLabel);
    refs.sidebarViewToggleButton.disabled = false;
    const icon = refs.sidebarViewToggleButton.querySelector("use");
    if (icon) icon.setAttribute("href", modeIcons[view.storedMode] || "#icon-sidebar-views");
  }
  refs.sidebarGalleryButton?.classList.toggle("is-selected", galleryActive);
  refs.sidebarGalleryButton?.setAttribute("aria-pressed", String(galleryActive));
  const favoritesActive = state.playlistTitle === "Favorites";
  const historyActive = state.playlistTitle === "Recent";
  refs.sidebarFavoritesButton?.classList.toggle("is-selected", favoritesActive);
  refs.sidebarFavoritesButton?.setAttribute("aria-pressed", String(favoritesActive));
  refs.sidebarHistoryButton?.classList.toggle("is-selected", historyActive);
  refs.sidebarHistoryButton?.setAttribute("aria-pressed", String(historyActive));
  if (state.databaseSidebarLoading) {
    resetSidebarContent();
    updateSidebarStats("Loading catalog…");
    return;
  }
  if (view.contentMode === "database") renderDatabaseGames();
  else renderTree();
}

function updateSidebarStats(message = "", { error = false, title = "" } = {}) {
  if (!sidebarStats) return;
  const statusMessage = String(message || (state.databaseSidebarLoading
    ? "Loading catalog…"
    : state.databaseSidebarError || "")).trim();
  if (statusMessage) {
    sidebarStats.textContent = statusMessage;
    sidebarStats.title = title || state.databaseSidebarError || statusMessage;
    const isError = error || Boolean(state.databaseSidebarError);
    sidebarStats.setAttribute("aria-label", isError ? "Library error" : "Library status");
    sidebarStats.classList.add("is-status");
    sidebarStats.classList.toggle("is-error", isError);
    return;
  }
  const compactCount = new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 });
  if (!isGalleryActive() && state.sidebarMode === "paths") {
    const roots = state.databaseFileTree.length;
    sidebarStats.textContent = `${compactCount.format(databaseSourceCount)} SOURCES · ${roots} ROOTS`;
    sidebarStats.title = `${databaseSourceCount.toLocaleString()} sources across ${roots} roots`;
  } else {
    const gameCount = isGalleryActive() ? state.galleryGames.length : state.databaseGames.length;
    const systemCount = isGalleryActive() ? galleryConsoleGroups.length : state.databaseGameGroups.length;
    sidebarStats.textContent = `${compactCount.format(gameCount)} GAMES · ${compactCount.format(systemCount)} SYSTEMS`;
    sidebarStats.title = `${gameCount.toLocaleString()} games across ${systemCount.toLocaleString()} systems`;
  }
  sidebarStats.setAttribute("aria-label", "Library statistics");
  sidebarStats.classList.remove("is-status", "is-error");
}

function syncAnimatedRanges() {
  document.querySelectorAll(".animated-range").forEach((input) => {
    window.VGMRangeControls?.sync(input);
  });
}

function syncTreeSelection() {
  syncSidebarSelectionRowClass();
  scrollSelectedBrowserItemIntoView();
}

function allColumns() {
  return state.columnOrder
    .map((columnId) => COLUMN_DEFS.find((column) => column.id === columnId))
    .filter(Boolean);
}

function orderedColumns() {
  return allColumns().filter((column) => state.columnVisibility[column.id]
    && !state.automaticallyHiddenColumns.has(column.id));
}

function hasMeaningfulColumnContent(value) {
  const normalized = String(value ?? "").trim();
  return normalized.length > 0 && normalized !== "—" && normalized !== "-";
}

function measurePlaylistTextWidth(value, sourceStyle) {
  return window.SBPresentation.measureText(value, sourceStyle);
}

function playlistColumnContentHintKeys(columnId) {
  const catalogKeys = {
    index: "indexText",
    filename: "fileText",
    title: "titleText",
    game: "gameText",
    artist: "authorText",
    system: "systemText",
    year: "yearText",
    dumper: "dumperText",
    path: "pathText",
    lengthLabel: "lengthText",
    timestamp: "timestampText"
  };
  return [columnId, catalogKeys[columnId]].filter(Boolean);
}

function playlistColumnContentHint(columnId) {
  const hints = state.catalogPlaylistColumnContentHints;
  if (!hints) return undefined;
  for (const key of playlistColumnContentHintKeys(columnId)) {
    if (typeof hints[key] === "string") return hints[key];
  }
  return undefined;
}

function columnHasContent(column) {
  if (column.id === "timestamp" && ["Favorites", "Recent"].includes(state.playlistTitle)) return true;
  if (column.id === "favorite" || column.id === "index") return true;
  const sharedHint = playlistColumnContentHint(column.id);
  if (sharedHint !== undefined && hasMeaningfulColumnContent(sharedHint)) return true;
  return state.playlist.some((track, rowIndex) => (
    hasMeaningfulColumnContent(playlistColumnValue(track, column, rowIndex))
  ));
}

function updateAutomaticColumnVisibility() {
  if (!state.playlist.length) {
    state.automaticallyHiddenColumns = new Set();
    return;
  }
  const next = new Set();
  for (const column of allColumns()) {
    if (!state.columnVisibility[column.id] || column.id === "favorite" || column.id === "index") continue;
    if (!columnHasContent(column)) next.add(column.id);
  }
  state.automaticallyHiddenColumns = next;
}

function playlistDisplayPath(track) {
  const sourcePath = String(track.path || "");
  const rootPath = String(track.rootPath || state.rootPath || "");
  if (!sourcePath || !rootPath) return sourcePath;
  const hashIndex = sourcePath.indexOf("#");
  const physicalPath = hashIndex === -1 ? sourcePath : sourcePath.slice(0, hashIndex);
  const archiveSuffix = hashIndex === -1 ? "" : sourcePath.slice(hashIndex);
  const normalizedRoot = rootPath.replace(/[\\/]+$/, "");
  const normalizedPhysical = physicalPath.replace(/\\/g, "/");
  const normalizedRootForMatch = normalizedRoot.replace(/\\/g, "/");
  const rootPrefix = `${normalizedRootForMatch}/`;
  const rootLabel = normalizedRootForMatch.split("/").at(-1);
  const sourceForMatch = normalizedPhysical.toLocaleLowerCase();
  const rootForMatch = normalizedRootForMatch.toLocaleLowerCase();
  if (sourceForMatch === rootForMatch) return `${rootLabel}${archiveSuffix}`;
  if (sourceForMatch.startsWith(rootPrefix.toLocaleLowerCase())) return `${rootLabel}/${normalizedPhysical.slice(rootPrefix.length)}${archiveSuffix}`;
  return sourcePath;
}

function normalizePlaylistColumnContentHints(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const hints = Object.fromEntries(COLUMN_DEFS.flatMap((column) => {
    const sourceKey = playlistColumnContentHintKeys(column.id)
      .find((key) => typeof value[key] === "string");
    return sourceKey ? [[column.id, value[sourceKey]]] : [];
  }));
  return Object.keys(hints).length ? hints : null;
}

function playlistColumnValue(track, column, rowIndex = null) {
  if (column.id === "index") return rowIndex === null ? "" : rowIndex + 1;
  if (column.id === "favorite") return "";
  return column.id === "path" ? playlistDisplayPath(track) : (track[column.id] ?? "");
}

function longestDisplayedPlaylistPath(column) {
  const playlist = state.playlist;
  if (!column || !playlist.length) return "";
  const rootPath = String(state.rootPath || "");
  const cached = displayedPathHintCache.get(playlist);
  if (cached?.rootPath === rootPath) return cached.value;
  const value = playlist.reduce((longest, track) => {
    const candidate = String(playlistColumnValue(track, column));
    return candidate.length > longest.length ? candidate : longest;
  }, "");
  displayedPathHintCache.set(playlist, { rootPath, value });
  return value;
}

function isCatalogPlaylistProjection() {
  return state.catalogPlaylistColumnContentHints !== null
    && state.playlist.length > 0
    && state.playlist.every((track) => track.catalogRow === true);
}

function playlistSortRecords(playlist = state.playlist) {
  return playlist.map((track, naturalOrder) => ({
    id: String(track.id),
    naturalOrder,
    fileText: String(track.filename || ""),
    titleText: String(track.title || ""),
    gameText: String(track.game || ""),
    authorText: String(track.artist || ""),
    systemText: String(track.system || ""),
    yearText: String(track.year || ""),
    dumperText: String(track.dumper || ""),
    pathText: playlistDisplayPath(track),
    lengthMilliseconds: Math.max(0, Math.round((Number(track.basePlaybackSeconds) || 0) * 1000)),
    timestampMilliseconds: Number.isFinite(Number(track.timestampMilliseconds))
      ? Number(track.timestampMilliseconds)
      : null
  }));
}

async function applyProjectionPlaylistSort() {
  if (isCatalogPlaylistProjection()) return false;
  return applyPlaylistSortToCurrent();
}

function playlistSortSettings() {
  return {
    enabled: state.playlistSortEnabled,
    column: state.sortColumn,
    direction: state.sortDirection
  };
}

function samePlaylistSortSettings(left, right) {
  return left.enabled === right.enabled
    && left.column === right.column
    && left.direction === right.direction;
}

async function sortPlaylistCandidate(playlist, {
  title = state.playlistTitle,
  columnContentHints = state.catalogPlaylistColumnContentHints,
  sortSessionId = state.catalogPlaylistSortSessionId,
  shouldContinue = () => true
} = {}, attempt = 0) {
  if (!shouldContinue()) return null;
  const settings = playlistSortSettings();
  if (!settings.enabled || (settings.column === "timestamp" && !["Recent", "Favorites"].includes(title))) return playlist;

  const originalIDs = playlist.map((track) => String(track.id));
  const catalogProjection = columnContentHints !== null
    && playlist.length > 0
    && playlist.every((track) => track.catalogRow === true);
  let orderedIDs;
  if (catalogProjection && sortSessionId) {
    orderedIDs = await window.spcBoySB2.databasePlaylistSort({
      sessionId: sortSessionId,
      column: settings.column,
      direction: settings.direction,
      ids: originalIDs
    });
  } else {
    orderedIDs = await window.spcBoySB2.playlistProjectionSort({
      records: playlistSortRecords(playlist),
      frontendColumn: settings.column,
      direction: settings.direction
    });
  }

  if (!shouldContinue()) return null;
  if (!samePlaylistSortSettings(settings, playlistSortSettings())) {
    return attempt < 2
      ? sortPlaylistCandidate(playlist, { title, columnContentHints, sortSessionId, shouldContinue }, attempt + 1)
      : playlist;
  }
  if (!Array.isArray(orderedIDs)
      || orderedIDs.length !== originalIDs.length
      || new Set(orderedIDs.map(String)).size !== originalIDs.length) return playlist;
  const tracksByID = new Map(playlist.map((track) => [String(track.id), track]));
  const sorted = orderedIDs.map((id) => tracksByID.get(String(id)));
  return sorted.some((track) => !track) ? playlist : sorted;
}

async function applyPlaylistSortToCurrent() {
  const sourcePlaylist = state.playlist;
  const targetTabID = state.activePlaylistTabId;
  const generation = ++playlistSortGeneration;
  const sorted = await sortPlaylistCandidate(sourcePlaylist, {
    shouldContinue: () => generation === playlistSortGeneration
      && targetTabID === state.activePlaylistTabId
      && sourcePlaylist === state.playlist
  });
  if (generation !== playlistSortGeneration
      || targetTabID !== state.activePlaylistTabId
      || sourcePlaylist !== state.playlist
      || sorted === sourcePlaylist) return false;
  state.playlist = sorted;
  return true;
}

async function applyExplicitPlaylistSort() {
  return applyPlaylistSortToCurrent();
}

function closeColumnMenu() {
  columnMenu?.remove();
  columnMenu = null;
}

function showColumnMenu(event) {
  closeColumnMenu();
  columnMenu = document.createElement("div");
  columnMenu.className = "column-menu";
  columnMenu.addEventListener("click", (menuEvent) => menuEvent.stopPropagation());

  for (const column of allColumns()) {
    const label = document.createElement("label");
    label.className = "column-menu-item";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = state.columnVisibility[column.id];
    checkbox.addEventListener("change", () => {
      state.automaticallyHiddenColumns.delete(column.id);
      state.columnVisibility[column.id] = checkbox.checked;
      if (!Object.values(state.columnVisibility).some(Boolean)) {
        state.columnVisibility[column.id] = true;
        checkbox.checked = true;
      }
      persistSettings();
      // The visible set changes the required widths. Leave sizing invalidated
      // so the next playlist render measures every newly visible column.
      autoSizedPlaylistSignature = null;
      closeColumnMenu();
      renderPlaylistHeader();
      renderPlaylist();
    });
    label.append(checkbox, document.createTextNode(column.label));
    columnMenu.appendChild(label);
  }

  document.body.appendChild(columnMenu);
  document.addEventListener("click", closeColumnMenu, { once: true });
  const left = Math.min(event.clientX, window.innerWidth - columnMenu.offsetWidth - 8);
  const top = Math.min(event.clientY, window.innerHeight - columnMenu.offsetHeight - 8);
  columnMenu.style.left = `${Math.max(8, left)}px`;
  columnMenu.style.top = `${Math.max(8, top)}px`;
}

function beginColumnResize(event, columnId, header) {
  event.preventDefault();
  event.stopPropagation();
  refreshColumnMinimumWidths();
  const startX = event.clientX;
  const table = refs.playlistHeaderRow.closest("table");
  const tableWidth = table?.getBoundingClientRect().width || 0;
  const handle = event.currentTarget;
  if (!Number.isFinite(tableWidth) || tableWidth <= 0) {
    return;
  }
  const startWidth = state.columnWidths[columnId];
  const otherColumns = orderedColumns().filter((column) => column.id !== columnId);
  const minimumWidth = columnMinimumWidthPercent(columnId, tableWidth);
  const otherMinimumTotal = otherColumns.reduce(
    (sum, column) => sum + columnMinimumWidthPercent(column.id, tableWidth),
    0
  );
  const maximumWidth = Math.max(minimumWidth, Math.min(80, 100 - otherMinimumTotal));
  const pointerId = event.pointerId;
  const resizeCells = [...playlistRowsByTrackId.values()]
    .map((row) => row.querySelector(`[data-column-id="${CSS.escape(columnId)}"]`))
    .filter(Boolean);
  const resizeColumns = [refs.playlistHeaderTable, refs.playlistBodyTable]
    .map((playlistTable) => playlistTable?.querySelector(`col[data-column-id="${CSS.escape(columnId)}"]`))
    .filter(Boolean);
  let pendingClientX = startX;
  let moved = false;
  columnResizePointerId = pointerId;
  const activateResize = () => {
    if (moved) return;
    moved = true;
    document.body.classList.add("playlist-columns-resizing");
    try { handle?.setPointerCapture?.(pointerId); } catch {}
  };
  const applyResize = (clientX) => {
    const nextWidth = Math.min(
      maximumWidth,
      Math.max(minimumWidth, Math.min(80, startWidth + ((clientX - startX) / tableWidth) * 100))
    );
    state.columnWidths[columnId] = nextWidth;
    header.style.width = `${nextWidth}%`;
    for (const column of resizeColumns) column.style.width = `${nextWidth}%`;
    for (const cell of resizeCells) cell.style.width = `${nextWidth}%`;
  };
  const flushResize = (clientX) => {
    if (columnResizeFrame) window.cancelAnimationFrame(columnResizeFrame);
    columnResizeFrame = 0;
    pendingClientX = clientX;
    applyResize(clientX);
  };
  const onMove = (moveEvent) => {
    if (moveEvent.pointerId !== pointerId) return;
    pendingClientX = moveEvent.clientX;
    if (!moved) {
      if (Math.abs(pendingClientX - startX) < 3) return;
      activateResize();
    }
    if (columnResizeFrame) return;
    columnResizeFrame = window.requestAnimationFrame(() => {
      columnResizeFrame = 0;
      applyResize(pendingClientX);
    });
  };
  const finish = (finishEvent) => {
    if (finishEvent?.pointerId !== pointerId || columnResizePointerId !== pointerId) return;
    if (moved) {
      flushResize(finishEvent.type === "pointerup" && Number.isFinite(finishEvent.clientX) ? finishEvent.clientX : pendingClientX);
    }
    document.removeEventListener("pointermove", onMove);
    document.removeEventListener("pointerup", onUp);
    document.removeEventListener("pointercancel", finish);
    handle?.removeEventListener("lostpointercapture", finish);
    if (handle?.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
    columnResizePointerId = null;
    document.body.classList.remove("playlist-columns-resizing");
    if (moved) {
      const draggedWidth = state.columnWidths[columnId];
      redistributeOtherColumnWidths(otherColumns, 100 - draggedWidth, tableWidth);
      persistSettings();
      renderPlaylistHeader();
      syncPlaylistColumnWidths();
    }
  };
  const onUp = (upEvent) => finish(upEvent);
  document.addEventListener("pointermove", onMove);
  document.addEventListener("pointerup", onUp);
  document.addEventListener("pointercancel", finish);
  handle?.addEventListener("lostpointercapture", finish);
}

function columnContentWidth(columnId) {
  const header = refs.playlistHeaderRow.querySelector(`[data-column-id="${CSS.escape(columnId)}"]`);
  const column = COLUMN_DEFS.find((candidate) => candidate.id === columnId);
  if (!column) return 0;
  const headerLabel = header?.querySelector(".playlist-header-label");
  const headerStyle = getComputedStyle(headerLabel || header || refs.playlistHeaderTable);
  const renderedHeader = playlistColumnHeaderLabel(columnId);
  const headerWidth = measurePlaylistTextWidth(renderedHeader, headerStyle);

  const bodyCell = refs.playlistBody.querySelector(`[data-column-id="${CSS.escape(columnId)}"]`);
  const bodyStyle = getComputedStyle(bodyCell || refs.playlistBodyTable || refs.playlistBody);
  const sharedHint = playlistColumnContentHint(columnId);
  // Measure the exact path text rendered by this frontend. The shared catalog
  // hint contains source paths, which can differ from the root-relative path
  // shown in playlist cells.
  const pathValue = columnId === "path" ? longestDisplayedPlaylistPath(column) : null;
  if (pathValue !== null && pathValue && pathValue !== sharedHint) {
    state.catalogPlaylistColumnContentHints = {
      ...(state.catalogPlaylistColumnContentHints || {}),
      path: pathValue
    };
    const activeTab = findActivePlaylistTab();
    if (activeTab) {
      activeTab.catalogPlaylistColumnContentHints = state.catalogPlaylistColumnContentHints;
      persistPlaylistTabs();
    }
  }
  let contentWidth = 0;
  if (pathValue !== null) {
    contentWidth = measurePlaylistTextWidth(pathValue, bodyStyle);
  } else if (sharedHint !== undefined) {
    contentWidth = measurePlaylistTextWidth(sharedHint, bodyStyle);
    if (!hasMeaningfulColumnContent(sharedHint)) {
      for (let rowIndex = 0; rowIndex < state.playlist.length; rowIndex += 1) {
        const value = String(playlistColumnValue(state.playlist[rowIndex], column, rowIndex));
        if (hasMeaningfulColumnContent(value)) {
          contentWidth = Math.max(contentWidth, measurePlaylistTextWidth(value, bodyStyle));
        }
      }
    }
  } else {
    // Include every rendered value and the same typography used by the cells.
    contentWidth = window.SBPresentation.measureTexts(
      state.playlist.map((track, rowIndex) => playlistColumnValue(track, column, rowIndex)),
      bodyStyle
    );
  }
  const width = Math.max(
    headerWidth + columnHeaderHorizontalPad(header, headerStyle, 0),
    contentWidth + (bodyCell ? horizontalPadFromStyle(bodyStyle, playlistColumnHorizontalPadding()) : playlistColumnHorizontalPadding())
  ) + 1;
  return columnId === "favorite" || columnId === "index"
    ? Math.max(width, playlistColumnSquareMinimumWidth())
    : width;
}

function horizontalPadFromStyle(style, fallback = 0) {
  const left = parseFloat(style?.paddingLeft);
  const right = parseFloat(style?.paddingRight);
  if (Number.isFinite(left) && Number.isFinite(right)) return left + right;
  return fallback;
}

function columnHeaderHorizontalPad(th, labelStyle, fallback = 0) {
  return horizontalPadFromStyle(labelStyle, fallback) + (th ? horizontalPadFromStyle(getComputedStyle(th), 0) : 0);
}

function playlistColumnSquareMinimumWidth() {
  const headerCell = refs.playlistHeaderRow.querySelector("th");
  return headerCell?.getBoundingClientRect().height
    || refs.playlistHeaderRow.getBoundingClientRect().height
    || 0;
}

function playlistColumnHorizontalPadding() {
  const perSide = Number(state.playlistColumnSizing?.horizontalPaddingPerSide);
  return (Number.isFinite(perSide) ? Math.max(0, Math.min(16, perSide)) : 4) * 2;
}

function columnHeaderContentWidth(columnId) {
  refreshColumnMinimumWidths();
  return columnMinimumWidths.get(columnId) || 0;
}

function refreshColumnMinimumWidths(columns = orderedColumns()) {
  const styleSource = refs.playlistHeaderRow.querySelector(".playlist-header-label") || refs.playlistHeaderTable;
  const style = getComputedStyle(styleSource);
  const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const padding = playlistColumnHorizontalPadding();
  const labels = columns.map((column) => {
    const th = refs.playlistHeaderRow.querySelector(`[data-column-id="${CSS.escape(column.id)}"]`);
    const labelEl = th?.querySelector(".playlist-header-label");
    const pad = labelEl ? columnHeaderHorizontalPad(th, getComputedStyle(labelEl), padding) : padding;
    return [column.id, playlistColumnHeaderLabel(column.id), pad];
  });
  const signature = JSON.stringify([font, style.letterSpacing, style.fontVariantNumeric, padding, labels]);
  if (signature === columnMinimumWidthsSignature) return;
  columnMinimumWidths = new Map(labels.map(([columnId, label, pad]) => [
    columnId,
    measurePlaylistTextWidth(label, style) + pad + 1
  ]));
  columnMinimumWidthsSignature = signature;
}

function playlistColumnHeaderLabel(columnId) {
  const column = COLUMN_DEFS.find((candidate) => candidate.id === columnId);
  if (!column) return "";
  const sortMarker = state.playlistSortEnabled && state.sortColumn === columnId
    ? state.sortDirection === "ascending" ? " ▲" : " ▼"
    : "";
  const label = columnId === "timestamp" && state.playlistTitle === "Favorites"
    ? "Added"
    : columnId === "timestamp" && state.playlistTitle === "Recent"
      ? "Played"
      : column.label;
  return `${label}${sortMarker}`;
}

function columnMinimumWidthPixels(columnId) {
  return columnMinimumWidths.get(columnId) || columnHeaderContentWidth(columnId);
}

function columnMinimumWidthPercent(columnId, tableWidth) {
  if (!Number.isFinite(tableWidth) || tableWidth <= 0) return 0;
  return Math.min(80, (columnMinimumWidthPixels(columnId) / tableWidth) * 100);
}

function applyColumnMinimumWidths(columns = orderedColumns()) {
  refreshColumnMinimumWidths(columns);
  const tableWidth = refs.playlistHeaderTable?.getBoundingClientRect().width || 0;
  for (const column of columns) {
    state.columnWidths[column.id] = Math.max(
      Number(state.columnWidths[column.id]) || 0,
      columnMinimumWidthPercent(column.id, tableWidth)
    );
  }
}

function redistributeOtherColumnWidths(columns, targetTotal, tableWidth) {
  if (!columns.length) return;
  const minimums = columns.map((column) => columnMinimumWidthPercent(column.id, tableWidth));
  const minimumTotal = minimums.reduce((sum, width) => sum + width, 0);
  const total = Math.max(minimumTotal, targetTotal);
  const existingExtras = columns.map((column, index) => Math.max(0, state.columnWidths[column.id] - minimums[index]));
  const existingExtraTotal = existingExtras.reduce((sum, width) => sum + width, 0);
  const extraTotal = Math.max(0, total - minimumTotal);
  columns.forEach((column, index) => {
    const share = existingExtraTotal > 0
      ? existingExtras[index] / existingExtraTotal
      : 1 / columns.length;
    state.columnWidths[column.id] = minimums[index] + extraTotal * share;
  });
}

function autoSizeColumns({ persist = true } = {}) {
  const columns = orderedColumns();
  if (!columns.length || !state.playlist.length) return;
  const preferredWidths = columns.map((column) => columnContentWidth(column.id));
  const contentWidth = preferredWidths.reduce((sum, width) => sum + width, 0);
  if (!contentWidth) return;
  const table = refs.playlistHeaderTable;
  const availableWidth = refs.playlistScrollWrap?.clientWidth || table.clientWidth || contentWidth;
  const fittedTotalWidth = contentWidth;
  const width = `${fittedTotalWidth}px`;
  [refs.playlistHeaderTable, refs.playlistBodyTable].forEach((playlistTable) => {
    playlistTable.style.width = width;
    playlistTable.style.minWidth = width;
  });
  columns.forEach((column, index) => {
    state.columnWidths[column.id] = (preferredWidths[index] / fittedTotalWidth) * 100;
  });
  applyColumnMinimumWidths(columns);
  lastPlaylistAutoSizeAvailableWidth = availableWidth;
  if (persist) persistSettings();
}

function schedulePlaylistColumnAutoSize() {
  if (playlistColumnAutoSizeFrame
      || !state.columnAutoSize
      || !state.playlist.length
      || isGalleryActive()
      || columnResizePointerId !== null) return;
  playlistColumnAutoSizeFrame = window.requestAnimationFrame(() => {
    playlistColumnAutoSizeFrame = 0;
    const availableWidth = refs.playlistScrollWrap?.clientWidth || 0;
    if (!availableWidth || Math.abs(availableWidth - lastPlaylistAutoSizeAvailableWidth) < 1) return;
    autoSizeColumns({ persist: false });
    renderPlaylistHeader();
  });
}

function autoSizeColumn(columnId) {
  if (!state.playlist.length || !state.columnVisibility[columnId]) return;
  autoSizeColumns();
  renderPlaylistHeader();
}

function renderPlaylistHeader() {
  if (!columnDragController) columnDragController = window.SBPresentation.columns(refs.playlistHeaderRow, {
    selector: 'th[data-column-id]', key: cell => cell.dataset.columnId,
    preview(order) {
      state.columnOrder = window.SBPresentation.mergeOrder(state.columnOrder, order);
      for (const row of playlistRowsByTrackId.values()) {
        for (const id of order) {
          const cell = row.querySelector(`[data-column-id="${CSS.escape(id)}"]`);
          if (cell) row.append(cell);
        }
      }
      syncPlaylistColumnWidths();
    },
    commit() { persistSettings(); }
  });
  updateAutomaticColumnVisibility();
  const columns = orderedColumns();
  applyColumnMinimumWidths(columns);
  refs.playlistHeaderRow.innerHTML = "";

  for (const column of columns) {
    const canSortColumn = column.sortable !== false
      && (column.id !== "timestamp" || ["Recent", "Favorites"].includes(state.playlistTitle));
    const th = document.createElement("th");
    th.dataset.columnId = column.id;
    th.draggable = column.id !== "favorite";
    th.tabIndex = 0;
    th.className = column.className || "";
    th.style.width = `${state.columnWidths[column.id]}%`;
    th.style.minWidth = `${columnMinimumWidthPixels(column.id)}px`;
    const headerText = playlistColumnHeaderLabel(column.id).replace(/ [▲▼]$/, "");
    th.title = canSortColumn ? `Sort by ${headerText}` : (column.id === "index" ? "Line number" : headerText);

    const label = document.createElement("span");
    label.className = "playlist-header-label toolbar-heading toolbar-control";
    if (column.id === 'favorite') {
      label.innerHTML = '<svg class="ui-icon playlist-favorite-heading" aria-hidden="true"><use href="#icon-star"></use></svg>';
      label.setAttribute('aria-label', 'Favorites');
    } else label.textContent = headerText;
    if (state.playlistSortEnabled && state.sortColumn === column.id) {
      label.textContent += state.sortDirection === "ascending" ? " ▲" : " ▼";
    }
    th.appendChild(label);

    const resizeHandle = document.createElement("span");
    resizeHandle.className = "column-resize-handle";
    resizeHandle.addEventListener("pointerdown", (event) => beginColumnResize(event, column.id, th));
    resizeHandle.addEventListener("dblclick", (event) => {
      event.preventDefault();
      event.stopPropagation();
      autoSizeColumn(column.id);
    });
    th.appendChild(resizeHandle);

    if (canSortColumn) th.addEventListener("click", async (event) => {
      if (event.target === resizeHandle || columnResizePointerId !== null || columnDragController?.recentlyDragged()) return;
      if (state.playlistSortEnabled && state.sortColumn === column.id) {
        state.sortDirection = state.sortDirection === "ascending" ? "descending" : "ascending";
      } else {
        state.playlistSortEnabled = true;
        state.sortColumn = column.id;
        state.sortDirection = "ascending";
      }
      persistSettings();
      await applyExplicitPlaylistSort();
      renderPlaylistHeader();
      renderPlaylist({ sort: false });
    });

    th.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      showColumnMenu(event);
    });

    refs.playlistHeaderRow.appendChild(th);
  }
  syncPlaylistColumnWidths();
}

function renderPlaylistCell(track, column, rowIndex) {
  const td = document.createElement("td");
  td.className = column.className || "";
  td.dataset.columnId = column.id;
  td.style.width = `${state.columnWidths[column.id]}%`;
  td.style.minWidth = `${columnMinimumWidthPixels(column.id)}px`;
  if (column.id === "favorite") {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "favorite-toggle";
    const favorite = isFavoritePresentation(track);
    button.title = favorite ? "Remove from Favorites" : "Add to Favorites";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", favorite ? "true" : "false");
    button.classList.toggle("is-favorite", favorite);
    button.innerHTML = `<svg class="ui-icon" aria-hidden="true"><use href="#icon-star"></use></svg>`;
    button.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      await toggleFavorites([track]);
      renderSidebar();
      renderPlaylist();
    });
    td.appendChild(button);
  } else {
    td.textContent = String(playlistColumnValue(track, column, rowIndex));
  }
  return td;
}

function playlistAutoSizeSignature() {
  const columns = orderedColumns();
  const firstID = state.playlist[0]?.id || "";
  const lastID = state.playlist.at(-1)?.id || "";
  const headerLabel = refs.playlistHeaderRow.querySelector(".playlist-header-label")
    || refs.playlistHeaderTable;
  const headerStyle = getComputedStyle(headerLabel);
  const bodyStyle = getComputedStyle(refs.playlistBodyTable);
  const longestPath = columns.some((column) => column.id === "path")
    ? longestDisplayedPlaylistPath(COLUMN_DEFS.find((column) => column.id === "path"))
    : "";
  return JSON.stringify([
    columns.map((column) => [column.id, playlistColumnHeaderLabel(column.id)]),
    state.playlist.length,
    firstID,
    lastID,
    state.rootPath || "",
    longestPath,
    [headerStyle.fontFamily, headerStyle.fontSize, headerStyle.fontWeight, headerStyle.letterSpacing],
    [bodyStyle.fontFamily, bodyStyle.fontSize, bodyStyle.fontWeight, bodyStyle.letterSpacing],
    playlistColumnHorizontalPadding(),
    state.catalogPlaylistColumnContentHints || null
  ]);
}

const playlistSelectionSets = new WeakMap();
function playlistSelectedIDs() {
  const ids = state.selectedTrackIds;
  let selected = playlistSelectionSets.get(ids);
  if (!selected) { selected = new Set(ids); playlistSelectionSets.set(ids, selected); }
  return selected;
}

function updatePlaylistMarquee() {
  const gesture = playlistMarqueeGesture;
  if (!gesture?.active) return;
  const wrapRect = refs.playlistBodyWrap.getBoundingClientRect();
  const left = Math.min(gesture.startX, gesture.currentX);
  const right = Math.max(gesture.startX, gesture.currentX);
  const top = Math.min(gesture.startY, gesture.currentY);
  const bottom = Math.max(gesture.startY, gesture.currentY);
  const marquee = refs.playlistMarquee;
  marquee.classList.remove("is-hidden");
  marquee.style.left = `${left - wrapRect.left + refs.playlistBodyWrap.scrollLeft}px`;
  marquee.style.top = `${top - wrapRect.top + refs.playlistBodyWrap.scrollTop}px`;
  marquee.style.width = `${Math.max(1, right - left)}px`;
  marquee.style.height = `${Math.max(1, bottom - top)}px`;

  const rows = [...refs.playlistBody.querySelectorAll(".playlist-row")];
  const selectedIDs = new Set(gesture.baseSelection);
  const intersectingRows = [];
  for (const row of rows) {
    const rect = row.getBoundingClientRect();
    const intersects = rect.right >= left && rect.left <= right && rect.bottom >= top && rect.top <= bottom;
    if (!intersects) continue;
    selectedIDs.add(row.dataset.trackId);
    gesture.intersectedIDs.add(row.dataset.trackId);
    intersectingRows.push(row);
  }
  if (gesture.didAutoScroll) {
    for (const id of gesture.intersectedIDs) selectedIDs.add(id);
  }
  const orderedVisibleIDs = gesture.didAutoScroll
    ? [...selectedIDs]
    : rows.map((row) => row.dataset.trackId).filter((id) => selectedIDs.has(id));
  const visibleIDSet = new Set(rows.map((row) => row.dataset.trackId));
  const hiddenBaseIDs = [...selectedIDs].filter((id) => !visibleIDSet.has(id));
  state.selectedTrackIds = [...hiddenBaseIDs, ...orderedVisibleIDs.filter((id) => visibleIDSet.has(id))];
  state.selectedTrackId = intersectingRows.at(-1)?.dataset.trackId
    || [...gesture.intersectedIDs].at(-1)
    || orderedVisibleIDs.at(-1)
    || hiddenBaseIDs.at(-1)
    || null;
  state.playlistSelectionAnchorId = gesture.anchorTrackId
    || intersectingRows[0]?.dataset.trackId
    || state.selectedTrackId;
  lastPlaylistSelectionID = state.selectedTrackId;

  for (const [id, row] of playlistRowsByTrackId) updatePlaylistRowState(row, id);
  selectedPlaylistRow = state.selectedTrackId ? playlistRowsByTrackId.get(state.selectedTrackId) || null : null;
  if (isAvailableInteractionTarget(selectedPlaylistRow)) selectInteractionTarget(selectedPlaylistRow);
  if (selectedPlaylistRow) schedulePlaylistSelectionIndicator();
  else hideSelectionIndicator(refs.playlistSelectionIndicator);
}

function startPlaylistMarquee(event) {
  if (event.button !== 0 || !event.isPrimary || state.optionsOpen) return;
  if (!refs.playlistBodyWrap.contains(event.target)) return;
  if (event.target.closest("button, input, select, a, [contenteditable=true]")) return;
  const row = event.target.closest(".playlist-row");
  playlistMarqueeGesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    currentX: event.clientX,
    currentY: event.clientY,
    anchorTrackId: row?.dataset.trackId || null,
    baseSelection: event.metaKey || event.ctrlKey ? new Set(state.selectedTrackIds) : new Set(),
    intersectedIDs: new Set(),
    didAutoScroll: false,
    active: false
  };
}

function schedulePlaylistMarqueeAutoScroll() {
  playlistMarqueeScrollFrame = 0;
  const gesture = playlistMarqueeGesture;
  if (!gesture?.active) return;
  const rect = refs.playlistBodyWrap.getBoundingClientRect();
  const edge = Math.min(48, Math.max(24, rect.height * 0.12));
  let delta = 0;
  if (gesture.currentY < rect.top + edge) {
    delta = -Math.max(3, Math.min(24, Math.round((rect.top + edge - gesture.currentY) * 0.45)));
  } else if (gesture.currentY > rect.bottom - edge) {
    delta = Math.max(3, Math.min(24, Math.round((gesture.currentY - (rect.bottom - edge)) * 0.45)));
  }
  if (delta) {
    const previousScrollTop = refs.playlistBodyWrap.scrollTop;
    refs.playlistBodyWrap.scrollTop += delta;
    if (refs.playlistBodyWrap.scrollTop !== previousScrollTop) {
      gesture.didAutoScroll = true;
      updatePlaylistMarquee();
    }
  }
  playlistMarqueeScrollFrame = window.requestAnimationFrame(schedulePlaylistMarqueeAutoScroll);
}

function movePlaylistMarquee(event) {
  const gesture = playlistMarqueeGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  gesture.currentX = event.clientX;
  gesture.currentY = event.clientY;
  if (!gesture.active && Math.hypot(gesture.currentX - gesture.startX, gesture.currentY - gesture.startY) < 4) return;
  if (!gesture.active) {
    gesture.active = true;
    document.body.classList.add("is-playlist-marquee-selecting");
    refs.playlistBodyWrap.setPointerCapture?.(event.pointerId);
    playlistMarqueeScrollFrame = window.requestAnimationFrame(schedulePlaylistMarqueeAutoScroll);
  }
  event.preventDefault();
  updatePlaylistMarquee();
}

function finishPlaylistMarquee(event) {
  const gesture = playlistMarqueeGesture;
  if (!gesture || gesture.pointerId !== event.pointerId) return;
  playlistMarqueeGesture = null;
  if (playlistMarqueeScrollFrame) window.cancelAnimationFrame(playlistMarqueeScrollFrame);
  playlistMarqueeScrollFrame = 0;
  document.body.classList.remove("is-playlist-marquee-selecting");
  refs.playlistMarquee.classList.add("is-hidden");
  if (!gesture.active) return;
  playlistMarqueeSuppressClick = true;
  window.setTimeout(() => { playlistMarqueeSuppressClick = false; }, 0);
  persistPlaylistTabs();
  uiApp.playback.updateTimingSummary();
  event.preventDefault();
}

refs.playlistBodyWrap.addEventListener("pointerdown", startPlaylistMarquee);
document.addEventListener("pointermove", movePlaylistMarquee, { passive: false });
document.addEventListener("pointerup", finishPlaylistMarquee);
document.addEventListener("pointercancel", finishPlaylistMarquee);

function updatePlaylistRowState(row, trackId) {
  if (!row) return;
  row.classList.toggle("is-selected", playlistSelectedIDs().has(trackId));
  const isCurrent = state.activePlaylistTabId === state.playbackTabId && state.currentTrackId === trackId;
  row.classList.toggle("is-current", isCurrent);
  if (isCurrent) row.setAttribute("aria-current", "true");
  else row.removeAttribute("aria-current");
}

function selectPlaylistTrack(trackId, { focus = false, extend = false, range = false } = {}) {
  const track = state.playlist.find((entry) => entry.id === trackId);
  if (!track) return null;

  const selection = window.SB2PlaylistController.reduceSelection({
    playlist: state.playlist,
    selectedIds: state.selectedTrackIds,
    anchorId: state.playlistSelectionAnchorId
  }, trackId, { extend, range });
  if (!selection) return null;
  state.selectedTrackIds = selection.selectedIds;
  state.selectedTrackId = selection.primaryId;
  state.playlistSelectionAnchorId = selection.anchorId;
  lastPlaylistSelectionID = selection.primaryId;
  // Playlist selection belongs to playlist-tab state. Saving all frontend
  // settings here broadcasts a settings refresh, whose renderAll() rebuilds
  // this table while a pointer click is still being dispatched.
  persistPlaylistTabs();

  if (focus && playlistUsesVirtualRows() && !playlistRowsByTrackId.has(track.id)) {
    const trackIndex = state.playlist.findIndex((entry) => entry.id === track.id);
    refs.playlistBodyWrap.scrollTop = Math.max(
      0,
      trackIndex * playlistVirtualRowHeight - (refs.playlistBodyWrap.clientHeight / 2)
    );
    renderPlaylist({ sort: false });
  }

  for (const [id, row] of playlistRowsByTrackId) updatePlaylistRowState(row, id);
  const primaryRow = selection.primaryId ? playlistRowsByTrackId.get(selection.primaryId) || null : null;
  const clickedRow = playlistRowsByTrackId.get(track.id) || null;
  selectedPlaylistRow = primaryRow;
  if (isAvailableInteractionTarget(primaryRow)) selectInteractionTarget(primaryRow);
  schedulePlaylistSelectionIndicator();
  if (focus) clickedRow?.focus({ preventScroll: true });
  return track;
}

function refreshPlaylistPlaybackState() {
  for (const [id, row] of playlistRowsByTrackId) updatePlaylistRowState(row, id);

  currentPlaylistRow?.classList.remove("is-current");
  const nextCurrentRow = state.activePlaylistTabId === state.playbackTabId && state.currentTrackId
    ? playlistRowsByTrackId.get(state.currentTrackId) || null
    : null;
  nextCurrentRow?.classList.add("is-current");
  currentPlaylistRow = nextCurrentRow;
}

function refreshPlaylistRow(trackId) {
  const track = state.playlist.find((entry) => entry.id === trackId);
  const rowIndex = state.playlist.findIndex((entry) => entry.id === trackId);
  const row = playlistRowsByTrackId.get(trackId);
  if (!track || !row) return false;

  row.setAttribute("aria-label", `${track.title || track.filename || "Track"}`);
  for (const column of orderedColumns()) {
    const cell = row.querySelector(`[data-column-id="${CSS.escape(column.id)}"]`);
    if (!cell) return false;
    if (column.id === "favorite") {
      const button = cell.querySelector("button");
      if (button) {
        const favorite = isFavoritePresentation(track);
        button.classList.toggle("is-favorite", favorite);
        button.title = favorite ? "Remove from Favorites" : "Add to Favorites";
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", favorite ? "true" : "false");
      }
    } else {
      cell.textContent = String(playlistColumnValue(track, column, rowIndex));
    }
    cell.style.width = `${state.columnWidths[column.id]}%`;
  }
  updatePlaylistRowState(row, trackId);
  return true;
}

function refreshPlaylistFavoriteRows() {
  const tracksByID = new Map(state.playlist.map((track) => [track.id, track]));
  for (const [trackId, row] of playlistRowsByTrackId) {
    const track = tracksByID.get(trackId);
    const button = row.querySelector('[data-column-id="favorite"] button');
    if (!track || !button) continue;
    const favorite = isFavoritePresentation(track);
    button.classList.toggle("is-favorite", favorite);
    button.title = favorite ? "Remove from Favorites" : "Add to Favorites";
    button.setAttribute("aria-label", button.title);
    button.setAttribute("aria-pressed", favorite ? "true" : "false");
  }
}

function playlistSortDependsOnMetadata() {
  return !isCatalogPlaylistProjection()
    && state.playlistSortEnabled
    && ["title", "game", "artist", "system", "year", "dumper", "lengthLabel"].includes(state.sortColumn);
}

function syncPlaylistTableColumnGroups(columns) {
  for (const table of [refs.playlistHeaderTable, refs.playlistBodyTable]) {
    if (!table) continue;
    let group = [...table.children].find((child) => child.tagName === "COLGROUP");
    if (!group) {
      group = document.createElement("colgroup");
      table.insertBefore(group, table.firstElementChild);
    }
    const currentColumns = [...group.children];
    if (currentColumns.length !== columns.length
        || currentColumns.some((column, index) => column.dataset.columnId !== columns[index]?.id)) {
      group.replaceChildren(...columns.map((column) => {
        const element = document.createElement("col");
        element.dataset.columnId = column.id;
        return element;
      }));
    }
    for (const column of columns) {
      const element = group.querySelector(`col[data-column-id="${CSS.escape(column.id)}"]`);
      if (element) element.style.width = `${state.columnWidths[column.id]}%`;
    }
  }
}

function syncPlaylistColumnWidths() {
  const columns = orderedColumns();
  syncPlaylistTableColumnGroups(columns);
  for (const column of columns) {
    const header = refs.playlistHeaderRow.querySelector(`[data-column-id="${CSS.escape(column.id)}"]`);
    if (header) {
      header.style.width = `${state.columnWidths[column.id]}%`;
      header.style.minWidth = `${columnMinimumWidthPixels(column.id)}px`;
    }
  }
  for (const row of playlistRowsByTrackId.values()) {
    for (const column of orderedColumns()) {
      const cell = row.querySelector(`[data-column-id="${CSS.escape(column.id)}"]`);
      if (cell) {
        cell.style.width = `${state.columnWidths[column.id]}%`;
        cell.style.minWidth = `${columnMinimumWidthPixels(column.id)}px`;
      }
    }
  }
}

function createPlaylistRow(track, rowIndex) {
  const row = document.createElement("tr");
  row.dataset.trackId = track.id;
  row.dataset.playlistIndex = String(rowIndex);
  row.tabIndex = 0;
  row.setAttribute("aria-label", `${track.title || track.filename || "Track"}`);
  const isCurrent = state.activePlaylistTabId === state.playbackTabId && state.currentTrackId === track.id;
  row.className = `playlist-row${playlistSelectedIDs().has(track.id) ? " is-selected" : ""}${isCurrent ? " is-current" : ""}`;
  if (isCurrent) row.setAttribute("aria-current", "true");

  for (const column of orderedColumns()) {
    row.appendChild(renderPlaylistCell(track, column, rowIndex));
  }

  row.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    // Pointer selection stays focus-neutral because WebKit can scroll a row
    // during focus; keyboard navigation focuses explicitly with preventScroll.
    event.preventDefault();
  });

  row.addEventListener("click", (event) => {
    if (!row.isConnected || row.dataset.trackId !== track.id) return;
    if (playlistMarqueeSuppressClick) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.target?.closest?.("button, input, select, a, [contenteditable=true]")) return;
    const selectedTrack = selectPlaylistTrack(track.id, {
      extend: event.metaKey || event.ctrlKey,
      range: event.shiftKey
    });
    if (!selectedTrack) return;
    uiApp.playback.updateTimingSummary();
    if (state.playlistLinkMode && !event.metaKey && !event.ctrlKey && !event.shiftKey && event.detail <= 1) {
      playVisibleTrack(track.id, 0).catch((error) => {
        console.error(error);
      });
    }
  });

  row.addEventListener("dblclick", () => {
    if (!row.isConnected || row.dataset.trackId !== track.id) return;
    if (state.playlistLinkMode) return;
    playVisibleTrack(track.id, 0).catch((error) => {
      console.error(error);
    });
  });

  row.addEventListener("contextmenu", (event) => {
    showContextMenu(event, [["Export AAC", async () => {
      await uiApp.playback.exportTrackAsAAC(track);
    }]]);
  });

  row.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    if (!row.isConnected || row.dataset.trackId !== track.id) return;
    if (event.target !== row && event.target?.closest?.("button, input, select, a, [contenteditable=true]")) return;
    event.preventDefault();
    event.stopPropagation();
    // Pointer selection deliberately leaves DOM focus alone. Enter follows
    // the logical playlist selection, which may differ from an older focused row.
    const selectedTrack = uiApp.selectedTrack();
    if (!selectedTrack) return;
    playVisibleTrack(selectedTrack.id, 0).catch((error) => {
      console.error(error);
    });
  });

  return row;
}

function appendPlaylistRowsInBatches(generation, startIndex = 0, endIndex = state.playlist.length, spacers = null, { synchronous = false } = {}) {
  let rowIndex = startIndex;
  const appendBatch = () => {
    if (generation !== playlistRenderGeneration) return;
    const fragment = document.createDocumentFragment();
    if (rowIndex === startIndex && spacers?.top > 0) {
      fragment.appendChild(makePlaylistVirtualSpacer(spacers.top, "top"));
    }
    const startedAt = performance.now();
    while (rowIndex < endIndex && (synchronous || performance.now() - startedAt < 8)) {
      const track = state.playlist[rowIndex];
      const row = createPlaylistRow(track, rowIndex);
      playlistRowsByTrackId.set(track.id, row);
      if (state.selectedTrackId === track.id) selectedPlaylistRow = row;
      if (state.activePlaylistTabId === state.playbackTabId && state.currentTrackId === track.id) currentPlaylistRow = row;

      fragment.appendChild(row);
      rowIndex += 1;
    }
    refs.playlistBody.appendChild(fragment);
    if (rowIndex < endIndex) {
      window.requestAnimationFrame(appendBatch);
    } else {
      if (spacers?.bottom > 0) refs.playlistBody.appendChild(makePlaylistVirtualSpacer(spacers.bottom, "bottom"));
      if (selectedPlaylistRow && state.selectedTrackId && !isAvailableInteractionTarget(hoveredInteractionTarget)) {
        selectedInteractionTarget = selectedPlaylistRow;
        positionInteractionIndicator(selectedPlaylistRow);
      }
      schedulePlaylistSelectionIndicator();
      measurePlaylistRowHeight();
    }
  };
  if (synchronous) appendBatch();
  else window.requestAnimationFrame(appendBatch);
}

function renderPlaylist({ sort = true, persistTab = true } = {}) {
  if (isGalleryActive()) {
    refs.playlistScrollWrap?.classList.add("is-hidden");
    refs.galleryView?.classList.remove("is-hidden");
    if (persistTab && findActivePlaylistTab()) persistPlaylistTabs();
    updateSB2Titlebar();
    renderGalleryView();
    return;
  }
  refs.galleryView?.classList.add("is-hidden");
  refs.playlistScrollWrap?.classList.remove("is-hidden");
  // Capture before clearing the table: WebKit clamps scrollTop to zero while
  // its tbody is empty, so reading it after replacement loses the user's row.
  const preservedScrollTop = Math.max(0, Number(refs.playlistBodyWrap?.scrollTop) || 0);
  if (persistTab && findActivePlaylistTab()) persistPlaylistTabs();
  const previousVisibleColumnIDs = orderedColumns().map((column) => column.id);
  updateAutomaticColumnVisibility();
  const visibleColumnIDs = orderedColumns().map((column) => column.id);
  if (previousVisibleColumnIDs.length !== visibleColumnIDs.length
      || previousVisibleColumnIDs.some((columnId, index) => columnId !== visibleColumnIDs[index])) {
    renderPlaylistHeader();
  }
  applyColumnMinimumWidths();
  playlistRenderGeneration += 1;
  const generation = playlistRenderGeneration;
  if (!state.selectedTrackIds.length && state.selectedTrackId) {
    state.selectedTrackIds = [state.selectedTrackId];
  }
  const playlistIDs = new Set(state.playlist.map((track) => track.id));
  state.selectedTrackIds = state.selectedTrackIds.filter((id) => playlistIDs.has(id));
  if (state.selectedTrackId && (!playlistIDs.has(state.selectedTrackId) || !state.selectedTrackIds.includes(state.selectedTrackId))) {
    state.selectedTrackId = state.selectedTrackIds.at(-1) || null;
  }
  if (!state.selectedTrackId && state.selectedTrackIds.length) state.selectedTrackId = state.selectedTrackIds.at(-1) || null;
  const virtualized = playlistUsesVirtualRows();
  refs.playlistBody.innerHTML = "";
  playlistRowsByTrackId.clear();
  selectedPlaylistRow = null;
  currentPlaylistRow = null;
  if (sort && state.playlistSortEnabled && !isCatalogPlaylistProjection()) {
    void applyProjectionPlaylistSort()
      .then((didSort) => { if (didSort) renderPlaylist({ sort: false }); })
      .catch((error) => console.error(error));
  }
  // Catalog hints cover full projections; playlists without hints are measured
  // from their complete in-memory content without mounting every row.
  const playlistSignature = playlistAutoSizeSignature();
  const shouldAutoSize = columnResizePointerId === null
    && state.columnAutoSize
    && playlistSignature !== autoSizedPlaylistSignature;

  if (state.playlist.length === 0) {
    const row = document.createElement("tr");
    row.innerHTML = `<td colspan="${Math.max(1, orderedColumns().length)}" class="empty-row"></td>`;
    refs.playlistBody.appendChild(row);
    return;
  }

  if (shouldAutoSize) {
    autoSizedPlaylistSignature = playlistSignature;
    autoSizeColumns();
    syncPlaylistColumnWidths();
  }
  if (!virtualized) {
    // Small lists are cheaper to restore synchronously than to let batched
    // insertion clamp the scroller between animation frames.
    appendPlaylistRowsInBatches(generation, 0, state.playlist.length, null, { synchronous: true });
    if (refs.playlistBodyWrap) refs.playlistBodyWrap.scrollTop = preservedScrollTop;
    return;
  }

  renderPlaylistViewport({ scrollTop: preservedScrollTop, preserveRows: false });
}

function renderPlaylistViewport({ scrollTop = refs.playlistBodyWrap?.scrollTop || 0, preserveRows = true } = {}) {
  if (isGalleryActive() || !playlistUsesVirtualRows()) return;
  const viewportHeight = refs.playlistBodyWrap?.clientHeight || (playlistVirtualRowHeight * 24);
  const first = Math.max(0, Math.floor(scrollTop / playlistVirtualRowHeight) - PLAYLIST_VIRTUAL_OVERSCAN);
  const last = Math.min(state.playlist.length,
    Math.ceil((scrollTop + viewportHeight) / playlistVirtualRowHeight) + PLAYLIST_VIRTUAL_OVERSCAN);
  if (preserveRows) reconcilePlaylistVirtualRows(first, last);
  else appendPlaylistRowsInBatches(playlistRenderGeneration, first, last, {
    top: first * playlistVirtualRowHeight,
    bottom: (state.playlist.length - last) * playlistVirtualRowHeight
  }, { synchronous: true });
  if (refs.playlistBodyWrap) refs.playlistBodyWrap.scrollTop = scrollTop;
}

function scheduleMetadataRefresh(trackId) {
  if (trackId) metadataRefreshTrackIds.add(trackId);
  if (metadataRefreshFrame) {
    return;
  }

  metadataRefreshFrame = window.requestAnimationFrame(() => {
    metadataRefreshFrame = 0;
    const trackIds = [...metadataRefreshTrackIds];
    metadataRefreshTrackIds.clear();
    const mustReorder = playlistSortDependsOnMetadata();
    const previousAutomaticallyHidden = [...state.automaticallyHiddenColumns].join("\u0001");
    updateAutomaticColumnVisibility();
    const automaticVisibilityChanged = previousAutomaticallyHidden
      !== [...state.automaticallyHiddenColumns].join("\u0001");
    if (mustReorder || automaticVisibilityChanged || trackIds.some((id) => !refreshPlaylistRow(id))) {
      renderPlaylist();
    } else if (columnResizePointerId === null && state.columnAutoSize && trackIds.length) {
      autoSizedPlaylistSignature = playlistAutoSizeSignature();
      autoSizeColumns();
      renderPlaylistHeader();
      syncPlaylistColumnWidths();
    }
    uiApp.playback.updateTimingSummary();
  });
}

function applyUISettings() {
  const rootStyle = document.documentElement.style;
  rootStyle.setProperty("--ui-font-size-pt", String(state.uiChromeFontSizePt ?? state.uiFontSizePt));
  rootStyle.setProperty("--app-font-family", state.uiChromeMonospace ? "var(--mono-font-family)" : "var(--ui-font-family)");
  rootStyle.setProperty("--content-font-size-pt", String(state.contentFontSizePt));
  rootStyle.setProperty("--sidebar-text-color", state.sidebarTextColor);
  rootStyle.setProperty("--sidebar-font-family", state.contentMonospace || state.sidebarMonospace ? "var(--mono-font-family)" : "var(--ui-font-family)");
  rootStyle.setProperty("--playlist-text-color", state.playlistTextColor);
  rootStyle.setProperty("--playlist-header-text-color", state.playlistHeaderTextColor);
  rootStyle.setProperty("--playlist-font-family", state.contentMonospace || state.playlistMonospace ? "var(--mono-font-family)" : "var(--ui-font-family)");
  rootStyle.setProperty("--playlist-header-font-weight", state.playlistHeaderBold ? "700" : "400");
  rootStyle.setProperty("--sidebar-width-percent", String(state.sidebarWidthPercent));
  rootStyle.setProperty("--accent", state.accentColor);
  rootStyle.setProperty("--bg-chrome", state.uiChromePrimaryColor ?? state.uiChromeColor);
  rootStyle.setProperty("--bg-panel", state.uiChromeSecondaryColor ?? "rgb(40 40 40)");
  rootStyle.setProperty("--bg-subpanel", state.uiChromeSecondaryColor ?? "rgb(40 40 40)");
  rootStyle.setProperty("--bg-sidebar", state.uiChromePaneColor ?? "rgb(20 20 20)");
  rootStyle.setProperty("--bg-hover", state.uiChromeHoverColor ?? "rgb(50 50 50)");
  rootStyle.setProperty("--line", state.uiChromeDividerColor ?? "rgb(40 40 40)");
  rootStyle.setProperty("--item-spacing-px", `${state.uiItemSpacingPx}px`);
  rootStyle.setProperty("--sb-options-column-min-width", `${state.optionsColumnMinWidthCh}ch`);
  document.body.dataset.sbMotion = state.selectionAnimationEnabled ? "on" : "off";
  document.body.dataset.playlistLinkMode = state.playlistLinkMode ? "on" : "off";
  rootStyle.setProperty("--column-resize-duration", `${state.autoResizeAnimationEnabled ? state.autoResizeAnimationMilliseconds : 0}ms`);
  rootStyle.setProperty("--selection-animation-duration", `${state.selectionAnimationEnabled ? state.selectionAnimationMilliseconds : 0}ms`);
  rootStyle.setProperty("--titlebar-text-color", state.titlebarTextColor);
  rootStyle.setProperty("--titlebar-font-weight", state.titlebarBold ? "700" : "400");
}

function formatArchiveCacheSummary(summary) {
  const size = `${(Number(summary?.byteCount || 0) / (1024 * 1024)).toFixed(1)} MB`;
  const limit = Number(summary?.limitBytes || state.archiveCacheLimitBytes || 0);
  const limitLabel = limit >= 1024 * 1024 * 1024
    ? `${(limit / (1024 * 1024 * 1024)).toFixed(limit % (1024 * 1024 * 1024) ? 1 : 0)} GB limit`
    : `${Math.round(limit / (1024 * 1024))} MB limit`;
  return `${size} • ${summary?.fileCount || 0} files • ${limitLabel}${summary?.partialCount ? ` • ${summary.partialCount} partial` : ""}${summary?.legacyFileCount ? ` • ${summary.legacyFileCount} legacy` : ""}`;
}

function renderRoutingConflicts() {
  const conflicts = window.SB2PlaybackBackends?.conflicts || [];
  if (!conflicts.length) {
    refs.routingConflictsList.innerHTML = '<div class="routing-conflict-empty">No conflicts</div>';
    return;
  }
  refs.routingConflictsList.innerHTML = conflicts.map(({ extension, candidates }) => {
    const preferredBackendId = state.routingPreferences[extension] || candidates[0]?.id;
    const choices = candidates.map((backend) => {
      const selected = backend.id === preferredBackendId;
      return `<button class="tool-button" type="button" data-routing-extension="${escapeHtml(extension)}" data-routing-backend="${escapeHtml(backend.id)}" aria-pressed="${selected ? "true" : "false"}">${escapeHtml(backend.displayName || backend.id)}</button>`;
    }).join("");
    return `<div class="routing-conflict"><span class="routing-conflict-format">${escapeHtml(extension)}</span><div class="option-toggle routing-conflict-choices" role="group" aria-label="Decoder for ${escapeHtml(extension)}">${choices}</div></div>`;
  }).join("");
  refs.routingConflictsList.querySelectorAll("[data-routing-extension][data-routing-backend]").forEach((button) => {
    button.addEventListener("click", () => setRoutingPreference(button.dataset.routingExtension, button.dataset.routingBackend));
  });
}

function setRoutingPreference(extension, backendId) {
  const candidates = window.SB2PlaybackBackends?.candidatesForExtension?.(extension) || [];
  if (!candidates.some((backend) => backend.id === backendId)) return;
  const nextPreferences = { ...state.routingPreferences };
  if (backendId === candidates[0]?.id) delete nextPreferences[extension];
  else nextPreferences[extension] = backendId;
  state.routingPreferences = nextPreferences;
  persistSettings();
  window.spcBoySB2?.setRoutingPreferences?.(nextPreferences).then((normalizedPreferences) => {
    state.routingPreferences = { ...normalizedPreferences };
    persistSettings();
    renderAll();
  }).catch((error) => console.error("[SPCBoy] routing preference update failed", error));
  renderAll();
}

function applyRoutingPreferences(preferences) {
  state.routingPreferences = preferences && typeof preferences === "object" ? { ...preferences } : {};
  persistSettings();
  renderAll();
}

function renderAll() {
  applyUISettings();
  updateSB2Titlebar();
  refs.optionsOverlay.classList.toggle("is-open", state.optionsOpen);
  refs.optionsOverlay.setAttribute("aria-hidden", state.optionsOpen ? "false" : "true");
  refs.optionsOverlay.inert = !state.optionsOpen;
  refs.optionsToolbarButton.setAttribute("aria-expanded", state.optionsOpen ? "true" : "false");
  const gallerySelected = state.optionsSection === "gallery";
  const interfaceSelected = state.optionsSection === "interface";
  const soundSelected = state.optionsSection === "sound";
  const systemSelected = state.optionsSection === "system";
  for (const [button, selected] of [
    [refs.optionsGalleryTab, gallerySelected],
    [refs.optionsInterfaceTab, interfaceSelected],
    [refs.optionsSoundTab, soundSelected],
    [refs.optionsSystemTab, systemSelected]
  ]) {
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-selected", selected ? "true" : "false");
    button.tabIndex = selected ? 0 : -1;
  }
  for (const [view, selected] of [
    [refs.optionsGalleryView, gallerySelected],
    [refs.optionsInterfaceView, interfaceSelected],
    [refs.optionsSoundView, soundSelected],
    [refs.optionsSystemView, systemSelected]
  ]) view.hidden = !selected;
  if (refs.optionsColumnMinWidthInput && document.activeElement !== refs.optionsColumnMinWidthInput) {
    refs.optionsColumnMinWidthInput.value = String(state.optionsColumnMinWidthCh);
  }
  renderRoutingConflicts();
  if (refs.uiChromeFontSizeInput && document.activeElement !== refs.uiChromeFontSizeInput) refs.uiChromeFontSizeInput.value = String(state.uiChromeFontSizePt ?? state.uiFontSizePt);
  if (document.activeElement !== refs.sidebarFontSizeInput) refs.sidebarFontSizeInput.value = String(state.contentFontSizePt);
  if (document.activeElement !== refs.sidebarTextColorInput) refs.sidebarTextColorInput.value = state.sidebarTextColor;
  if (refs.playlistHeaderTextColorInput && document.activeElement !== refs.playlistHeaderTextColorInput) {
    refs.playlistHeaderTextColorInput.value = state.playlistHeaderTextColor;
  }
  refs.sidebarPathCountsCheckbox.checked = state.sidebarPathCounts;
  if (document.activeElement !== refs.accentColorInput) refs.accentColorInput.value = state.accentColor;
  if (refs.uiChromePrimaryColorInput && document.activeElement !== refs.uiChromePrimaryColorInput) refs.uiChromePrimaryColorInput.value = state.uiChromePrimaryColor;
  if (refs.uiChromeSecondaryColorInput && document.activeElement !== refs.uiChromeSecondaryColorInput) refs.uiChromeSecondaryColorInput.value = state.uiChromeSecondaryColor;
  if (refs.uiChromePaneColorInput && document.activeElement !== refs.uiChromePaneColorInput) refs.uiChromePaneColorInput.value = state.uiChromePaneColor;
  if (refs.uiChromeMonospaceCheckbox) refs.uiChromeMonospaceCheckbox.checked = state.uiChromeMonospace;
  refs.applicationMonospaceCheckbox.checked = state.contentMonospace;
  if (refs.aacExportDirectoryPath) refs.aacExportDirectoryPath.value = state.aacExportDirectory || "";
  if (refs.aacExportStatus) refs.aacExportStatus.textContent = state.aacExportStatus || "";
  if (refs.aacExportCancelButton) refs.aacExportCancelButton.disabled = !state.aacExportInProgress;
  refs.playlistHeaderBoldCheckbox.checked = state.playlistHeaderBold;
  if (document.activeElement !== refs.spcUnknownDurationInput) refs.spcUnknownDurationInput.value = uiApp.formatTime(state.unknownDurationSeconds);
  refs.columnAutoSizeCheckbox.checked = state.columnAutoSize;
  refs.playlistLinkModeCheckbox.checked = state.playlistLinkMode;
  refs.autoResizeAnimationEnabledCheckbox.checked = state.autoResizeAnimationEnabled;
  refs.autoResizeAnimationInput.value = String(state.autoResizeAnimationMilliseconds);
  refs.autoResizeAnimationInput.disabled = !state.autoResizeAnimationEnabled;
  refs.selectionAnimationEnabledCheckbox.checked = state.selectionAnimationEnabled;
  refs.selectionAnimationInput.value = String(state.selectionAnimationMilliseconds);
  refs.selectionAnimationInput.disabled = !state.selectionAnimationEnabled;
  if (document.activeElement !== refs.titlebarTextColorInput) refs.titlebarTextColorInput.value = state.titlebarTextColor;
  refs.titlebarBoldCheckbox.checked = state.titlebarBold;
  refs.mainWindowAlwaysOnTopCheckbox.checked = state.mainWindowAlwaysOnTop;
  refs.settingsWindowAlwaysOnTopCheckbox.checked = state.settingsWindowAlwaysOnTop;
  refs.archiveCacheEnabledCheckbox.checked = state.archiveCacheEnabled;
  refs.archiveCacheLimitInput.value = String(Math.round(state.archiveCacheLimitBytes / (1024 * 1024 * 1024)));
  refs.archiveCacheLimitInput.disabled = !state.archiveCacheEnabled;
  refs.favoriteHistoricalSortCheckbox.checked = state.favoriteSortOrder === "historical";
  refs.playbackSpeedEnabledCheckbox.checked = state.playbackSpeedEnabled;
  if (document.activeElement !== refs.playbackSpeedInput) refs.playbackSpeedInput.value = uiApp.formatPlaybackSpeed(state.playbackSpeed);
  refs.longPlayButton.classList.toggle("is-selected", state.longPlayEnabled);
  refs.longPlayButton.setAttribute("aria-pressed", state.longPlayEnabled ? "true" : "false");
  refs.longPlayButton.title = state.longPlayEnabled ? "Long Play enabled" : "Long Play disabled";
  refs.longPlayButton.setAttribute("aria-label", refs.longPlayButton.title);
  const repeatTitles = { off: "Repeat off", all: "Repeat all", one: "Repeat one" };
  refs.repeatButton.dataset.repeatMode = state.repeatMode;
  const playbackSpeedTitle = `Playback speed ${uiApp.formatPlaybackSpeed(state.playbackSpeed)}× ${state.playbackSpeedEnabled ? "enabled" : "disabled"}`;
  refs.playbackSpeedButton.classList.toggle("is-selected", state.playbackSpeedEnabled);
  refs.playbackSpeedButton.setAttribute("aria-pressed", state.playbackSpeedEnabled ? "true" : "false");
  refs.playbackSpeedButton.title = playbackSpeedTitle;
  refs.playbackSpeedButton.setAttribute("aria-label", playbackSpeedTitle);
  refs.repeatButton.classList.toggle("is-selected", state.repeatMode !== "off");
  refs.repeatButton.setAttribute("aria-pressed", state.repeatMode === "off" ? "false" : "true");
  refs.repeatButton.title = repeatTitles[state.repeatMode];
  refs.repeatButton.setAttribute("aria-label", repeatTitles[state.repeatMode]);
  const databasePath = state.databaseLocation?.path || "";
  const archiveCachePath = state.archiveCacheLocation || "";
  refs.libraryDatabasePath.value = databasePath;
  refs.libraryDatabasePath.title = databasePath;
  if (refs.libraryCachePath) {
    refs.libraryCachePath.value = archiveCachePath;
    refs.libraryCachePath.title = archiveCachePath;
  }
  refs.libraryDatabaseLocationStatus.textContent = state.databaseLocationStatus || "SPCBoy reads this schema-24 catalog. ScanSong owns scan paths, scanning, link checks, and cleanup.";
  refs.libraryDatabaseReloadButton.disabled = Boolean(state.databaseLocation?.requiresRestart || state.databaseReloading);
  refs.libraryDatabaseReloadButton.textContent = state.databaseReloading ? "Reloading…" : "Reload Library";
  refs.libraryDatabaseReloadButton.setAttribute("aria-busy", state.databaseReloading ? "true" : "false");
  refs.libraryClearCacheButton.disabled = false;
  refs.databaseCacheSummary.textContent = state.archiveCacheSummary ? formatArchiveCacheSummary(state.archiveCacheSummary) : "—";
  syncEqualizerControls();
  refs.appVolumeInput.value = String(state.appVolume);
  const volumePercent = Math.round(state.appVolume * 100);
  refs.appVolumeValue.textContent = `${volumePercent}%`;
  if (refs.toolbarVolumeInput) refs.toolbarVolumeInput.value = String(volumePercent);
  if (refs.toolbarVolumeValue) refs.toolbarVolumeValue.textContent = `${volumePercent}%`;
  if (refs.toolbarVolumeButton) {
    refs.toolbarVolumeButton.title = `Volume ${volumePercent}%`;
    refs.toolbarVolumeButton.setAttribute("aria-label", `Volume ${volumePercent}%`);
  }
  refs.monoEnabledCheckbox.checked = state.monoEnabled;
  syncAnimatedRanges();
  renderSidebar();
  renderPlaylistHeader();
  renderPlaylist();
  if (state.optionsOpen) {
    if (!refs.optionsOverlay.contains(hoveredInteractionTarget)) hoveredInteractionTarget = null;
    const activeOptionsTab = (state.optionsOpen || isStandaloneOptionsWindow)
      ? optionsInteractionScopeElement?.querySelector(".options-nav-item.is-selected")
      : null;
    const focusedOptionsTarget = optionsInteractionScopeElement?.contains(document.activeElement)
      ? interactionTargetFrom(document.activeElement)
      : null;
    const preferredOptionsTarget = isAvailableInteractionTarget(focusedOptionsTarget)
      ? focusedOptionsTarget
      : activeOptionsTab;
    if (isAvailableInteractionTarget(preferredOptionsTarget)) {
      selectedInteractionTarget = preferredOptionsTarget;
      if (!isAvailableInteractionTarget(hoveredInteractionTarget)) {
        positionInteractionIndicator(preferredOptionsTarget, { instant: true });
      }
    }
  } else {
    syncInteractionSelectionTarget();
  }
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
  uiApp.playback.updateNativeDiagnostics();
  window.SB2OptionsController?.syncToggleButtons?.();
}

function selectedTrackIndex() {
  return state.playlist.findIndex((track) => track.id === state.selectedTrackId);
}

function scrollSelectedTrackIntoView() {
  if (!state.selectedTrackId) {
    return;
  }

  const row = refs.playlistBody.querySelector(`[data-track-id="${CSS.escape(state.selectedTrackId)}"]`);
  row?.scrollIntoView({ block: "nearest" });
}

function moveSelection(delta, { range = false, extend = false } = {}) {
  if (state.playlist.length === 0) {
    return;
  }

  const currentIndex = selectedTrackIndex();
  const nextIndex = currentIndex >= 0
    ? Math.max(0, Math.min(state.playlist.length - 1, currentIndex + delta))
    : (delta >= 0 ? 0 : state.playlist.length - 1);

  // Keep DOM focus and the visual selection together. Without this, Enter
  // can be routed through an old sidebar/focused row after arrow navigation.
  selectPlaylistTrack(state.playlist[nextIndex].id, { focus: true, range, extend });
  uiApp.playback.updateTimingSummary();
  scrollSelectedTrackIntoView();
}

function selectAllPlaylistTracks() {
  if (!state.playlist.length) return;
  state.selectedTrackIds = state.playlist.map((track) => track.id);
  state.selectedTrackId = state.playlist[0].id;
  lastPlaylistSelectionID = state.selectedTrackId;
  state.playlistSelectionAnchorId = state.selectedTrackId;
  selectedPlaylistRow = playlistRowsByTrackId.get(state.selectedTrackId) || null;
  if (isAvailableInteractionTarget(selectedPlaylistRow)) selectInteractionTarget(selectedPlaylistRow);
  persistPlaylistTabs();
  refreshPlaylistPlaybackState();
  if (selectedPlaylistRow) schedulePlaylistSelectionIndicator();
  else hideSelectionIndicator(refs.playlistSelectionIndicator);
  uiApp.playback.updateTimingSummary();
}

function playSelectedTrack() {
  // Never fall back to the current/last-playing track. Enter is a selection
  // command; a missing selection is a no-op rather than an accidental replay.
  const active = uiApp.selectedTrack();
  if (!active) {
    return;
  }

  playVisibleTrack(active.id, 0).catch((error) => {
    console.error(error);
  });
}

function isPlaylistSelectionTarget(focusTarget = document.activeElement) {
  if (refs.playlistScrollWrap?.contains(focusTarget)
      || refs.playlistBodyWrap?.contains(focusTarget)
      || refs.playlistBody?.contains(focusTarget)) return true;
  return Boolean(lastPlaylistSelectionID
    && state.selectedTrackId === lastPlaylistSelectionID
    && state.playlist.some((track) => track.id === lastPlaylistSelectionID));
}

function setPlayTime(nextSeconds) {
  const previousSeconds = state.manualPlayTimeSeconds;
  state.manualPlayTimeSeconds = uiApp.normalizeLongPlayTime(nextSeconds);
  persistSettings();
  renderAll();
  if (state.longPlayEnabled && !window.spcBoySB2?.isOptionsWindow && state.manualPlayTimeSeconds !== previousSeconds) {
    uiApp.playback.refreshPlaybackForTimingChange().catch((error) => console.error(error));
  }
}

function setSpcForceManualTime(nextEnabled) {
  const previousEnabled = state.longPlayEnabled;
  state.longPlayEnabled = Boolean(nextEnabled);
  persistSettings();
  renderAll();
  if (previousEnabled !== state.longPlayEnabled && !window.spcBoySB2?.isOptionsWindow) {
    uiApp.playback.refreshPlaybackForTimingChange().catch((error) => console.error(error));
  }
}

function cycleRepeatMode() {
  const modes = ["off", "all", "one"];
  state.repeatMode = modes[(modes.indexOf(state.repeatMode) + 1) % modes.length];
  persistSettings();
  renderAll();
}

function setSpcFadeTime(nextSeconds) {
  state.spcFadeSeconds = uiApp.normalizeFadeTime(nextSeconds);
  persistSettings();
  renderAll();
  uiApp.playback.refreshPlaybackForTimingChange().catch((error) => {
    console.error(error);
  });
}

function setSpcFadeEnabled(nextEnabled) {
  state.fadeEnabled = Boolean(nextEnabled);
  persistSettings();
  renderAll();
  uiApp.playback.refreshPlaybackForTimingChange().catch((error) => {
    console.error(error);
  });
}

function setQueuedSkipsEnabled(nextEnabled) {
  state.queuedSkipsEnabled = Boolean(nextEnabled);
  persistSettings();
  renderAll();
}

async function applyArchiveCacheSettings() {
  const settings = {
    enabled: state.archiveCacheEnabled,
    limitBytes: state.archiveCacheLimitBytes
  };
  persistSettings();
  const configured = await window.spcBoySB2?.configureArchiveCache?.(settings);
  if (configured) {
    state.archiveCacheSummary = state.archiveCacheSummary
      ? { ...state.archiveCacheSummary, enabled: configured.enabled, limitBytes: configured.limitBytes }
      : null;
  }
  renderAll();
}

function setArchiveCacheEnabled(enabled) {
  state.archiveCacheEnabled = Boolean(enabled);
  applyArchiveCacheSettings().catch((error) => {
    console.error("[SPCBoy] archive cache setting update failed", error);
  });
  renderAll();
}

function setArchiveCacheLimit(value) {
  state.archiveCacheLimitBytes = uiApp.normalizeArchiveCacheLimit(value);
  applyArchiveCacheSettings().catch((error) => {
    console.error("[SPCBoy] archive cache limit update failed", error);
  });
  renderAll();
}

function sendEqualizerSettings() {
  window.spcBoySB2?.nativePlaybackSetEqualizer?.({
    enabled: state.equalizerEnabled,
    bandGains: [...state.equalizerBandGains]
  }).catch?.(() => {});
}

function persistEqualizerSettings() {
  window.spcBoySB2?.frontendEqualizerSettingsSave?.({
    equalizerEnabled: state.equalizerEnabled,
    equalizerBandGains: [...state.equalizerBandGains]
  }).catch?.((error) => console.error("[SPCBoy] native equalizer settings save failed", error));
}

function syncActiveEqualizerProfile() {
  state.activeEqualizerProfileIndex = uiApp.normalizeEqualizerProfileIndex(state.activeEqualizerProfileIndex);
  state.equalizerProfiles = uiApp.normalizeEqualizerProfiles(state.equalizerProfiles);
  state.equalizerProfiles[state.activeEqualizerProfileIndex] = {
    enabled: Boolean(state.equalizerEnabled),
    bandGains: [...state.equalizerBandGains]
  };
  if (refs.equalizerProfileStatus) refs.equalizerProfileStatus.textContent = "";
}

function syncEqualizerControls() {
  refs.equalizerEnabledCheckbox.checked = state.equalizerEnabled;
  refs.equalizerProfileButtons.forEach((button, index) => {
    const selected = index === state.activeEqualizerProfileIndex;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-pressed", selected ? "true" : "false");
  });
  refs.equalizerToolbarButton.classList.toggle("is-selected", state.equalizerEnabled);
  refs.equalizerToolbarButton.setAttribute("aria-pressed", state.equalizerEnabled ? "true" : "false");
  refs.equalizerToolbarButton.title = state.equalizerEnabled ? "Disable Equalizer" : "Enable Equalizer";
  refs.equalizerToolbarButton.setAttribute("aria-label", refs.equalizerToolbarButton.title);
  refs.equalizerBandInputs.forEach((input, index) => {
    input.value = String(state.equalizerBandGains[index] || 0);
    refs.equalizerBandValues[index].textContent = `${(state.equalizerBandGains[index] || 0) >= 0 ? "+" : ""}${(state.equalizerBandGains[index] || 0).toFixed(1)} dB`;
  });
  syncAnimatedRanges();
}

function selectEqualizerProfile(index) {
  state.activeEqualizerProfileIndex = uiApp.normalizeEqualizerProfileIndex(index);
  state.equalizerProfiles = uiApp.normalizeEqualizerProfiles(state.equalizerProfiles);
  const profile = state.equalizerProfiles[state.activeEqualizerProfileIndex];
  state.equalizerEnabled = profile.enabled;
  state.equalizerBandGains = [...profile.bandGains];
  if (refs.equalizerProfileStatus) refs.equalizerProfileStatus.textContent = "";
  persistSettings();
  sendEqualizerSettings();
  syncEqualizerControls();
}

function setEqualizerEnabled(enabled) {
  state.equalizerEnabled = Boolean(enabled);
  syncActiveEqualizerProfile();
  persistEqualizerSettings();
  persistSettings();
  sendEqualizerSettings();
  syncEqualizerControls();
}

function setEqualizerBandGain(index, gain) {
  if (!state.equalizerBandGains[index]) state.equalizerBandGains[index] = 0;
  state.equalizerBandGains[index] = uiApp.normalizeEqualizerGain(gain);
  syncActiveEqualizerProfile();
  persistEqualizerSettings();
  persistSettings();
  sendEqualizerSettings();
  syncEqualizerControls();
}

function resetEqualizer() {
  state.equalizerBandGains = state.equalizerBandGains.map(() => 0);
  syncActiveEqualizerProfile();
  persistEqualizerSettings();
  persistSettings();
  sendEqualizerSettings();
  syncEqualizerControls();
}

function setAppVolume(volume) {
  state.appVolume = uiApp.normalizeAppVolume(volume);
  persistSettings();
  window.spcBoySB2?.nativePlaybackSetVolume?.({ outputVolume: state.appVolume }).catch?.(() => {});
  renderAll();
}

function setToolbarVolumePopoverOpen(open, { returnFocus = false } = {}) {
  if (!refs.toolbarVolumePopover || !refs.toolbarVolumeButton) return false;
  const isOpen = Boolean(open);
  refs.toolbarVolumePopover.hidden = !isOpen;
  refs.toolbarVolumeButton.setAttribute("aria-expanded", String(isOpen));
  if (returnFocus) refs.toolbarVolumeButton.focus();
  return isOpen;
}

function toggleToolbarVolumePopover() {
  return setToolbarVolumePopoverOpen(refs.toolbarVolumePopover?.hidden !== false);
}

function setMonoEnabled(enabled) {
  state.monoEnabled = Boolean(enabled);
  persistSettings();
  window.spcBoySB2?.nativePlaybackSetMono?.({ enabled: state.monoEnabled }).catch?.(() => {});
  renderAll();
}

function adjustAppVolume(delta) {
  setAppVolume(state.appVolume + Number(delta || 0));
}

function commitSpcLengthInput(rawValue) {
  const parsedSeconds = uiApp.parseDurationSeconds(rawValue);
  const previousSeconds = state.manualPlayTimeSeconds;
  state.manualPlayTimeSeconds = uiApp.normalizeLongPlayTime(parsedSeconds ?? state.manualPlayTimeSeconds);
  persistSettings();
  if (state.longPlayEnabled && !window.spcBoySB2?.isOptionsWindow && state.manualPlayTimeSeconds !== previousSeconds) {
    uiApp.playback.refreshPlaybackForTimingChange().catch((error) => console.error(error));
  }
}

function commitUnknownDurationInput(rawValue) {
  const parsedSeconds = uiApp.parseDurationSeconds(rawValue);
  state.unknownDurationSeconds = uiApp.normalizePlayTime(parsedSeconds ?? state.unknownDurationSeconds);
  persistSettings();
  uiApp.playback.refreshPlaybackForTimingChange().catch((error) => {
    console.error(error);
  });
}

function commitSpcFadeInput(rawValue) {
  const parsedSeconds = uiApp.parseDurationSeconds(rawValue);
  state.spcFadeSeconds = uiApp.normalizeFadeTime(parsedSeconds ?? state.spcFadeSeconds);
  persistSettings();
  uiApp.playback.refreshPlaybackForTimingChange().catch((error) => {
    console.error(error);
  });
}

function commitPlaybackSpeedInput(rawValue) {
  const input = refs.playbackSpeedInput;
  const parsedSpeed = uiApp.parsePlaybackSpeed(rawValue);
  if (!parsedSpeed) {
    input.value = uiApp.formatPlaybackSpeed(state.playbackSpeed);
    return;
  }
  input.value = uiApp.formatPlaybackSpeed(parsedSpeed);
  if (parsedSpeed.numerator === state.playbackSpeed.numerator && parsedSpeed.denominator === state.playbackSpeed.denominator) {
    return;
  }
  state.playbackSpeed = parsedSpeed;
  persistSettings();
  if (state.playbackSpeedEnabled) uiApp.playback.refreshPlaybackForSpeedChange().catch((error) => console.error(error));
  renderAll();
}

function setPlaybackSpeedEnabled(enabled) {
  state.playbackSpeedEnabled = Boolean(enabled);
  persistSettings();
  uiApp.playback.refreshPlaybackForSpeedChange().catch((error) => console.error(error));
  renderAll();
}

function setUiItemSpacing(nextSpacingPx) {
  state.uiItemSpacingPx = uiApp.normalizeItemSpacing(nextSpacingPx);
  persistSettings();
  renderAll();
}

function setContentFontSize(nextSize) {
  const size = uiApp.normalizeFontSize(nextSize);
  state.contentFontSizePt = size;
  persistSettings();
  renderAll();
}

function setUIChromeFontSize(nextSize) {
  const size = uiApp.normalizeFontSize(nextSize);
  state.uiChromeFontSizePt = size;
  state.uiFontSizePt = size;
  persistSettings();
  renderAll();
}

function setFontSize(nextSize) {
  setContentFontSize(nextSize);
}

function setSidebarWidth(nextWidth) {
  state.sidebarWidthPercent = uiApp.normalizeSidebarWidth(nextWidth);
  persistSettings();
  renderAll();
}

function commitFontSizeInput(rawValue) {
  const parsedValue = uiApp.parseNumericInput(rawValue);
  setUIChromeFontSize(parsedValue ?? state.uiChromeFontSizePt ?? state.uiFontSizePt);
}

function commitSidebarFontSizeInput(rawValue) {
  const parsedValue = uiApp.parseNumericInput(rawValue);
  setContentFontSize(parsedValue ?? state.contentFontSizePt);
}

function setSidebarTextColor(color) {
  const normalized = uiApp.normalizeFontColor(color);
  state.sidebarTextColor = normalized;
  state.playlistTextColor = normalized;
  persistSettings();
  renderAll();
}

function setSidebarMonospace(enabled) {
  state.sidebarMonospace = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setSidebarPathCounts(enabled) {
  state.sidebarPathCounts = Boolean(enabled);
  persistSettings();
  for (const count of refs.treeRoot.querySelectorAll(".database-game-meta")) count.classList.toggle("is-hidden", !state.sidebarPathCounts);
  renderSidebar();
}

function commitPlaylistFontSizeInput(rawValue) {
  const parsedValue = uiApp.parseNumericInput(rawValue);
  setContentFontSize(parsedValue ?? state.contentFontSizePt);
}

function setPlaylistTextColor(color) {
  state.playlistTextColor = uiApp.normalizeFontColor(color);
  persistSettings();
  renderAll();
}

function setPlaylistHeaderTextColor(color) {
  state.playlistHeaderTextColor = uiApp.normalizeFontColor(color);
  persistSettings();
  renderAll();
}

function setPlaylistMonospace(enabled) {
  state.playlistMonospace = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setApplicationMonospace(enabled) {
  const value = Boolean(enabled);
  state.contentMonospace = value;
  state.sidebarMonospace = value;
  state.playlistMonospace = value;
  persistSettings();
  renderAll();
}

function setUIChromeMonospace(enabled) {
  const value = Boolean(enabled);
  state.uiChromeMonospace = value;
  state.applicationMonospace = value;
  persistSettings();
  renderAll();
}

function setPlaylistHeaderBold(enabled) {
  state.playlistHeaderBold = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setTitlebarTextColor(color) {
  state.titlebarTextColor = uiApp.normalizeFontColor(color);
  persistSettings();
  renderAll();
}

function setTitlebarBold(enabled) {
  state.titlebarBold = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setColumnAutoSize(enabled) {
  state.columnAutoSize = Boolean(enabled);
  if (state.columnAutoSize) autoSizedPlaylistSignature = null;
  persistSettings();
  renderPlaylist();
}

function setPlaylistLinkMode(enabled) {
  state.playlistLinkMode = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setAnimationTiming(key, value) {
  window.SB2OptionsController.setAnimation(state, uiApp.normalizeAnimationMilliseconds, key, value);
  persistSettings();
  renderAll();
}

function setAnimationEnabled(key, enabled) {
  state[key] = Boolean(enabled);
  persistSettings();
  renderAll();
}

function setWindowAlwaysOnTop(key, enabled) {
  window.SB2OptionsController.setWindowLevel(state, key, enabled);
  persistSettings();
  renderAll();
}

function applyAppearanceSettings(settings) {
  if (settings.uiItemSpacingPx !== undefined) state.uiItemSpacingPx = uiApp.normalizeItemSpacing(settings.uiItemSpacingPx);
  if (settings.sidebarWidthPercent !== undefined) state.sidebarWidthPercent = uiApp.normalizeSidebarWidth(settings.sidebarWidthPercent);
  const contentFontSize = settings.contentFontSizePt ?? settings.sidebarFontSizePt ?? settings.playlistFontSizePt;
  if (contentFontSize !== undefined) {
    state.contentFontSizePt = uiApp.normalizeFontSize(contentFontSize);
  }
  const chromeFontSize = settings.uiChromeFontSizePt ?? settings.uiFontSizePt;
  if (chromeFontSize !== undefined) {
    const size = uiApp.normalizeFontSize(chromeFontSize);
    state.uiChromeFontSizePt = size;
    state.uiFontSizePt = size;
  }
  const interfaceFontColor = settings.sidebarTextColor ?? settings.playlistTextColor;
  if (interfaceFontColor !== undefined) {
    const color = uiApp.normalizeFontColor(interfaceFontColor);
    state.sidebarTextColor = color;
    state.playlistTextColor = color;
  }
  if (settings.playlistHeaderTextColor !== undefined) {
    state.playlistHeaderTextColor = uiApp.normalizeFontColor(settings.playlistHeaderTextColor);
  }
  const contentMonospace = settings.contentMonospace ?? settings.sidebarMonospace ?? settings.playlistMonospace;
  if (contentMonospace !== undefined) {
    const enabled = Boolean(contentMonospace);
    state.contentMonospace = enabled;
    state.sidebarMonospace = enabled;
    state.playlistMonospace = enabled;
  }
  const chromeMonospace = settings.uiChromeMonospace ?? settings.applicationMonospace;
  if (chromeMonospace !== undefined) {
    state.uiChromeMonospace = Boolean(chromeMonospace);
    state.applicationMonospace = Boolean(chromeMonospace);
  }
  if (settings.sidebarPathCounts !== undefined) state.sidebarPathCounts = Boolean(settings.sidebarPathCounts);
  if (settings.playlistHeaderBold !== undefined) state.playlistHeaderBold = Boolean(settings.playlistHeaderBold);
  if (settings.titlebarTextColor !== undefined) state.titlebarTextColor = uiApp.normalizeFontColor(settings.titlebarTextColor);
  if (settings.titlebarBold !== undefined) state.titlebarBold = Boolean(settings.titlebarBold);
  if (settings.optionsSection !== undefined) state.optionsSection = uiApp.normalizeOptionsSection?.(settings.optionsSection) || state.optionsSection;
  if (settings.accentColor !== undefined) state.accentColor = uiApp.normalizeAccentColor(settings.accentColor);
  if (settings.uiChromeColor !== undefined || settings.uiChromePrimaryColor !== undefined) {
    state.uiChromePrimaryColor = uiApp.normalizeUIColor(settings.uiChromePrimaryColor ?? settings.uiChromeColor, "rgb(30 30 30)");
    state.uiChromeColor = state.uiChromePrimaryColor;
  }
  if (settings.uiChromeSecondaryColor !== undefined || settings.uiChromeTertiaryColor !== undefined) {
    state.uiChromeSecondaryColor = uiApp.normalizeUIColor(settings.uiChromeTertiaryColor ?? settings.uiChromeSecondaryColor, "rgb(40 40 40)");
  }
  if (settings.uiChromePaneColor !== undefined || settings.uiChromeSidebarColor !== undefined) {
    state.uiChromePaneColor = uiApp.normalizeUIColor(settings.uiChromePaneColor ?? settings.uiChromeSidebarColor, "rgb(20 20 20)");
  }
  for (const [key, fallback] of Object.entries({
    uiChromeHoverColor: "rgb(50 50 50)",
    uiChromeDividerColor: "rgb(40 40 40)"
  })) {
    if (settings[key] !== undefined) state[key] = uiApp.normalizeUIColor(settings[key], fallback);
  }
  uiApp.didApplySettingsPatch(settings);
  renderAll();
}

function setAccentColor(color) {
  state.accentColor = uiApp.normalizeAccentColor(color);
  persistSettings();
  renderAll();
}

function setUIChromeColor(color) {
  state.uiChromePrimaryColor = uiApp.normalizeUIColor(color, "rgb(30 30 30)");
  state.uiChromeColor = state.uiChromePrimaryColor;
  persistSettings();
  renderAll();
}

function setUIChromePaletteColor(role, color) {
  const key = role === "pane" ? "uiChromePaneColor" : `uiChrome${String(role || "").charAt(0).toUpperCase()}${String(role || "").slice(1)}Color`;
  const fallbacks = {
    primary: "rgb(30 30 30)", secondary: "rgb(40 40 40)", pane: "rgb(20 20 20)",
    hover: "rgb(50 50 50)", divider: "rgb(40 40 40)"
  };
  if (!Object.hasOwn(fallbacks, role)) return;
  state[key] = uiApp.normalizeUIColor(color, fallbacks[role]);
  if (role === "primary") state.uiChromeColor = state[key];
  persistSettings();
  renderAll();
}

function commitSidebarWidthInput(rawValue) {
  const parsedValue = uiApp.parseNumericInput(rawValue);
  state.sidebarWidthPercent = uiApp.normalizeSidebarWidth(parsedValue ?? state.sidebarWidthPercent);
  persistSettings();
  renderAll();
}

function setOptionsOpen(nextOpen) {
  const shouldOpen = Boolean(nextOpen);
  if (!nextOpen && window.spcBoySB2?.isOptionsWindow) {
    window.spcBoySB2.closeOptionsWindow();
    return;
  }
  if (shouldOpen && !state.optionsOpen) {
    const activeElement = document.activeElement;
    optionsReturnFocusTarget = activeElement instanceof HTMLElement
      && activeElement !== document.body
      && !refs.optionsOverlay.contains(activeElement)
      ? activeElement
      : refs.optionsToolbarButton;
  }
  state.optionsOpen = shouldOpen;
  if (shouldOpen) {
    uiApp.ui.refreshDatabaseLocation().catch((error) => console.error("[SPCBoy] database location refresh failed", error));
    uiApp.ui.refreshArchiveCacheSummary().catch((error) => console.error("[SPCBoy] archive cache refresh failed", error));
  }
  renderAll();
  if (shouldOpen) {
    requestAnimationFrame(() => {
      if (state.optionsOpen) refs.optionsCloseButton.focus({ preventScroll: true });
    });
  } else {
    const returnTarget = optionsReturnFocusTarget?.isConnected && !refs.optionsOverlay.contains(optionsReturnFocusTarget)
      ? optionsReturnFocusTarget
      : refs.optionsToolbarButton;
    optionsReturnFocusTarget = null;
    returnTarget.focus({ preventScroll: true });
  }
}

function toggleOptionsOpen() {
  setOptionsOpen(!state.optionsOpen);
}

async function closeWindowShortcut() {
  if (state.optionsOpen) {
    setOptionsOpen(false);
    return true;
  }
  return closePlaylistTab();
}

function updateSB2Titlebar() {
  const track = uiApp.currentTrack() || state.currentTrackInfo || uiApp.selectedTrack();
  if (refs.sb2ConsoleLabel) refs.sb2ConsoleLabel.textContent = String(track?.system || "—").toLocaleUpperCase();
  if (refs.sb2AlbumLabel) {
    refs.sb2AlbumLabel.textContent = String(track?.game || state.playlistTitle || "NO PLAYLIST").toLocaleUpperCase();
  }
  updateCurrentTrackReadout(uiApp.currentTrack() || state.currentTrackInfo || null);
}

function normalizeAlbumLookup(value) {
  return String(value || "").trim().normalize("NFKC").toLocaleLowerCase();
}

function currentDatabaseGame(track) {
  const gameName = normalizeAlbumLookup(track?.game);
  if (!gameName) return null;
  const candidates = databaseGamesByName.get(gameName) || [];
  const system = normalizeAlbumLookup(track?.system);
  let matching = system
    ? candidates.filter((game) => normalizeAlbumLookup(game.system || "Unknown Console") === system)
    : candidates;
  const rootPath = String(track?.rootPath || "");
  if (rootPath) {
    const rootMatches = matching.filter((game) => String(game.rootPath || "") === rootPath);
    if (rootMatches.length === 1) return rootMatches[0];
    if (rootMatches.length > 1) matching = rootMatches;
  }
  return matching.length === 1 ? matching[0] : null;
}

function updateCurrentTrackReadout(track) {
  const game = currentDatabaseGame(track);
  const visible = Boolean(track && game && track.title);
  if (refs.sb2CurrentTrackReadout) refs.sb2CurrentTrackReadout.hidden = !visible;
  if (!refs.sb2CurrentAlbumLink || !refs.sb2CurrentTrackTitle) return;
  if (!visible) {
    refs.sb2CurrentAlbumLink.textContent = "";
    refs.sb2CurrentAlbumLink.removeAttribute("aria-label");
    refs.sb2CurrentTrackTitle.textContent = "";
    return;
  }
  refs.sb2CurrentAlbumLink.textContent = String(track.game || game.name);
  refs.sb2CurrentAlbumLink.setAttribute("aria-label", "Open album " + game.name);
  refs.sb2CurrentTrackTitle.textContent = String(track.title);
}

function playlistContainsAlbumTracks(playlist, albumTrackIDs) {
  if (!Array.isArray(playlist) || playlist.length !== albumTrackIDs.length) return false;
  const remaining = new Map();
  for (const id of albumTrackIDs) remaining.set(id, (remaining.get(id) || 0) + 1);
  for (const track of playlist) {
    const count = remaining.get(track?.id) || 0;
    if (!count) return false;
    if (count === 1) remaining.delete(track.id);
    else remaining.set(track.id, count - 1);
  }
  return remaining.size === 0;
}

async function openCurrentAlbumPlaylist() {
  const track = uiApp.currentTrack() || state.currentTrackInfo || null;
  if (!track) return false;
  if (!databaseGamesLoaded) await loadDatabaseGames();
  const game = currentDatabaseGame(track);
  if (!game) return false;
  const response = await window.spcBoySB2.databaseGameTracks([game]);
  if (response?.stale === true) return false;
  const albumTracks = databaseRowsToPlaylistTracks(response, { adoptProjection: false });
  if (!albumTracks.length) return false;
  const albumTrackIDs = albumTracks.map((entry) => entry.id);
  const title = String(game.name || track.game || "Album");
  syncActivePlaylistTab();
  const existing = state.playlistTabs?.find((tab) =>
    tab.kind !== "gallery" && playlistContainsAlbumTracks(tab.playlist, albumTrackIDs));
  if (existing) return existing.id === state.activePlaylistTabId || await activatePlaylistTab(existing.id);
  const tab = await createPlaylistTab({ duplicateActive: false, title });
  if (!tab) return false;
  return loadDatabaseGamesIntoPlaylist([game], {
    title,
    targetTabID: tab.id,
    interactionGeneration: sidebarInteractionGeneration
  });
}

refs.sb2CurrentAlbumLink?.addEventListener("click", (event) => {
  event.preventDefault();
  void openCurrentAlbumPlaylist().catch((error) => {
    console.error("[SPCBoy] could not open current album", error);
  });
});

async function sampleSB2CPU() {
  if (!refs.sb2CPUValue || !window.spcBoySB2?.processCPUTimeMilliseconds) return;
  let previousCPU = null;
  let previousWall = null;
  let samplePending = false;
  const sample = async () => {
    if (samplePending) return;
    samplePending = true;
    try {
      const cpuMilliseconds = Number(await window.spcBoySB2.processCPUTimeMilliseconds());
      const wallMilliseconds = performance.now();
      if (Number.isFinite(cpuMilliseconds) && previousCPU !== null && previousWall !== null) {
        // The native bridge reports the SB2 host process in milliseconds.
        // Sample once per second to expose the small steady audio workload
        // without making the CPU meter itself a frequent source of work.
        const percent = Math.max(0, Math.min(100,
          ((cpuMilliseconds - previousCPU) / Math.max(1, wallMilliseconds - previousWall)) * 100
        ));
        refs.sb2CPUValue.textContent = `${percent.toFixed(2)}%`;
        refs.sb2CPUFill.style.width = `${percent}%`;
        refs.sb2CPUFill.parentElement?.setAttribute("aria-valuenow", percent.toFixed(2));
      }
      previousCPU = cpuMilliseconds;
      previousWall = wallMilliseconds;
    } catch (error) {
      console.error("[SPCBOY SB2] CPU sample failed", error);
    } finally {
      samplePending = false;
    }
  };
  await sample();
  window.setInterval(sample, 1000);
}

async function toggleAllSidebarNodes() {
  const hasExpandedNodes = sidebarHasExpandedNodes();
  await setAllSidebarNodesCollapsed(hasExpandedNodes);
}

function sidebarHasExpandedNodes() {
  if (isGalleryActive()) return false;
  if (currentSidebarView().contentMode === "database") {
    if (databaseSearchIsBroad()) return databaseSearchExpandedConsoles.size > 0;
    return databaseConsoleGroups.some(({ consoleName }) => !collapsedDatabaseConsoles.has(consoleName));
  }
  const expandedFolders = [...refs.treeRoot.querySelectorAll(
    ".tree-node:not(.tree-file)[aria-expanded='true']"
  )];
  return expandedFolders.some((button) => {
    const node = renderedBrowserNodesByPath.get(button.dataset.browserPath);
    return node
      && node.path !== state.rootPath
      && !node.alwaysExpanded
      && node.children.length > 0;
  });
}

function syncSidebarFoldButton() {
  const button = refs.sidebarFoldToggleButton;
  const disabled = isGalleryActive();
  button?.parentElement?.classList.toggle("is-hidden", disabled);
  if (disabled) return;
  const use = button?.querySelector("use");
  const hasExpandedNodes = sidebarHasExpandedNodes();
  use?.setAttribute("href", hasExpandedNodes ? "#icon-list-collapse" : "#icon-list-expand");
  if (button) {
    button.title = hasExpandedNodes ? "Collapse all" : "Expand all";
    button.setAttribute("aria-label", button.title);
  }
}


async function bootstrap() {
  beginStartup();
  // Load persisted appearance before the first Options-window paint. The
  // window is native-sized and immediately visible; deferring this until
  // after catalog/cache requests produces a distracting default-style flash.
  setStartupStage(0, "Applying saved interface settings and reopening your last session.");
  await loadSettings();
  applyGallerySettings();
  await syncSidebarView();
  let savedPlaylistTabs = null;
  if (!window.spcBoySB2?.isOptionsWindow && window.spcBoySB2?.playlistTabsLoad) {
    try {
      savedPlaylistTabs = await window.spcBoySB2.playlistTabsLoad();
    } catch (error) {
      console.error("[SPCBoy] saved playlist tabs could not be loaded", error);
    }
  }
  if (!window.spcBoySB2?.isOptionsWindow) await refreshFavorites();
  if (window.spcBoySB2?.isOptionsWindow) {
    document.body.classList.add("options-window");
    state.optionsOpen = true;
    // Paint the native Settings window before any catalog/cache request can
    // delay or reject. The controls remain usable while those values load.
    renderAll();
  }
  if (!window.spcBoySB2?.bootstrap) {
    const message = "SPCBOY SB2 native bridge is unavailable. Database loading is unavailable.";
    showStartupFailure(message);
    throw new Error(message);
  }
  void sampleSB2CPU();

  setStartupStage(1, "Opening the shared ScanSong catalog and checking the configured library roots.");
  collapsedDatabaseConsoles = new Set(state.collapsedConsoleNames);
  state.databaseLocation = await window.spcBoySB2?.databaseLocation?.() || null;
  state.databaseLocationStatus = state.databaseLocation?.requiresRestart
    ? "Restart SPCBoy to use the selected database."
    : "The shared ScanSong catalog is active and opened read-only.";
  const [, archiveCacheLocation] = await Promise.all([
    window.spcBoySB2?.configureArchiveCache?.({
      enabled: state.archiveCacheEnabled,
      limitBytes: state.archiveCacheLimitBytes
    }),
    window.spcBoySB2?.archiveCacheLocation?.()
  ]);
  state.archiveCacheSummary = null;
  state.archiveCacheLocation = archiveCacheLocation || "";
  if (window.spcBoySB2?.setRoutingPreferences) {
    state.routingPreferences = { ...(await window.spcBoySB2.setRoutingPreferences(state.routingPreferences)) };
    persistSettings();
  }
  let snapshot;
  if (window.spcBoySB2?.isOptionsWindow) {
    // Options owns settings/library controls, not the raw browser. Do not
    // enumerate the persisted JoshW root just to paint this window.
    snapshot = {
      rootPath: null,
      tree: [],
      selectedFolderPath: null,
      selectedBrowserPath: null,
      playlist: []
    };
  } else {
    snapshot = await window.spcBoySB2.bootstrap();
  }

  if (snapshot?.stale === true) {
    failStartup("The library changed while SPCBOY SB2 was opening. Close and reopen the app to load the latest catalog.");
    return;
  }

  Object.assign(state, snapshot);
  state.rootPath = null;
  state.localBrowserEnabled = false;
  state.selectedFolderPath = null;
  state.selectedBrowserPath = null;
  state.sidebarMode = state.sidebarMode === "paths" ? "paths" : "consoles";
  await syncSidebarView();
  state.databaseGameGroups = [];
  rebuildDatabaseGameSearchIndex(state.databaseGames);
  await uiApp.playback.stopPlaybackState();
  state.playbackTabId = null;
  clearPlaylistSelection();
  state.totalSeconds = targetPlaybackSeconds();
  persistSettings();
  setStartupStage(2, "Reopening saved playlists and preparing playback controls.");
  const restoredPlaylistTabs = !window.spcBoySB2?.isOptionsWindow
    && await restorePlaylistTabs(savedPlaylistTabs, { loadMissingGames: false, loadGalleryData: false });
  if (!restoredPlaylistTabs && !window.spcBoySB2?.isOptionsWindow) await ensurePlaylistTab();
  if (!window.spcBoySB2?.isOptionsWindow) playlistTabsReady = true;

  setStartupStage(3, "Loading library views and search indexes.");
  renderAll();
  if (!window.spcBoySB2?.isOptionsWindow && window.spcBoySB2?.databaseRoots) {
    state.libraryRoots = await window.spcBoySB2.databaseRoots();
    await uiApp.ui.handleLibraryRootsChanged(state.libraryRoots, { invalidate: false });
    if (!restoredPlaylistTabs && state.sidebarMode === "consoles") {
      const selectedGame = state.databaseGames.find((game) => databaseGameKey(game) === state.selectedDatabaseGameKey);
      if (selectedGame) await loadDatabaseGame(selectedGame);
    }
  }
  syncTreeSelection();
  scrollSelectedTrackIntoView();
  if (!window.spcBoySB2?.isOptionsWindow) persistPlaylistTabs();
  finishStartup();
}

function selectedPathTitle(path) {
  const parts = String(path || "").split(/[\\/]/).filter(Boolean);
  return parts.at(-1) || "Playlist";
}

async function applyFolderSelection(selection, targetTabID = state.activePlaylistTabId, title = null, request = null) {
  if (!selection) return false;
  const action = request || beginPlaylistContentRequest({ targetTabID });
  if (!isCurrentPlaylistContentRequest(action)) return false;
  const playlistTitle = String(title || selectedPathTitle(selection.selectedFolderPath) || "Playlist");
  const sortedPlaylist = await sortPlaylistCandidate(selection.playlist, {
    title: playlistTitle,
    columnContentHints: selection.columnContentHints || null,
    sortSessionId: selection.sortSessionId || null,
    shouldContinue: () => isCurrentPlaylistContentRequest(action)
  });
  if (!sortedPlaylist || !isCurrentPlaylistContentRequest(action)) return false;
  const preserveBrowserFocus = document.activeElement?.classList.contains("tree-node");
  state.selectedFolderPath = selection.selectedFolderPath;
  state.playlist = sortedPlaylist;
  autoSizedPlaylistSignature = null;
  state.playlistTitle = playlistTitle;
  state.catalogPlaylistColumnContentHints = selection.columnContentHints || null;
  state.catalogPlaylistSortSessionId = selection.sortSessionId || null;
  clearPlaylistSelection();
  if (!state.currentTrackId) {
    state.totalSeconds = targetPlaybackSeconds();
  }
  persistSettings();
  renderTree();
  syncTreeSelection();
  if (preserveBrowserFocus && state.selectedBrowserPath) {
    refs.treeRoot.querySelector(`[data-browser-path="${CSS.escape(state.selectedBrowserPath)}"]`)?.focus();
  }
  renderPlaylist();
  renderPlaylistTabs();
  persistPlaylistTabs();
  uiApp.playback.updateTimingSummary();
  uiApp.playback.updatePlaybackReadout();
  scrollSelectedTrackIntoView();
  return true;
}

uiApp.ui = {
  renderTree,
  syncTreeSelection,
  renderPlaylist,
  refreshPlaylistFavoriteRows,
  renderPlaylistTabs,
  flushPlaylistTabs,
  createPlaylistTab,
  activatePlaylistTab,
  activatePlaylistTabAtIndex,
  closePlaylistTab,
  closeWindowShortcut,
  restorePlaylistTabs,
  refreshPlaylistPlaybackState,
  renderAll,
  moveSelection,
  selectAllPlaylistTracks,
  moveBrowserSelection,
  moveDatabaseSidebarSelection,
  jumpFocusedListToEdge,
  playSelectedTrack,
  isPlaylistSelectionTarget,
  setPlayTime,
  setSpcForceManualTime,
  cycleRepeatMode,
  setSpcFadeTime,
  setSpcFadeEnabled,
  setQueuedSkipsEnabled,
  setArchiveCacheEnabled,
  setArchiveCacheLimit,
  setEqualizerEnabled,
  setEqualizerBandGain,
  selectEqualizerProfile,
  resetEqualizer,
  setAppVolume,
  setToolbarVolumePopoverOpen,
  toggleToolbarVolumePopover,
  setMonoEnabled,
  adjustAppVolume,
  commitSpcLengthInput,
  commitUnknownDurationInput,
  commitSpcFadeInput,
  commitPlaybackSpeedInput,
  setPlaybackSpeedEnabled,
  setUiItemSpacing,
  setFontSize,
  setContentFontSize,
  setUIChromeFontSize,
  setSidebarWidth,
  setAccentColor,
  setUIChromeColor,
  setUIChromePaletteColor,
  commitFontSizeInput,
  commitSidebarFontSizeInput,
  setSidebarTextColor,
  setSidebarMonospace,
  setSidebarPathCounts,
  commitPlaylistFontSizeInput,
  setPlaylistTextColor,
  setPlaylistHeaderTextColor,
  setPlaylistMonospace,
  setApplicationMonospace,
  setUIChromeMonospace,
  setPlaylistHeaderBold,
  setTitlebarTextColor,
  setTitlebarBold,
  setColumnAutoSize,
  setPlaylistLinkMode,
  setAnimationTiming,
  setAnimationEnabled,
  setWindowAlwaysOnTop,
  applyAppearanceSettings,
  applyRoutingPreferences,
  commitSidebarWidthInput,
  setOptionsOpen,
  toggleOptionsOpen,
  updateSB2Titlebar,
  toggleAllSidebarNodes,
  setAllDatabaseConsolesCollapsed,
  setAllSidebarNodesCollapsed,
  refreshDatabaseGamesForVisibleRoots,
  invalidateDatabaseGames,
  setSidebarMode,
  cycleSidebarMode,
  prepareSidebarSearch,
  updateSidebarSearch,
  loadDatabaseFiles,
  loadDatabaseGames,
  loadGalleryGames,
  loadDatabaseGame,
  toggleSelectedFavorites,
  refreshFavorites,
  showFavoritesPlaylist,
  showPlaybackHistory,
  showGalleryPlaylist,
  activateDatabaseSelection,
  activateFocusedItem,
  renderSidebar,
  syncAnimatedRanges,
  failStartup,
  bootstrap
};
})();
