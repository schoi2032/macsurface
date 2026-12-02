import UniformTypeIdentifiers
import AppKit
import CoreGraphics
import WebKit

enum WallpaperBehavior: String, CaseIterable {
    case interactive = "Interactive"
    case animated = "Animated"
    case still = "Static"

    var detail: String {
        switch self {
        case .interactive: return "Interactive · Moves and reacts to your pointer."
        case .animated: return "Animated · Moves on its own, with no mouse interaction."
        case .still: return "Static · A still background with no animation or interaction."
        }
    }
}

enum BuiltInWallpaper: String, CaseIterable {
    case ink, tide, atlas, embers, aurora, sonar, gravity, rain, grid, kaleidoscope
    case ocean, chrome, obsidian, midnight, cloudbreaker, reef, silk, city
    case moonlake, snowfall, nebula, fireflies, jellyfish, colorflow
    case dunes, alpine, paper

    var behavior: WallpaperBehavior {
        switch self {
        case .moonlake, .snowfall, .nebula, .fireflies, .jellyfish, .colorflow: return .animated
        case .dunes, .alpine, .paper: return .still
        default: return .interactive
        }
    }

    var title: String {
        switch self {
        case .ink: return "Ink Bloom"
        case .tide: return "Tidal Glass"
        case .atlas: return "Star Atlas"
        case .embers: return "Ember Garden"
        case .aurora: return "Aurora Veil"
        case .sonar: return "Sonar Field"
        case .gravity: return "Gravity Well"
        case .rain: return "Rain on Glass"
        case .grid: return "Neon Horizon"
        case .kaleidoscope: return "Kaleidoscope"
        case .ocean: return "Bioluminescent Ocean"
        case .chrome: return "Liquid Chrome"
        case .obsidian: return "Obsidian Bloom"
        case .midnight: return "Magnetic Midnight"
        case .cloudbreaker: return "Cloudbreaker"
        case .reef: return "Crystal Reef"
        case .silk: return "Silk in Zero Gravity"
        case .city: return "Miniature Night City"
        case .moonlake: return "Moonlit Lake"
        case .snowfall: return "Quiet Snowfall"
        case .nebula: return "Nebula Drift"
        case .fireflies: return "Firefly Meadow"
        case .jellyfish: return "Jellyfish Ballet"
        case .colorflow: return "Color Flow"
        case .dunes: return "Desert Dunes"
        case .alpine: return "Alpine Dusk"
        case .paper: return "Paper Waves"
        }
    }
}

enum Scene: Equatable {
    case builtIn(BuiltInWallpaper)
    case web(URL)
    case local(URL)
    case script(URL)

    var label: String {
        switch self {
        case .builtIn(let wallpaper): return wallpaper.title
        case .web(let url): return url.host ?? url.absoluteString
        case .local(let url): return url.deletingLastPathComponent().lastPathComponent + "/" + url.lastPathComponent
        case .script(let url): return url.lastPathComponent
        }
    }

    var isBuiltIn: Bool {
        if case .builtIn = self { return true }
        return false
    }

    var supportsInteraction: Bool {
        if case .builtIn(let wallpaper) = self { return wallpaper.behavior == .interactive }
        return true
    }

    var isStatic: Bool {
        if case .builtIn(let wallpaper) = self { return wallpaper.behavior == .still }
        return false
    }

    var record: [String: String] {
        switch self {
        case .builtIn(let wallpaper): return ["kind": wallpaper.rawValue]
        case .web(let url): return ["kind": "web", "url": url.absoluteString]
        case .local(let url): return ["kind": "local", "url": url.absoluteString]
        case .script(let url): return ["kind": "script", "url": url.absoluteString]
        }
    }

    init(_ record: [String: String]) {
        if let kind = record["kind"], let wallpaper = BuiltInWallpaper(rawValue: kind) {
            self = .builtIn(wallpaper)
            return
        }
        guard let value = record["url"], let url = URL(string: value) else {
            self = .builtIn(.ink)
            return
        }
        switch record["kind"] {
        case "web": self = .web(url)
        case "local": self = .local(url)
        case "script": self = .script(url)
        default: self = .builtIn(.ink)
        }
    }

    init() { self = .builtIn(.ink) }
}

final class WallpaperWindow: NSWindow {
    var displayID: CGDirectDisplayID = 0
    var wallpaperReady = false
    var builtInWallpaper: BuiltInWallpaper?

    override var canBecomeKey: Bool { !ignoresMouseEvents }
    override var canBecomeMain: Bool { false }

    func setInteractive(_ interactive: Bool) {
        ignoresMouseEvents = !interactive
        let desktopLayer = interactive ? CGWindowLevelForKey(.desktopIconWindow) : CGWindowLevelForKey(.desktopWindow)
        level = NSWindow.Level(rawValue: Int(desktopLayer) + 1)
        if !interactive && isKeyWindow { resignKey() }
    }

    override func sendEvent(_ event: NSEvent) {
        if event.type == .leftMouseDown && canBecomeKey && !isKeyWindow {
            makeKey()
        }
        super.sendEvent(event)
    }
}

final class WallpaperView: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class MacSurface: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    private let defaults = UserDefaults.standard
    private var scene = Scene()
    private var recent: [Scene] = []
    private var paused = false
    private var interactive = false
    private var animateWithReducedMotion: Bool { defaults.bool(forKey: "animateWithReducedMotion") }
    private var motionLimited: Bool {
        scene.isBuiltIn && !scene.isStatic && NSWorkspace.shared.accessibilityDisplayShouldReduceMotion && !animateWithReducedMotion
    }
    private var webInteraction: Bool { defaults.object(forKey: "webInteractive") as? Bool ?? true }
    private var scriptServer: ScriptServer?
    private var scriptURL: URL?
    private var pointerTimer: Timer?
    private var lastWallpaperPointer: NSPoint?
    private var windows: [WallpaperWindow] = []
    private var status: NSStatusItem!
    private var settings: NSWindow?
    private var sceneLabel: NSTextField?
    private var behaviorLabel: NSTextField?
    private var errorLabel: NSTextField?
    private var outputError: String?
    private var pauseButton: NSButton?
    private var interactionButton: NSButton?
    private var motionButton: NSButton?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        scene = Scene(defaults.dictionary(forKey: "scene") as? [String: String] ?? [:])
        recent = (defaults.array(forKey: "recent") as? [[String: String]] ?? []).map(Scene.init)
        paused = defaults.bool(forKey: "paused")
        if case .web = scene { interactive = webInteraction }
        else { interactive = defaults.bool(forKey: "interactive") }
        interactive = interactive && scene.supportsInteraction
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let icon = NSImage(systemSymbolName: "circle.lefthalf.filled", accessibilityDescription: "MacSurface") {
            icon.isTemplate = true
            status.button?.image = icon
        } else {
            status.button?.title = "◐"
        }
        status.button?.toolTip = "MacSurface"
        NotificationCenter.default.addObserver(
            self, selector: #selector(updateScreens), name: NSApplication.didChangeScreenParametersNotification, object: nil
        )
        for name in [NSWorkspace.activeSpaceDidChangeNotification, NSWorkspace.screensDidWakeNotification] {
            NSWorkspace.shared.notificationCenter.addObserver(
                self, selector: #selector(restoreWallpaperWindows), name: name, object: nil
            )
        }
        NSWorkspace.shared.notificationCenter.addObserver(
            self, selector: #selector(refreshControls),
            name: NSWorkspace.accessibilityDisplayOptionsDidChangeNotification, object: nil
        )
        render()
        if !defaults.bool(forKey: "hasOpened") {
            defaults.set(true, forKey: "hasOpened")
            showSettings()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        showSettings()
        return true
    }

    private func item(_ title: String, _ action: Selector, key: String = "") -> NSMenuItem {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = self
        return item
    }

    @objc private func refreshControls() {
        let menu = NSMenu()
        menu.autoenablesItems = false
        let state = paused ? "Paused" : (scene.isStatic ? "Static" : (motionLimited ? "Reduce Motion" : "Playing"))
        let current = NSMenuItem(title: "\(state) · \(scene.label)", action: nil, keyEquivalent: "")
        current.isEnabled = false
        menu.addItem(current)
        if case .builtIn(let wallpaper) = scene {
            let detail = NSMenuItem(title: wallpaper.behavior.detail, action: nil, keyEquivalent: "")
            detail.isEnabled = false
            menu.addItem(detail)
        }
        menu.addItem(.separator())
        menu.addItem(item("Settings…", #selector(showSettings), key: ","))
        let wallpapers = NSMenuItem(title: "Built-in wallpapers", action: nil, keyEquivalent: "")
        let library = NSMenu()
        addBuiltInChoices(to: library)
        wallpapers.submenu = library
        menu.addItem(wallpapers)
        menu.addItem(item("Use a website…", #selector(chooseWebsite)))
        if case .web = scene {
            menu.addItem(item("Website Back", #selector(websiteBack), key: "["))
            menu.addItem(item("Website Forward", #selector(websiteForward), key: "]"))
            menu.addItem(item("Open in Default Browser", #selector(openInBrowser)))
        }
        menu.addItem(item("Add a JavaScript scene…", #selector(chooseLocal)))
        menu.addItem(item("Open an HTML scene…", #selector(chooseHTML)))
        if !recent.isEmpty {
            let previous = NSMenuItem(title: "Recent scenes", action: nil, keyEquivalent: "")
            let submenu = NSMenu()
            for (index, entry) in recent.enumerated() {
                let row = item(entry.label, #selector(playRecent(_:)))
                row.tag = index
                row.state = entry == scene ? .on : .off
                submenu.addItem(row)
            }
            previous.submenu = submenu
            menu.addItem(previous)
        }
        menu.addItem(.separator())
        menu.addItem(item(paused ? "Resume wallpaper" : "Pause wallpaper", #selector(togglePause)))
        let interaction = item("Interactive wallpaper", #selector(toggleInteraction), key: "i")
        interaction.state = interactive ? .on : .off
        interaction.isEnabled = scene.supportsInteraction
        menu.addItem(interaction)
        let motion = item("Animate with Reduce Motion", #selector(toggleReducedMotionOverride))
        motion.state = animateWithReducedMotion ? .on : .off
        menu.addItem(motion)
        menu.addItem(item("Reload wallpaper", #selector(render), key: "r"))
        menu.addItem(.separator())
        menu.addItem(item("Quit MacSurface", #selector(quit), key: "q"))
        status.menu = menu
        sceneLabel?.stringValue = "\(state) · \(scene.label)"
        pauseButton?.title = paused ? "Resume wallpaper" : "Pause wallpaper"
        interactionButton?.state = interactive ? .on : .off
        interactionButton?.isEnabled = scene.supportsInteraction
        if case .builtIn(let wallpaper) = scene {
            behaviorLabel?.stringValue = wallpaper.behavior.detail
        } else {
            behaviorLabel?.stringValue = "Enable Interactive wallpaper to click, scroll, and type."
        }
        motionButton?.state = animateWithReducedMotion ? .on : .off
        errorLabel?.stringValue = outputError ?? ""
    }

    @objc private func quit() { NSApp.terminate(nil) }

    private func play(_ next: Scene) {
        scene = next
        if case .web = next { interactive = webInteraction }
        else { interactive = defaults.bool(forKey: "interactive") }
        interactive = interactive && next.supportsInteraction
        paused = false
        defaults.set(false, forKey: "paused")
        defaults.set(scene.record, forKey: "scene")
        if !next.isBuiltIn {
            recent.removeAll { $0 == next }
            recent.insert(next, at: 0)
            recent = Array(recent.prefix(8))
            defaults.set(recent.map(\.record), forKey: "recent")
        }
        if case .builtIn(let wallpaper) = next, !windows.isEmpty,
           windows.allSatisfy({ $0.builtInWallpaper != nil }) {
            outputError = nil
            for window in windows {
                window.builtInWallpaper = wallpaper
                window.setInteractive(interactive)
                if window.wallpaperReady, let web = window.contentView as? WKWebView {
                    select(wallpaper, in: web)
                }
            }
            updateWallpaperPointerTracking()
            refreshControls()
            return
        }
        render()
    }

    private func select(_ wallpaper: BuiltInWallpaper, in web: WKWebView) {
        web.evaluateJavaScript("window.macSurfaceSelectWallpaper('\(wallpaper.rawValue)')", completionHandler: nil)
    }

    private func addBuiltInChoices(to menu: NSMenu) {
        for behavior in WallpaperBehavior.allCases {
            if !menu.items.isEmpty { menu.addItem(.separator()) }
            let heading = NSMenuItem(title: behavior.detail, action: nil, keyEquivalent: "")
            heading.isEnabled = false
            menu.addItem(heading)
            for wallpaper in BuiltInWallpaper.allCases where wallpaper.behavior == behavior {
                let choice = item("\(wallpaper.title) · \(behavior.rawValue)", #selector(playBuiltIn(_:)))
                choice.representedObject = wallpaper.rawValue
                choice.state = scene == .builtIn(wallpaper) ? .on : .off
                menu.addItem(choice)
            }
        }
    }

    @objc private func showBuiltInChoices(_ sender: NSButton) {
        let menu = NSMenu()
        addBuiltInChoices(to: menu)
        menu.popUp(positioning: nil, at: NSPoint(x: 0, y: sender.bounds.height + 4), in: sender)
    }

    @objc private func playBuiltIn(_ sender: NSMenuItem) {
        guard let id = sender.representedObject as? String,
              let wallpaper = BuiltInWallpaper(rawValue: id) else { return }
        play(.builtIn(wallpaper))
    }

    @objc private func playRecent(_ sender: NSMenuItem) {
        guard recent.indices.contains(sender.tag) else { return }
        play(recent[sender.tag])
    }

    @objc private func togglePause() {
        paused.toggle()
        defaults.set(paused, forKey: "paused")
        render()
    }

    @objc private func toggleInteraction() {
        guard scene.supportsInteraction else { return }
        interactive.toggle()
        if case .web = scene { defaults.set(interactive, forKey: "webInteractive") }
        else { defaults.set(interactive, forKey: "interactive") }
        for window in windows { window.setInteractive(interactive) }
        updateWallpaperPointerTracking()
        refreshControls()
    }

    @objc private func toggleReducedMotionOverride() {
        defaults.set(!animateWithReducedMotion, forKey: "animateWithReducedMotion")
        render()
    }

    @objc private func render() {
        windows.forEach { $0.orderOut(nil) }
        windows.removeAll()
        pointerTimer?.invalidate()
        pointerTimer = nil
        lastWallpaperPointer = nil
        scriptServer = nil
        scriptURL = nil
        outputError = nil
        refreshControls()
        guard !paused else { return }

        if case .script(let entry) = scene {
            do {
                let server = try ScriptServer(entry: entry)
                scriptServer = server
                server.start { [weak self, weak server] result in
                    DispatchQueue.main.async {
                        guard let self, let server, self.scriptServer === server else { return }
                        switch result {
                        case .success(let url):
                            self.scriptURL = url
                            self.updateScreens()
                        case .failure(let error): self.outputError = error.localizedDescription; self.showSettings()
                        }
                    }
                }
            } catch {
                outputError = error.localizedDescription
                showSettings()
            }
        } else {
            updateScreens()
        }
        updateWallpaperPointerTracking()
    }

    private func updateWallpaperPointerTracking() {
        pointerTimer?.invalidate()
        pointerTimer = nil
        lastWallpaperPointer = nil
        guard scene.isBuiltIn, scene.supportsInteraction, !paused, !interactive else { return }

        let timer = Timer(timeInterval: 1.0 / 30, target: self,
                          selector: #selector(updateWallpaperPointer), userInfo: nil, repeats: true)
        timer.tolerance = 0.004
        RunLoop.main.add(timer, forMode: .common)
        pointerTimer = timer
    }

    @objc private func updateWallpaperPointer() {
        let pointer = NSEvent.mouseLocation
        guard let previous = lastWallpaperPointer, pointer != previous else {
            lastWallpaperPointer = pointer
            return
        }
        lastWallpaperPointer = pointer
        guard let window = windows.first(where: { $0.isVisible && $0.frame.contains(pointer) }),
              let web = window.contentView as? WKWebView else { return }
        let x = pointer.x - window.frame.minX
        let y = window.frame.maxY - pointer.y
        web.evaluateJavaScript("window.macSurfacePointer?.(\(x), \(y))", completionHandler: nil)
    }

    @objc private func restoreWallpaperWindows() {
        guard !paused else { return }
        // Keep the loaded page and its state when returning from another Space.
        // Reassert desktop ordering without activating the app or navigating.
        for window in windows where window.wallpaperReady {
            window.orderBack(nil)
        }
    }

    @objc private func updateScreens() {
        guard !paused else { return }
        if case .script = scene, scriptURL == nil { return }

        let screens = NSScreen.screens
        let displayKey = NSDeviceDescriptionKey("NSScreenNumber")
        let connected = Set(screens.compactMap { ($0.deviceDescription[displayKey] as? NSNumber)?.uint32Value })
        // Display notifications also occur during desktop transitions. Only
        // discard windows for disconnected displays; existing pages stay loaded.
        windows.removeAll { window in
            guard !connected.contains(window.displayID) else { return false }
            window.close()
            return true
        }
        for screen in screens {
            guard let displayID = (screen.deviceDescription[displayKey] as? NSNumber)?.uint32Value else { continue }
            if let window = windows.first(where: { $0.displayID == displayID }) {
                if window.frame != screen.frame { window.setFrame(screen.frame, display: true) }
                continue
            }
            let configuration = WKWebViewConfiguration()
            if scene.isBuiltIn && animateWithReducedMotion {
                // Only our scenes use this preference; websites retain the system setting.
                configuration.userContentController.addUserScript(WKUserScript(
                    source: "window.macSurfaceMotion = matchMedia('not all');",
                    injectionTime: .atDocumentStart, forMainFrameOnly: true
                ))
            }
            let web = WallpaperView(frame: .zero, configuration: configuration)
            web.navigationDelegate = self
            web.uiDelegate = self
            let window = WallpaperWindow(contentRect: screen.frame, styleMask: .borderless,
                                         backing: .buffered, defer: false)
            window.displayID = displayID
            window.isReleasedWhenClosed = false
            window.hidesOnDeactivate = false
            window.animationBehavior = .none
            window.backgroundColor = NSColor(srgbRed: 0.06, green: 0.07, blue: 0.10, alpha: 1)
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            window.setInteractive(interactive)
            window.acceptsMouseMovedEvents = true
            window.contentView = web
            window.setFrame(screen.frame, display: false)
            windows.append(window)
            switch scene {
            case .builtIn(let wallpaper):
                window.builtInWallpaper = wallpaper
                if let file = Bundle.main.url(forResource: "wallpaper", withExtension: "html") {
                    var address = URLComponents(url: file, resolvingAgainstBaseURL: false)
                    address?.fragment = wallpaper.rawValue
                    web.loadFileURL(address?.url ?? file, allowingReadAccessTo: file.deletingLastPathComponent())
                }
            case .web(let url):
                web.load(URLRequest(url: url))
            case .local(let url):
                web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
            case .script:
                if let scriptURL { web.load(URLRequest(url: scriptURL)) }
            }
        }
        restoreWallpaperWindows()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let window = windows.first(where: { $0.contentView === webView }) {
            // A selection can change while the initial document is still loading.
            if let wallpaper = window.builtInWallpaper { select(wallpaper, in: webView) }
            window.wallpaperReady = true
            window.orderBack(nil)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        report(error, from: webView)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        report(error, from: webView)
    }

    private func report(_ error: Error, from webView: WKWebView) {
        guard windows.contains(where: { $0.contentView === webView }) else { return }
        if (error as NSError).code == NSURLErrorCancelled { return }
        outputError = error.localizedDescription
        showSettings()
        refreshControls()
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let scheme = navigationAction.request.url?.scheme?.lowercased() else {
            decisionHandler(.cancel)
            return
        }
        let allowed = ["http", "https", "about", "data", "blob"].contains(scheme)
            || (scheme == "file" && navigationAction.navigationType == .other && {
                if case .web = scene { return false }
                return true
            }())
        decisionHandler(allowed ? .allow : .cancel)
    }

    private var activeWebsite: WKWebView? {
        let pointer = NSEvent.mouseLocation
        let window = windows.first(where: { $0.isKeyWindow })
            ?? windows.first(where: { $0.frame.contains(pointer) })
            ?? windows.first
        return window?.contentView as? WKWebView
    }

    @objc private func websiteBack() { activeWebsite?.goBack() }

    @objc private func websiteForward() { activeWebsite?.goForward() }

    @objc private func openInBrowser() {
        guard case .web(let home) = scene else { return }
        NSWorkspace.shared.open(activeWebsite?.url ?? home)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if case .web = scene, navigationAction.targetFrame == nil,
           let scheme = navigationAction.request.url?.scheme?.lowercased(),
           ["http", "https"].contains(scheme) {
            webView.load(navigationAction.request)
        }
        return nil
    }

    @objc private func chooseWebsite() {
        showSettings()
        guard let settings else { return }
        let dialog = NSAlert()
        dialog.messageText = "Use a website"
        dialog.informativeText = "Enter the address to display on your desktop."
        dialog.addButton(withTitle: "Set Wallpaper")
        dialog.addButton(withTitle: "Cancel")
        let input = NSTextField(frame: NSRect(x: 0, y: 0, width: 330, height: 26))
        input.placeholderString = "https://example.com"
        if case .web(let url) = scene { input.stringValue = url.absoluteString }
        dialog.accessoryView = input
        dialog.window.initialFirstResponder = input
        dialog.beginSheetModal(for: settings) { [weak self] result in
            guard result == .alertFirstButtonReturn, let self else { return }
            let value = input.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            let address = value.contains("://") ? value : "https://" + value
            guard let components = URLComponents(string: address),
                  let scheme = components.scheme?.lowercased(), ["https", "http"].contains(scheme),
                  let host = components.host, !host.isEmpty, let url = components.url else {
                self.outputError = "Enter a valid HTTP or HTTPS address."
                self.refreshControls()
                return
            }
            self.play(.web(url))
            if self.interactive { settings.orderOut(nil) }

        }
    }

    @objc private func chooseLocal() { chooseSceneFile(script: true) }

    @objc private func chooseHTML() { chooseSceneFile(script: false) }

    private func chooseSceneFile(script: Bool) {
        showSettings()
        guard let settings else { return }
        let panel = NSOpenPanel()
        panel.message = script
            ? "Choose a .js or .mjs scene. Keep its modules and assets next to it or in subfolders."
            : "Choose an HTML entry file. Keep its assets next to it or in subfolders."
        panel.prompt = "Set Wallpaper"
        panel.allowedContentTypes = script ? ["js", "mjs"].compactMap { UTType(filenameExtension: $0) } : [.html]
        panel.beginSheetModal(for: settings) { [weak self] response in
            guard response == .OK, let url = panel.url else { return }
            self?.play(script ? .script(url) : .local(url))
        }
    }

    @objc private func showSettings() {
        if settings == nil {
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 510, height: 520),
                                  styleMask: [.titled, .closable, .miniaturizable],
                                  backing: .buffered, defer: false)
            window.title = "MacSurface"
            window.isReleasedWhenClosed = false
            let content = NSView()
            window.contentView = content
            let title = NSTextField(labelWithString: "Your desktop")
            title.font = .systemFont(ofSize: 29, weight: .bold)
            let status = NSTextField(labelWithString: "")
            status.textColor = .secondaryLabelColor
            status.lineBreakMode = .byTruncatingTail
            sceneLabel = status
            let behavior = NSTextField(wrappingLabelWithString: "")
            behavior.textColor = .secondaryLabelColor
            behaviorLabel = behavior
            let library = NSButton(title: "Built-in wallpapers…", target: self, action: #selector(showBuiltInChoices(_:)))
            let web = NSButton(title: "Use a website…", target: self, action: #selector(chooseWebsite))
            let local = NSButton(title: "Add a JavaScript scene…", target: self, action: #selector(chooseLocal))
            let interaction = NSButton(checkboxWithTitle: "Interactive wallpaper", target: self, action: #selector(toggleInteraction))
            interactionButton = interaction
            let motion = NSButton(checkboxWithTitle: "Animate with Reduce Motion", target: self,
                                  action: #selector(toggleReducedMotionOverride))
            motionButton = motion
            let motionHint = NSTextField(wrappingLabelWithString: "Enable wallpaper animation and pointer effects even when your Mac’s Reduce Motion setting is on.")
            motionHint.textColor = .secondaryLabelColor
            let pause = NSButton(title: "", target: self, action: #selector(togglePause))
            pauseButton = pause
            let hint = NSTextField(wrappingLabelWithString: "Interactive mode lets you click, scroll, and type on the desktop. Switch it off to show desktop icons again.")
            hint.textColor = .secondaryLabelColor
            let error = NSTextField(wrappingLabelWithString: "")
            error.textColor = .systemRed
            errorLabel = error
            let stack = NSStackView(views: [title, status, behavior, library, web, local, pause, interaction, hint, motion, motionHint, error])
            stack.orientation = .vertical
            stack.alignment = .leading
            stack.spacing = 12
            stack.setCustomSpacing(21, after: behavior)
            stack.translatesAutoresizingMaskIntoConstraints = false
            content.addSubview(stack)
            NSLayoutConstraint.activate([
                stack.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 28),
                stack.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -28),
                stack.topAnchor.constraint(equalTo: content.topAnchor, constant: 26),
                status.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
                behavior.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
                hint.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
                motionHint.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
                error.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor)
            ])
            window.center()
            settings = window
        }
        refreshControls()
        NSApp.activate(ignoringOtherApps: true)
        settings?.makeKeyAndOrderFront(nil)
    }
}

let app = NSApplication.shared
let delegate = MacSurface()
app.delegate = delegate
app.run()
