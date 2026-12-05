import AppKit
import ArchiveCacheCore
import CatalogReader
import CatalogPlaylistCore
import CatalogPlaylistPresentationCore
import CatalogBrowserCore
import CatalogGalleryCore
import CatalogSessionCore
import Darwin
import FavoriteStoreCore
import FavoriteTrackCore
import FrontendStartupCore
import FrontendPreferencesCore
import Foundation
import PlaybackQueueCore
import PlaybackHistoryCore
import PlaybackTransportCore
import PlaylistIdentityCore
import PlaylistTabsPersistenceCore
import VGMBoyEndpointCore
import VGMBoyKit
import WebKit

struct SB2EqualizerPreferencesPatch: Codable, Sendable {
    let equalizerEnabled: Bool
    let equalizerBandGains: [Double]
}

/// The only JavaScript-to-native boundary in SPCBOY SB2.
///
/// The web skin owns presentation and sends named requests. Swift owns the
/// read-only catalog and returns plain JSON records. Transport completion
/// decisions are delegated to WKPlaybackBridge rather than owned by this
/// catalog bridge, keeping playback policy in the shared native boundary.
final class WKNativeBridge: NSObject, WKScriptMessageHandler {
    /// Bounded native retention for the currently projected catalog playlists.
    /// WebKit can request an explicit shared sort using only its session and
    /// row IDs; it never sends display/metadata fields back for re-comparison.
    private final class CatalogPlaylistSortStore: @unchecked Sendable {
        private let lock = NSLock()
        private var recordsBySessionID: [String: [String: CatalogPlaylistSortRecord]] = [:]
        private var sessionOrder: [String] = []
        private let maximumSessionCount = 8

        func store(_ records: [CatalogPlaylistSortRecord]) -> String {
            let sessionID = UUID().uuidString
            let recordsByID = Dictionary(records.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
            lock.lock()
            recordsBySessionID[sessionID] = recordsByID
            sessionOrder.append(sessionID)
            while sessionOrder.count > maximumSessionCount {
                recordsBySessionID.removeValue(forKey: sessionOrder.removeFirst())
            }
            lock.unlock()
            return sessionID
        }

        func orderedIDs(
            sessionID: String,
            expectedIDs: [String],
            column: CatalogPlaylistSortColumn,
            direction: CatalogPlaylistSortDirection
        ) throws -> [String] {
            lock.lock()
            let recordsByID = recordsBySessionID[sessionID]
            lock.unlock()
            guard let recordsByID,
                  expectedIDs.count == recordsByID.count,
                  Set(expectedIDs).count == expectedIDs.count,
                  Set(expectedIDs) == Set(recordsByID.keys) else {
                throw BridgeError.invalidArguments
            }
            return CatalogPlaylistSorting.orderedIDs(
                records: expectedIDs.compactMap { recordsByID[$0] },
                column: column,
                direction: direction
            )
        }
    }

    nonisolated private static let catalogPlaylistSortStore = CatalogPlaylistSortStore()
    private let catalogURL: URL
    private let isOptionsWindow: Bool
    private let catalogSessions = CatalogSessionCoordinator()
    private let queuedFadeScheduler = PlaybackQueuedFadeScheduler()
    private weak var playbackEventWebView: WKWebView?

    var onOpenOptionsWindow: (() -> Void)?
    var onCloseOptionsWindow: (() -> Void)?
    var onCloseMainWindow: (() -> Void)?
    var onWindowAction: ((String) -> Void)?
    var onChooseAACExportDirectory: (() -> String?)?
    var onAppearanceSettingsChanged: (([String: Any]) -> Void)?
    var onFrontendSettingsChanged: (([String: Any]) -> Void)?
    var onFrontendEqualizerSettingsChanged: ((SB2EqualizerPreferencesPatch) -> Void)?
    var onCatalogReloaded: (@MainActor (String) -> Void)?
    var onPlaybackEvent: (@MainActor (String, [String: Any]) -> Void)?
    var onNowPlayingInfoChanged: (@MainActor (RemoteTransportNowPlaying?) -> Void)?

    init(catalogURL: URL = WKNativeBridge.defaultCatalogURL, isOptionsWindow: Bool = false) {
        self.catalogURL = catalogURL
        self.isOptionsWindow = isOptionsWindow
        super.init()
    }

    func attachPlaybackEvents(to webView: WKWebView) {
        playbackEventWebView = webView
        WKPlaybackBridge.shared.setStatusHandler { [weak self] status in
            Task { @MainActor [weak self] in
                self?.publishNativePlaybackState(status)
            }
        }
        WKPlaybackBridge.shared.setNaturalEndHandler { [weak self] status in
            Task { @MainActor [weak self] in
                self?.publishNativePlaybackEnded(status)
            }
        }
        WKPlaybackBridge.shared.setExportEventHandler { [weak self] event in
            Task { @MainActor [weak self] in
                self?.publishPlaybackEvent(name: "nativeAACExport", payload: [
                    "id": event.id,
                    "state": event.state,
                    "rendered_frames": event.renderedFrames,
                    "total_frames": event.totalFrames,
                    "message": event.message ?? NSNull()
                ])
            }
        }
    }

    static var defaultCatalogURL: URL {
        if let override = ProcessInfo.processInfo.environment["SPCBOY_SB2_CATALOG_PATH"]?
            .trimmingCharacters(in: .whitespacesAndNewlines),
           !override.isEmpty {
            return URL(fileURLWithPath: override).standardizedFileURL
        }
        return FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Application Support/CocoaSpice/Library.sqlite")
    }

    private static var playbackBackendManifest: [[String: Any]] {
        FormatRegistry.playbackDescriptors
            .filter { SB2PlaybackAdmission.permits($0) }
            .map { descriptor in
                var result = backend(
                    descriptor.id,
                    extensions: descriptor.extensions,
                    supportsLongPlay: descriptor.supportsLongPlay,
                    supportsTempo: descriptor.supportsTempo,
                    hasNaturalEnding: descriptor.hasNaturalEnding
                )
                result["tempoMinimum"] = FormatRegistry.effectiveTempo(0.0001, familyID: descriptor.familyID)
                result["tempoMaximum"] = FormatRegistry.effectiveTempo(8, familyID: descriptor.familyID)
                result["tempoPrecision"] = descriptor.familyID == "libvgm" ? 0.001 : 0
                return result
            }
    }

    private static func backend(
        _ id: String,
        extensions: Set<String>,
        supportsLongPlay: Bool,
        supportsTempo: Bool,
        hasNaturalEnding: Bool
    ) -> [String: Any] {
        return [
            "id": id,
            "extensions": extensions.sorted(),
            "supportsLongPlay": supportsLongPlay,
            "supportsTempo": supportsTempo,
            "hasNaturalEnding": hasNaturalEnding,
            "playbackSpeedMode": supportsTempo ? "native-tempo" : "none",
            "playbackSpeedExtensions": supportsTempo ? extensions.sorted() : []
        ]
    }

    func userScript() -> WKUserScript {
        let optionsWindowFlag = isOptionsWindow ? "true" : "false"
        return WKUserScript(source: """
        (() => {
          const pending = new Map();
          const listeners = new Map();
          let nextRequestID = 1;

          function request(method, args = []) {
            return new Promise((resolve, reject) => {
              const id = String(nextRequestID++);
              pending.set(id, { resolve, reject });
              window.webkit.messageHandlers.spcBoySB2.postMessage({ id, method, args });
            });
          }

          window.__spcBoySB2Reply = (id, ok, value) => {
            const entry = pending.get(String(id));
            if (!entry) return;
            pending.delete(String(id));
            if (ok) entry.resolve(value);
            else entry.reject(Object.assign(new Error(value?.message || "Native request failed."), value || {}));
          };

          window.__spcBoySB2Event = (name, value) => {
            for (const listener of listeners.get(name) || []) listener(value);
          };

          const on = (name, listener) => {
            if (typeof listener !== "function") return () => {};
            const entries = listeners.get(name) || new Set();
            entries.add(listener);
            listeners.set(name, entries);
            return () => entries.delete(listener);
          };

          const api = {
            isOptionsWindow: \(optionsWindowFlag),
            volumeDetentCount: \(FrontendPlaybackVolumeScale.detentCount),
            playbackBackends: \(Self.json(Self.playbackBackendManifest)),
            startupStages: \(Self.json(FrontendStartupStage.allCases.map(\.manifest))),
            startupTiming: {
              revealDelayMilliseconds: \(FrontendStartupTiming.revealDelayMilliseconds),
              readyConfirmationMilliseconds: \(FrontendStartupTiming.readyConfirmationMilliseconds)
            },
            processCPUTimeMilliseconds: () => request("processCPUTimeMilliseconds"),
            bootstrap: (...args) => request("bootstrap", args),
            playlistTabsLoad: () => request("playlistTabsLoad"),
            playlistTabsSave: (...args) => request("playlistTabsSave", args),
            playlistTabsReduce: (...args) => request("playlistTabsReduce", args),
            databaseLocation: (...args) => request("databaseLocation", args),
            databaseRoots: (...args) => request("databaseRoots", args),
            databaseGames: (...args) => request("databaseGames", args),
            databaseGalleryGames: (...args) => request("databaseGalleryGames", args),
            galleryArtworkRead: (...args) => request("galleryArtworkRead", args),
            databaseFiles: (...args) => request("databaseFiles", args),
            databaseFileTree: (...args) => request("databaseFileTree", args),
            databaseSearchGames: (...args) => request("databaseSearchGames", args),
            databaseGameTracks: (...args) => request("databaseGameTracks", args),
            databaseFileTracks: (...args) => request("databaseFileTracks", args),
            databaseFolderTracks: (...args) => request("databaseFolderTracks", args),
            databasePlaylistSort: (...args) => request("databasePlaylistSort", args),
            playlistProjectionSort: (...args) => request("playlistProjectionSort", args),
            databaseGroupState: (...args) => request("databaseGroupState", args),
            catalogSessionInvalidate: (...args) => request("catalogSessionInvalidate", args),
            playbackQueueAdjacent: (...args) => request("playbackQueueAdjacent", args),
            playbackCompletionRetire: (...args) => request("playbackCompletionRetire", args),
            playbackFadeDuration: (...args) => request("playbackFadeDuration", args),
            playbackFadePlan: (...args) => request("playbackFadePlan", args),
            queuedFadeStart: (...args) => request("queuedFadeStart", args),
            queuedFadeRampReady: (...args) => request("queuedFadeRampReady", args),
            queuedFadeCancel: (...args) => request("queuedFadeCancel", args),
            queuedSkipBegin: (...args) => request("queuedSkipBegin", args),
            queuedSkipClaim: (...args) => request("queuedSkipClaim", args),
            queuedSkipCancel: (...args) => request("queuedSkipCancel", args),
            favoritesList: (...args) => request("favoritesList", args),
            favoritesToggle: (...args) => request("favoritesToggle", args),
            favoritesRevision: () => request("favoritesRevision"),
            playbackHistoryList: () => request("playbackHistoryList"),
            playbackHistoryRecord: (...args) => request("playbackHistoryRecord", args),
            frontendOptionsManifest: () => request("frontendOptionsManifest"),
            frontendSettingsLoad: (...args) => request("frontendSettingsLoad", args),
            frontendSettingsSave: (...args) => request("frontendSettingsSave", args),
            frontendEqualizerSettingsSave: (...args) => request("frontendEqualizerSettingsSave", args),
            endpointSurface: (...args) => request("endpointSurface", args),
            reloadDatabaseLibrary: (...args) => request("reloadDatabaseLibrary", args),
            configureArchiveCache: (...args) => request("configureArchiveCache", args),
            archiveCacheSummary: (...args) => request("archiveCacheSummary", args),
            archiveCacheLocation: (...args) => request("archiveCacheLocation", args),
            clearArchiveCache: (...args) => request("clearArchiveCache", args),
            showArchiveCacheInFinder: () => request("showArchiveCacheInFinder"),
            setRoutingPreferences: (...args) => request("setRoutingPreferences", args),
            setAppearanceSettings: (...args) => request("setAppearanceSettings", args),
            chooseAACExportDirectory: () => request("chooseAACExportDirectory"),
            defaultAACExportDirectory: () => request("defaultAACExportDirectory"),
            openOptionsWindow: () => request("openOptionsWindow"),
            closeOptionsWindow: () => request("closeOptionsWindow"),
            closeMainWindow: () => request("closeMainWindow"),
            windowAction: (...args) => request("windowAction", args),
            showInFinder: (...args) => request("showInFinder", args),
            nativePlaybackInit: (...args) => request("nativePlaybackInit", args),
            nativePlaybackAudioConfig: (...args) => request("nativePlaybackAudioConfig", args),
            nativePlaybackSetEqualizer: (...args) => request("nativePlaybackSetEqualizer", args),
            nativePlaybackSetVolume: (...args) => request("nativePlaybackSetVolume", args),
            nativePlaybackSetMono: (...args) => request("nativePlaybackSetMono", args),
            nativePlaybackTiming: (...args) => request("nativePlaybackTiming", args),
            nativePlaybackReconfigure: (...args) => request("nativePlaybackReconfigure", args),
            nativePlaybackStart: (...args) => request("nativePlaybackStart", args),
            nativePlaybackResume: (...args) => request("nativePlaybackResume", args),
            nativePlaybackPause: (...args) => request("nativePlaybackPause", args),
            nativePlaybackStop: (...args) => request("nativePlaybackStop", args),
            nativePlaybackClose: (...args) => request("nativePlaybackClose", args),
            nativePlaybackUnload: (...args) => request("nativePlaybackUnload", args),
            nativePlaybackSeek: (...args) => request("nativePlaybackSeek", args),
            nativePlaybackSetTempo: (...args) => request("nativePlaybackSetTempo", args),
            nativePlaybackState: (...args) => request("nativePlaybackState", args),
            nativePlaybackRampGain: (...args) => request("nativePlaybackRampGain", args),
            nativePlaybackRestoreQueuedSkipGain: (...args) => request("nativePlaybackRestoreQueuedSkipGain", args),
            nativePlaybackQueuedSkipDecision: (...args) => request("nativePlaybackQueuedSkipDecision", args),
            setNowPlayingInfo: (...args) => request("setNowPlayingInfo", args),
            nativeExportAAC: (...args) => request("nativeExportAAC", args),
            nativeCancelAACExport: (...args) => request("nativeExportAACCancel", args),
            setPlaybackPowerSaveBlocker: (...args) => request("setPlaybackPowerSaveBlocker", args),
            onCatalogReloaded: (listener) => on("catalogReloaded", listener),
            onLibrarySnapshot: (listener) => on("librarySnapshot", listener),
            onLibraryCommand: (listener) => on("libraryCommand", listener),
            onNativePlaybackState: (listener) => on("nativePlaybackState", listener),
            onNativePlaybackEnded: (listener) => on("nativePlaybackEnded", listener),
            onQueuedFadeReady: (listener) => on("queuedFadeReady", listener),
            onNativeAACExport: (listener) => on("nativeAACExport", listener),
            onAppearanceSettingsChanged: (listener) => on("appearanceSettingsChanged", listener),
            onFrontendSettingsChanged: (listener) => on("frontendSettingsChanged", listener),
            onRoutingPreferencesChanged: (listener) => on("routingPreferencesChanged", listener),
            onTransportShortcut: (listener) => on("transportShortcut", listener),
            onScanLogData: (listener) => on("scanLogData", listener)
          };
          window.spcBoySB2 = Object.freeze(api);
        })();
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "spcBoySB2",
              message.frameInfo.isMainFrame,
              SB2WebContentPolicy.isTrustedDocument(message.frameInfo.request.url),
              SB2WebContentPolicy.isTrustedDocument(message.webView?.url),
              let body = message.body as? [String: Any],
              let id = body["id"] as? String,
              let method = body["method"] as? String,
              let args = body["args"] as? [Any] else { return }

        print("[SPCBOY SB2] request \(method)")

        // These transitions must run in WebKit receipt order, before detached
        // bridge work can reorder a start, acknowledgement, or cancellation.
        if ["queuedSkipBegin", "queuedSkipClaim", "queuedSkipCancel"].contains(method) {
            guard let payload = args.first as? [String: Any], let token = payload["token"] as? String,
                  !token.isEmpty else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidArguments.localizedDescription])) }
                return
            }
            let accepted = WKPlaybackBridge.shared.queuedSkipLifecycle(method, token: token)
            Task { await Self.reply(to: message.webView, id: id, success: true, valueJSON: accepted ? "true" : "false") }
            return
        }
        if ["queuedFadeStart", "queuedFadeRampReady", "queuedFadeCancel"].contains(method) {
            guard let payload = args.first as? [String: Any], let token = payload["token"] as? String,
                  !token.isEmpty else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidArguments.localizedDescription])) }
                return
            }
            var accepted = true
            if method == "queuedFadeStart" {
                if let duration = payload["durationMilliseconds"] as? Int,
                   let fallback = payload["fallbackMilliseconds"] as? Int {
                    accepted = queuedFadeScheduler.start(token: token, durationMilliseconds: duration,
                                                         fallbackMilliseconds: fallback) { [weak self] token in
                        Task { @MainActor [weak self] in
                            self?.publishPlaybackEvent(name: "queuedFadeReady", payload: ["token": token])
                        }
                    }
                } else { accepted = false }
            } else if method == "queuedFadeRampReady" {
                queuedFadeScheduler.rampReady(token: token)
            } else {
                queuedFadeScheduler.cancel(token: token)
            }
            Task { await Self.reply(to: message.webView, id: id, success: accepted, valueJSON: accepted ? "true" : Self.json(["message": BridgeError.invalidArguments.localizedDescription])) }
            return
        }

        if method == "openOptionsWindow" || method == "closeOptionsWindow" || method == "closeMainWindow" {
            let handler: (() -> Void)?
            switch method {
            case "openOptionsWindow": handler = onOpenOptionsWindow
            case "closeOptionsWindow": handler = onCloseOptionsWindow
            default: handler = onCloseMainWindow
            }
            Task { @MainActor in handler?() }
            Task {
                await Self.reply(to: message.webView, id: id, success: true, valueJSON: "null")
            }
            return
        }

        if method == "windowAction" {
            guard let action = args.first as? String,
                  ["close", "minimize", "zoom"].contains(action) else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidArguments.localizedDescription])) }
                return
            }
            let handler = onWindowAction
            Task { @MainActor in handler?(action) }
            Task {
                await Self.reply(to: message.webView, id: id, success: true, valueJSON: "null")
            }
            return
        }

        if method == "setAppearanceSettings" {
            let settings = args.first as? [String: Any] ?? [:]
            let handler = onAppearanceSettingsChanged
            Task { @MainActor in handler?(settings) }
            Task {
                await Self.reply(to: message.webView, id: id, success: true, valueJSON: "null")
            }
            return
        }

        if method == "setNowPlayingInfo" {
            let item = (args.first as? [String: Any]).flatMap(RemoteTransportNowPlaying.init(payload:))
            let handler = onNowPlayingInfoChanged
            Task { @MainActor in
                handler?(item)
                await Self.reply(to: message.webView, id: id, success: true, valueJSON: "null")
            }
            return
        }

        if method == "frontendSettingsSave" {
            guard let settings = args.first as? [String: Any] else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidSettings.localizedDescription])) }
                return
            }
            let handler = onFrontendSettingsChanged
            do {
                let savedSettings = try Self.frontendSettingsSave(settings)
                Task { @MainActor in
                    let normalized = try? Self.object(savedSettings) as? [String: Any]
                    let patch = Dictionary(uniqueKeysWithValues: settings.keys.map {
                        ($0, normalized?[$0] ?? NSNull())
                    })
                    handler?(patch)
                    await Self.reply(to: message.webView, id: id, success: true, valueJSON: "true")
                }
            } catch {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": error.localizedDescription])) }
            }
            return
        }

        if method == "frontendEqualizerSettingsSave" {
            guard let settings = args.first as? [String: Any] else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidSettings.localizedDescription])) }
                return
            }
            let handler = onFrontendEqualizerSettingsChanged
            do {
                let equalizerSettings = try Self.frontendEqualizerSettingsSave(settings)
                Task { @MainActor in
                    handler?(equalizerSettings)
                    await Self.reply(to: message.webView, id: id, success: true, valueJSON: "true")
                }
            } catch {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": error.localizedDescription])) }
            }
            return
        }

        if method == "catalogSessionInvalidate" {
            guard let rawScope = args.first as? String,
                  let scope = CatalogSessionScope(rawValue: rawScope) else {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": BridgeError.invalidArguments.localizedDescription])) }
                return
            }
            let generation = catalogSessions.begin(scope)
            Task { await Self.reply(to: message.webView, id: id, success: true, valueJSON: Self.json(generation)) }
            return
        }

        if method == "playbackCompletionRetire" {
            do {
                let result = try completionRetirementResponse(args)
                Task { await Self.reply(to: message.webView, id: id, success: true, valueJSON: Self.json(result)) }
            } catch {
                Task { await Self.reply(to: message.webView, id: id, success: false, valueJSON: Self.json(["message": error.localizedDescription])) }
            }
            return
        }

        if method == "chooseAACExportDirectory" {
            let chooser = onChooseAACExportDirectory
            Task { @MainActor in
                guard let selectedPath = chooser?() else {
                    await Self.reply(to: message.webView, id: id, success: true, valueJSON: "null")
                    return
                }
                await Self.reply(to: message.webView, id: id, success: true, valueJSON: Self.json(selectedPath))
            }
            return
        }

        let catalogScope = CatalogSessionScope.scope(for: method)
        let catalogGeneration = catalogScope.map { catalogSessions.begin($0) }
        let requestMethod = method
        // Assign lifecycle ownership before detached work can be reordered.
        let playbackRequestID = WKPlaybackBridge.shared.reservePlaybackRequest(for: method)
        var detachedArguments = args
        if method == "nativePlaybackReconfigure",
           var settings = args.first as? [String: Any],
           settings["expectedGeneration"] is Int {
            // Stamp on the WebKit message handler before detached tasks can
            // reorder work. The native counter outlives a recreated WebView.
            settings["settingsRevision"] = WKPlaybackBridge.shared.reserveSettingsRevision()
            detachedArguments[0] = settings
        } else if method == "nativePlaybackSeek",
                  var seek = args.first as? [String: Any],
                  seek["expectedGeneration"] is Int {
            seek["seekRevision"] = WKPlaybackBridge.shared.reserveSeekRevision()
            detachedArguments[0] = seek
        } else if ["nativePlaybackRampGain", "nativePlaybackRestoreQueuedSkipGain"].contains(method),
                  var ramp = args.first as? [String: Any],
                  ramp["expectedGeneration"] is Int {
            ramp["rampRevision"] = WKPlaybackBridge.shared.reserveRampRevision()
            detachedArguments[0] = ramp
        }
        let requestArgumentsJSON = Self.json(detachedArguments)
        let requestCatalogURL = catalogURL
        Task { [weak self, webView = message.webView] in
            let response: (success: Bool, valueJSON: String) = await Task.detached(priority: .userInitiated) {
                do {
                    guard let data = requestArgumentsJSON.data(using: .utf8),
                          let detachedArgs = try JSONSerialization.jsonObject(with: data) as? [Any] else {
                        throw BridgeError.invalidArguments
                    }
                    let result = try Self.handle(method: requestMethod, args: detachedArgs, catalogURL: requestCatalogURL,
                                                 playbackRequestID: playbackRequestID)
                    return (true, Self.json(result))
                } catch {
                    print("[SPCBOY SB2] request \(requestMethod) failed: \(error.localizedDescription)")
                    return (false, Self.json(["message": error.localizedDescription]))
                }
            }.value

            guard let self else { return }
            var success = response.success
            var valueJSON = response.valueJSON
            if let catalogScope, let catalogGeneration {
                let isStale = !self.catalogSessions.isCurrent(catalogGeneration, for: catalogScope)
                if !isStale {
                    self.catalogSessions.finish(catalogGeneration, for: catalogScope)
                } else {
                    // Every request still receives a reply, but stale catalog
                    // work cannot publish data into the WebKit session.
                    success = true
                    valueJSON = Self.json(["stale": true])
                }
            }
            await Self.reply(to: webView, id: id, success: success, valueJSON: valueJSON)
            if requestMethod == "reloadDatabaseLibrary",
               success,
               let onCatalogReloaded = self.onCatalogReloaded {
                onCatalogReloaded(valueJSON)
            }
        }
    }

    private static func reply(to webView: WKWebView?, id: String, success: Bool, valueJSON: String) async {
        guard let webView else { return }
        let idJSON = json(id)
        await MainActor.run {
            webView.evaluateJavaScript("window.__spcBoySB2Reply(\(idJSON), \(success ? "true" : "false"), \(valueJSON));", completionHandler: nil)
        }
    }

    private func completionRetirementResponse(_ args: [Any]) throws -> Any {
        guard let payload = args.first as? [String: Any] else {
            throw BridgeError.invalidArguments
        }
        let data = try JSONSerialization.data(withJSONObject: payload)
        let lifecycleRequest = try JSONDecoder().decode(PlaybackContinuationRequest.self, from: data)
        guard let decision = WKPlaybackBridge.shared.retireCompletedPlayback(lifecycleRequest) else {
            return NSNull()
        }
        return try Self.object(PlaybackContinuationResponse(decision: decision))
    }

    @MainActor
    private func publishNativePlaybackState(_ status: PlaybackTransportStatus) {
        publishPlaybackEvent(name: "nativePlaybackState", payload: playbackPayload(status))
    }

    @MainActor
    private func publishNativePlaybackEnded(_ status: PlaybackTransportStatus) {
        publishPlaybackEvent(
            name: "nativePlaybackEnded",
            payload: playbackPayload(status, transportState: "ended", reachedEnd: true)
        )
    }

    @MainActor
    private func playbackPayload(
        _ status: PlaybackTransportStatus,
        transportState forcedTransportState: String? = nil,
        reachedEnd forcedReachedEnd: Bool? = nil
    ) -> [String: Any] {
        PlaybackTransportStatusPayload(
            status: status,
            forcedTransportState: forcedTransportState,
            forcedReachedEnd: forcedReachedEnd
        ).jsonObject()
    }

    @MainActor
    private func publishPlaybackEvent(name: String, payload: [String: Any]) {
        if let onPlaybackEvent {
            onPlaybackEvent(name, payload)
            return
        }
        let valueJSON = Self.json(payload)
        guard let webView = playbackEventWebView else { return }
        Task { @MainActor in
            _ = try? await webView.evaluateJavaScript(
                "window.__spcBoySB2Event(\(Self.json(name)), \(valueJSON));"
            )
        }
    }

    nonisolated private static func handle(method: String, args: [Any], catalogURL: URL, playbackRequestID: Int?) throws -> Any {
        switch method {
        case "processCPUTimeMilliseconds":
            var usage = rusage()
            guard getrusage(RUSAGE_SELF, &usage) == 0 else { return NSNull() }
            let userMilliseconds = Double(usage.ru_utime.tv_sec) * 1_000
                + Double(usage.ru_utime.tv_usec) / 1_000
            let systemMilliseconds = Double(usage.ru_stime.tv_sec) * 1_000
                + Double(usage.ru_stime.tv_usec) / 1_000
            return userMilliseconds + systemMilliseconds
        case "bootstrap":
            return emptySnapshot()
        case "playlistTabsLoad":
            return try PlaylistTabsStore.shared.load()
        case "playlistTabsSave":
            guard let payload = args.first as? [String: Any] else { throw BridgeError.invalidArguments }
            return try PlaylistTabsStore.shared.save(payload)
        case "playlistTabsReduce":
            guard let payload = args.first as? [String: Any],
                  JSONSerialization.isValidJSONObject(payload) else {
                throw BridgeError.invalidArguments
            }
            let request = try JSONDecoder().decode(
                PlaylistTabOrderTransitionRequest.self,
                from: JSONSerialization.data(withJSONObject: payload)
            )
            return try Self.object(PlaylistTabOrderReducer.reduce(
                state: request.state,
                action: request.action
            ))
        case "showInFinder":
            guard let path = args.first as? String else { return false }
            NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: path).standardizedFileURL])
            return true
        case "showArchiveCacheInFinder":
            let url = URL(fileURLWithPath: SB2ArchiveMaterialization.cacheLocation())
            try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
            NSWorkspace.shared.activateFileViewerSelecting([url.standardizedFileURL])
            return true
        case "defaultAACExportDirectory":
            return FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first?.standardizedFileURL.path
                ?? URL(fileURLWithPath: NSHomeDirectory()).appendingPathComponent("Downloads", isDirectory: true).path
        case "archiveCacheLocation":
            return SB2ArchiveMaterialization.cacheLocation()
        case "databaseLocation":
            return try location(catalogURL: catalogURL, reloaded: false)
        case "reloadDatabaseLibrary":
            return try location(catalogURL: catalogURL, reloaded: true)
        case "databaseRoots":
            return try roots(catalogURL: catalogURL)
        case "databaseGames":
            return try games(catalogURL: catalogURL)
        case "databaseGalleryGames":
            return try galleryGames(catalogURL: catalogURL)
        case "galleryArtworkRead":
            guard args.count >= 2,
                  let sourcePath = args[0] as? String,
                  let titleSnap = args[1] as? String else {
                throw BridgeError.invalidArguments
            }
            return try SB2ArchiveMaterialization.titleSnapDataURL(sourcePath: sourcePath, titleSnap: titleSnap)
        case "databaseFiles":
            return try files(catalogURL: catalogURL)
        case "databaseFileTree":
            return try fileTree(catalogURL: catalogURL)
        case "databaseSearchGames":
            let query = (args.first as? String) ?? ""
            return try searchGames(query, catalogURL: catalogURL)
        case "databaseGameTracks":
            return try gameTracks(args.first, catalogURL: catalogURL)
        case "databaseFileTracks":
            return try fileTracks(args.first, catalogURL: catalogURL, folders: false)
        case "databaseFolderTracks":
            return try fileTracks(args.first, catalogURL: catalogURL, folders: true)
        case "databasePlaylistSort":
            return try playlistSortedIDs(args.first)
        case "playlistProjectionSort":
            return try projectionPlaylistSortedIDs(args.first)
        case "databaseGroupState":
            guard let payload = args.first as? [String: Any],
                  JSONSerialization.isValidJSONObject(payload) else {
                throw BridgeError.invalidArguments
            }
            let request = try JSONDecoder().decode(
                CatalogBrowserGroupStateRequest.self,
                from: JSONSerialization.data(withJSONObject: payload)
            )
            return try Self.object(request.response)
        case "playbackQueueAdjacent":
            guard let payload = args.first as? [String: Any],
                  JSONSerialization.isValidJSONObject(payload) else {
                throw BridgeError.invalidArguments
            }
            let request = try JSONDecoder().decode(
                PlaybackQueueAdjacentRequest.self,
                from: JSONSerialization.data(withJSONObject: payload)
            )
            return try Self.object(request.response)
        case "playbackFadeDuration", "playbackFadePlan":
            guard let payload = args.first as? [String: Any],
                  JSONSerialization.isValidJSONObject(payload) else {
                throw BridgeError.invalidArguments
            }
            let request = try JSONDecoder().decode(
                PlaybackQueuedSkipFadeRequest.self,
                from: JSONSerialization.data(withJSONObject: payload)
            )
            if method == "playbackFadePlan" {
                guard let plan = request.plan else { return NSNull() }
                return try Self.object(plan)
            }
            return request.durationMilliseconds ?? NSNull()
        case "favoritesList":
            return try favoriteResponses(FavoriteStore().snapshots(), order: favoriteSortOrder(args.first))
        case "favoritesToggle":
            let snapshots = favoriteSnapshots(args.first)
            let store = try FavoriteStore()
            _ = try store.toggle(snapshots)
            return try favoriteResponses(store.snapshots(), order: favoriteSortOrder(args.dropFirst().first))
        case "favoritesRevision":
            return try FavoriteStore().revision()
        case "playbackHistoryList":
            return try Self.object(PlaybackHistoryStore().records())
        case "playbackHistoryRecord":
            guard let row = args.first as? [String: Any],
                  let snapshot = favoriteSnapshots([row]).first else {
                throw BridgeError.invalidArguments
            }
            let playedAtMilliseconds = (args.dropFirst().first as? NSNumber)?.int64Value
            let playedAt = playedAtMilliseconds.map {
                Date(timeIntervalSince1970: Double($0) / 1_000)
            } ?? Date()
            _ = try PlaybackHistoryStore().record(snapshot, at: playedAt)
            return true
        case "frontendOptionsManifest":
            return try Self.object(FrontendOptionsManifest.v1)
        case "frontendSettingsLoad":
            return try Self.object(frontendSettingsLoad())
        case "frontendSettingsSave":
            guard let settings = args.first as? [String: Any] else { throw BridgeError.invalidSettings }
            _ = try frontendSettingsSave(settings)
            return true
        case "frontendEqualizerSettingsSave":
            guard let settings = args.first as? [String: Any] else { throw BridgeError.invalidSettings }
            _ = try frontendEqualizerSettingsSave(settings)
            return true
        case "endpointSurface":
            return try JSONSerialization.jsonObject(with: JSONEncoder().encode(VGMBoyEndpointSurface.v1))
        case "configureArchiveCache":
            guard let settings = args.first as? [String: Any] else { throw BridgeError.invalidArguments }
            let enabled = settings["enabled"] as? Bool ?? true
            let limitBytes = int64(settings["limitBytes"]) ?? ArchiveCachePolicy.defaultLimitBytes
            return SB2ArchiveMaterialization.configure(enabled: enabled, limitBytes: limitBytes)
        case "archiveCacheSummary":
            return SB2ArchiveMaterialization.cacheSummary()
        case "clearArchiveCache":
            _ = try WKPlaybackBridge.shared.handle(method: "nativePlaybackStop", args: [], requestID: playbackRequestID)
            try SB2ArchiveMaterialization.clearCache()
            return true
        case "setPlaybackPowerSaveBlocker":
            return NSNull()
        case "setRoutingPreferences":
            return args.first ?? [:]
        case "nativePlaybackInit", "nativePlaybackAudioConfig", "nativePlaybackSetEqualizer", "nativePlaybackSetVolume", "nativePlaybackSetMono", "nativePlaybackTiming", "nativePlaybackReconfigure", "nativePlaybackSetTempo", "nativePlaybackStart",
             "nativePlaybackResume", "nativePlaybackPause", "nativePlaybackStop",
             "nativePlaybackClose", "nativePlaybackUnload", "nativePlaybackSeek",
             "nativePlaybackState", "nativePlaybackRampGain", "nativePlaybackRestoreQueuedSkipGain", "nativePlaybackQueuedSkipDecision",
             "nativeExportAAC", "nativeExportAACCancel":
            return try WKPlaybackBridge.shared.handle(method: method, args: args, requestID: playbackRequestID)
        default:
            throw BridgeError.unsupported(method)
        }
    }

    nonisolated private static func openCatalog(_ url: URL) throws -> ReadOnlyCatalog {
        guard FileManager.default.fileExists(atPath: url.path) else {
            throw BridgeError.catalogMissing(url.path)
        }
        return try ReadOnlyCatalog(databaseURL: url)
    }

    nonisolated private static func stringArray(_ value: Any?) -> [String] {
        if let values = value as? [String] {
            return values
        }
        if let values = value as? [Any] {
            return values.compactMap { $0 as? String }
        }
        return []
    }

    /// Applies the shared catalog playlist comparator to a bounded native
    /// projection session. WebKit supplies only its session and row IDs;
    /// display/metadata values remain in the shared projection.
    nonisolated private static func playlistSortedIDs(_ value: Any?) throws -> [String] {
        guard let request = value as? [String: Any],
              let sessionID = request["sessionId"] as? String,
              let columnRawValue = request["column"] as? String,
              let column = CatalogPlaylistSortColumn(frontendColumn: columnRawValue),
              let directionRawValue = request["direction"] as? String,
              let direction = CatalogPlaylistSortDirection(rawValue: directionRawValue),
              let ids = request["ids"] as? [String] else {
            throw BridgeError.invalidArguments
        }
        return try catalogPlaylistSortStore.orderedIDs(
            sessionID: sessionID,
            expectedIDs: ids,
            column: column,
            direction: direction
        )
    }

    /// Applies the same shared comparator to a bounded local, mixed, or
    /// Favorites projection. Unlike a catalog session, these current display
    /// rows only exist in the frontend, so the bridge accepts the typed shared
    /// DTO and never lets JavaScript compare values itself.
    nonisolated private static func projectionPlaylistSortedIDs(_ value: Any?) throws -> [String] {
        guard let value,
              JSONSerialization.isValidJSONObject(value) else {
            throw BridgeError.invalidArguments
        }
        let request = try JSONDecoder().decode(
            CatalogPlaylistSortRequest.self,
            from: JSONSerialization.data(withJSONObject: value)
        )
        guard let column = request.column,
              Set(request.records.map(\.id)).count == request.records.count else {
            throw BridgeError.invalidArguments
        }
        return CatalogPlaylistSorting.orderedIDs(
            records: request.records,
            column: column,
            direction: request.direction
        )
    }

    nonisolated private static func location(catalogURL: URL, reloaded: Bool) throws -> [String: Any] {
        let catalog = try openCatalog(catalogURL)
        return [
            "path": catalogURL.path,
            "requiresRestart": false,
            "reloaded": reloaded,
            "catalog": [
                "schemaVersion": try catalog.schemaVersion()
            ]
        ]
    }

    nonisolated private static func roots(catalogURL: URL) throws -> [[String: Any]] {
        try openCatalog(catalogURL).roots().map {
            ["rootId": $0.id, "path": $0.path, "isEnabled": $0.isEnabled, "trackCount": $0.trackCount]
        }
    }

    nonisolated private static func games(catalogURL: URL) throws -> [String: Any] {
        let projected = CatalogBrowserProjection.games(from: try openCatalog(catalogURL).gameBuckets(naturallySorted: false))
        return [
            "games": projected.map(gameResponse),
            "groups": CatalogBrowserProjection.groups(from: projected).map { group in
                [
                    "name": group.name,
                    "gameIDs": group.games.map(\.id)
                ]
            }
        ]
    }

    nonisolated private static func galleryGames(catalogURL: URL) throws -> [String: Any] {
        let games = try CatalogSidebarReader.titleSnapGalleryGames(databaseURL: catalogURL)
        let projection = CatalogGalleryIndex(games: games)
        return [
            "games": games.map { game in
                [
                    "id": CatalogGalleryIndex.catalogGameID(for: game),
                    "rootId": game.rootID,
                    "rootPath": game.rootPath,
                    "rootName": URL(fileURLWithPath: game.rootPath).lastPathComponent,
                    "name": game.game,
                    "displayName": game.game,
                    "searchText": CatalogBrowserSearchText.game(
                        name: game.game, system: game.system,
                        rootDisplayName: URL(fileURLWithPath: game.rootPath).lastPathComponent,
                        displayName: game.game
                    ),
                    "system": game.system,
                    "consoleGroupName": CatalogGalleryIndex.consoleName(for: game),
                    "sourcePath": game.sourcePath,
                    "titleSnap": game.titleSnap
                ]
            },
            "groups": projection.consoleGroups.map { group in
                [
                    "name": group.name,
                    "gameIDs": group.gameIDs
                ]
            }
        ]
    }

    nonisolated private static func files(catalogURL: URL) throws -> [[String: Any]] {
        try openCatalog(catalogURL).fileBuckets().map {
            [
                "rootId": $0.rootID,
                "rootPath": $0.rootPath,
                "rootName": URL(fileURLWithPath: $0.rootPath).lastPathComponent,
                "folderPath": $0.folderPath,
                "path": $0.path,
                "isArchive": $0.isArchive,
                "trackCount": $0.trackCount
            ]
        }
    }

    nonisolated private static func fileTree(catalogURL: URL) throws -> [[String: Any]] {
        let index = CatalogFileTreeIndex(files: try openCatalog(catalogURL).fileBuckets())

        func responseNode(_ node: CatalogFileTreeNode, isRoot: Bool = false) -> [String: Any] {
            switch node.kind {
            case .folder:
                let folder = node.folder
                let browserPath: String
                if let folder {
                    browserPath = isRoot
                        ? "catalog-root:\(folder.rootID)\u{0000}\(folder.rootPath)"
                        : "catalog-folder:\(folder.rootID):\(folder.folderPath)"
                } else {
                    browserPath = "catalog-folder:\(node.id)"
                }
                var response: [String: Any] = [
                    "kind": "folder",
                    "path": browserPath,
                    "name": node.title,
                    "childrenLoaded": true,
                    "children": node.children.map { responseNode($0) }
                ]
                if let folder {
                    response["catalogFolder"] = [
                        "rootId": folder.rootID,
                        "rootPath": folder.rootPath,
                        "folderPath": folder.folderPath
                    ]
                }
                return response
            case .file:
                guard let file = node.file else { return [:] }
                return [
                    "kind": "file",
                    "path": "catalog-file:\(file.rootID):\(file.path)",
                    "name": URL(fileURLWithPath: file.path).lastPathComponent,
                    "childrenLoaded": true,
                    "children": [],
                    "catalogFile": [
                        "rootId": file.rootID,
                        "rootPath": file.rootPath,
                        "rootName": URL(fileURLWithPath: file.rootPath).lastPathComponent,
                        "folderPath": file.folderPath,
                        "path": file.path,
                        "isArchive": file.isArchive,
                        "trackCount": file.trackCount
                    ]
                ]
            }
        }

        return index.nodes().map { responseNode($0, isRoot: true) }
    }

    nonisolated private static func searchGames(_ query: String, catalogURL: URL) throws -> [[String: Any]] {
        let projected = CatalogBrowserProjection.search(
            CatalogBrowserProjection.games(from: try openCatalog(catalogURL).gameBuckets(naturallySorted: false)),
            query: query
        )
        return projected.map(gameResponse)
    }

    nonisolated private static func gameResponse(_ game: CatalogBrowserGame) -> [String: Any] {
        [
            "id": game.id,
            "rootId": game.rootID,
            "rootPath": game.rootPath,
            "rootName": game.rootDisplayName,
            "name": game.name,
            "displayName": game.displayName,
            "system": game.system,
            "consoleGroupName": game.consoleGroupName,
            "trackCount": game.trackCount,
            "searchText": game.searchText
        ]
    }

    nonisolated private static func gameTracks(_ value: Any?, catalogURL: URL) throws -> [String: Any] {
        guard let values = value as? [[String: Any]] else {
            return ["rows": [], "columnContentHints": [String: String]()]
        }
        var selections: [CatalogPlaylistGameSelection] = []
        var rootPaths: [Int64: String] = [:]
        for game in values {
            guard let rootID = int64(game["rootId"]), let name = game["name"] as? String else { continue }
            let system = (game["system"] as? String) ?? ""
            selections.append(CatalogPlaylistGameSelection(rootID: rootID, game: name, system: system))
            if let rootPath = game["rootPath"] as? String, !rootPath.isEmpty {
                rootPaths[rootID] = rootPath
            }
        }
        let projection = CatalogPlaylistPresentation.project(
            tracks: try CatalogPlaylistReader.tracksForGames(
                databaseURL: catalogURL,
                selections: selections,
                preferFoldersOverMetadata: true
            )
        )
        return playlistProjectionResponse(projection, roots: rootPaths)
    }

    nonisolated private static func fileTracks(_ value: Any?, catalogURL: URL, folders: Bool) throws -> [String: Any] {
        guard let values = value as? [[String: Any]] else {
            return ["rows": [], "columnContentHints": [String: String]()]
        }
        let catalog = try openCatalog(catalogURL)
        let roots = Dictionary(uniqueKeysWithValues: try catalog.roots().map { ($0.id, $0.path) })
        var tracks: [CatalogTrack] = []
        if folders {
            for item in values {
                guard let rootID = int64(item["rootId"]),
                      let folderPath = item["folderPath"] as? String,
                      let rootPath = (item["rootPath"] as? String) ?? roots[rootID] else { continue }
                tracks += try catalog.tracks(rootPath: rootPath, folderPath: folderPath)
            }
        } else {
            let selections = values.compactMap { item -> CatalogSourceSelection? in
                guard let rootID = int64(item["rootId"]), let path = item["path"] as? String else { return nil }
                return CatalogSourceSelection(rootID: rootID, path: path)
            }
            tracks = try catalog.tracks(sourceSelections: selections)
        }
        return playlistProjectionResponse(CatalogPlaylistPresentation.project(tracks: tracks), roots: roots)
    }

    nonisolated private static func playlistProjectionResponse(
        _ projection: CatalogPlaylistPresentationProjection,
        roots: [Int64: String]
    ) -> [String: Any] {
        let sortSessionID = catalogPlaylistSortStore.store(
            projection.rows.enumerated().map { offset, track in
                CatalogPlaylistSortRecord(
                    id: playlistTrackID(for: track),
                    naturalOrder: offset,
                    fileText: track.display.fileText,
                    titleText: track.display.titleText,
                    gameText: track.display.gameText,
                    authorText: track.display.authorText,
                    systemText: track.display.systemText,
                    yearText: track.display.yearText,
                    dumperText: track.display.dumperText,
                    pathText: track.sourcePath,
                    lengthMilliseconds: track.lengthMilliseconds
                )
            }
        )
        return [
            "rows": projection.rows.map {
                playlistTrackResponse(
                    $0,
                    rootPath: $0.rootID.flatMap { roots[$0] } ?? rootPath(for: $0, roots: roots)
                )
            },
            "columnContentHints": columnContentHintResponse(projection.columnContentHints),
            "sortSessionId": sortSessionID
        ]
    }

    nonisolated private static func columnContentHintResponse(
        _ hints: CatalogPlaylistColumnContentHints
    ) -> [String: String] {
        [
            "index": hints.indexText,
            "filename": hints.fileText,
            "title": hints.titleText,
            "game": hints.gameText,
            "artist": hints.authorText,
            "system": hints.systemText,
            "year": hints.yearText,
            "dumper": hints.dumperText,
            "path": hints.pathText,
            "lengthLabel": hints.lengthText
        ]
    }

    nonisolated private static func playlistTrackResponse(
        _ track: CatalogPlaylistPresentationRow,
        rootPath: String
    ) -> [String: Any] {
        let path = track.sourcePath
        let archivePath = track.archivePath
        let archiveEntry = track.archiveEntry
        let favoriteIdentity = FavoriteTrackIdentity(
            sourcePath: archivePath ?? path,
            archiveEntry: archiveEntry,
            trackIndex: track.trackIndex,
            trackCount: track.trackCount
        )
        return [
            "playlistId": playlistTrackID(for: track),
            "favoriteId": favoriteIdentity.id,
            "metadataTrackId": track.metadataTrackID ?? 0,
            "metadataLoaded": true,
            "rootPath": rootPath,
            "path": path,
            "filename": track.display.sourceFilename,
            "fileText": track.display.fileText,
            "displayName": track.display.displayName,
            "titleText": track.display.titleText,
            "gameText": track.display.gameText,
            "authorText": track.display.authorText,
            "systemText": track.display.systemText,
            "yearText": track.display.yearText,
            "dumperText": track.display.dumperText,
            "lengthText": track.display.lengthText,
            "archivePath": archivePath ?? NSNull(),
            "archiveEntry": archiveEntry ?? NSNull(),
            "trackIndex": track.trackIndex,
            "trackCount": track.trackCount,
            // Catalog-backed rows hydrate without source-file stats.
            "modifiedAt": 0,
            "sourceSignature": NSNull(),
            "scanVersion": 0,
            "title": track.title,
            "game": track.game,
            "artist": track.author,
            "system": track.system,
            "year": track.display.yearText,
            "dumper": track.display.dumperText,
            "playLengthMs": track.lengthMilliseconds
        ]
    }

    nonisolated private static func playlistTrackID(
        for track: CatalogPlaylistPresentationRow
    ) -> String {
        PlaylistTrackIdentity.trackID(
            sourcePath: track.archivePath ?? track.sourcePath,
            archiveEntry: track.archiveEntry,
            trackIndex: track.trackIndex
        )
    }

    nonisolated private static func rootPath(
        for track: CatalogPlaylistPresentationRow,
        roots: [Int64: String]
    ) -> String {
        let archivePath = track.archivePath
        let sourcePath = URL(fileURLWithPath: archivePath ?? track.sourcePath).standardizedFileURL.path
        return roots.values
            .filter { root in
                let normalizedRoot = URL(fileURLWithPath: root, isDirectory: true).standardizedFileURL.path
                return sourcePath == normalizedRoot || sourcePath.hasPrefix(normalizedRoot + "/")
            }
            .max(by: { $0.count < $1.count }) ?? ""
    }

    nonisolated private static func emptySnapshot() -> [String: Any] {
        ["rootPath": NSNull(), "tree": [], "selectedFolderPath": NSNull(), "selectedBrowserPath": NSNull(), "playlist": []]
    }


    nonisolated private static func favoriteSnapshots(_ value: Any?) -> [FavoriteTrackSnapshot] {
        guard let rows = value as? [[String: Any]] else { return [] }
        return rows.compactMap { row in
            let sourcePath = ((row["archivePath"] as? String)?.isEmpty == false ? row["archivePath"] as? String : nil)
                ?? row["path"] as? String
            guard let sourcePath, !sourcePath.isEmpty else { return nil }
            let archiveEntry = (row["archiveEntry"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines)
            let trackIndex = Int((row["trackIndex"] as? NSNumber)?.intValue ?? 0)
            let trackCount = max(1, Int((row["trackCount"] as? NSNumber)?.intValue ?? 1))
            let lengthMilliseconds: Int
            if let value = row["playLengthMs"] as? NSNumber {
                lengthMilliseconds = value.intValue
            } else if let value = row["basePlaybackSeconds"] as? NSNumber {
                lengthMilliseconds = Int((value.doubleValue * 1_000).rounded())
            } else {
                lengthMilliseconds = 0
            }
            return FavoriteTrackSnapshot(
                identity: FavoriteTrackIdentity(
                    sourcePath: sourcePath,
                    archiveEntry: archiveEntry,
                    trackIndex: trackIndex,
                    trackCount: trackCount
                ),
                filename: (row["sourceFilename"] as? String) ?? (row["filename"] as? String) ?? URL(fileURLWithPath: sourcePath).lastPathComponent,
                title: (row["title"] as? String) ?? "",
                game: (row["game"] as? String) ?? "",
                author: (row["artist"] as? String) ?? (row["author"] as? String) ?? "",
                system: (row["system"] as? String) ?? "",
                playLengthMilliseconds: lengthMilliseconds,
                addedAtMilliseconds: (row["addedAtMilliseconds"] as? NSNumber)?.int64Value
            )
        }
    }

    nonisolated private static func favoriteSortOrder(_ value: Any?) -> FavoriteSortOrder {
        FavoriteSortOrder(rawValue: value as? String ?? "historical") ?? .historical
    }

    nonisolated private static func favoriteResponses(
        _ snapshots: [FavoriteTrackSnapshot],
        order: FavoriteSortOrder
    ) -> [[String: Any]] {
        FavoriteListPresentation.ordered(snapshots, by: order).map { snapshot in
            let identity = snapshot.identity
            let sourceURL = URL(fileURLWithPath: identity.sourcePath)
            let filename = snapshot.filename.isEmpty
                ? (identity.archiveEntry.map { URL(fileURLWithPath: $0).lastPathComponent } ?? sourceURL.lastPathComponent)
                : snapshot.filename
            let seconds = Double(snapshot.playLengthMilliseconds) / 1_000
            return [
                "id": identity.id,
                "favoriteId": identity.id,
                "path": identity.sourcePath,
                "rootPath": sourceURL.deletingLastPathComponent().path,
                "sourceFilename": filename,
                "filename": identity.trackCount > 1 ? "\(filename) [\(identity.trackIndex + 1)]" : filename,
                "displayName": snapshot.title.isEmpty ? sourceURL.deletingPathExtension().lastPathComponent : snapshot.title,
                "sidebarLabel": FavoriteListPresentation.displayName(for: snapshot),
                "title": snapshot.title,
                "game": snapshot.game,
                "artist": snapshot.author,
                "system": snapshot.system,
                "trackIndex": identity.trackIndex,
                "trackCount": identity.trackCount,
                "archivePath": identity.archiveEntry == nil ? NSNull() : identity.sourcePath,
                "archiveEntry": identity.archiveEntry ?? NSNull(),
                "modifiedAt": 0,
                "sourceSignature": NSNull(),
                "scanVersion": 0,
                "lengthLabel": formatDuration(seconds),
                "basePlaybackSeconds": seconds,
                "addedAtMilliseconds": snapshot.addedAtMilliseconds.map { NSNumber(value: $0) } ?? NSNumber(value: 0),
                "metadataLoaded": true
            ]
        }
    }

    nonisolated private static func formatDuration(_ seconds: Double) -> String {
        guard seconds > 0 else { return "—" }
        let total = Int(seconds.rounded())
        return String(format: "%d:%02d", total / 60, total % 60)
    }

    nonisolated private static let frontendSettingsKey = "SB2.frontendPreferencesV2"
    nonisolated private static let appVolumeRepairKey = "SB2.appVolumeRepairV1"
    nonisolated private static let contentColorDefaultRepairKey = "SB2.contentColorDefaultRepairV1"

    nonisolated private static func repairLegacyZeroVolume(
        _ snapshot: inout SB2PreferencesSnapshot,
        defaults: UserDefaults
    ) {
        if !defaults.bool(forKey: appVolumeRepairKey) {
            if snapshot.appVolume == 0 {
                snapshot.appVolume = 1
                snapshot.normalizeForPersistence()
            }
            defaults.set(true, forKey: appVolumeRepairKey)
        }
        if !defaults.bool(forKey: contentColorDefaultRepairKey) {
            let legacyDefaults: Set<String> = ["#a9a9a9", "#b6b7dc"]
            let currentSidebar = snapshot.sidebarTextColor?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            let currentPlaylist = snapshot.playlistTextColor?.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
            if currentSidebar == nil || legacyDefaults.contains(currentSidebar!) {
                snapshot.sidebarTextColor = "#858aa7"
            }
            if currentPlaylist == nil || legacyDefaults.contains(currentPlaylist!) {
                snapshot.playlistTextColor = "#858aa7"
            }
            defaults.set(true, forKey: contentColorDefaultRepairKey)
        }
    }

    nonisolated private static let preferencesLock = NSRecursiveLock()

    nonisolated private static func frontendSettingsLoad() throws -> SB2PreferencesSnapshot {
        preferencesLock.lock()
        defer { preferencesLock.unlock() }
        let defaults = UserDefaults.standard
        if let data = defaults.data(forKey: frontendSettingsKey) {
            var snapshot = try JSONDecoder().decode(SB2PreferencesSnapshot.self, from: data)
            snapshot.normalizeForPersistence()
            snapshot.apply(frontendInterface: FrontendPreferencesStore(defaults: defaults, keys: .sb2).load())
            repairLegacyZeroVolume(&snapshot, defaults: defaults)
            defaults.set(try JSONEncoder().encode(snapshot), forKey: frontendSettingsKey)
            return snapshot
        }
        var snapshot = SB2PreferencesSnapshot()
        let frontendPreferences = FrontendPreferencesStore(defaults: defaults, keys: .sb2).load()
        snapshot.apply(frontendInterface: frontendPreferences)
        repairLegacyZeroVolume(&snapshot, defaults: defaults)
        let data = try JSONEncoder().encode(snapshot)
        defaults.set(data, forKey: frontendSettingsKey)
        return snapshot
    }

    @discardableResult
    nonisolated private static func frontendSettingsSave(_ settings: [String: Any]) throws -> SB2PreferencesSnapshot {
        preferencesLock.lock()
        defer { preferencesLock.unlock() }
        var merged = try Self.object(frontendSettingsLoad()) as? [String: Any] ?? [:]
        merged.merge(settings) { _, changed in changed }
        let snapshot = try SB2PreferencesSnapshot(jsonObject: merged)
        FrontendPreferencesStore(defaults: .standard, keys: .sb2).save(snapshot.frontendInterfacePreferences)
        UserDefaults.standard.set(try JSONEncoder().encode(snapshot), forKey: frontendSettingsKey)
        return snapshot
    }

    nonisolated private static func frontendEqualizerSettingsSave(_ settings: [String: Any]) throws -> SB2EqualizerPreferencesPatch {
        preferencesLock.lock()
        defer { preferencesLock.unlock() }
        guard JSONSerialization.isValidJSONObject(settings) else { throw BridgeError.invalidSettings }
        let patch: SB2EqualizerPreferencesPatch
        do {
            patch = try JSONDecoder().decode(
                SB2EqualizerPreferencesPatch.self,
                from: JSONSerialization.data(withJSONObject: settings)
            )
        } catch {
            throw BridgeError.invalidSettings
        }
        var snapshot = try frontendSettingsLoad()
        snapshot.equalizerEnabled = patch.equalizerEnabled
        snapshot.equalizerBandGains = patch.equalizerBandGains
        snapshot.normalizeForPersistence()
        UserDefaults.standard.set(try JSONEncoder().encode(snapshot), forKey: frontendSettingsKey)
        return patch
    }

    nonisolated private static func int64(_ value: Any?) -> Int64? {
        if let value = value as? Int64 { return value }
        if let value = value as? Int { return Int64(value) }
        if let value = value as? NSNumber { return value.int64Value }
        return nil
    }

    nonisolated private static func double(_ value: Any?) -> Double? {
        if let value = value as? Double { return value }
        if let value = value as? Int { return Double(value) }
        if let value = value as? NSNumber { return value.doubleValue }
        return nil
    }

    nonisolated private static func object<T: Encodable>(_ value: T) throws -> Any {
        try JSONSerialization.jsonObject(with: JSONEncoder().encode(value))
    }

    nonisolated private static func json(_ value: Any) -> String {
        // Native bridge replies can be scalar JSON values as well as objects.
        // Foundation's default validity check rejects top-level numbers, so
        // using it here silently turns fade durations and generations into null.
        guard JSONSerialization.isValidJSONObject([value]),
              let data = try? JSONSerialization.data(withJSONObject: value, options: [.sortedKeys, .fragmentsAllowed]) else {
            return "null"
        }
        return String(decoding: data, as: UTF8.self)
    }
}

private enum BridgeError: LocalizedError {
    case unsupported(String)
    case catalogMissing(String)
    case invalidArguments
    case invalidSettings

    var errorDescription: String? {
        switch self {
        case .unsupported(let method): return "SPCBOY SB2 native bridge does not implement \(method) yet."
        case .catalogMissing(let path): return "The read-only catalog is not available at \(path)."
        case .invalidArguments: return "SPCBOY SB2 received invalid bridge arguments."
        case .invalidSettings: return "SPCBOY SB2 received an invalid frontend settings snapshot."
        }
    }
}
