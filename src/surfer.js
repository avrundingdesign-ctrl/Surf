// Fahrer und Board. Alles im Bezugssystem der Welle: x relativ zum Kamm, z entlang
// der Welle. Das Wasser strömt darin mit q die Wand hinauf - daraus entsteht der Vortrieb.
import { WAVE, dot, cross, add, len, norm } from './wave.js';
import { clamp, lerp, smooth } from './profile.js';
import { BASE, BOARDS, rideValues, dragRatio, holdAt } from './boards.js';
import { STUFEN } from './stufen.js';

// Was für jedes Brett gleich ist. Alles, was vom Brett abhängt, steht in boards.js (this.T).
export const TUNE = {
  herum: 3.2, schraeg: -0.9,                                               // Aufstehen zur gewählten Seite: rad/s, und bis hierher (z der Blickrichtung). Von uns gesetzt
  crouchDrag: 0.80,    // geduckt: weniger Widerstand
  flow: 0.82,          // Anteil der Strömung, der am Board zieht
  rebound: 9.5,        // Rückstoß vom Weißwasser am Ende des Cutbacks, m/s²
  stall: 2.2, stallW: [4, 6],   // Strg + S: so viel stärker bremst das Heck als bei S allein, und von welchem Tempo an es nachlässt, m/s
  stallS: [-3, -7], stallV: 0.4, // kurz vor dem Einschlag wird daraus die sanfte Bremse von S, m, und zwar umso früher, je schneller er näher kommt, s: so rutscht man in die Tube hinein und nicht daran vorbei
  // Ab hier nur, wo die Stufe „bremse" hat: Die sanfte Bremse vor der Lippe ist nur zum Hineinrutschen da. Wer weiter hält, wird langsamer als die Welle
  uhr: [-3, -1], zuLang: [0.3, 1.1], loslassen: 0.5,   // [Gefühl] die Uhr läuft, sobald die Lippe da ist, m. So lange gehalten greift die Bremse wieder voll, s. So schnell ist das nach dem Loslassen vergessen, s
  stallB: [3, 5], stallH: [0.65, 0.4],                  // draußen statt stallW: beißt bis zu kleinerem Tempo, m/s, aber nur unten an der Wand, oben schöbe das Wasser einen sonst hinten über den Kamm
  schluck: 1.0,        // [Gefühl] wer im Schaum noch bremst, fliegt nach so vielen Sekunden
  kabbel: 3.0,         // [Gefühl] so viel bremst eine Wand mit Kabbelwellen, m/s² je Meter bei 8 m/s
  drive: 2.8,          // Schub, wenn man geduckt durch den steilen Teil abfährt, m/s²
  hocke: [0.9, 1.8],   // so lange bringt die Hocke Tempo, s. Wer nur unten bleibt, pumpt nicht
  gut: 0.5, falsch: 1.5, ruhe: [5, 12], schwer: 2.2,   // [Gefühl] so lange ohne gelungenen Pump, s, und so viel bremst es dann, m/s²: Tempo muss man sich holen
  kante: 0.03,         // jeder Wechsel von Kante zu Kante kostet Tempo: hektisches Hin und Her bremst
  // Ab hier nur mittel und schwer (stufen.js):
  wand: [0.22, 0.42], linieW: [5, 7.5],   // erst ab dieser Höhe auf der Wand und diesem Tempo, m/s, hält der Fahrer ohne Taste die Höhe
  flach: 2.5, flachH: [0.30, 0.12],       // [Gefühl] unten vor der Welle fehlt der Hang: so viel Fahrt geht geradeaus verloren, m/s²
  greif: [4, 7],       // [Gefühl] ohne Fahrt greift die Kante dort unten nicht, m/s
  oben: [4, 6.5],      // [Gefühl] ohne Fahrt hilft auch oben an der Kante niemand, m/s
  lahm: 5.5, lahmT: 0.35, hinten: 1.6,    // langsamer als das vor der Lippe: getroffen, m/s und s. So lange hinter dem Kamm: hinten herunter, s
  neben: 0.5, daneben: 1.5, // [m] so weit neben dem Board darf die Fläche liegen, ohne dass noch einmal gesucht wird, und so weit gleitet das Board beim Aufsetzen höchstens hin. Liegt das Wasser weiter weg, ist es ein Sturz
  // Closeout [Gefühl]: s, in dem ein Turn oben als Schlag auf die fallende Lippe zählt, m, sein Mindestdruck, m/s², und so lange nach dem Kippen zählt der Druck noch, s. Wer erst ab dem dritten Wert herunterkommt, war zu spät. So lange kommt man danach mit der Lippe herunter, dann ist die Welle fertig, s
  schlag: [-5, 0.8, 3.5], schlagDruck: 8, schlagT: 0.4, nachSchlag: 1.3,
  lippe: [-7, 0.8], lippeH: 0.62, lippeT: 0.30, lippeE: 0.55, lippeDruck: 0.75, lippeBein: 1.16,     // so weit vor dem Einschlag, m, und ab dieser Höhe geht es oben auf die Lippe, so lange dauert der Bogen um ihre Spitze, s, so weit dahinter liegt das Board, m, und so viel vom Druck eines Turns an der Wand trägt die Lippe. Dort steht er tiefer, Augenhöhe in m
  vorn: [3.8, 8.5], nase: 0.3,     // vorn raus: Fällt die Lippe, ist man so weit vor dem Kamm, m, und die Nase zeigt so weit zum Strand. Sie schlägt 2,7 m davor ein, dazu kommt ein halbes Brett. Ab dem zweiten Wert ist man auch vorher schon draußen
  // Durchtauchen [Gefühl]: s, in dem ein neuer Druck auf Strg vom Board ins Wasser führt, m (1,5 s vor dem Einschlag bis kurz davor), so viel früher muss man je Meter los, den man weiter als tauchX vor dem Kamm steht. Hoch an der Wand mit A bleibt es der Absprung, und wer weiter als tauchVorn davor mit D zum Strand dreht, will vorn raus. Oben auf der Lippe gehört D zum letzten Turn.
  // absprung: Tempo zur Wand und nach oben, m/s. unten: Tiefe unter dem Wellental, m. lang: Auge bis Knöchel gestreckt, m. hinter: So weit hinter dem Kamm taucht man auf, m
  tauchS: [-7.8, -0.8], tauchX: 1.2, tauchJe: 0.8, tauchVorn: 3, absprung: [3.8, 0.7], unten: 0.55, lang: 1.5, hinter: 4.7,
  stand: 1.42, crouch: 0.84, // Augenhöhe über dem Board, m
};

const G = WAVE.g;

export class Surfer {
  constructor(wave, board = BOARDS.shortboard, stufe = STUFEN.leicht) { this.wave = wave; this.setBoard(board); this.setStufe(stufe); this.reset(); }

  // Höhe auf der Wand, wenn ein träges Brett reagiert hat. Beim Shortboard gleich hf
  get hfSoon() { return this.hf + Math.max(0, this.climb) * this.T.lead * Math.max(0, this.f.up[1]) / (this.wave.crestY(this.f.s, this.f.mx) + 0.3); }

  setBoard(board) { this.board = board; this.T = rideValues(board); }
  setStufe(stufe) { this.stufe = stufe; }

  reset() {
    const w = this.wave;
    this.u = lerp(w.P.uFace, w.P.uCrest, 0.62);
    this.z = w.zAt(-this.T.start * w.Z);
    const f = w.frame(this.u, this.z);
    this.f = f;
    this.p = [f.x, f.y, this.z];
    this.h = norm(add(add([0, 0, -1], f.up, -0.75), f.n, 0));
    this.h = tangent(this.h, f.n);
    this.v = add([0, 0, -6.5 * w.mz], f.up, -w.mz);
    this.right = cross(this.h, f.n);
    this.lean = 0; this.steer = 0; this.weight = 0; this.stall = 0; this.idle = 1;
    this.crouch = 0; this.leg = TUNE.stand; this.legV = 0;
    this.load = G; this.side = 0; this.w = 8; this.slip = 0;
    this.drift = 0; this.air = false; this.airTime = 0; this.dir = 1;
    this.foamT = 0; this.slowT = 0; this.pumpGain = 0; this.lastPump = 0; this.pumpAge = 9; this.pumpSpan = 0;
    this.status = 'ride'; this.reason = ''; this.time = 0; this.impact = 0;
    this.turnS = 0; this.cutbacks = 0; this.cutbackAge = 9;
    this.nb = [...f.n]; this.spin = 0; this.yawV = 0; this.hold = 0; this.commit = 0; this.want = 0; this.late = 0; this.grace = 0; this.apex = 0;
    this.tube = 0; this.tubeOut = 0; this.roof = Infinity; this.headHit = 0; this.inTube = false;
    this.airs = 0; this.tubeBest = 0; this.airBest = 0; this.event = null; this.hf = 0.6; this.climb = 0;
    this.skid = 0; this.skidT = 0; this.skidMax = 0; this.slides = 0; this.tap = 0; this.arm = 0; this.cock = 0; this.push = 0; this.over = 0; this.rest = null; this.ruhe = 0; this.schwer = 0; this.netto = 0; this.naeher = 0; this.haltT = 0; this.gebremst = 9; this.lahmT = 0; this.hintenT = 0; this.traege = 0;      // traege: Bremse von außen, m/s² (Nazaré, wenn das Brett noch nicht gleitet). Sonst 0
    this.oben = null; this.nachT = 0; this.auf = null; this.strg = true; this.abT = -1; this.durch = null; this.tief = this.trueb = 0;      // tief: 0 auf dem Board, über 0 kopfüber unterwegs, ab 0,12 im Wasser, 1 ganz unten. trueb: 0 klare Sicht, 1 wie beim Duckdive
  }

  // Pop-up: übernimmt Ort, Tempo und Richtung vom liegenden Surfer. Er kommt aus der Hocke hoch
  startFrom({ u, z, v, h }) {
    this.reset(); const f = this.f = this.wave.frame(u, z);
    this.u = u; this.z = z; this.p = [f.x, f.y, z]; this.v = [...v]; this.h = tangent(h, f.n); this.right = cross(this.h, f.n); this.nb = [...f.n];
    this.leg = 0.45; this.crouch = 1; this.hf = (f.y + 0.3) / (this.wave.crestY(f.s, f.mx) + 0.3); this.dir = this.h[2] < 0.25 ? 1 : -1; this.w = len(add(this.v, f.up, -f.q * TUNE.flow));
  }

  // Die Welle hat die Seite gewechselt (Ablauf.wende): derselbe Platz, dieselbe Bewegung, nur gespiegelt gerechnet
  wende() {
    const um = (a) => [a[0], a[1], -a[2]]; this.z = -this.z; for (const k of ['p', 'v', 'h', 'nb']) this[k] = um(this[k]); for (const k of ['lean', 'steer', 'side', 'slip', 'spin', 'yawV']) this[k] = -this[k];
    this.f = this.wave.frame(this.u, this.z); this.right = cross(this.h, this.nb); this.dir = this.h[2] < 0.25 ? 1 : -1;
  }

  // Beim Aufstehen dreht er das Brett auf die Seite, die er mit der Taste gewählt hat (ablauf.js), bis es schräg genug steht. Das Tempo durchs Wasser dreht mit wie in einem
  // sauberen Turn. Ohne das rutscht er quer und die Lippe holt ihn
  herum(dt) {
    const n = this.nb; if (this.h[2] < TUNE.schraeg) return; const g = cross(n, this.h)[2] < 0 ? 1 : -1, a = g * TUNE.herum * dt, c = Math.cos(a), i = Math.sin(a), um = (v) => add(add(v.map((x) => x * c), cross(n, v), i), n, dot(n, v) * (1 - c));
    const strom = this.f.q * TUNE.flow, up = this.f.up; this.v = add(um(add(this.v, up, -strom)), up, strom); this.h = tangent(um(this.h), n); this.right = cross(this.h, n); this.dir = this.h[2] < 0.25 ? 1 : -1;
  }

  step(dt, input) {
    if (this.status !== 'ride') return;
    if (this.durch || (this.wave.zu && this.willTauchen(dt, input))) return this.tauchen(dt);
    this.time += dt; this.pumpAge += dt; this.cutbackAge += dt;
    // mz: Maßstab für Zeiten, Tempo und s, ml für Längen. 1 überall außer auf sehr großen Wellen. Die Fahrhilfen rechnen mit wn und sn, das sind Tempo und s im Maß der Übungswelle
    const W = this.wave, T = this.T, L = this.stufe, echt = L.echt, mz = W.mz, ml = W.ml;

    // --- Beine: Strg geht in die Knie, loslassen streckt ---
    // Unter der Lippe zieht der Fahrer den Kopf von selbst ein Stück ein, ganz tief geht nur mit Strg
    const room = this.roof < 9 ? clamp((this.roof - this.p[1]) * 0.95 - 0.2, TUNE.crouch + 0.18, TUNE.stand) : TUNE.stand;
    const want = input.crouch ? TUNE.crouch : this.auf ? TUNE.lippeBein : room;
    const legA = clamp((want - this.leg) * 95 - this.legV * 17, -16, 13);
    this.legV += legA * dt; this.leg += this.legV * dt;
    this.crouch = clamp((TUNE.stand - this.leg) / (TUNE.stand - TUNE.crouch));

    // --- Gewicht nach hinten, Kantendruck ---
    this.weight += ((input.back ? 1 : 0) - this.weight) * (1 - Math.exp(-dt / 0.12));
    const pressing = Math.abs(input.steer) > 0.05;
    this.idle += ((pressing ? 0 : 1) - this.idle) * (1 - Math.exp(-dt / (pressing ? 0.06 : 0.22)));

    // Strg gehalten und losgelassen: das ist an der Kante der Absprung
    const released = !input.crouch && this.hold > 0.12 && this.crouch > 0.45;
    this.hold = input.crouch ? this.hold + dt : 0;
    this.want = released ? 0.18 : Math.max(0, this.want - dt);              // etwas zu früh losgelassen zählt noch
    this.grace = Math.max(0, this.grace - dt);

    if (this.auf) { this.aufLippe(dt, input); return; }
    if (this.air) { this.fly(dt, input); return; }

    let f = this.f; const sn = f.s / mz;
    const up = tangent(f.up, f.n);
    const vw = f.up.map((c) => c * f.q * TUNE.flow);
    let rel = add(this.v, vw, -1);
    rel = add(rel, f.n, -dot(rel, f.n));
    this.right = cross(this.h, f.n);
    const wf = dot(rel, this.h), wr = dot(rel, this.right), w = Math.max(len(rel), 0.5), wn = w / mz;
    this.w = w; this.slip = wr;

    // --- Lenken ---
    if (Math.abs(this.h[2]) > 0.25) {
      const d = this.h[2] < 0 ? 1 : -1;
      if (d !== this.dir) {
        if (d < 0) this.turnS = sn;
        else if (this.turnS < -7 && sn > this.turnS + 3) { this.cutbacks++; this.cutbackAge = 0; this.event = { type: 'cutback', t: this.time }; }
      }
      this.dir = d;
    }
    const upPred = (f.q * TUNE.flow + w * dot(this.h, up)) / mz;          // steigt oder fällt die Linie?
    // Geduckt und mit A auf die Kante zu: der Fahrer will springen, die Hilfen lassen ihn
    const going = input.crouch && input.steer * this.dir < -0.3 && this.climb > 1.2 * mz;
    // Erst wer beides kurz hält, meint es ernst: beim Pumpen überlappen Strg und A nur einen Moment
    this.commit = going ? Math.min(1, this.commit + dt / 0.30) : Math.max(0, this.commit - dt / 0.22);
    if (input.steer * this.dir > 0.3) this.commit = this.want = 0;                         // wer wieder runterzieht, will nicht springen
    let steer = clamp(input.steer, -1, 1);
    // A/D allein carvt die Wand hoch und runter. Erst mit S dreht das Board ganz herum.
    const away = steer * this.dir < 0 ? smooth((2.2 + 1.8 * this.commit) * T.rise, (4.8 + 2.4 * this.commit) * T.rise, upPred) : Math.max(smooth(2.6 * T.rise, 5.4 * T.rise, -upPred), smooth(0.78, 0.94, -dot(this.h, up)));
    // Geduckt bremst S nur (Tube). Zum Umdrehen muss der Fahrer stehen.
    // Ausnahme: Strg mitten im S-Turn nur antippen, das ist der Anlauf für den Tritt ans Heck.
    const mid = input.back && this.weight > 0.45 && steer * this.lean > 0.35;
    if (!mid) this.tap = this.arm = 0;
    else if (input.crouch && this.arm > 0.05) { this.tap = 0.60; this.arm = 0; }
    else { this.tap = Math.max(0, this.tap - dt); if (!input.crouch) this.arm += dt; }
    // Strg + S: Gewicht ganz aufs hintere Bein, die Nase kommt hoch, das Heck sinkt ein und bremst
    this.stall += ((input.back && input.crouch && !(this.tap > 0) ? 1 : 0) - this.stall) * (1 - Math.exp(-dt / 0.14));
    const draussen = this.dir > 0 ? smooth(...TUNE.stallS, sn + TUNE.stallV * Math.max(0, this.naeher / mz)) : 1;
    // Unter der Lippe zählt, wie lange er schon hält: kurz antippen dosiert, dauernd halten lässt die Tube über ihn weglaufen
    this.haltT = this.stall > 0.5 ? Math.min(TUNE.zuLang[1], this.haltT + dt * (this.dir > 0 ? smooth(...TUNE.uhr, sn) : 0)) : Math.max(0, this.haltT - dt * TUNE.zuLang[1] / TUNE.loslassen);
    this.gebremst = this.stall > 0.5 ? 0 : this.gebremst + dt;
    const zuLang = (L.bremse ?? 0) * smooth(...TUNE.zuLang, this.haltT) * (1 - draussen), hart = this.stall * Math.max(draussen, zuLang);
    // Nur wer das Gewicht vorn hat, wird in der Hocke schneller, und nur beim Pumpen: dauernd Strg halten bringt nichts
    // Hinter dem Jetski und auf der großen Welle (T.gezogen) pumpt niemand: Dort macht die Hocke klein und schnell, solange man sie hält
    const duck = this.crouch * (1 - this.stall) * (T.gezogen ? 1 : smooth(TUNE.hocke[1], TUNE.hocke[0], this.hold));
    steer *= 1 - away * (1 - smooth(0.15, 0.6, this.weight) * (this.tap > 0 ? 1 : 1 - smooth(0.3, 0.7, this.crouch)));
    const crest = W.crestY(f.s, f.mx), hf = (f.y + 0.3) / (crest + 0.3);
    this.hf = hf;
    // Ohne Taste hält der Fahrer seine Linie. Leicht: er sucht die halbe Wandhöhe. Sonst hält er nur, was er hat, und auch das nur in der Wand und mit Schwung
    const lift = T.slowV / BASE.slowV, unten = echt * smooth(...TUNE.flachH, hf);
    const climb = echt ? 0 : clamp((0.45 - hf) * 4.0, -0.3, 1.6) * smooth(-28, -17, sn) - 0.7 * smooth(-19, -29, sn);   // draußen fehlt der Wand die Kraft
    const halt = echt ? L.linie * smooth(...TUNE.wand, hf) * smooth(TUNE.linieW[0] * lift, TUNE.linieW[1] * lift, wn) : 1;
    this.drift += (upPred - dot(this.v, up) / mz - this.drift) * dt / 0.5;    // so weit rutscht das Board seitlich ab
    const trim = this.dir * clamp((upPred - this.drift - climb) * 0.5, -0.8, 0.8);
    steer += trim * halt * this.idle * (1 - 0.5 * this.weight);
    // Kurz vor der Kante zieht er das Board von selbst wieder herum
    // Im Pocket, wo die Lippe gleich fällt, bleibt er tiefer
    const crit = smooth(-6.5, -1.5, sn);
    const guard = smooth(0.80 - 0.26 * crit, 0.97 - 0.22 * crit, this.hfSoon) * clamp(upPred / 3.0, 0, 1.6) * (1 - this.commit);
    steer = clamp(steer + this.dir * guard * 1.6 * L.kante, -1, 1);
    this.steer = steer;
    const kipp = (steer - this.lean) * (1 - Math.exp(-dt / lerp(T.leanT, T.leanBackT, this.weight)));
    this.lean += kipp;

    const aMax = lerp(T.carveG * (1 + 0.12 * this.crouch), T.backG, this.weight);
    const R = Math.max(lerp(T.carveR, T.backR, this.weight) * clamp(w / 7, 0.45, 1), (w * w) / aMax);
    this.tail(dt, w * w / R, w, wr / w, input.crouch);
    const loose = this.skid;
    const greift = echt ? lerp(1, smooth(TUNE.greif[0] * lift, TUNE.greif[1] * lift, wn), smooth(0.35, 0.20, hf) * (1 - this.weight)) : 1;   // mit S dreht er übers Heck, das geht immer
    let yaw = (w / R) * this.lean * greift + clamp(wr / w, -1, 1) * T.vane * (1 - 0.7 * loose);     // Finnen richten das Board aus
    if (loose > 0) yaw += Math.sign(wr) * 5 * loose * Math.max(0, Math.abs(wr / w) - 0.62);   // weit quer bremst der Rumpf das Drehen
    this.h = tangent(add(this.h, this.right, yaw * dt), f.n);
    this.right = cross(this.h, f.n);

    // --- Kräfte (pro kg) ---
    const grip = lerp(aMax * 1.25 + 4, Math.min(aMax * 1.25 + 4, holdAt(T, w) * T.slide), loose);   // abgerissen hält das Heck nur noch einen Rest
    this.side = clamp(-wr * Math.max(wf, 1) / T.sideL, -grip, grip);
    const n = Math.max(this.load, 0);
    const slow = (T.saeuft ?? 1.6) * Math.exp(-((w / T.slowV) ** 2));                   // unter Gleittempo säuft das Board ab
    let D = this.traege + T.drag * dragRatio(T, w) * w * w * lerp(1, TUNE.crouchDrag, duck)
      + T.turnDrag * (this.side * this.side) / Math.max(w * w, 75) + slow
      + T.stall * this.weight * lerp((1 - 0.85 * Math.min(1, Math.abs(this.lean) * 1.6)) * smooth(4.5, 7.5, wn), TUNE.stall * lerp(smooth(...TUNE.stallW, wn), smooth(...TUNE.stallB, wn), (L.bremse ?? 0) * draussen * smooth(...TUNE.stallH, hf)), hart) * Math.max(lerp(1, smooth(1.0, -2.0, sn), this.dir > 0 ? 1 : 0), zuLang)      // im S-Turn bremst es kaum, beim Stallen auch mit A und D voll
      + TUNE.flach * unten * (input.steer * this.dir < -0.05 ? 1 - Math.min(1, Math.abs(this.lean) * 1.6) : 1) * smooth(3, 5, wn)      // wer zurück in die Wand dreht, nimmt die Fahrt mit
      + this.schwer * smooth(3, 7, wn) + TUNE.kante * (kipp / dt) ** 2 * (1 - this.weight)
      + f.white * (2.2 + 0.05 * wn * wn);
    if (n < 1) D *= n;                                                // schwerelos: kaum Widerstand
    let a = [0, -G, 0];
    a = add(a, rel, -D / w);
    a = add(a, this.right, this.side);

    // --- Pumpen: Beine strecken gegen den Druck im Turn = Tempo, ducken bei Entlastung auch ---
    const press = Math.hypot(n, this.side) - G * 0.92;
    let pump = T.pump * press * this.legV / Math.max(w, 4);
    pump = clamp(pump, -5, 9);
    const steep = clamp(Math.hypot(f.up[1], 0) * 1.25 - 0.18), sink = clamp(-dot(this.v, [0, 1, 0]) / (3.2 * mz));
    const drive = TUNE.drive * duck * steep * sink * (1 - f.white) * smooth(15, 11, wn);
    a = add(a, this.h, pump + drive);
    this.drive = drive;
    // Oben auf der Kante hängen geblieben: Gewicht nach vorn, das Board kippt wieder in die Wand
    const stuck = smooth(0.90, 0.99, hf) * smooth(7.0, 4.5, wn) * (1 - this.commit) * (input.steer * this.dir < -0.3 ? 0.4 : 1) * (echt && input.steer * this.dir <= 0.05 ? L.kante * (this.dir > 0 ? smooth(...TUNE.oben, wn) : 1) : 1);      // selbst mit D nach vorn drücken geht immer
    if (stuck > 0) { a = add(a, up, -13 * stuck); this.h = tangent(add(this.h, up, -2.2 * stuck * dt), f.n); this.right = cross(this.h, f.n); }
    // In der Tube schiebt die eingeschlossene Luft nach vorn hinaus, sobald man nicht mehr bremst
    if (this.inTube) a = add(a, this.h, 3.2 * smooth(-1.5, 2.5, sn) * (1 - this.weight) * smooth(13, 10, wn));
    // Am Schaum abprallen: wer hier mit S + A herumzieht, bekommt Schwung zurück
    const bounce = this.dir < 0 || this.cutbackAge < 0.7 ? smooth(-8.5, -3, sn) * this.weight * Math.abs(this.lean) : 0;
    a = add(a, this.h, TUNE.rebound * bounce * smooth(13, 9, wn));
    if (this.legV > 0.12 && pump > 0) { this.pumpGain += pump * dt; this.pumpSpan = 0; }
    else if (this.pumpGain > 0 && (this.pumpSpan += dt) > 0.08) {
      if (this.pumpGain > 0.35) { this.lastPump = this.pumpGain; this.pumpAge = 0; }
      this.pumpGain = 0;
    }

    // Wer nur steht, hektisch lenkt oder falsch pumpt, verliert den Schwung. In der Tube, im Cutback und beim Bremsen läuft die Uhr nicht
    // Gezählt wird, was unter dem Strich bleibt: wer beim Hochfahren in die Knie geht, macht es genau falsch herum
    this.netto = this.netto * Math.exp(-dt / 1.5) + (pump + drive - TUNE.falsch * this.crouch * clamp(this.climb / 2)) * dt;
    if (T.gezogen) this.ruhe = 0; else if (this.netto > TUNE.gut * T.pump / BASE.pump) this.ruhe = 0; else if (!this.inTube && this.dir > 0 && !(input.back && (input.crouch || pressing))) this.ruhe += dt;
    this.schwer += (TUNE.schwer * L.schwung * T.pump / BASE.pump * smooth(...TUNE.ruhe, this.ruhe) - this.schwer) * (1 - Math.exp(-dt / 0.3));

    // --- Weißwasser schiebt und schüttelt ---
    if (f.white > 0.05) {
      a = add(a, [1, 0.15, 0], f.white * 5.5);
      const j = this.time * 31;
      this.lean += (Math.sin(j) + Math.sin(j * 1.7 + 1)) * 0.55 * f.white * dt;
    }

    // --- Wind: drückt auf den Körper, und auf der kabbeligen Wand schlägt das Board auf (wind.js). Mit RUHE ist beides null ---
    const wind = W.wind;
    if (wind.stark) {
      const [x, z] = wind.druck(this.v[0] + WAVE.c, this.v[2], lerp(0.0055, 0.0033, this.crouch)), rauh = 0.5 * wind.sigma * wind.form * wind.stark, j = this.time * 9;
      a = add(add(a, [x, 0, z], this.inTube ? 0.2 : 1), rel, -TUNE.kabbel * rauh * w / (64 * ml));
      this.lean += (Math.sin(j) + Math.sin(j * 1.7 + 1)) * 2.2 * rauh * dt;
    }

    // --- Bewegen und auf der Wasserfläche halten ---
    this.v = add(this.v, a, dt);
    this.climb = dot(this.v, f.up);
    if (this.leap(released, hf, f)) return;
    const vx = this.v[0] - f.pt[0] - f.pz[0] * this.v[2], vy = this.v[1] - f.pt[1] - f.pz[1] * this.v[2];
    this.u = clamp(this.u + ((vx * f.up[0] + vy * f.up[1]) / f.lu) * dt, 45, W.P.nu - 12);
    this.z += this.v[2] * dt;
    const sVor = f.s; f = this.f = W.frame(this.u, this.z);
    this.naeher += ((f.s - sVor) / dt - this.naeher) * (1 - Math.exp(-dt / 0.15));      // so schnell kommt der Einschlag näher, m/s
    const vn = dot(this.v, f.n) - dot(f.pt, f.n), N = -vn / dt;
    if (N < (hf > 0.5 ? -3.5 : -12)) {                                                    // Welle fällt unter dem Board weg
      this.takeoff();
    } else this.v = add(this.v, f.n, -vn);
    this.load += (clamp(N, -5, 60) - this.load) * (1 - Math.exp(-dt / 0.045));
    this.h = tangent(this.h, f.n); this.nb = f.n;
    this.p = [f.x, f.y, this.z];
    if (this.rest) { this.rest = this.rest.map((c) => c * Math.exp(-dt / 0.09)); this.p = add(this.p, this.rest); if (len(this.rest) < 0.01) this.rest = null; }
    this.barrel(dt);
    if (W.zu) this.schluss(dt);
    this.check(dt);
  }

  // Hält das Heck? Verlangt wird die Seitenkraft des Turns, dazu der Tritt mit dem hinteren Bein (im S-Turn
  // Strg antippen, beim Loslassen kommt er). Wird es zu viel, reißt die Strömung an den Finnen ab: Das Heck
  // rutscht nach außen, das Board dreht vor und bremst. Es fängt sich erst, wenn deutlich weniger verlangt
  // wird: S loslassen oder gegenlenken.
  tail(dt, turn, w, slip, crouch) {
    const T = this.T, back = this.weight;
    if (crouch) this.cock = this.tap > 0 ? this.cock + dt : 0;
    else if (this.cock > 0) { this.push = smooth(0.03, 0.10, this.cock); this.cock = 0; }
    this.push *= Math.exp(-dt / 0.16);
    const ask = Math.abs(this.lean) * (turn + T.kick * back * this.push);
    const over = this.over = back > 0.25 ? ask / holdAt(T, w) : 0;
    if (over > 1) this.skid = Math.min(1, this.skid + (over - 0.9) * T.breakRate * dt);
    else if (this.skid > 0 && over < 0.82) this.skid = Math.max(0, this.skid - T.gripRate * (1.2 - over) * dt);
    if (this.skid > 0.35) { this.skidT += dt; this.skidMax = Math.max(this.skidMax, Math.abs(Math.asin(clamp(slip, -1, 1)))); }
    else if (this.skidT > 0 && this.skid === 0) {
      if (this.skidT > 0.25 && this.skidMax > 0.35) { this.slides++; this.event = { type: 'slide', t: this.time, dur: this.skidT, deg: Math.round(this.skidMax * 57.3) }; }
      this.skidT = this.skidMax = 0;
    }
  }

  takeoff() {
    this.air = true; this.airTime = 0; this.load *= 0.5; this.spin = 0; this.yawV = 0; this.apex = this.p[1]; this.lip = this.p[1];
    this.nb = this.f.n; this.popped = false; this.inTube = false;
    this.late = this.commit > 0.5 && this.hf > 0.8 && this.climb > 2 && !(this.roof < 9 && this.f.s > -2.2) ? 0.20 : 0;   // etwas zu spät zählt auch
  }

  // Absprung: Beine strecken, während das Board über die Kante schießt
  leap(released, hf, f) {
    if (this.T.gezogen || !(released || this.want > 0) || this.commit < 0.2 || hf < 0.80 || this.climb < 2.0 || f.white > 0.4) return false;
    if (this.roof < 9 && f.s > -2.2) return false;                       // die Lippe ist schon drüber: kein Weg nach oben
    const q = clamp(1.25 - Math.abs(hf - 0.95) / 0.13);
    this.takeoff();
    this.pop(q, f);
    return true;
  }

  pop(q, f) {
    const ramp = smooth(0.35, 0.8, f.up[1]);
    this.v = add(add(this.v, f.up, this.T.popUp * (0.35 + q) * ramp), f.n, this.T.popOut * (0.5 + 0.5 * q));
    this.v[0] = clamp(this.v[0], 0.7, 2.2);                            // nach vorn über die Kante, nicht dahinter
    this.popped = true; this.popQ = q; this.want = 0; this.late = 0;
  }

  // Closeout: Das letzte Stück bricht auf ganzer Länge. Wer hoch geht und oben mit Druck herumzieht, während die Lippe fällt, kommt mit ihr
  // herunter. Das zählt als Manöver, und danach ist die Welle zu Ende. Wer rechtzeitig zum Strand dreht, fährt vorn heraus
  schluss(dt) {
    const f = this.f, { L, Z } = this.wave, s = f.s / Z, druck = this.steer > 0.2 ? Math.abs(this.side) : 0;      // nur wer selbst herumzieht
    if (this.nachT > 0) { if ((this.nachT -= dt) <= 0) this.fall('Letzter Turn auf dem Closeout', true); return; }
    if (!this.wave.machtZu(this.z)) { this.oben = null; return; }
    if (this.hf > TUNE.lippeH && this.climb > 0.5 && this.commit < 0.2 && this.hinauf()) return;
    if (this.hf > 0.6) { if (s > TUNE.schlag[0] && s < TUNE.schlag[1] && (this.oben || this.climb > 0.8)) this.oben = { druck: Math.max(this.oben?.druck ?? 0, druck), s, ab: 0 }; }
    else if (this.oben) {
      const o = this.oben; o.druck = Math.max(o.druck, druck); o.ab += dt;
      if (o.druck >= TUNE.schlagDruck && this.climb < -0.5 && s < TUNE.schlag[2]) { this.oben = null; this.nachT = this.grace = TUNE.nachSchlag * Z; this.event = { type: 'closeout', t: this.time, druck: o.druck, spaet: smooth(TUNE.schlag[0], -1, o.s) }; return; }
      if (o.ab > TUNE.schlagT) this.oben = null;
    }
    if (this.h[0] > TUNE.nase && s < 3 && f.x > TUNE.vorn[s > -0.5 ? 0 : 1] * L) this.fall('Rechtzeitig vorn raus', true);
  }

  // Der Weg auf die Lippe, nur von der Wand aus: vorn um die Spitze herum, je weiter sie vorsteht, desto länger. Fällt sie schon, ist da kein Platz mehr, dann bricht das Board durch sie hindurch
  // Sonst bliebe es innen unter der Lippe hängen, und der Fahrer ragte oben heraus
  hinauf() {
    const W = this.wave, { L, Z } = W, s = this.f.s / Z; if (!(s > TUNE.lippe[0] && s < TUNE.lippe[1] && this.u <= W.P.uCrest && this.z > W.ende + 4)) return false;
    const frueh = smooth(-2.8, -4, s), vor = W.lippe(this.z, 0.1).spitze[0] - this.p[0]; let e = TUNE.lippeE * Math.sqrt(L);
    if (frueh < 1) { let bd = Infinity, best = e; for (let q = e; q < 4 * L; q += 0.1) { const f = W.frame(W.lippe(this.z, q).u, this.z), d = Math.hypot(f.x - this.p[0], f.y - this.p[1]); if (d < bd) { bd = d; best = q; } } e = lerp(best, e, frueh); }
    const A = W.frame(this.u, this.z); this.auf = { t: 0, u: this.u, weg: [this.p[0] - A.x, this.p[1] - A.y], n: [...this.nb], e, frueh, dauer: TUNE.lippeT * Math.sqrt(L) * lerp(1, clamp(vor / (0.75 * L), 1, 1.5), frueh), druck: 0, ab: 0, v: [...this.v] };
    this.air = false; this.rest = this.oben = null; this.skid = this.skidT = this.skidMax = this.push = 0; this.hold = this.commit = this.want = this.late = 0; return true;
  }

  // Oben auf der Lippe. Geführt, nicht gerechnet: erst der Bogen hinauf, dann liegt das Board auf ihr und dreht mit A/D, zuletzt kommt es mit ihr herunter und setzt vor ihr auf
  aufLippe(dt, input) {
    const W = this.wave, T = this.T, a = this.auf, { L, Z } = W, w = this.w += (Math.max(5, this.w * 0.8) - this.w) * (1 - Math.exp(-dt / 0.6));
    a.t += dt; this.stall *= Math.exp(-dt / 0.14); this.roof = Infinity; this.inTube = false; this.headHit = 0;
    // Drehen: schräg zum Strand, dann legt er es wieder flach, und nie nach hinten über den Kamm
    const zum = this.h[0] / Math.hypot(this.h[0], this.h[2]), rest = smooth(0.93, 0.65, zum), steer = this.steer = clamp(input.steer, -1, 1); this.lean += ((steer > 0 ? steer * lerp(0.15, 1, rest) : steer) - this.lean) * (1 - Math.exp(-dt / lerp(T.leanT, T.leanBackT, this.weight)));
    const aMax = lerp(T.carveG, T.backG, this.weight), R = Math.max(lerp(T.carveR, T.backR, this.weight) * clamp(w / 7, 0.45, 1), w * w / aMax);
    const yaw = w / R * this.lean * (this.lean > 0 ? rest : smooth(-0.35, -0.05, zum));
    this.v[2] += (0.75 * w * this.h[2] - this.v[2]) * (1 - Math.exp(-dt / 0.35)); this.z += this.v[2] * dt;
    a.e += (0.8 * TUNE.lippeE * Math.sqrt(L) - a.e) * (1 - Math.exp(-dt / 0.3));
    // Drei Orte: unten an der Wand, wo es losging, oben auf der Lippe und unten vor ihr
    const wo = W.lippe(this.z, a.e), B = W.frame(wo.u, this.z), A = W.frame(a.u, this.z), vorn = W.davor(this.z, wo.spitze[0] + 0.45 * L), F = W.frame(vorn, this.z), crest = W.crestY(B.s, B.mx); A.x += a.weg[0]; A.y += a.weg[1];
    const k = smooth(0, a.dauer, a.t), [tx, ty] = wo.spitze, c = [lerp((A.x + B.x) / 2, 2 * tx + 0.4 - (A.x + B.x) / 2, a.frueh), lerp((A.y + B.y) / 2, 2 * ty + 0.1 - (A.y + B.y) / 2, a.frueh)];
    const bogen = (i, p, q) => (1 - k) ** 2 * p + 2 * k * (1 - k) * c[i] + k * k * q; let x = bogen(0, A.x, B.x), y = bogen(1, A.y, B.y), n = norm(add(A.n.map((v, i) => lerp(a.n[i], v, k) * (1 - k)), B.n, k));
    if (!a.T && k === 1 && (B.y - F.y < 0.45 * crest || B.s > 0.3 * Z)) a.T = Math.max(0.18, Math.sqrt(2 * Math.max(0, B.y - F.y) / G));
    if (a.T) { a.ab += dt; const q = Math.min(1, a.ab / a.T); x = lerp(x, F.x, q * q); y = lerp(y, F.y, q * q); n = norm(add(n.map((v) => v * (1 - smooth(0, 1, q))), F.n, smooth(0, 1, q))); }
    // An der steilen Lippe drückt er das Heck hinein, die Nase bleibt oben
    const steil = 0.8 * k * Math.max(0, n[0]); y += 0.12 * steil; n = norm(add(n, [0, 1, 0], steil));
    // Der Schwung vom Hochfahren klingt aus, statt abzureißen
    const aus = a.t * Math.exp(-a.t / 0.09); x += a.v[0] * aus; y += a.v[1] * aus;
    const v = [(x - this.p[0]) / dt, (y - this.p[1]) / dt], g = 1 - Math.exp(-dt / 0.04); this.v = [lerp(this.v[0], v[0], g), lerp(this.v[1], v[1], g), this.v[2]];
    this.p = [x, y, this.z]; this.u = a.T && a.ab > 0.6 * a.T ? vorn : k < 0.5 ? a.u : wo.u; const f = this.f = W.frame(this.u, this.z);
    this.nb = n; this.h = tangent(this.h, n); this.right = cross(this.h, n); this.h = tangent(add(this.h, this.right, yaw * dt), n); this.right = cross(this.h, n);
    this.side += (TUNE.lippeDruck * w * yaw - this.side) * (1 - Math.exp(-dt / 0.05)); this.load += ((a.T ? 3 : 8) - this.load) * (1 - Math.exp(-dt / 0.08)); this.slip = 0;
    this.hf = (y + 0.3) / (crest + 0.3); this.climb = this.v[1];
    // Zählt, sobald das Board mit Druck herum ist
    if (steer > 0.2) a.druck = Math.max(a.druck, Math.abs(this.side));
    if (!this.nachT && a.druck >= TUNE.schlagDruck && (zum > 0.7 || (a.T && zum > TUNE.nase))) { this.nachT = TUNE.nachSchlag * Z; this.event = { type: 'closeout', t: this.time, druck: a.druck, spaet: smooth(TUNE.schlag[0], -1, B.s / Z) }; }
    if (this.nachT) this.nachT = this.grace = TUNE.nachSchlag * Z;
    if (!a.T || a.ab < a.T) return;
    // Aufsetzen
    this.auf = null; this.impact = clamp(-this.v[1], 0, 4); this.legV -= this.impact * 0.35; this.load = G + this.impact * 3; this.foamT = 0;
    if (zum < TUNE.nase) return this.fall('Mit der Lippe über die Kante');
    const weg = add(this.p, [f.x, f.y, this.z], -1); this.rest = len(weg) > 0.01 ? weg : null; const raus = [1.5, 0, this.v[2]]; this.v = add(raus, f.n, dot(f.pt, f.n) - dot(raus, f.n));
    if (!this.nachT) this.oben = { druck: a.druck, s: B.s / Z, ab: 0 };
  }

  // Closeout: Strg neu gedrückt heißt kopfüber durch die Welle. Wer es vorher schon hält, will pumpen oder steht geduckt in der Tube.
  // Ein kurzer Moment Bedenkzeit, denn mit S ist es der Stall, mit A der Schwung zur Lippe hoch und mit D weit draußen die Fahrt zum Strand.
  // Wer A gleich danach loslässt und Strg noch hält, taucht doch
  willTauchen(dt, input) {
    const neu = input.crouch && !this.strg; this.strg = input.crouch;
    if (neu) this.abT = this.kannTauchen() ? 0 : -1; else if (this.abT >= 0) this.abT = this.abT < 0.35 ? this.abT + dt : -1;
    if (input.back || (input.steer > 0.3 && (this.auf || (this.h[0] > TUNE.nase && this.p[0] > TUNE.tauchVorn * this.wave.L)))) this.abT = -1;
    return this.abT > 0.06 && input.steer * this.dir > -0.3 && !this.air && this.kannTauchen();
  }
  kannTauchen() {
    const { L, Z, P } = this.wave, s = this.f.s / Z; if (this.T.gezogen || this.nachT > 0 || !this.wave.machtZu(this.z)) return false;
    return this.dir > 0 && (this.auf ? !this.auf.T : this.u <= P.uTip) && s > TUNE.tauchS[0] && s < TUNE.tauchS[1] - TUNE.tauchJe * Math.max(0, this.p[0] / L - TUNE.tauchX);
  }

  // Vom Board in die Wand, unter der Lippe durch, hinter der Welle wieder hoch. Geführt, nicht gerechnet: Der Kopf fliegt, bis er im Wasser ist, dann nimmt es ihn mit.
  // p sind ab jetzt die Füße und nb zeigt von ihnen zum Kopf. Das Board zeichnet rig.js an der Leash hinterher. Die Uhr der Welle steht: Dafür gibt es keine Punkte
  tauchen(dt) {
    const W = this.wave, { L } = W;
    if (!this.durch) {
      const a = [...this.nb], wand = this.auf ? 0 : Math.max(smooth(0.2, 0.7, this.f.up[1]), smooth(3.2, 1.4, this.p[0] / L));
      this.durch = { t: 0, nass: 0, leg: this.leg, a, h: [...this.h], kopf: add(this.p, a, this.leg), luft: norm([-0.85, lerp(-0.95, -0.12, wand), -0.55]), unten: norm([-1, -0.12, -0.22]), v: [Math.min(this.v[0], 1) * 0.5, clamp(this.v[1], -1, 2) * 0.3, this.v[2] * 0.9] };
      this.abT = -1; this.air = this.popped = this.inTube = false; this.rest = this.oben = this.auf = null; this.roof = Infinity; this.hold = this.commit = this.want = this.late = 0;
    }
    const d = this.durch, k = smooth(0, 0.46, d.t), ab = smooth(0.12, 0, d.t); d.t += dt;
    // Abdrücken, fliegen, eintauchen. Unter Wasser bremst es ihn auf das Tempo des Wassers, und die Welle läuft über ihn weg
    if (!d.nass) { d.v[1] += (-G * (1 - ab) + TUNE.absprung[1] / 0.06 * ab) * dt; d.v[0] += (-TUNE.absprung[0] - d.v[0]) * (1 - Math.exp(-dt / 0.08)); if (d.t > 1.6 || (d.t > 0.2 && [0.2, 0.45, 0.7, 1].every((x) => W.ueberall(...add(d.kopf, this.nb, x)).nass))) d.nass = dt; }      // mehrere Punkte voraus: Die Lippe über ihm ist noch nicht die Wand. Wer oben vom Kamm springt, fliegt länger
    else { d.nass += dt; const g = 1 - Math.exp(-dt / 0.32), hoch = clamp((-TUNE.unten - d.kopf[1]) * 3, -3.2, 2); d.v = [d.v[0] + (-0.78 * WAVE.c - d.v[0]) * g, d.v[1] + (hoch - d.v[1]) * (1 - Math.exp(-dt / 0.14)), d.v[2] * Math.exp(-dt / 0.55)]; }
    d.kopf = add(d.kopf, d.v, dt);
    const drin = smooth(0, 0.55, d.nass), ziel = norm(d.luft.map((c, i) => lerp(c, d.unten[i], drin))), a = dreheZu(d.a, ziel, k), quer = norm([-ziel[2], 0, ziel[0]]);
    // Erst streckt er sich, unter Wasser rückt der Bezugspunkt von den Füßen zur Brust: Dort liegt gleich wieder das Board
    this.leg = lerp(lerp(d.leg, TUNE.lang, smooth(0, 0.28, d.t)), 0.3, smooth(0.35, 0.95, d.nass)); this.legV = 0; this.crouch *= Math.exp(-dt / 0.08);
    this.nb = a; this.h = tangent(d.h.map((c, i) => lerp(c, quer[i], k)), a); this.right = cross(this.h, a); this.v = [...d.v]; this.p = add(d.kopf, a, -this.leg); this.z = this.p[2]; this.f = W.frame(this.u, this.z);
    for (const n of ['lean', 'weight', 'stall', 'side', 'steer', 'skid', 'slip']) this[n] *= Math.exp(-dt / 0.08); this.load += (G - this.load) * (1 - Math.exp(-dt / 0.1)); this.w += (1.5 - this.w) * (1 - Math.exp(-dt / 0.4)); this.climb = 0;
    this.tief = d.nass ? lerp(0.12, 1, smooth(0, 0.30, d.nass)) : Math.min(0.11, 0.005 + d.t * 0.42);
    this.trueb = smooth(0.55, 1.05, d.nass);
    if ((d.nass > 0.6 && d.kopf[0] < -TUNE.hinter * L) || d.t > 4) this.fall('Unter der Welle durchgetaucht', true);
  }

  // Unter der Lippe: Zeit zählen, Kopf einziehen
  barrel(dt) {
    const f = this.f, W = this.wave;
    let roof = Infinity;
    if (f.s > -3.5 * W.mz && f.s < 14 * W.Z && f.n[1] > 0) roof = W.ceiling(f.x + f.n[0] * 0.25, f.s, f.mx);
    this.roof = roof;
    const inside = roof < 5 * W.L && f.white < 0.5 && f.y < roof - 0.4;
    if (inside) { this.tube += dt; this.tubeOut = 0; this.inTube = this.tube > 0.25; }
    else if (this.tube > 0 && (this.tubeOut += dt) > 0.35) {
      if (this.tube > 0.6) { this.tubeBest = Math.max(this.tubeBest, this.tube); this.event = { type: 'tube', t: this.time, dur: this.tube }; }
      this.tube = 0; this.inTube = false;
    }
    this.headHit = inside && f.y + this.leg * 0.92 + 0.12 > roof ? this.headHit + dt : Math.max(0, this.headHit - dt * 2);
    if (this.headHit > 0.32 && !this.nachT) this.fall('Von der Lippe erwischt');
  }

  fly(dt, input) {
    const W = this.wave, T = this.T; this.skid = this.skidT = this.skidMax = this.push = this.stall = 0; this.rest = null;
    this.airTime += dt; if (W.zu && !this.popped && !this.late && W.machtZu(this.z) && this.p[1] > 0.6 * W.crestY(this.f.s, this.f.mx) && this.hinauf()) return this.aufLippe(dt, input);
    if (this.late > 0) { this.late -= dt; if (!input.crouch) this.pop(clamp(0.3 + this.late * 3.5), this.f); }
    this.v[1] -= G * dt; if (W.wind.stark) { const [x, z] = W.wind.druck(this.v[0] + WAVE.c, this.v[2], 0.0045); this.v = add(this.v, [x, 0, z], dt); }
    this.p = add(this.p, this.v, dt); this.z = this.p[2]; this.apex = Math.max(this.apex, this.p[1]);
    this.load *= Math.exp(-dt / 0.05); this.side *= Math.exp(-dt / 0.05);
    this.u = W.nearest(this.p[0], this.p[1], this.z, this.u);
    let f = this.f = W.frame(this.u, this.z);
    // Kurz abgehoben, ohne Absprung: das Board setzt wieder auf der Wand auf, nicht unter der Lippe
    if (!this.popped && this.airTime < 0.6) for (let i = 0; i < 60 && f.n[1] < 0.08 && this.u > W.P.uFace; i++) { this.u -= 1.5; f = this.f = W.frame(this.u, this.z); }
    let d = (this.p[0] - f.x) * f.n[0] + (this.p[1] - f.y) * f.n[1];
    // Unter der Lippe, auf der Rückseite und oben im Schaum bleibt diese Suche an der falschen Fläche hängen. Dann zählt die Stelle, die dem Board wirklich am nächsten ist
    if (d > 0 ? this.p[1] < -0.35 : Math.hypot(this.p[0] - f.x, this.p[1] - f.y) > TUNE.neben) {
      const q = W.ueberall(this.p[0], this.p[1], this.z); d = q.nass ? -q.weit : q.weit; this.u = q.u; f = this.f = W.frame(this.u, this.z);
    }
    if (this.popped && (f.n[1] < 0.2 || this.v[1] > 0)) d = Math.max(d, 0.01);   // an der Lippe vorbei nach oben
    // Board dreht mit A/D. Ohne Taste richtet es sich zur Landung aus.
    let rel = add(this.v, f.up, -f.q * TUNE.flow);
    const goal = add(f.n, [0, 0.7, 0]);
    this.nb = norm(add(this.nb, add(norm(goal), this.nb, -1), Math.min(1, dt / 0.17)));
    this.h = tangent(this.h, this.nb); this.right = cross(this.h, this.nb);
    const pressing = Math.abs(input.steer) > 0.05, aim = tangent(rel, this.nb);
    const err = Math.atan2(dot(aim, this.right), dot(aim, this.h));
    const want = pressing && this.popped ? input.steer * T.spin : clamp(err * 8, -5, 5);
    this.yawV += (want - this.yawV) * (1 - Math.exp(-dt / 0.09));
    this.h = tangent(add(this.h, this.right, this.yawV * dt), this.nb); this.right = cross(this.h, this.nb);
    if (pressing && this.popped) this.spin += this.yawV * dt;
    this.lean += (clamp(this.yawV / T.spin) * 0.4 - this.lean) * (1 - Math.exp(-dt / 0.2));
    this.w = len(rel); this.hf = 1;

    if (d <= 0 && this.airTime > 0.10) this.land(f);
    this.check(dt);
  }

  land(f) {
    const vn = dot(this.v, f.n) - dot(f.pt, f.n), h = tangent(this.h, f.n);
    let rel = add(this.v, f.up, -f.q * TUNE.flow); rel = add(rel, f.n, -dot(rel, f.n));
    const off = Math.acos(clamp(dot(h, norm(rel)), -1, 1)), soft = this.crouch > 0.4;
    this.impact = Math.max(0, -vn); this.landOff = off;
    this.air = false; this.v = add(this.v, f.n, -vn); this.h = h; this.nb = f.n; this.right = cross(h, f.n);
    const { mz } = this.wave; this.load = G + this.impact * 4 / mz; this.legV -= this.impact * 0.35 / mz;
    // An der Kante liegt die Wand beim Aufsetzen manchmal ein Stück neben dem Board: hingleiten statt hinspringen
    const weg = add(this.p, [f.x, f.y, this.z], -1), weit = len(weg) > TUNE.daneben * mz; this.rest = len(weg) > 0.12 && !weit ? weg : null; if (!this.rest && !weit) this.p = [f.x, f.y, this.z];
    this.hold = 0; this.commit = 0; this.yawV = 0;
    if (weit) return this.fall('Im Flug das Board verloren');
    if (f.n[1] < -0.25) return this.fall('Kopfüber gelandet');
    if (this.airTime > 0.45 && off > 1.2) return this.fall('Quer gelandet');
    if (this.impact > (soft ? 11.5 : 7.2) * mz) return this.fall(soft ? 'Hart gelandet' : 'Hart gelandet: beim Aufkommen in die Knie');
    if (this.popped && this.airTime > 0.45) {
      const deg = Math.round(Math.abs(this.spin) / Math.PI) * 180;
      this.airs++; this.grace = 1.6; this.foamT = 0;
      if (this.airTime > this.airBest) this.airBest = this.airTime;
      this.event = { type: 'air', t: this.time, dur: this.airTime, deg, height: this.apex - this.lip };
    }
  }

  check(dt) {
    const f = this.f, { L, Z, mz } = this.wave, sn = f.s / mz;            // im Riesenswell liegen alle Grenzen weiter
    this.foamT = clamp(this.foamT + (f.white > 0.45 && !this.grace && !this.air ? dt : -dt * 0.8), 0, 9);
    this.slowT = f.x > 3 * L && this.w < this.T.sinkV * mz && this.v[2] > -2.0 * mz ? this.slowT + dt : Math.max(0, this.slowT - dt);
    if (this.stufe.echt) {
      // Die Tube schützt nur, wer sich darin duckt
      this.lahmT = !this.air && !(this.inTube && this.crouch > 0.5) && this.dir > 0 && sn > -1.5 && sn < 6 && this.w < TUNE.lahm * mz * this.T.slowV / BASE.slowV && this.hf < 0.35 ? this.lahmT + dt : 0;
      this.hintenT = !this.air && !this.grace && this.u > this.wave.P.uCrest + 10 && f.x < -this.wave.ml && f.s < 0 ? this.hintenT + dt : 0;
    }
    if (this.stufe.bremse && this.stall > 0.5 && f.white > 0.45 && !this.grace && !this.air) this.foamT += dt * (2 / TUNE.schluck - 1);
    if (this.nachT > 0) return;                                          // kommt gerade mit der Lippe herunter
    if (this.foamT > 2.0) this.fall('Vom Weißwasser geholt');
    else if (this.lahmT > TUNE.lahmT) this.fall('Zu langsam, die Lippe erwischt dich');
    else if (this.hintenT > TUNE.hinten) this.fall('Hinten von der Welle gefallen', true);
    else if (f.s > 16 * Z) this.fall('Die Welle ist ohne dich weiter');
    else if (f.s > 0.2 && f.white < 0.3 && this.u > this.wave.P.uCrest + 25 && !this.air) this.fall('Mit der Lippe über die Kante');
    else if (this.p[0] < -7 * L) this.fall('Hinten von der Welle gefallen', true);
    else if (this.p[0] > 11 * L + 3 * (this.grace > 0)) this.fall(f.s < -18 * Z ? 'Zu weit auf die flache Schulter gefahren' : 'Zu weit vor die Welle gefahren', true);
    else if (this.slowT > 2.5) this.fall('Zu langsam, das Board säuft ab', true);
  }

  // sanft: die Welle ist nur weg, gestürzt ist niemand
  fall(reason, sanft = false) {
    if (this.status !== 'ride') return;
    if (this.stufe.bremse && !sanft && !this.air && this.gebremst < 0.8 && this.f.s > 1) reason = 'Zu lange gebremst, die Tube hat dich verschluckt';
    if (this.wave.machtZu(this.z) && this.f.s > -8 * this.wave.Z && !this.air) reason = !sanft ? 'Vom Closeout erwischt' : /^Hinten/.test(reason) ? 'Rechtzeitig hinten raus' : /^Zu weit vor/.test(reason) ? 'Durch den Schaum nach vorn raus' : reason;
    this.status = 'wipeout'; this.reason = reason; this.sanft = sanft;
  }

  // Tempo über Grund, wie es eine GPS-Uhr zeigt. Die Anzeige im Spiel nimmt das Tempo im Wasser (w)
  get kmh() { return Math.hypot(this.v[0] + WAVE.c, this.v[2]) * 3.6; }
}

// von der Richtung a zur Richtung b, gleichmäßig gedreht
const dreheZu = (a, b, k) => { const w = Math.acos(clamp(dot(a, b), -1, 1)), s = Math.sin(w); return s < 1e-3 ? b : norm(add(a.map((c) => c * Math.sin((1 - k) * w) / s), b, Math.sin(k * w) / s)); };
const tangent = (a, n) => norm(add(a, n, -dot(a, n)));
