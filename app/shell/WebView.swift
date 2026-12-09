// The web view and its safety net: the page never navigates, so any
// navigation away from the backend origin is cancelled, new windows are
// refused, and only http and https URLs go to the default browser.
// The page's one message to the shell: "Add a folder…"'s folder picker (P2.3),
// which replies with the folder chosen.
import Cocoa
import WebKit

final class PageView: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
  let web: WKWebView
  private var origin: (host: String, port: Int)?

  override init() {
    web = WKWebView(frame: .zero, configuration: WKWebViewConfiguration())
    // Listed in Safari's Develop menu, so the page's memory and timelines can be inspected (macOS 13.3+).
    web.isInspectable = true
    zoom = PageView.savedZoom()
    web.pageZoom = zoom
    super.init()
    web.navigationDelegate = self
    web.uiDelegate = self
    // "Add a folder…" (Plumie P2.3): the page's `window.webkit.messageHandlers.pickFolder.postMessage({})` resolves
    // with the chosen folder's path, or null (folder-pick.js). Handlers outlive removeAllUserScripts.
    web.configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "pickFolder")
    syncChrome()
  }

  /// The page's root for the integrated title bar: the classes `in-app` (the
  /// sidebar keeps the drag strip's height free) and `fullscreen` (no strip), and
  /// `--titlebar`, the strip's measured height in the page's px (points over the zoom). Set before the first paint of
  /// every load, and live on a change.
  var fullscreen = false {
    didSet { if fullscreen != oldValue { syncChrome() } }
  }
  var titlebar: CGFloat = 28 {
    didSet { if titlebar != oldValue { syncChrome() } }
  }

  // MARK: Zoom (View > Zoom In, Zoom Out, Actual Size; Plumie P9.8)

  /// Safari's steps. The page lays out in CSS px that are `zoom` points each, so the native title bar's
  /// height reaches the page as `titlebar / zoom` px.
  static let zoomSteps: [CGFloat] = [0.5, 0.67, 0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3]
  private static let zoomKey = "pageZoom"

  /// The page's zoom, kept across launches in UserDefaults and set on the web view before every load.
  private(set) var zoom: CGFloat = 1 {
    didSet {
      if zoom == oldValue { return }
      web.pageZoom = zoom
      UserDefaults.standard.set(Double(zoom), forKey: PageView.zoomKey)
      syncChrome()
    }
  }

  private static func savedZoom() -> CGFloat {
    let saved = UserDefaults.standard.double(forKey: zoomKey)  // 0 when unset
    guard saved > 0 else { return 1 }
    return min(max(CGFloat(saved), zoomSteps.first!), zoomSteps.last!)
  }

  var canZoomIn: Bool { zoom < PageView.zoomSteps.last! }
  var canZoomOut: Bool { zoom > PageView.zoomSteps.first! }

  /// One step in (+1) or out (-1), from wherever the zoom is, clamped at both ends; 0 is actual size.
  func stepZoom(_ direction: Int) {
    let steps = PageView.zoomSteps
    if direction > 0 { zoom = steps.first { $0 > zoom + 0.001 } ?? steps.last! }
    else if direction < 0 { zoom = steps.last { $0 < zoom - 0.001 } ?? steps.first! }
    else { zoom = 1 }
  }

  private func syncChrome() {
    // macOS's 24-hour setting (System Settings, Date & Time): the web view's locale can't see it, so the
    // page gets it here and formats every time with it.
    let hours = DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: Locale.current) ?? "h"
    let clock24 = hours.contains("H") || hours.contains("k")
    // The chats folder, when PLUMIE_CHATS_DIR names one (a run that must not write to ~/Plumie): the page reads it
    // (folder-list.js chatsDir), as a JSON string.
    let chats = ProcessInfo.processInfo.environment["PLUMIE_CHATS_DIR"].flatMap { dir in
      (try? JSONEncoder().encode(dir)).flatMap { String(data: $0, encoding: .utf8) }
    }
    let js = "window.PLUMIE_CLOCK24 = \(clock24);"
      + (chats.map { "window.PLUMIE_CHATS_DIR = \($0);" } ?? "")
      + "document.documentElement.classList.add('in-app');"
      + "document.documentElement.classList.toggle('fullscreen', \(fullscreen));"
      + "document.documentElement.style.setProperty('--titlebar', '\(fullscreen ? "0" : String(format: "%.3f", titlebar / zoom))px');"
    let scripts = web.configuration.userContentController
    scripts.removeAllUserScripts()
    scripts.addUserScript(WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web.evaluateJavaScript(js, completionHandler: nil)
  }

  func load(port: Int, token: String) {
    origin = ("127.0.0.1", port)
    var c = URLComponents()
    c.scheme = "http"
    c.host = "127.0.0.1"
    c.port = port
    c.path = "/"
    c.queryItems = [URLQueryItem(name: "token", value: token)]
    web.pageZoom = zoom
    if let url = c.url { web.load(URLRequest(url: url)) }
  }

  private func isBackend(_ url: URL) -> Bool {
    guard let o = origin else { return false }
    return url.scheme == "http" && url.host == o.host && url.port == o.port
  }

  static func openOutside(_ url: URL?) {
    guard let url, let scheme = url.scheme?.lowercased(), scheme == "http" || scheme == "https" else { return }
    NSWorkspace.shared.open(url)
  }

  // MARK: WKNavigationDelegate

  func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
               decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if isBackend(url) || url.absoluteString == "about:blank" { return decisionHandler(.allow) }
    decisionHandler(.cancel)
    if action.targetFrame?.isMainFrame ?? true { PageView.openOutside(url) }
  }

  /// Debug hook: with PLUMIE_SNAPSHOT=/path/out.png set, the first page load
  /// is written there as a PNG, a moment after it finishes. Needs no Screen
  /// Recording permission. Launch with `open --env PLUMIE_SNAPSHOT=… Plumie.app`.
  private var snapshotPath = ProcessInfo.processInfo.environment["PLUMIE_SNAPSHOT"]

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard let path = snapshotPath, !path.isEmpty else { return }
    snapshotPath = nil
    DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
      webView.takeSnapshot(with: nil) { image, _ in
        guard let tiff = image?.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
              let png = rep.representation(using: .png, properties: [:]) else { return }
        try? png.write(to: URL(fileURLWithPath: path))
      }
    }
  }

  // MARK: WKUIDelegate

  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
               for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    PageView.openOutside(action.request.url)
    return nil
  }

  // MARK: WKScriptMessageHandlerWithReply

  /// "Add a folder…": the Mac folder picker as a sheet on the window, folders only, with New Folder so a folder made
  /// there is picked at once (Plumie decision 45). The reply is the folder's
  /// path, or nil when cancelled; only messages from the backend's page are answered.
  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                             replyHandler: @escaping (Any?, String?) -> Void) {
    guard message.name == "pickFolder", let url = message.frameInfo.request.url, isBackend(url) else {
      return replyHandler(nil, "refused")
    }
    let panel = NSOpenPanel()
    panel.canChooseDirectories = true
    panel.canChooseFiles = false
    panel.allowsMultipleSelection = false
    panel.canCreateDirectories = true
    panel.prompt = "Choose"
    panel.message = "Choose a folder for Claude to work in."
    let done: (NSApplication.ModalResponse) -> Void = { response in
      replyHandler(response == .OK ? panel.url?.path : nil, nil)
    }
    if let window = web.window { panel.beginSheetModal(for: window, completionHandler: done) } else { done(panel.runModal()) }
  }
}
