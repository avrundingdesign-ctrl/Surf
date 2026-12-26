import AVFoundation
import AppKit
import Vision
// Misst die Körperhaltung eines Surfers in einem Video, mit der Körpererkennung von macOS (14 oder neuer). Alles bleibt auf dem Rechner, nichts wird geladen.
//   swiftc -O werkzeug/haltung.swift -o /tmp/haltung && /tmp/haltung film.mov ziel.json [schritt=0.0333] [von] [bis] [bilder]
// Er sucht den größten Menschen im Bild (kleine auch in Ausschnitten), verfolgt ihn, vergrößert ihn und misst dort noch einmal, flach und im Raum.
// ziel.json: je Bild eine Zeile {t, flach: {gelenk: [x, y, sicher]} in Bildpunkten, raum: {gelenk: [x, y, z]} in m ab Hüftmitte, x nach rechts, y nach oben, z zur Kamera}
// bilder: Ordner, dorthin kommen die Ausschnitte mit eingezeichnetem Skelett. Die Messung im Raum ist aus einem einzigen Bild geschätzt: Richtungen quer zur Kamera sind gut, nach vorn und hinten unsicher.
let a = CommandLine.arguments, film = AVURLAsset(url: URL(fileURLWithPath: a[1])), g = AVAssetImageGenerator(asset: film)
g.appliesPreferredTrackTransform = true; g.requestedTimeToleranceBefore = .zero; g.requestedTimeToleranceAfter = .zero
let schritt = a.count > 3 ? Double(a[3])! : 1 / 30.0, von = a.count > 4 ? Double(a[4])! : 0, bis = min(CMTimeGetSeconds(film.duration), a.count > 5 ? Double(a[5])! : 1e9), ordner = a.count > 6 ? a[6] : nil
typealias F = VNHumanBodyPoseObservation; typealias R = VNHumanBodyPose3DObservation
let flachN: [(F.JointName, String)] = [(.nose, "nase"), (.neck, "hals"), (.leftShoulder, "schulterL"), (.leftElbow, "ellbogenL"), (.leftWrist, "handL"), (.rightShoulder, "schulterR"), (.rightElbow, "ellbogenR"), (.rightWrist, "handR"), (.leftHip, "huefteL"), (.leftKnee, "knieL"), (.leftAnkle, "fussL"), (.rightHip, "huefteR"), (.rightKnee, "knieR"), (.rightAnkle, "fussR")]
let raumN: [(R.JointName, String)] = [(.topHead, "scheitel"), (.centerHead, "kopf"), (.centerShoulder, "hals"), (.spine, "ruecken"), (.root, "huefte"), (.leftShoulder, "schulterL"), (.leftElbow, "ellbogenL"), (.leftWrist, "handL"), (.rightShoulder, "schulterR"), (.rightElbow, "ellbogenR"), (.rightWrist, "handR"), (.leftHip, "huefteL"), (.leftKnee, "knieL"), (.leftAnkle, "fussL"), (.rightHip, "huefteR"), (.rightKnee, "knieR"), (.rightAnkle, "fussR")]
let STRICHE = [("hals", "schulterL"), ("schulterL", "ellbogenL"), ("ellbogenL", "handL"), ("hals", "schulterR"), ("schulterR", "ellbogenR"), ("ellbogenR", "handR"), ("schulterL", "huefteL"), ("schulterR", "huefteR"), ("huefteL", "huefteR"), ("huefteL", "knieL"), ("knieL", "fussL"), ("huefteR", "knieR"), ("knieR", "fussR"), ("nase", "hals")]
func menschen(_ b: CGImage, _ wo: CGRect) -> [(kasten: CGRect, p: [String: [Double]], summe: Double)] {      // wo: Ausschnitt in Bildpunkten, y nach unten
  guard let c = b.cropping(to: wo) else { return [] }; var bild = c
  let k = max(1, 900 / Double(max(c.width, c.height))); if k > 1.05, let x = CGContext(data: nil, width: Int(Double(c.width) * k), height: Int(Double(c.height) * k), bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) { x.interpolationQuality = .high; x.draw(c, in: CGRect(x: 0, y: 0, width: x.width, height: x.height)); bild = x.makeImage() ?? c }
  let r = VNDetectHumanBodyPoseRequest(); try? VNImageRequestHandler(cgImage: bild, options: [:]).perform([r])
  return (r.results ?? []).compactMap { o in
    guard let q = try? o.recognizedPoints(.all) else { return nil }; var p: [String: [Double]] = [:], s = 0.0, kasten = CGRect.null
    for (n, name) in flachN { if let w = q[n], w.confidence > 0.05 { let x = Double(wo.minX) + Double(w.location.x) * Double(wo.width), y = Double(wo.minY) + (1 - Double(w.location.y)) * Double(wo.height); p[name] = [x, y, Double(w.confidence)]; s += Double(w.confidence); if w.confidence > 0.25 { kasten = kasten.union(CGRect(x: x, y: y, width: 0.1, height: 0.1)) } } }
    return kasten.isNull || s < 3 ? nil : (kasten, p, s) }
}
func malen(_ b: CGImage, _ wo: CGRect, _ p: [String: [Double]], _ t: Double, _ raum: [String: [Double]], _ ziel: String) {
  guard let c = b.cropping(to: wo) else { return }; let W = 480, k = Double(W) / Double(wo.width), H = Int(Double(wo.height) * k)
  let r = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!; NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: r); let x = NSGraphicsContext.current!.cgContext; x.draw(c, in: CGRect(x: 0, y: 0, width: W, height: H)); x.setLineWidth(3)
  for (n, m) in STRICHE { if let u = p[n], let v = p[m], u[2] > 0.2, v[2] > 0.2 { x.setStrokeColor((n + m).contains("L") ? NSColor.cyan.cgColor : NSColor.yellow.cgColor); x.move(to: CGPoint(x: (u[0] - Double(wo.minX)) * k, y: Double(H) - (u[1] - Double(wo.minY)) * k)); x.addLine(to: CGPoint(x: (v[0] - Double(wo.minX)) * k, y: Double(H) - (v[1] - Double(wo.minY)) * k)); x.strokePath() } }
  (String(format: "%.2f s", t) as NSString).draw(at: NSPoint(x: 6, y: 6), withAttributes: [.font: NSFont.boldSystemFont(ofSize: 22), .foregroundColor: NSColor.white, .backgroundColor: NSColor.black]); try? r.representation(using: .jpeg, properties: [.compressionFactor: 0.85])!.write(to: URL(fileURLWithPath: ziel))
}
if let o = ordner { try? FileManager.default.createDirectory(atPath: o, withIntermediateDirectories: true) }
var letzter: CGRect? = nil, fehlt = 0, zeilen: [String] = [], t = von
while t < bis { defer { t += schritt }
  autoreleasepool {
    guard let b = try? g.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 6000), actualTime: nil) else { return }; let ganz = CGRect(x: 0, y: 0, width: b.width, height: b.height); var alle: [(kasten: CGRect, p: [String: [Double]], summe: Double)] = []
    if let l = letzter { let d = max(l.width, l.height) * 0.75; alle = menschen(b, l.insetBy(dx: -d, dy: -d).intersection(ganz).integral) }
    if alle.isEmpty { alle = menschen(b, ganz) }
    if alle.isEmpty { let w = ganz.width / 2, h = ganz.height / 2; for i in 0..<3 { for j in 0..<3 { alle += menschen(b, CGRect(x: Double(i) * w / 2, y: Double(j) * h / 2, width: w, height: h).integral) } } }
    func wert(_ m: (kasten: CGRect, p: [String: [Double]], summe: Double)) -> Double { let nah = letzter.map { l in hypot(l.midX - m.kasten.midX, l.midY - m.kasten.midY) / max(l.height, 1) } ?? 0; return Double(m.kasten.height) / Double(ganz.height) + m.summe * 0.03 - Double(nah) * 0.4 }
    guard var m = alle.max(by: { wert($0) < wert($1) }) else { fehlt += 1; if fehlt > 10 { letzter = nil }; return }; fehlt = 0
    let d = max(m.kasten.width, m.kasten.height) * 0.45, wo = m.kasten.insetBy(dx: -d, dy: -d).intersection(ganz).integral; if let f = menschen(b, wo).max(by: { $0.summe < $1.summe }), f.summe > m.summe * 0.9 { m = f }; letzter = m.kasten
    var raum: [String: [Double]] = [:]; let r3 = VNDetectHumanBodyPose3DRequest(); if let c = b.cropping(to: wo) { try? VNImageRequestHandler(cgImage: c, options: [:]).perform([r3]) }
    if let o = r3.results?.first { let kam = o.cameraOriginMatrix.inverse, h0 = (kam * ((try? o.recognizedPoint(.root).position) ?? matrix_identity_float4x4)).columns.3; for (n, name) in raumN { if let q = try? o.recognizedPoint(n) { let v = (kam * q.position).columns.3 - h0; raum[name] = [Double(v.x), Double(v.y), Double(v.z)] } } }
    if let o = ordner { malen(b, wo, m.p, t, raum, o + String(format: "/%07.2f.jpg", t)) }
    let j: [String: Any] = ["t": (t * 1000).rounded() / 1000, "flach": m.p.mapValues { $0.map { ($0 * 100).rounded() / 100 } }, "raum": raum.mapValues { $0.map { ($0 * 1000).rounded() / 1000 } }]; zeilen.append(String(data: try! JSONSerialization.data(withJSONObject: j, options: [.sortedKeys]), encoding: .utf8)!)
  } }
try! ("[\n" + zeilen.joined(separator: ",\n") + "\n]\n").write(toFile: a[2], atomically: true, encoding: .utf8); print("\(zeilen.count) Bilder mit Körper, davon \(zeilen.filter { !$0.contains("\"raum\":{}") }.count) im Raum")
