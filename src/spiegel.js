// Rechte Wellen. Gerechnet wird immer eine Linke, gefahren nach -z. Für die Rechte steht das Bild spiegelverkehrt: Die Kamera klappt ihre Projektion
// um, die Grafikkarte macht den Rest und es kostet nichts. Welt-z = seite * z.
// Was in echt nicht gespiegelt ist, wird vorher einmal zurückgespiegelt: Sonne, Himmel, Muster auf dem Wasser und Windsee (hier und mit uSeite in den Shadern),
// Küste (landLage), Logo (board.js), der Körper (pose.js), Tasten (input.js), Ton (audio.js).
// Alles gilt ab dem nächsten Bild, darum darf die Seite mitten im Spiel wechseln.
const RAD = Math.PI / 180;

// Wo liegt die Stelle z der Welle auf der Karte, und wohin läuft sie dort? e, n: Ost und Nord in m. w: Drehung der Karte, c und q ihr Kosinus und Sinus.
// swell.seite sagt, welche Seite in der Datei steht: überall Linke, nur in Nias eine echte Rechte. Wer die andere Seite fährt (?seite=rechts) oder hinter dem
// Start paddelt, ist neben dem gerechneten Weg. Dort geht es am Kamm entlang geradeaus weiter, sonst klebte das Land am Fahrer
export function landLage(wave, z) {
  if (wave.gipfel) { const w = (wave.lauf(z) - 90) * RAD, [e, n] = wave.ort(z); return { e, n, w, c: Math.cos(w), q: Math.sin(w), seite: wave.seite }; }      // die Gipfelwelle rechnet ihre Seite schon selbst ein
  const datei = wave.swell.seite ?? 1, g = datei * wave.seite * z, da = Math.min(0, g), w = (wave.lauf(da) - 90) * RAD, c = Math.cos(w), q = Math.sin(w), [e, n] = wave.ort(da), weg = datei * (g - da);
  return { e: e - q * weg, n: n - c * weg, w, c, q, seite: wave.seite };
}
// Eine Gruppe in Kartenlage (x nach Ost, z nach Süd) so hinstellen, dass sie auch auf der Rechten richtig herum steht. x, z: Ort ihrer Mitte im Bezugssystem der Welle
export function stelleKarte(gruppe, { w, seite }, x, y, z) { gruppe.rotation.y = seite * w; gruppe.scale.z = seite; gruppe.position.set(x, y, z); }

export class Spiegel {
  // sonne: der gemeinsame Vektor, den Licht und Shader lesen
  constructor(renderer, camera, shared, sonne) {
    this.camera = camera; this.sonne = sonne; this.shared = shared; shared.uSeite = { value: 1 }; this.seite = 1; this.bild = 1; this.sonneZ = sonne.z;
    // Jeder Aufruf im Spiel (rig.js, kamera.js, Fenstergröße) baut die Projektion neu, darum hängt das Umklappen genau dort
    const neu = camera.updateProjectionMatrix; camera.updateProjectionMatrix = () => {
      neu.call(camera); if (this.bild > 0) return; const e = camera.projectionMatrix.elements; for (const i of [0, 4, 8, 12]) e[i] *= -1; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    };
    // Im Spiegel laufen alle Dreiecke andersherum. Vorn und hinten entscheidet die Grafikkarte an einer Stelle, für gl_FrontFacing, Vorder- und Rückseiten.
    // Schatten und Wasser auf der Linse haben eigene Kameras, die klappen nicht um
    let um = false; const zeichne = renderer.renderBufferDirect;
    const haken = () => { const S = renderer.state; if (S.klappt) return; const setz = S.setMaterial; S.klappt = true; S.setMaterial = (m, cw) => setz.call(S, m, um ? !cw : cw); };      // nach einem verlorenen Kontext gibt es ein neues state
    renderer.renderBufferDirect = (k, ...rest) => { haken(); um = k.projectionMatrix.elements[0] < 0; zeichne.call(renderer, k, ...rest); um = false; };
  }

  // Die Laufrichtung der Welle hat sich geändert (Nazaré: Linke und Rechte). v: Richtung zur Sonne in der Welt
  neueSonne(v) { this.sonne.fromArray(v); this.sonneZ = v[2]; this.sonne.z *= this.seite; }

  // bild: nur das Bild umklappen, ohne Sonne und Muster zurückzudrehen (für die Tests)
  stelle(seite, bild = seite) {
    this.seite = seite; this.shared.uSeite.value = seite; this.sonne.z = seite * this.sonneZ; if (this.bild === bild) return; this.bild = bild; this.camera.updateProjectionMatrix();
  }
}
