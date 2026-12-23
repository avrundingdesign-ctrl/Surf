import Cocoa
import WebKit
// Bilder in der Engine von Safari, ohne Fenster im Weg (nur macOS mit Xcode):
//   swiftc -O werkzeug/safari.swift -o /tmp/safari && /tmp/safari "http://localhost:5173/?fenster=1" schritte.js ziel_
// schritte.js: JavaScript-Schritte, getrennt durch eine Zeile //---. Gibt ein Schritt eine data:image-Adresse zurück, wird sie als ziel_<Nr>.jpg gespeichert,
// z. B. nach S.run(...): S.renderer.render(S.scene,S.camera); return S.renderer.domElement.toDataURL('image/jpeg',.9). Echtzeit geht nicht, das Fenster ist verdeckt
let a = CommandLine.arguments, app = NSApplication.shared; app.setActivationPolicy(.accessory)
let steps = try! String(contentsOfFile: a[2], encoding: .utf8).components(separatedBy: "//---\n")
class D: NSObject, WKNavigationDelegate { func webView(_ w: WKWebView, didFinish n: WKNavigation!) { go(w) }
  func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { print(e); exit(1) } }
let win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1470, height: 860), styleMask: [.borderless], backing: .buffered, defer: false)
let cfg = WKWebViewConfiguration(), web = WKWebView(frame: win.contentView!.bounds, configuration: cfg), d = D(); web.navigationDelegate = d
win.contentView!.addSubview(web); win.level = NSWindow.Level(rawValue: Int(CGWindowLevelForKey(.desktopWindow)) - 1); win.ignoresMouseEvents = true; win.orderBack(nil)
func go(_ w: WKWebView) { Task { @MainActor in
  for (i, s) in steps.enumerated() { do { let r = try await w.callAsyncJavaScript(s, contentWorld: .page)
    if let t = r as? String { if t.hasPrefix("data:image") { let f = "\(a[3])\(i).jpg"; try Data(base64Encoded: String(t.split(separator: ",")[1]))!.write(to: URL(fileURLWithPath: f)); print("Bild", f) } else { print(t) } } } catch { print("FEHLER", i, error.localizedDescription, (error as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? "") } }
  exit(0) } }
web.load(URLRequest(url: URL(string: a[1])!)); DispatchQueue.main.asyncAfter(deadline: .now() + 75) { print("Zeit um"); exit(2) }
app.run()
