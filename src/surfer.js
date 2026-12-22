// Fahrer und Board. Alles im Bezugssystem der Welle: x relativ zum Kamm, z entlang
// der Welle. Das Wasser strömt darin mit q die Wand hinauf - daraus entsteht der Vortrieb.
import { WAVE, dot, cross, add, len, norm } from './wave.js';
import { clamp, lerp, smooth } from './profile.js';

export const TUNE = {
  drag: 0.0175,        // Gleitwiderstand
  crouchDrag: 0.80,    // geduckt: weniger Widerstand
  turnDrag: 0.30,      // Tempo, das ein Turn kostet
  carveG: 19,        // größte Querbeschleunigung beim normalen Carve, m/s²
  carveR: 3.4,         // engster Radius normal, m
  backG: 27,           // Gewicht hinten (S): enger und härter
  backR: 2.0,
  stall: 4.4,          // S ohne Turn bremst: so lässt man sich in die Tube fallen, m/s²
  flow: 0.82,          // Anteil der Strömung, der am Board zieht
  pump: 3.0,           // Verstärkung des Pumpens gegenüber der reinen Physik
  rebound: 9.5,        // Rückstoß vom Weißwasser am Ende des Cutbacks, m/s²
  drive: 2.8,          // Schub, wenn man geduckt durch den steilen Teil abfährt, m/s²
  popUp: 1.0, popOut: 0.8,   // Absprung an der Lippe nach oben / nach vorn, m/s
  spin: 6.2,           // Drehtempo in der Luft, rad/s
  stand: 1.42, crouch: 0.84, // Augenhöhe über dem Board, m
};

const G = WAVE.g;

export class Surfer {
  constructor(wave) { this.wave = wave; this.reset(); }

  reset() {
    const w = this.wave;
    this.u = lerp(w.P.uFace, w.P.uCrest, 0.62);
    this.z = w.zAt(-9);
    const f = w.frame(this.u, this.z);
    this.f = f;
    this.p = [f.x, f.y, this.z];
    this.h = norm(add(add([0, 0, -1], f.up, -0.75), f.n, 0));
    this.h = tangent(this.h, f.n);
    this.v = add([0, 0, -6.5], f.up, -1.0);
    this.right = cross(this.h, f.n);
    this.lean = 0; this.steer = 0; this.weight = 0; this.idle = 1;
    this.crouch = 0; this.leg = TUNE.stand; this.legV = 0;
    this.load = G; this.side = 0; this.w = 8; this.slip = 0;
    this.drift = 0; this.air = false; this.airTime = 0; this.dir = 1;
    this.foamT = 0; this.slowT = 0; this.pumpGain = 0; this.lastPump = 0; this.pumpAge = 9; this.pumpSpan = 0;
    this.status = 'ride'; this.reason = ''; this.time = 0; this.impact = 0;
    this.turnS = 0; this.cutbacks = 0; this.cutbackAge = 9;
    this.nb = [...f.n]; this.spin = 0; this.yawV = 0; this.hold = 0; this.commit = 0; this.want = 0; this.late = 0; this.grace = 0; this.apex = 0;
    this.tube = 0; this.tubeOut = 0; this.roof = Infinity; this.headHit = 0; this.inTube = false;
    this.airs = 0; this.tubeBest = 0; this.airBest = 0; this.event = null; this.hf = 0.6; this.climb = 0;
  }

  step(dt, input) {
    if (this.status !== 'ride') return;
    this.time += dt; this.pumpAge += dt; this.cutbackAge += dt;
    const W = this.wave;

    // --- Beine: Strg geht in die Knie, loslassen streckt ---
    // Unter der Lippe zieht der Fahrer den Kopf von selbst ein Stück ein, ganz tief geht nur mit Strg
    const room = this.roof < 9 ? clamp((this.roof - this.p[1]) * 0.95 - 0.2, TUNE.crouch + 0.18, TUNE.stand) : TUNE.stand;
    const want = input.crouch ? TUNE.crouch : room;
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

    if (this.air) { this.fly(dt, input); return; }

    let f = this.f;
    const up = tangent(f.up, f.n);
    const vw = f.up.map((c) => c * f.q * TUNE.flow);
    let rel = add(this.v, vw, -1);
    rel = add(rel, f.n, -dot(rel, f.n));
    this.right = cross(this.h, f.n);
    const wf = dot(rel, this.h), wr = dot(rel, this.right), w = Math.max(len(rel), 0.5);
    this.w = w; this.slip = wr;

    // --- Lenken ---
    if (Math.abs(this.h[2]) > 0.25) {
      const d = this.h[2] < 0 ? 1 : -1;
      if (d !== this.dir) {
        if (d < 0) this.turnS = f.s;
        else if (this.turnS < -7 && f.s > this.turnS + 3) { this.cutbacks++; this.cutbackAge = 0; this.event = { type: 'cutback', t: this.time }; }
      }
      this.dir = d;
    }
    const upPred = f.q * TUNE.flow + w * dot(this.h, up);          // steigt oder fällt die Linie?
    // Geduckt und mit A auf die Kante zu: der Fahrer will springen, die Hilfen lassen ihn
    const going = input.crouch && input.steer * this.dir < -0.3 && this.climb > 1.2;
    // Erst wer beides kurz hält, meint es ernst: beim Pumpen überlappen Strg und A nur einen Moment
    this.commit = going ? Math.min(1, this.commit + dt / 0.30) : Math.max(0, this.commit - dt / 0.22);
    if (input.steer * this.dir > 0.3) this.commit = this.want = 0;                         // wer wieder runterzieht, will nicht springen
    let steer = clamp(input.steer, -1, 1);
    // A/D allein carvt die Wand hoch und runter. Erst mit S dreht das Board ganz herum.
    const away = steer * this.dir < 0 ? smooth(2.2 + 1.8 * this.commit, 4.8 + 2.4 * this.commit, upPred) : Math.max(smooth(2.6, 5.4, -upPred), smooth(0.78, 0.94, -dot(this.h, up)));
    // Geduckt bremst S nur (Tube). Zum Umdrehen muss der Fahrer stehen.
    steer *= 1 - away * (1 - smooth(0.15, 0.6, this.weight) * (1 - smooth(0.3, 0.7, this.crouch)));
    const crest = W.crestY(f.s, f.mx), hf = (f.y + 0.3) / (crest + 0.3);
    this.hf = hf;
    // Ohne Taste hält der Fahrer seine Linie
    const climb = clamp((0.45 - hf) * 4.0, -0.3, 1.6) * smooth(-28, -17, f.s) - 0.7 * smooth(-19, -29, f.s);   // draußen fehlt der Wand die Kraft
    this.drift += (upPred - dot(this.v, up) - this.drift) * dt / 0.5;    // so weit rutscht das Board seitlich ab
    const trim = this.dir * clamp((upPred - this.drift - climb) * 0.5, -0.8, 0.8);
    steer += trim * this.idle * (1 - 0.5 * this.weight);
    // Kurz vor der Kante zieht er das Board von selbst wieder herum
    // Im Pocket, wo die Lippe gleich fällt, bleibt er tiefer
    const crit = smooth(-6.5, -1.5, f.s);
    const guard = smooth(0.80 - 0.26 * crit, 0.97 - 0.22 * crit, hf) * clamp(upPred / 3.0, 0, 1.6) * (1 - this.commit);
    steer = clamp(steer + this.dir * guard * 1.6, -1, 1);
    this.steer = steer;
    this.lean += (steer - this.lean) * (1 - Math.exp(-dt / lerp(0.15, 0.10, this.weight)));

    const aMax = lerp(TUNE.carveG * (1 + 0.12 * this.crouch), TUNE.backG, this.weight);
    const R = Math.max(lerp(TUNE.carveR, TUNE.backR, this.weight) * clamp(w / 7, 0.45, 1), (w * w) / aMax);
    const yaw = (w / R) * this.lean + clamp(wr / w, -1, 1) * 1.4;     // Finnen richten das Board aus
    this.h = tangent(add(this.h, this.right, yaw * dt), f.n);
    this.right = cross(this.h, f.n);

    // --- Kräfte (pro kg) ---
    const grip = aMax * 1.25 + 4;
    this.side = clamp(-wr * Math.max(wf, 1) / 1.15, -grip, grip);
    const n = Math.max(this.load, 0);
    const slow = 1.6 * Math.exp(-((w / 4.2) ** 2));                   // unter Gleittempo säuft das Board ab
    let D = TUNE.drag * w * w * lerp(1, TUNE.crouchDrag, this.crouch)
      + TUNE.turnDrag * (this.side * this.side) / Math.max(w * w, 75) + slow
      + TUNE.stall * this.weight * (1 - 0.85 * Math.min(1, Math.abs(this.lean) * 1.6)) * smooth(4.5, 7.5, w) * lerp(1, smooth(1.0, -2.0, f.s), this.dir > 0 ? 1 : 0)
      + f.white * (2.2 + 0.05 * w * w);
    if (n < 1) D *= n;                                                // schwerelos: kaum Widerstand
    let a = [0, -G, 0];
    a = add(a, rel, -D / w);
    a = add(a, this.right, this.side);

    // --- Pumpen: Beine strecken gegen den Druck im Turn = Tempo, ducken bei Entlastung auch ---
    const press = Math.hypot(n, this.side) - G * 0.92;
    let pump = TUNE.pump * press * this.legV / Math.max(w, 4);
    pump = clamp(pump, -5, 9);
    const steep = clamp(Math.hypot(f.up[1], 0) * 1.25 - 0.18), sink = clamp(-dot(this.v, [0, 1, 0]) / 3.2);
    const drive = TUNE.drive * this.crouch * steep * sink * (1 - f.white) * smooth(15, 11, w);
    a = add(a, this.h, pump + drive);
    this.drive = drive;
    // Oben auf der Kante hängen geblieben: Gewicht nach vorn, das Board kippt wieder in die Wand
    const stuck = smooth(0.90, 0.99, hf) * smooth(7.0, 4.5, w) * (1 - this.commit) * (input.steer * this.dir < -0.3 ? 0.4 : 1);
    if (stuck > 0) { a = add(a, up, -13 * stuck); this.h = tangent(add(this.h, up, -2.2 * stuck * dt), f.n); this.right = cross(this.h, f.n); }
    // In der Tube schiebt die eingeschlossene Luft nach vorn hinaus, sobald man nicht mehr bremst
    if (this.inTube) a = add(a, this.h, 3.2 * smooth(-1.5, 2.5, f.s) * (1 - this.weight) * smooth(13, 10, w));
    // Am Schaum abprallen: wer hier mit S + A herumzieht, bekommt Schwung zurück
    const bounce = this.dir < 0 || this.cutbackAge < 0.7 ? smooth(-8.5, -3, f.s) * this.weight * Math.abs(this.lean) : 0;
    a = add(a, this.h, TUNE.rebound * bounce * smooth(13, 9, w));
    if (this.legV > 0.12 && pump > 0) { this.pumpGain += pump * dt; this.pumpSpan = 0; }
    else if (this.pumpGain > 0 && (this.pumpSpan += dt) > 0.08) {
      if (this.pumpGain > 0.35) { this.lastPump = this.pumpGain; this.pumpAge = 0; }
      this.pumpGain = 0;
    }

    // --- Weißwasser schiebt und schüttelt ---
    if (f.white > 0.05) {
      a = add(a, [1, 0.15, 0], f.white * 5.5);
      const j = this.time * 31;
      this.lean += (Math.sin(j) + Math.sin(j * 1.7 + 1)) * 0.55 * f.white * dt;
    }

    // --- Bewegen und auf der Wasserfläche halten ---
    this.v = add(this.v, a, dt);
    this.climb = dot(this.v, f.up);
    if (this.leap(released, hf, f)) return;
    const vx = this.v[0] - f.pt[0] - f.pz[0] * this.v[2], vy = this.v[1] - f.pt[1] - f.pz[1] * this.v[2];
    this.u = clamp(this.u + ((vx * f.up[0] + vy * f.up[1]) / f.lu) * dt, 45, W.P.nu - 45);
    this.z += this.v[2] * dt;
    f = this.f = W.frame(this.u, this.z);
    const vn = dot(this.v, f.n) - dot(f.pt, f.n), N = -vn / dt;
    if (N < (hf > 0.5 ? -3.5 : -12)) {                                                    // Welle fällt unter dem Board weg
      this.takeoff();
    } else this.v = add(this.v, f.n, -vn);
    this.load += (clamp(N, -5, 60) - this.load) * (1 - Math.exp(-dt / 0.045));
    this.h = tangent(this.h, f.n); this.nb = f.n;
    this.p = [f.x, f.y, this.z];
    this.barrel(dt);
    this.check(dt);
  }

  takeoff() {
    this.air = true; this.airTime = 0; this.load *= 0.5; this.spin = 0; this.yawV = 0; this.apex = this.p[1]; this.lip = this.p[1];
    this.nb = this.f.n; this.popped = false; this.inTube = false;
    this.late = this.commit > 0.5 && this.hf > 0.8 && this.climb > 2 && !(this.roof < 9 && this.f.s > -2.2) ? 0.20 : 0;   // etwas zu spät zählt auch
  }

  // Absprung: Beine strecken, während das Board über die Kante schießt
  leap(released, hf, f) {
    if (!(released || this.want > 0) || this.commit < 0.2 || hf < 0.80 || this.climb < 2.0 || f.white > 0.4) return false;
    if (this.roof < 9 && f.s > -2.2) return false;                       // die Lippe ist schon drüber: kein Weg nach oben
    const q = clamp(1.25 - Math.abs(hf - 0.95) / 0.13);
    this.takeoff();
    this.pop(q, f);
    return true;
  }

  pop(q, f) {
    const ramp = smooth(0.35, 0.8, f.up[1]);
    this.v = add(add(this.v, f.up, TUNE.popUp * (0.35 + q) * ramp), f.n, TUNE.popOut * (0.5 + 0.5 * q));
    this.v[0] = clamp(this.v[0], 0.7, 2.2);                            // nach vorn über die Kante, nicht dahinter
    this.popped = true; this.popQ = q; this.want = 0; this.late = 0;
  }

  // Unter der Lippe: Zeit zählen, Kopf einziehen
  barrel(dt) {
    const f = this.f, W = this.wave;
    let roof = Infinity;
    if (f.s > -3.5 && f.s < 14 && f.n[1] > 0) roof = W.ceiling(f.x + f.n[0] * 0.25, f.s, f.mx);
    this.roof = roof;
    const inside = roof < 5 && f.white < 0.5 && f.y < roof - 0.4;
    if (inside) { this.tube += dt; this.tubeOut = 0; this.inTube = this.tube > 0.25; }
    else if (this.tube > 0 && (this.tubeOut += dt) > 0.35) {
      if (this.tube > 0.6) { this.tubeBest = Math.max(this.tubeBest, this.tube); this.event = { type: 'tube', t: this.time, dur: this.tube }; }
      this.tube = 0; this.inTube = false;
    }
    this.headHit = inside && f.y + this.leg * 0.92 + 0.12 > roof ? this.headHit + dt : Math.max(0, this.headHit - dt * 2);
    if (this.headHit > 0.32) this.fall('Von der Lippe erwischt');
  }

  fly(dt, input) {
    const W = this.wave;
    this.airTime += dt;
    if (this.late > 0) { this.late -= dt; if (!input.crouch) this.pop(clamp(0.3 + this.late * 3.5), this.f); }
    this.v[1] -= G * dt;
    this.p = add(this.p, this.v, dt); this.z = this.p[2]; this.apex = Math.max(this.apex, this.p[1]);
    this.load *= Math.exp(-dt / 0.05); this.side *= Math.exp(-dt / 0.05);
    this.u = W.nearest(this.p[0], this.p[1], this.z, this.u);
    let f = this.f = W.frame(this.u, this.z);
    // Kurz abgehoben, ohne Absprung: das Board setzt wieder auf der Wand auf, nicht unter der Lippe
    if (!this.popped && this.airTime < 0.6) for (let i = 0; i < 60 && f.n[1] < 0.08 && this.u > W.P.uFace; i++) { this.u -= 1.5; f = this.f = W.frame(this.u, this.z); }
    let d = (this.p[0] - f.x) * f.n[0] + (this.p[1] - f.y) * f.n[1];
    if (d > 0 && this.p[1] < -0.35) {                                  // unter der Lippe durchgetaucht: Wellental zählt
      this.u = W.P.uTrough; f = this.f = W.frame(this.u, this.z); d = 0;
    }
    if (this.popped && (f.n[1] < 0.2 || this.v[1] > 0)) d = Math.max(d, 0.01);   // an der Lippe vorbei nach oben
    // Board dreht mit A/D. Ohne Taste richtet es sich zur Landung aus.
    let rel = add(this.v, f.up, -f.q * TUNE.flow);
    const goal = add(f.n, [0, 0.7, 0]);
    this.nb = norm(add(this.nb, add(norm(goal), this.nb, -1), Math.min(1, dt / 0.17)));
    this.h = tangent(this.h, this.nb); this.right = cross(this.h, this.nb);
    const pressing = Math.abs(input.steer) > 0.05, aim = tangent(rel, this.nb);
    const err = Math.atan2(dot(aim, this.right), dot(aim, this.h));
    const want = pressing && this.popped ? input.steer * TUNE.spin : clamp(err * 8, -5, 5);
    this.yawV += (want - this.yawV) * (1 - Math.exp(-dt / 0.09));
    this.h = tangent(add(this.h, this.right, this.yawV * dt), this.nb); this.right = cross(this.h, this.nb);
    if (pressing && this.popped) this.spin += this.yawV * dt;
    this.lean += (clamp(this.yawV / TUNE.spin) * 0.4 - this.lean) * (1 - Math.exp(-dt / 0.2));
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
    this.load = G + this.impact * 4; this.legV -= this.impact * 0.35; this.p = [f.x, f.y, this.z];
    this.hold = 0; this.commit = 0; this.yawV = 0;
    if (f.n[1] < -0.25) return this.fall('Kopfüber gelandet');
    if (this.airTime > 0.45 && off > 1.2) return this.fall('Quer gelandet');
    if (this.impact > (soft ? 11.5 : 7.2)) return this.fall(soft ? 'Hart gelandet' : 'Hart gelandet: beim Aufkommen in die Knie');
    if (this.popped && this.airTime > 0.45) {
      const deg = Math.round(Math.abs(this.spin) / Math.PI) * 180;
      this.airs++; this.grace = 1.6; this.foamT = 0;
      if (this.airTime > this.airBest) this.airBest = this.airTime;
      this.event = { type: 'air', t: this.time, dur: this.airTime, deg, height: this.apex - this.lip };
    }
  }

  check(dt) {
    const f = this.f;
    this.foamT = clamp(this.foamT + (f.white > 0.45 && !this.grace && !this.air ? dt : -dt * 0.8), 0, 9);
    this.slowT = f.x > 3 && this.w < 6.2 && this.v[2] > -2.0 ? this.slowT + dt : Math.max(0, this.slowT - dt);
    if (this.foamT > 2.0) this.fall('Vom Weißwasser geholt');
    else if (f.s > 16) this.fall('Die Welle ist ohne dich weiter');
    else if (f.s > 0.2 && f.white < 0.3 && this.u > this.wave.P.uCrest + 25 && !this.air) this.fall('Mit der Lippe über die Kante');
    else if (this.p[0] < -7) this.fall('Hinten von der Welle gefallen');
    else if (this.p[0] > 11 + 3 * (this.grace > 0)) this.fall(f.s < -18 ? 'Zu weit auf die flache Schulter gefahren' : 'Zu weit vor die Welle gefahren');
    else if (this.slowT > 2.5) this.fall('Zu langsam, das Board säuft ab');
  }

  fall(reason) { if (this.status === 'ride') { this.status = 'wipeout'; this.reason = reason; } }

  // Tempo über Grund, wie es eine GPS-Uhr zeigt
  get kmh() { return Math.hypot(this.v[0] + WAVE.c, this.v[2]) * 3.6; }
}

const tangent = (a, n) => norm(add(a, n, -dot(a, n)));
