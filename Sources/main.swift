import UniformTypeIdentifiers
import AppKit
import CoreGraphics
import WebKit

enum Scene: Equatable {
    case ink
    case web(URL)
    case local(URL)
    case script(URL)

    var label: String {
        switch self {
        case .ink: return "Ink Bloom"
        case .web(let url): return url.host ?? url.absoluteString
        case .local(let url): return url.deletingLastPathComponent().lastPathComponent + "/" + url.lastPathComponent
        case .script(let url): return url.lastPathComponent
        }
    }

    var record: [String: String] {
        switch self {
        case .ink: return ["kind": "ink"]
        case .web(let url): return ["kind": "web", "url": url.absoluteString]
        case .local(let url): return ["kind": "local", "url": url.absoluteString]
        case .script(let url): return ["kind": "script", "url": url.absoluteString]
        }
    }

    init(_ record: [String: String]) {
        guard let value = record["url"], let url = URL(string: value) else {
            self = .ink
            return
        }
        switch record["kind"] {
        case "web": self = .web(url)
        case "local": self = .local(url)
        case "script": self = .script(url)
        default: self = .ink
        }
    }

    init() { self = .ink }
}

final class WallpaperWindow: NSWindow {
    override var canBecomeKey: Bool { !ignoresMouseEvents }
    override var canBecomeMain: Bool { false }
}

final class WallpaperView: WKWebView {
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}

final class MacSurface: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    private let defaults = UserDefaults.standard
    private var scene = Scene()
    private var recent: [Scene] = []
    private var paused = false
    private var interactive = false
    private var scriptServer: ScriptServer?
    private var windows: [WallpaperWindow] = []
    private var status: NSStatusItem!
    private var settings: NSWindow?
    private var sceneLabel: NSTextField?
    private var errorLabel: NSTextField?
    private var outputError: String?
    private var pauseButton: NSButton?
    private var interactionButton: NSButton?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        scene = Scene(defaults.dictionary(forKey: "scene") as? [String: String] ?? [:])
        recent = (defaults.array(forKey: "recent") as? [[String: String]] ?? []).map(Scene.init)
        paused = defaults.bool(forKey: "paused")
        interactive = defaults.bool(forKey: "interactive")
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let icon = NSImage(systemSymbolName: "circle.lefthalf.filled", accessibilityDescription: "MacSurface") {
            icon.isTemplate = true
            status.button?.image = icon
        } else {
            status.button?.title = "◐"
        }
        status.button?.toolTip = "MacSurface"
        NotificationCenter.default.addObserver(
            self, selector: #selector(render), name: NSApplication.didChangeScreenParametersNotification, object: nil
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

    private func refreshControls() {
        let menu = NSMenu()
        let current = NSMenuItem(title: paused ? "Paused · \(scene.label)" : "Playing · \(scene.label)", action: nil, keyEquivalent: "")
        current.isEnabled = false
        menu.addItem(current)
        menu.addItem(.separator())
        menu.addItem(item("Settings…", #selector(showSettings), key: ","))
        let ink = item("Ink Bloom", #selector(playInk))
        ink.state = scene == .ink ? .on : .off
        menu.addItem(ink)
        menu.addItem(item("Use a website…", #selector(chooseWebsite)))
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
        menu.addItem(interaction)
        menu.addItem(item("Reload wallpaper", #selector(render), key: "r"))
        menu.addItem(.separator())
        menu.addItem(item("Quit MacSurface", #selector(quit), key: "q"))
        status.menu = menu
        sceneLabel?.stringValue = (paused ? "Paused · " : "Playing · ") + scene.label
        pauseButton?.title = paused ? "Resume wallpaper" : "Pause wallpaper"
        interactionButton?.state = interactive ? .on : .off
        errorLabel?.stringValue = outputError ?? ""
    }

    @objc private func quit() { NSApp.terminate(nil) }

    private func play(_ next: Scene) {
        scene = next
        paused = false
        defaults.set(false, forKey: "paused")
        defaults.set(scene.record, forKey: "scene")
        if next != .ink {
            recent.removeAll { $0 == next }
            recent.insert(next, at: 0)
            recent = Array(recent.prefix(8))
            defaults.set(recent.map(\.record), forKey: "recent")
        }
        render()
    }

    @objc private func playInk() { play(.ink) }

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
        interactive.toggle()
        defaults.set(interactive, forKey: "interactive")
        for window in windows { window.ignoresMouseEvents = !interactive }
        refreshControls()
    }

    @objc private func render() {
        windows.forEach { $0.orderOut(nil) }
        windows.removeAll()
        scriptServer = nil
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
                        case .success(let url): self.makeWindows(scriptURL: url)
                        case .failure(let error): self.outputError = error.localizedDescription; self.showSettings()
                        }
                    }
                }
            } catch {
                outputError = error.localizedDescription
                showSettings()
            }
        } else {
            makeWindows()
        }
    }

    private func makeWindows(scriptURL: URL? = nil) {
        for screen in NSScreen.screens {
            let web = WallpaperView(frame: .zero)
            web.navigationDelegate = self
            let window = WallpaperWindow(contentRect: screen.frame, styleMask: .borderless,
                                         backing: .buffered, defer: false)
            window.isReleasedWhenClosed = false
            window.backgroundColor = NSColor(srgbRed: 0.06, green: 0.07, blue: 0.10, alpha: 1)
            window.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) + 1)
            window.collectionBehavior = [.canJoinAllSpaces, .stationary, .ignoresCycle]
            window.ignoresMouseEvents = !interactive
            window.acceptsMouseMovedEvents = true
            window.contentView = web
            window.setFrame(screen.frame, display: false)
            windows.append(window)
            switch scene {
            case .ink:
                if let url = Bundle.main.url(forResource: "ink", withExtension: "html") {
                    web.loadFileURL(url, allowingReadAccessTo: url)
                }
            case .web(let url):
                web.load(URLRequest(url: url))
            case .local(let url):
                web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
            case .script:
                if let scriptURL { web.load(URLRequest(url: scriptURL)) }
            }
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        windows.first { $0.contentView === webView }?.orderBack(nil)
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
            let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 470, height: 405),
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
            let ink = NSButton(title: "Play Ink Bloom", target: self, action: #selector(playInk))
            let web = NSButton(title: "Use a website…", target: self, action: #selector(chooseWebsite))
            let local = NSButton(title: "Add a JavaScript scene…", target: self, action: #selector(chooseLocal))
            let interaction = NSButton(checkboxWithTitle: "Interactive wallpaper", target: self, action: #selector(toggleInteraction))
            interactionButton = interaction
            let pause = NSButton(title: "", target: self, action: #selector(togglePause))
            pauseButton = pause
            let hint = NSTextField(wrappingLabelWithString: "Interactive mode sends desktop clicks to the wallpaper. Switch it off in the menu bar to use desktop icons again.")
            hint.textColor = .secondaryLabelColor
            let error = NSTextField(wrappingLabelWithString: "")
            error.textColor = .systemRed
            errorLabel = error
            let stack = NSStackView(views: [title, status, ink, web, local, pause, interaction, hint, error])
            stack.orientation = .vertical
            stack.alignment = .leading
            stack.spacing = 12
            stack.setCustomSpacing(21, after: status)
            stack.translatesAutoresizingMaskIntoConstraints = false
            content.addSubview(stack)
            NSLayoutConstraint.activate([
                stack.leadingAnchor.constraint(equalTo: content.leadingAnchor, constant: 28),
                stack.trailingAnchor.constraint(equalTo: content.trailingAnchor, constant: -28),
                stack.topAnchor.constraint(equalTo: content.topAnchor, constant: 26),
                status.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
                hint.widthAnchor.constraint(lessThanOrEqualTo: stack.widthAnchor),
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
