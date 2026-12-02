import AppKit
import WebKit

// Run from the repository root after compiling with swiftc.
final class SwitchingCheck: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var window: NSWindow!
    var web: WKWebView!
    var index = 0
    var navigations = 0
    var failures = 0
    let modes = [(false, false), (true, false), (false, true), (true, true)]

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        window = NSWindow(contentRect: NSRect(x: 40, y: 40, width: 640, height: 400),
                          styleMask: [.borderless], backing: .buffered, defer: false)
        DispatchQueue.main.asyncAfter(deadline: .now() + 90) { print("FAIL: timed out"); exit(1) }
        next()
    }

    func next() {
        guard index < modes.count else {
            print("Switching checks: \(modes.count - failures)/\(modes.count) passed")
            exit(failures == 0 ? 0 : 1)
        }
        navigations = 0
        let (reduced, cpu) = modes[index]
        let setup = """
        window.testErrors = [];
        window.addEventListener('error', event => testErrors.push(event.message));
        window.macSurfaceMotion = {matches: \(reduced), addEventListener() {}};
        window.testFrames = new Map();
        let frameID = 0;
        window.requestAnimationFrame = callback => {testFrames.set(++frameID, callback); return frameID;};
        window.cancelAnimationFrame = id => testFrames.delete(id);
        \(cpu ? "const getContext = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(kind, ...args) {return kind === 'webgl2' ? null : getContext.call(this, kind, ...args);};" : "")
        """
        let config = WKWebViewConfiguration()
        config.userContentController.addUserScript(WKUserScript(source: setup, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        window.contentView = web
        window.orderFront(nil)
        let resources = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("Resources")
        var url = URLComponents(url: resources.appendingPathComponent("wallpaper.html"), resolvingAgainstBaseURL: false)!
        url.fragment = "ink"
        web.loadFileURL(url.url!, allowingReadAccessTo: resources)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        navigations += 1
        let check = """
        (() => {
          const failures = [], times = [];
          const originalCanvas = document.querySelector('canvas');
          const originalURL = location.href;
          const animated = ['moonlake', 'snowfall', 'nebula', 'fireflies', 'jellyfish', 'colorflow'];
          const still = ['dunes', 'alpine', 'paper'];
          const names = ['ink', 'tide', 'atlas', 'embers', ...Object.keys(macSurfaceScenes),
            ...Object.keys(macSurfaceSurfaces), ...Object.keys(macSurfaceWorlds), ...Object.keys(macSurfaceAmbient)];
          let clock = 1000;
          for (let cycle = 0; cycle < 3; cycle++) for (const name of names) {
            const started = performance.now();
            macSurfaceSelectWallpaper(name);
            times.push(performance.now() - started);
            const isInk = name === 'ink', isStatic = still.includes(name);
            const interactive = !animated.includes(name) && !isStatic;
            const expectedFrames = isInk || (!isStatic && !macSurfaceMotion.matches) ? 1 : 0;
            const visible = [...document.querySelectorAll('canvas')].filter(canvas => !canvas.hidden);
            if (visible.length !== 1 || (visible[0].id === 'ink') !== isInk) failures.push(name + ': visibility');
            if (testFrames.size !== expectedFrames) failures.push(name + ': animation count ' + testFrames.size);
            if ((typeof macSurfacePointer === 'function') !== interactive) failures.push(name + ': pointer');
            if (cycle === 0 && !isInk && visible[0].toDataURL().length < 3000) failures.push(name + ': blank frame');
            const before = isStatic ? visible[0].toDataURL() : null;
            window.macSurfacePointer?.(300, 200, true);
            for (const [id, frame] of [...testFrames]) {testFrames.delete(id); frame(clock += 1000);}
            if (isStatic && visible[0].toDataURL() !== before) failures.push(name + ': static changed');
            if (!isInk && document.title === 'Ink Bloom') failures.push(name + ': stale title');
          }
          if (document.querySelector('canvas') !== originalCanvas || location.href !== originalURL) failures.push('document replaced');
          return {failures, errors: testErrors, switches: times.length, maximumMs: Math.max(...times),
            averageMs: times.reduce((sum, time) => sum + time, 0) / times.length};
        })()
        """
        webView.evaluateJavaScript(check) { result, error in
            guard error == nil, let data = result as? [String: Any] else {
                print("FAIL: \(String(describing: error))"); exit(1)
            }
            let passed = (data["failures"] as? [String])?.isEmpty == true
                && (data["errors"] as? [String])?.isEmpty == true && self.navigations == 1
            if !passed { self.failures += 1 }
            print("\(passed ? "PASS" : "FAIL") reduced/cpu=\(self.modes[self.index]): \(data)")
            self.index += 1
            self.next()
        }
    }
}

let app = NSApplication.shared
let check = SwitchingCheck()
app.delegate = check
app.run()
