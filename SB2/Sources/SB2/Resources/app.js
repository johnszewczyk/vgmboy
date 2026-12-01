(() => {
const app = window.SB2App;
const { state, refs } = app;

document.querySelectorAll("[data-window-action]").forEach((button) => {
  button.addEventListener("click", () => {
    window.spcBoySB2?.windowAction?.(button.dataset.windowAction)?.catch((error) => {
      console.error("[SPCBOY SB2] window action failed", error);
    });
  });
});

let resizingSidebar = false;
let resizePointerId = null;
refs.sidebarResizeHandle?.addEventListener("pointerdown", (event) => {
  event.preventDefault();
  resizingSidebar = true;
  resizePointerId = event.pointerId;
  refs.sidebarResizeHandle.setPointerCapture?.(event.pointerId);
  document.body.classList.add("is-sidebar-resizing");
});

function updateSidebarResize(event) {
  if (!resizingSidebar || (resizePointerId !== null && event.pointerId !== resizePointerId)) return;
  const bounds = refs.workspace?.getBoundingClientRect?.();
  if (!bounds?.width) return;
  const nextPercent = ((event.clientX - bounds.left) / bounds.width) * 100;
  state.sidebarWidthPercent = app.normalizeSidebarWidth(nextPercent);
  document.documentElement.style.setProperty("--sidebar-width-percent", String(state.sidebarWidthPercent));
  refs.sidebarWidthInput && (refs.sidebarWidthInput.value = String(state.sidebarWidthPercent));
  refs.sidebarResizeHandle?.setAttribute("aria-valuenow", String(Math.round(state.sidebarWidthPercent)));
}

function finishSidebarResize(event) {
  if (!resizingSidebar || (resizePointerId !== null && event.pointerId !== resizePointerId)) return;
  resizingSidebar = false;
  refs.sidebarResizeHandle?.releasePointerCapture?.(resizePointerId);
  resizePointerId = null;
  document.body.classList.remove("is-sidebar-resizing");
  app.persistSettings();
}

// Keep tracking the active pointer outside the narrow separator. WKWebView can
// otherwise stop delivering movement when the pointer crosses the scroll view.
document.addEventListener("pointermove", updateSidebarResize);
document.addEventListener("pointerup", finishSidebarResize);
document.addEventListener("pointercancel", finishSidebarResize);
refs.sidebarResizeHandle?.addEventListener("keydown", (event) => {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === "ArrowLeft"
    ? state.sidebarWidthPercent - 1
    : event.key === "ArrowRight"
      ? state.sidebarWidthPercent + 1
      : event.key === "Home" ? 12 : 50;
  state.sidebarWidthPercent = app.normalizeSidebarWidth(next);
  document.documentElement.style.setProperty("--sidebar-width-percent", String(state.sidebarWidthPercent));
  refs.sidebarResizeHandle?.setAttribute("aria-valuenow", String(Math.round(state.sidebarWidthPercent)));
  app.persistSettings();
});

refs.playButton.addEventListener("click", () => {
  app.playback.togglePlayback().catch((error) => {
    console.error(error);
  });
});

refs.longPlayButton.addEventListener("click", () => {
  app.ui.setSpcForceManualTime(!state.longPlayEnabled);
});

refs.playbackSpeedButton.addEventListener("click", () => {
  app.ui.setPlaybackSpeedEnabled(!state.playbackSpeedEnabled);
});

refs.repeatButton.addEventListener("click", () => {
  app.ui.cycleRepeatMode();
});

refs.previousButton.addEventListener("click", () => {
  app.playback.playAdjacent(-1);
});

refs.stopButton.addEventListener("click", () => {
  app.playback.stopPlaybackState().catch((error) => console.error("[SPCBoy] stop failed", error));
});

refs.sidebarFoldToggleButton.addEventListener("click", () => {
  app.ui.toggleAllSidebarNodes().catch((error) => console.error(error));
});

refs.optionsToolbarButton.addEventListener("click", () => app.ui.setOptionsOpen(true));

refs.nextButton.addEventListener("click", () => {
  app.playback.playAdjacent(1);
});

refs.equalizerToolbarButton.addEventListener("click", () => {
  app.ui.setEqualizerEnabled(!state.equalizerEnabled);
});

refs.progressSlider.addEventListener("input", (event) => {
  const nextValue = Number(event.target.value);
  state.elapsedSeconds = nextValue;
  app.playback.setPlaybackClockPosition?.(nextValue);
  app.playback.updatePlaybackReadout();
});

refs.progressSlider.addEventListener("change", (event) => {
  const nextValue = Number(event.target.value);
  app.playback.restartAt(nextValue).catch((error) => {
    console.error(error);
  });
});

refs.spcForceLengthCheckbox.addEventListener("change", (event) => {
  app.ui.setSpcForceManualTime(event.target.checked);
});

refs.spcLengthInput.addEventListener("change", (event) => {
  app.ui.commitSpcLengthInput(event.target.value);
});

refs.spcUnknownDurationInput.addEventListener("change", (event) => {
  app.ui.commitUnknownDurationInput(event.target.value);
});

refs.spcUnknownDurationInput.addEventListener("input", (event) => {
  app.ui.commitUnknownDurationInput(event.target.value);
});

refs.spcUnknownDurationInput.addEventListener("blur", (event) => {
  app.ui.commitUnknownDurationInput(event.target.value);
});

refs.spcFadeInput.addEventListener("change", (event) => {
  app.ui.commitSpcFadeInput(event.target.value);
});

refs.spcFadeCheckbox.addEventListener("change", (event) => {
  app.ui.setSpcFadeEnabled(event.target.checked);
});

refs.queuedSkipsCheckbox.addEventListener("change", (event) => {
  app.ui.setQueuedSkipsEnabled(event.target.checked);
});

refs.spcFadeInput.addEventListener("input", (event) => {
  app.ui.commitSpcFadeInput(event.target.value);
});

refs.spcFadeInput.addEventListener("blur", (event) => {
  app.ui.commitSpcFadeInput(event.target.value);
});

refs.playbackSpeedInput.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  app.ui.commitPlaybackSpeedInput(event.currentTarget.value);
});

refs.playbackSpeedEnabledCheckbox.addEventListener("change", (event) => {
  app.ui.setPlaybackSpeedEnabled(event.target.checked);
});

refs.equalizerEnabledCheckbox.addEventListener("change", (event) => {
  app.ui.setEqualizerEnabled(event.target.checked);
});
refs.equalizerProfileButtons.forEach((button) => {
  button.addEventListener("click", () => app.ui.selectEqualizerProfile(button.dataset.equalizerProfile));
});
refs.playlistAddTabButton?.addEventListener("click", () => {
  app.ui.createPlaylistTab({ duplicateActive: false })
    .then(() => {
      if (refs.sidebarSearchInput && !refs.sidebar?.hidden) refs.sidebarSearchInput.focus();
    })
    .catch((error) => console.error("[SPCBoy] new playlist tab failed", error));
});
refs.equalizerBandInputs.forEach((input, index) => {
  input.addEventListener("input", (event) => app.ui.setEqualizerBandGain(index, event.target.value));
});
refs.equalizerResetButton.addEventListener("click", () => app.ui.resetEqualizer());
refs.appVolumeInput.addEventListener("input", (event) => app.ui.setAppVolume(event.target.value));
refs.monoEnabledCheckbox.addEventListener("change", (event) => app.ui.setMonoEnabled(event.target.checked));

refs.uiItemSpacingInput.addEventListener("change", (event) => {
  app.ui.setUiItemSpacing(event.target.value);
});

refs.uiItemSpacingInput.addEventListener("input", (event) => {
  app.ui.setUiItemSpacing(event.target.value);
});

refs.uiItemSpacingInput.addEventListener("blur", (event) => {
  app.ui.setUiItemSpacing(event.target.value);
});

refs.sidebarFontSizeInput.addEventListener("change", (event) => {
  app.ui.commitSidebarFontSizeInput(event.target.value);
});

refs.sidebarFontSizeInput.addEventListener("input", (event) => {
  app.ui.commitSidebarFontSizeInput(event.target.value);
});

refs.sidebarFontSizeInput.addEventListener("blur", (event) => {
  app.ui.commitSidebarFontSizeInput(event.target.value);
});

refs.uiChromeFontSizeInput.addEventListener("change", (event) => {
  app.ui.commitFontSizeInput(event.target.value);
});
refs.uiChromeFontSizeInput.addEventListener("input", (event) => {
  app.ui.commitFontSizeInput(event.target.value);
});
refs.uiChromeFontSizeInput.addEventListener("blur", (event) => {
  app.ui.commitFontSizeInput(event.target.value);
});

refs.sidebarTextColorInput.addEventListener("change", (event) => {
  app.ui.setSidebarTextColor(event.target.value);
});
refs.sidebarTextColorInput.addEventListener("blur", (event) => {
  app.ui.setSidebarTextColor(event.target.value);
});

refs.playlistHeaderTextColorInput.addEventListener("change", (event) => {
  app.ui.setPlaylistHeaderTextColor(event.target.value);
});
refs.playlistHeaderTextColorInput.addEventListener("blur", (event) => {
  app.ui.setPlaylistHeaderTextColor(event.target.value);
});

refs.sidebarPathCountsCheckbox.addEventListener("change", (event) => {
  app.ui.setSidebarPathCounts(event.target.checked);
});
refs.applicationMonospaceCheckbox.addEventListener("change", (event) => {
  app.ui.setApplicationMonospace(event.target.checked);
});
refs.uiChromeMonospaceCheckbox.addEventListener("change", (event) => {
  app.ui.setUIChromeMonospace(event.target.checked);
});
refs.aacExportChooseButton.addEventListener("click", () => {
  app.playback.chooseAACExportDirectory().catch((error) => console.error("[SPCBoy] AAC export folder failed", error));
});
refs.aacExportCancelButton?.addEventListener("click", () => {
  app.playback.cancelAACExport().catch((error) => console.error("[SPCBoy] AAC cancellation failed", error));
});
refs.playlistHeaderBoldCheckbox.addEventListener("change", (event) => {
  app.ui.setPlaylistHeaderBold(event.target.checked);
});
refs.titlebarTextColorInput.addEventListener("change", (event) => {
  app.ui.setTitlebarTextColor(event.target.value);
});
refs.titlebarTextColorInput.addEventListener("blur", (event) => {
  app.ui.setTitlebarTextColor(event.target.value);
});
refs.titlebarBoldCheckbox.addEventListener("change", (event) => {
  app.ui.setTitlebarBold(event.target.checked);
});

refs.columnAutoSizeCheckbox.addEventListener("change", (event) => {
  app.ui.setColumnAutoSize(event.target.checked);
});
refs.playlistLinkModeCheckbox.addEventListener("change", (event) => {
  app.ui.setPlaylistLinkMode(event.target.checked);
});

refs.autoResizeAnimationInput.addEventListener("change", (event) => {
  app.ui.setAnimationTiming("autoResizeAnimationMilliseconds", event.target.value);
});
refs.autoResizeAnimationEnabledCheckbox.addEventListener("change", (event) => {
  app.ui.setAnimationEnabled("autoResizeAnimationEnabled", event.target.checked);
});
refs.selectionAnimationInput.addEventListener("change", (event) => {
  app.ui.setAnimationTiming("selectionAnimationMilliseconds", event.target.value);
});
refs.selectionAnimationEnabledCheckbox.addEventListener("change", (event) => {
  app.ui.setAnimationEnabled("selectionAnimationEnabled", event.target.checked);
});
refs.mainWindowAlwaysOnTopCheckbox.addEventListener("change", (event) => {
  app.ui.setWindowAlwaysOnTop("mainWindowAlwaysOnTop", event.target.checked);
});
refs.settingsWindowAlwaysOnTopCheckbox.addEventListener("change", (event) => {
  app.ui.setWindowAlwaysOnTop("settingsWindowAlwaysOnTop", event.target.checked);
});

refs.sidebarWidthInput.addEventListener("change", (event) => {
  app.ui.commitSidebarWidthInput(event.target.value);
});

refs.sidebarWidthInput.addEventListener("input", (event) => {
  app.ui.commitSidebarWidthInput(event.target.value);
});

refs.sidebarWidthInput.addEventListener("blur", (event) => {
  app.ui.commitSidebarWidthInput(event.target.value);
});

refs.accentColorInput.addEventListener("change", (event) => {
  app.ui.setAccentColor(event.target.value);
});
refs.accentColorInput.addEventListener("blur", (event) => {
  app.ui.setAccentColor(event.target.value);
});

for (const [input, role] of [
  [refs.uiChromePrimaryColorInput, "primary"],
  [refs.uiChromeSecondaryColorInput, "secondary"],
  [refs.uiChromePaneColorInput, "pane"]
]) {
  input.addEventListener("change", (event) => app.ui.setUIChromePaletteColor(role, event.target.value));
  input.addEventListener("blur", (event) => app.ui.setUIChromePaletteColor(role, event.target.value));
}
if (window.spcBoySB2?.onAppearanceSettingsChanged) {
  window.spcBoySB2.onAppearanceSettingsChanged((settings) => {
    const patch = app.acceptSettingsPatch(settings);
    if (Object.keys(patch).length) app.ui.applyAppearanceSettings(patch);
  });
}

if (window.spcBoySB2?.onFrontendSettingsChanged) {
  window.spcBoySB2.onFrontendSettingsChanged((settings) => {
    settings = app.acceptSettingsPatch(settings);
    if (!Object.keys(settings).length) return;
    const previousFavoriteSortOrder = state.favoriteSortOrder;
    const previousTiming = {
      manualPlayTimeSeconds: state.manualPlayTimeSeconds,
      unknownDurationSeconds: state.unknownDurationSeconds,
      longPlayEnabled: state.longPlayEnabled,
      fadeEnabled: state.fadeEnabled,
      spcFadeSeconds: state.spcFadeSeconds
    };
    Object.assign(state, settings);
    if (settings.manualPlayTimeSeconds !== undefined) state.manualPlayTimeSeconds = app.normalizeLongPlayTime(settings.manualPlayTimeSeconds);
    if (settings.unknownDurationSeconds !== undefined) state.unknownDurationSeconds = app.normalizePlayTime(settings.unknownDurationSeconds);
    if (settings.longPlayEnabled !== undefined) state.longPlayEnabled = Boolean(settings.longPlayEnabled);
    if (settings.fadeEnabled !== undefined) state.fadeEnabled = Boolean(settings.fadeEnabled);
    if (settings.spcFadeSeconds !== undefined) state.spcFadeSeconds = app.normalizeFadeTime(settings.spcFadeSeconds);
    if (settings.equalizerEnabled !== undefined) state.equalizerEnabled = Boolean(settings.equalizerEnabled);
    if (Array.isArray(settings.equalizerBandGains)) {
      state.equalizerBandGains = settings.equalizerBandGains.map(app.normalizeEqualizerGain);
    }
    if (Array.isArray(settings.equalizerProfiles)) {
      state.equalizerProfiles = app.normalizeEqualizerProfiles(settings.equalizerProfiles);
    }
    if (settings.activeEqualizerProfileIndex !== undefined) {
      state.activeEqualizerProfileIndex = app.normalizeEqualizerProfileIndex(settings.activeEqualizerProfileIndex);
    }
    if (settings.appVolume !== undefined) state.appVolume = app.normalizeAppVolume(settings.appVolume);
    if (settings.monoEnabled !== undefined) state.monoEnabled = Boolean(settings.monoEnabled);
    const timingChanged = previousTiming.longPlayEnabled !== state.longPlayEnabled
      || (state.longPlayEnabled && previousTiming.manualPlayTimeSeconds !== state.manualPlayTimeSeconds)
      || previousTiming.unknownDurationSeconds !== state.unknownDurationSeconds
      || previousTiming.fadeEnabled !== state.fadeEnabled
      || previousTiming.spcFadeSeconds !== state.spcFadeSeconds;
    state.rootPath = null;
    state.localBrowserEnabled = false;
    state.selectedFolderPath = null;
    state.selectedBrowserPath = null;
    state.sidebarMode = state.sidebarMode === "paths" ? "paths" : "consoles";
    if (settings.favoriteSortOrder !== undefined) state.favoriteSortOrder = settings.favoriteSortOrder === "alphabetical" ? "alphabetical" : "historical";
    if (settings.autoResizeAnimationMilliseconds !== undefined) {
      state.autoResizeAnimationMilliseconds = app.normalizeAnimationMilliseconds(settings.autoResizeAnimationMilliseconds);
    }
    if (settings.autoResizeAnimationEnabled !== undefined) state.autoResizeAnimationEnabled = settings.autoResizeAnimationEnabled !== false;
    if (settings.selectionAnimationMilliseconds !== undefined) {
      state.selectionAnimationMilliseconds = app.normalizeAnimationMilliseconds(settings.selectionAnimationMilliseconds);
    }
    if (settings.selectionAnimationEnabled !== undefined) state.selectionAnimationEnabled = settings.selectionAnimationEnabled !== false;
    if (settings.mainWindowAlwaysOnTop !== undefined) state.mainWindowAlwaysOnTop = Boolean(settings.mainWindowAlwaysOnTop);
    if (settings.settingsWindowAlwaysOnTop !== undefined) state.settingsWindowAlwaysOnTop = Boolean(settings.settingsWindowAlwaysOnTop);
    app.didApplySettingsPatch(settings);
    app.ui.renderAll();
    if (!window.spcBoySB2.isOptionsWindow && timingChanged) {
      app.playback.refreshPlaybackForTimingChange().catch((error) => console.error("[SPCBoy] playback timing sync failed", error));
    }
    if (previousFavoriteSortOrder !== state.favoriteSortOrder) {
      app.ui.refreshFavorites().then(() => app.ui.renderAll()).catch(() => {});
    }
  });
}

if (window.spcBoySB2?.onRoutingPreferencesChanged) {
  window.spcBoySB2.onRoutingPreferencesChanged((preferences) => {
    app.ui.applyRoutingPreferences(preferences);
  });
}

if (window.spcBoySB2?.onCatalogReloaded) {
  window.spcBoySB2.onCatalogReloaded((location) => {
    app.ui.handleCatalogReloaded(location).catch((error) => console.error("[SPCBoy] catalog reload refresh failed", error));
  });
}

refs.optionsCloseButton.addEventListener("click", () => {
  app.ui.setOptionsOpen(false);
});

refs.optionsGalleryTab.addEventListener("click", () => {
  state.optionsSection = "gallery";
  app.ui.renderAll();
});

refs.optionsInterfaceTab.addEventListener("click", () => {
  state.optionsSection = "interface";
  app.ui.renderAll();
});

refs.optionsSoundTab.addEventListener("click", () => {
  state.optionsSection = "sound";
  app.ui.renderAll();
});

refs.optionsSystemTab.addEventListener("click", () => {
  state.optionsSection = "system";
  app.ui.refreshDatabaseLocation().catch((error) => console.error(error));
  app.ui.refreshArchiveCacheSummary().catch((error) => console.error(error));
  app.ui.renderAll();
});

const optionsTabs = [refs.optionsGalleryTab, refs.optionsInterfaceTab, refs.optionsSoundTab, refs.optionsSystemTab];
document.querySelector(".options-nav")?.addEventListener("keydown", (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const currentIndex = optionsTabs.indexOf(event.target.closest?.(".options-nav-item"));
  if (currentIndex < 0) return;
  let nextIndex = currentIndex;
  if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % optionsTabs.length;
  else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + optionsTabs.length) % optionsTabs.length;
  else if (event.key === "Home") nextIndex = 0;
  else if (event.key === "End") nextIndex = optionsTabs.length - 1;
  else return;
  event.preventDefault();
  const nextTab = optionsTabs[nextIndex];
  nextTab.focus({ preventScroll: true });
  nextTab.click();
});

refs.optionsColumnMinWidthInput.addEventListener("input", (event) => {
  const requested = Number.parseInt(event.target.value, 10);
  if (!Number.isFinite(requested)) return;
  state.optionsColumnMinWidthCh = Math.max(40, Math.min(100, requested));
  document.documentElement.style.setProperty("--sb-options-column-min-width", `${state.optionsColumnMinWidthCh}ch`);
});
refs.optionsColumnMinWidthInput.addEventListener("change", (event) => {
  const requested = Number.parseInt(event.target.value, 10);
  state.optionsColumnMinWidthCh = Number.isFinite(requested) ? Math.max(40, Math.min(100, requested)) : 60;
  event.target.value = String(state.optionsColumnMinWidthCh);
  app.persistSettings();
  app.ui.renderAll();
});

refs.libraryDatabaseReloadButton.addEventListener("click", () => {
  app.ui.reloadDatabaseLibrary().catch((error) => {
    state.databaseLocationStatus = `Library reload failed • ${error.message}`;
    app.ui.renderAll();
  });
});

refs.libraryDatabaseBrowseButton.addEventListener("click", () => {
  app.ui.chooseDatabaseLocation().catch((error) => {
    state.databaseLocationStatus = `Database not selected • ${error.message}`;
    app.ui.renderAll();
  });
});

refs.libraryDatabaseShowButton.addEventListener("click", () => {
  const path = state.databaseLocation?.path;
  if (path) window.spcBoySB2?.showInFinder?.(path).catch?.((error) => console.error(error));
});

refs.libraryDatabaseDefaultButton.addEventListener("click", () => {
  app.ui.useDefaultDatabaseLocation().catch((error) => {
    state.databaseLocationStatus = `Could not select default database • ${error.message}`;
    app.ui.renderAll();
  });
});

refs.favoriteHistoricalSortCheckbox.addEventListener("change", (event) => {
  state.favoriteSortOrder = event.target.checked ? "historical" : "alphabetical";
  if (state.playlistTitle === "Favorites") {
    state.playlistSortEnabled = event.target.checked;
    state.sortColumn = event.target.checked ? "timestamp" : null;
    state.sortDirection = "ascending";
  }
  app.persistSettings();
  app.ui.refreshFavorites()
    .then(() => app.ui.renderAll())
    .catch((error) => console.error("[SPCBoy] favorites order failed", error));
});

refs.libraryClearCacheButton.addEventListener("click", () => {
  app.ui.clearLibraryArchiveCache().catch((error) => console.error(error));
});

refs.libraryShowCacheButton.addEventListener("click", () => {
  app.ui.showLibraryArchiveCacheInFinder().catch((error) => console.error(error));
});

refs.libraryCacheBrowseButton?.addEventListener("click", () => {
  if (state.archiveCacheLocation) window.spcBoySB2?.showInFinder?.(state.archiveCacheLocation);
});

refs.libraryCacheDefaultButton?.addEventListener("click", () => {
  app.ui.refreshArchiveCacheSummary().catch((error) => console.error(error));
});

refs.archiveCacheEnabledCheckbox.addEventListener("change", (event) => {
  app.ui.setArchiveCacheEnabled(event.target.checked);
});

refs.archiveCacheLimitInput.addEventListener("change", (event) => {
  const gigabytes = Number(event.target.value);
  const requestedBytes = Number.isFinite(gigabytes) ? gigabytes * 1024 * 1024 * 1024 : NaN;
  app.ui.setArchiveCacheLimit(requestedBytes);
});

refs.optionsOverlay.addEventListener("click", (event) => {
  if (event.target === refs.optionsOverlay) {
    app.ui.setOptionsOpen(false);
  }
});

refs.sidebarSearchInput.addEventListener("input", (event) => {
  app.ui.updateSidebarSearch(event.target.value);
});
refs.sidebarSearchInput.addEventListener("focus", () => app.ui.prepareSidebarSearch());

refs.sidebarViewToggleButton?.addEventListener("click", () => {
  app.ui.cycleSidebarMode().catch((error) => console.error("[SPCBoy] sidebar view switch failed", error));
});

refs.sidebarGalleryButton?.addEventListener("click", () => {
  app.ui.showGalleryPlaylist().catch((error) => console.error("[SPCBoy] gallery view failed", error));
});

refs.sidebarHistoryButton?.addEventListener("click", () => {
  app.ui.showPlaybackHistory().catch((error) => console.error("[SPCBoy] playback history failed", error));
});

refs.sidebarFavoritesButton?.addEventListener("click", () => {
  app.ui.showFavoritesPlaylist().catch((error) => console.error("[SPCBoy] favorites playlist failed", error));
});

refs.toolbarVolumeButton?.addEventListener("click", () => app.ui.toggleToolbarVolumePopover());
refs.toolbarVolumeInput?.addEventListener("input", (event) => app.ui.setAppVolume(Number(event.target.value) / 100));
document.addEventListener("pointerdown", (event) => {
  if (!refs.toolbarVolumeControl?.contains(event.target)) app.ui.setToolbarVolumePopoverOpen(false);
});

if (window.spcBoySB2?.onTransportShortcut) {
  window.spcBoySB2.onTransportShortcut((action) => {
    if (action === "settings") {
      app.ui.toggleOptionsOpen();
      return;
    }

    if (action === "toggle") {
      app.playback.togglePlayback().catch((error) => {
        console.error(error);
      });
      return;
    }

    if (action === "previous") {
      app.playback.playAdjacent(-1);
      return;
    }

    if (action === "next") {
      app.playback.playAdjacent(1);
    }
  });
}

if (window.spcBoySB2?.onNativePlaybackState) {
  window.spcBoySB2.onNativePlaybackState((snapshot) => {
    app.playback.handleNativePlaybackState(snapshot);
  });
}

if (window.spcBoySB2?.onNativePlaybackEnded) {
  window.spcBoySB2.onNativePlaybackEnded((snapshot) => {
    app.playback.handleNativePlaybackEnded(snapshot);
  });
}

if (window.spcBoySB2?.onQueuedFadeReady) {
  window.spcBoySB2.onQueuedFadeReady((event) => app.playback.handleQueuedFadeReady(event));
}

if (window.spcBoySB2?.onNativeAACExport) {
  window.spcBoySB2.onNativeAACExport((event) => {
    app.playback.handleAACExportEvent(event);
  });
}

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && refs.toolbarVolumePopover && !refs.toolbarVolumePopover.hidden) {
    event.preventDefault();
    app.ui.setToolbarVolumePopoverOpen(false, { returnFocus: true });
    return;
  }
  const target = event.target;
  const isRangeInput = target instanceof HTMLInputElement && target.type === "range";
  if (!event.metaKey && !event.ctrlKey && !event.altKey && (event.key === "-" || event.key === "=" || event.key === "Subtract" || event.key === "Equal") && (!target || !target.isContentEditable) && (!target.tagName || target.tagName !== "TEXTAREA") && (!target.tagName || target.tagName !== "INPUT" || isRangeInput)) {
    event.preventDefault();
    app.ui.adjustAppVolume(event.key === "-" || event.key === "Subtract" ? -0.05 : 0.05);
    return;
  }
  const isTextEntry = target instanceof HTMLElement && (
    (target.tagName === "INPUT" && target.type !== "range") ||
    target.tagName === "TEXTAREA" ||
    target.isContentEditable
  );

  if (isTextEntry) {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "a") {
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        target.select();
        event.preventDefault();
      }
      return;
    }

    if (event.key === "Enter") {
      const input = target;
      input.blur();
      event.preventDefault();
      return;
    }

    if (event.key === "Escape" && state.optionsOpen) {
      event.preventDefault();
      app.ui.setOptionsOpen(false);
    }
    return;
  }

  if (event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "f" && !state.optionsOpen) {
    event.preventDefault();
    app.ui.showFavoritesPlaylist().catch((error) => console.error("[SPCBoy] favorites playlist failed", error));
    return;
  }

  if (event.metaKey && event.shiftKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "g" && !state.optionsOpen) {
    event.preventDefault();
    app.ui.showGalleryPlaylist().catch((error) => console.error("[SPCBoy] gallery view failed", error));
    return;
  }

  if (event.metaKey && !event.shiftKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === "d" && !state.optionsOpen) {
    event.preventDefault();
    app.ui.toggleSelectedFavorites().catch((error) => console.error("[SPCBoy] favorite toggle failed", error));
    return;
  }

  if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "a" && !state.optionsOpen && app.ui.isPlaylistSelectionTarget(event.target)) {
    event.preventDefault();
    app.ui.selectAllPlaylistTracks();
    return;
  }

  if (event.key === "F7") {
    event.preventDefault();
    app.playback.playAdjacent(-1);
    return;
  }

  if (event.key === "F8") {
    event.preventDefault();
    app.playback.togglePlayback().catch((error) => {
      console.error(error);
    });
    return;
  }

  if (event.key === "F9") {
    event.preventDefault();
    app.playback.playAdjacent(1);
    return;
  }

  if (event.metaKey && !event.ctrlKey && !event.altKey && !state.optionsOpen && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    if (app.ui.jumpFocusedListToEdge(event.key === "ArrowDown", event.target)) {
      event.preventDefault();
      return;
    }
  }

  if (event.key === "ArrowDown" && !state.optionsOpen) {
    event.preventDefault();
    app.ui.moveSelection(1, { range: event.shiftKey, extend: event.metaKey || event.ctrlKey });
    return;
  }

  if (event.key === "ArrowUp" && !state.optionsOpen) {
    event.preventDefault();
    app.ui.moveSelection(-1, { range: event.shiftKey, extend: event.metaKey || event.ctrlKey });
    return;
  }

  if (event.key === "Enter" && !state.optionsOpen) {
    // Native controls already dispatch their own activation click for Enter.
    // Letting this document handler continue would also activate the current
    // playlist selection, which can replay the first row after a toolbar
    // button receives focus.
    const nativeControlTarget = target instanceof HTMLElement && (
      target.matches("button, select, option, a, input, [role=button], [role=tab]")
    );
    if (nativeControlTarget) return;
    event.preventDefault();
    // WebKit can deliver Enter from the table body after a virtualized row
    // has been recycled. Keep that activation in the playlist domain so it
    // cannot fall through to the sidebar's database loader, which otherwise
    // starts the first track of the selected game.
    const playlistTarget = refs.playlistScrollWrap?.contains(event.target)
      || refs.playlistBodyWrap?.contains(event.target)
      || refs.playlistBody?.contains(event.target)
      || app.ui.isPlaylistSelectionTarget(event.target);
    if (playlistTarget) {
      app.ui.playSelectedTrack();
      return;
    }
    app.ui.activateFocusedItem(event.target).then((handled) => {
      if (handled) return;
      if (state.sidebarView.contentMode === "database") {
        app.ui.activateDatabaseSelection();
        return;
      }
      app.ui.playSelectedTrack();
    }).catch((error) => console.error("[SPCBoy] Enter activation failed", error));
    return;
  }

  if (event.key === "Escape" && state.optionsOpen) {
    event.preventDefault();
    app.ui.setOptionsOpen(false);
  }
});

app.flushPendingState = async () => {
  await app.flushSettings();
  await app.ui.flushPlaylistTabs();
};
window.addEventListener("pagehide", () => {
  void app.flushPendingState().catch((error) => console.error("[SPCBoy] final save failed", error));
});

app.ui.bootstrap().catch((error) => {
  console.error(error);
  app.ui.failStartup(error?.message || error);
  if (!window.spcBoySB2?.isOptionsWindow) {
    state.databaseSidebarLoading = false;
    state.databaseSidebarError = `Catalog startup failed: ${error?.message || error}`;
    app.ui.renderAll();
  }
});

window.addEventListener("focus", () => {
  if (window.spcBoySB2?.isOptionsWindow) return;
  app.ui.refreshFavorites()
    .then(() => {
      app.ui.renderSidebar();
      // Rebuilding the table clears its rows before the next animation frame.
      // WebKit clamps the scroller to zero during that gap, so refresh only
      // the favorite buttons in place when the window regains focus.
      app.ui.refreshPlaylistFavoriteRows();
    })
    .catch((error) => console.error("[SPCBoy] Favorites refresh failed", error));
});
})();
