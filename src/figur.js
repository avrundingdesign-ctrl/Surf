// Der Surfer: lädt die Figur aus figur/bauen.py und macht aus ihr nasse Haut, Lycra und Boardshorts.
// Nur Aussehen, die Fahrphysik weiß nichts davon. Wie sich der Körper bewegt, rechnet pose.js.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';
import { clamp } from './profile.js';
import { Schulterblick, Koerper, andersherum, eingabe } from './pose.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Muster aus der Ruhelage (vR): Es klebt am Stoff, egal wie sich der Körper bewegt, und braucht keine Bilddatei
const RAUSCH = `varying vec3 vR; varying float vAo;
  float h3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  // Höhe -> Neigung der Fläche, ohne dass die Figur Tangenten mitbringen muss
  vec3 beule(vec3 N, vec3 P, float h, float k){ vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float d = dot(sx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * N - k * g); }
  float tropfen(vec3 p){ vec3 i = floor(p), f = fract(p) - .5; float a = h3(i + 7.), g = .10 + .22 * a * a; vec3 m = (vec3(h3(i), h3(i + 3.1), h3(i + 5.7)) - .5) * .5; float d = length(f - m) / g; return step(.62, h3(i + 11.)) * sqrt(max(0., 1. - d * d)) * g; }
  float nah(float korn){ return 1. - smoothstep(.25, .9, length(fwidth(vR)) / korn); }      // zu feines Muster ausblenden, sonst flimmert es
`;
// Der Himmel spiegelt sich in nasser Haut und nassem Stoff, mit derselben Formel wie im Wasser. Unter dem Horizont spiegelt sich das Meer.
// durch: So weit läuft Sonnenlicht in die Haut hinein und kommt rötlich wieder heraus. flaum: heller Rand von Stoff im Gegenlicht
const LICHT = (a) => `{
  vec3 V = normalize(vViewPosition), Nw = inverseTransformDirection(normal, viewMatrix), R = inverseTransformDirection(reflect(-V, normal), viewMatrix); float nv = clamp(dot(normal, V), 0., 1.), glatt = 1. - roughnessFactor, ao = max(vAo, ${a.hell ?? '0.'});
  float F = .028 + .972 * pow(1. - nv, 5.) * glatt * glatt; R = normalize(mix(R, Nw, roughnessFactor * roughnessFactor * .7));
  vec3 him = skyBase(vec3(R.x, max(R.y, .0), R.z)), meer = vec3(.018, .080, .092) + haze(R) * .05; vec3 sp = mix(meer, him, smoothstep(-.10 - .4 * roughnessFactor, .10 + .4 * roughnessFactor, R.y));
  outgoingLight = (reflectedLight.directDiffuse + reflectedLight.directSpecular * ${a.glanz ?? '1.'}) * mix(1., ao, .35) + reflectedLight.indirectDiffuse * ao * mix(vec3(1.), vec3(1.10, .96, .90), ${a.durch ?? '0.'} * (1. - ao)) + sp * F * ao * ao;
  float nl = dot(Nw, uSun), sch = 1.;
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    sch = getShadowMask();
  #endif
  outgoingLight += diffuseColor.rgb * SUNCOL * vec3(1., .30, .14) * ${a.durch ?? '0.'} * .40 * max(0., smoothstep(-.42, .55, nl) - max(nl, 0.)) * mix(.35, 1., sch) * ao;
  outgoingLight += diffuseColor.rgb * haze(R) * ${a.flaum ?? '0.'} * pow(1. - nv, 3.) * ao;
}`;
// farbe: Farbe aus vR, rau: Glanz, beule: Höhe in m und Stärke
const ART = {
  haut: { durch: '1.', falten: 1.1, farbe: `vec3 b = diffuseColor.rgb; float l = dot(b, vec3(.3, .59, .11)); diffuseColor.rgb = mix(vec3(l), b, .90) * vec3(.64, .575, .52) * (.92 + .16 * n3(vR * 31.));`,
    rau: `float tr = tropfen(vR * 150.) * nah(.007); roughnessFactor = mix(.34 + .22 * n3(vR * 47.), .08, smoothstep(.0, .04, tr));`,
    // Poren, Adern (nur auf Unterarm, Hand- und Fußrücken deutlich), Tropfen
    beule: `float ad = 1. - abs(2. * n3(vR * vec3(26., 15., 26.) + 4.) - 1.); float hh = n3(vR * 1100.) * .00009 * nah(.001) + n3(vR.yzx * 420.) * .00011 * nah(.0026) + smoothstep(.90, 1., ad) * .0008 * smoothstep(.55, .75, n3(vR * 9.)) * max(step(.30, abs(vR.x)), step(vR.y, .11)) + tropfen(vR * 150.) * .0008 * nah(.007);` },
  lycra: { hell: '.38', falten: 1.3, flaum: '.55', glanz: '.55', farbe: `float q = abs(vR.x) + .10 * (1.30 - vR.y); float seite = smoothstep(.1018, .1032, q) * step(abs(vR.x), .19), arm = step(.19, abs(vR.x)); vec3 c = mix(vec3(.010, .030, .046), vec3(.022, .105, .125), seite * (1. - arm));
      float dn = abs(q - .1025), steppe = step(.35, fract(vR.y * 330.)); c = mix(c, vec3(.42, .46, .44), (1. - smoothstep(.0005, .0011, abs(dn - .0022))) * steppe * (1. - arm) * .7);
      c *= 1. - .35 * (1. - smoothstep(.0, .0012, dn)) * (1. - arm); diffuseColor.rgb = c * (.84 + .32 * n3(vR * 24.));`,
    rau: `roughnessFactor = .50 + .22 * n3(vR * 17.);`,
    beule: `float hh = (sin(vR.x * 4600.) * sin(vR.y * 4600.)) * .00005 * nah(.00035);` },
  hose: { falten: 1.4, flaum: '.40', glanz: '.6', farbe: `float st = vR.y - (.62 + .10 * abs(vR.x)); vec3 c = vec3(.30, .052, .030); c = mix(c, vec3(.56, .53, .45), smoothstep(-.002, .0, st) * smoothstep(.030, .028, st)); c = mix(c, vec3(.018, .058, .074), smoothstep(-.002, .0, -st - .010));
      c = mix(c, vec3(.018, .058, .074), smoothstep(1.003, 1.005, vR.y)); float nass = smoothstep(.35, .65, n3(vR * vec3(9., 5., 9.))); diffuseColor.rgb = c * mix(1.08, .74, nass) * (.88 + .22 * n3(vR * vec3(60., 34., 60.)));`,
    rau: `roughnessFactor = .46 + .30 * n3(vR * vec3(9., 5., 9.));`,
    beule: `float hh = (sin(vR.x * 3300.) + sin(vR.y * 3300.)) * .00005 * nah(.0005);` },
  haare: { farbe: `diffuseColor.rgb *= vec3(.62, .50, .36);`, rau: `roughnessFactor = .36;`, beule: '' },
  brauen: { farbe: `diffuseColor.rgb = vec3(.075, .048, .032);`, rau: `roughnessFactor = .6;`, beule: '' },
  augen: { farbe: '', rau: `roughnessFactor = .06;`, beule: '' },
};
// Der Hals endet in der Ich-Perspektive unter dem Kragen in einem Deckel. Er bekommt matten dunklen Stoff, sonst sieht man beim Blick über die Schulter einen Hautstumpf
const DECKEL = `outgoingLight = mix(outgoingLight, vec3(.008, .021, .031) * (.5 + 1.1 * max(dot(inverseTransformDirection(nonPerturbedNormal, viewMatrix), uSun), 0.) + .35 * inverseTransformDirection(nonPerturbedNormal, viewMatrix).y), step(1.22, vR.y) * step(abs(vR.x), .16));`;
// Aus den eigenen Augen ist mit dem Rücken zur Welle beim Fahren nur der Arm im Bild (rumpfSichtbar), mit ?arme=aus auf beiden Seiten kein Arm (armeSichtbar).
// Beides blendet mit einem festen Punktmuster aus, der Schatten bleibt. Arme sind am ruhenden Modell alles, was über der Hüfte weit außen liegt
const ARME = { value: 1 }, RUMPF = { value: 1 }, OHNE_ARME = `{ float da = vR.y > .85 && abs(vR.x) > (vR.y > 1.15 ? .19 : .24) ? uArme : uRumpf; if (da < 1. && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) >= da) discard; }`;
// Dasselbe Teil noch einmal, aber nur dort, wo Wasser davor liegt: Je länger der Weg durchs Wasser, desto grüner und blasser
function tauche(m, spiegel) {
  const c = m.clone(), alt = m.onBeforeCompile, key = m.customProgramCacheKey(); Object.assign(c, { transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.EqualStencilFunc, side: THREE.FrontSide, alphaToCoverage: false });
  c.onBeforeCompile = (s, r) => { alt.call(m, s, r); s.uniforms.uSpiegel = spiegel; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWelt;').replace('#include <project_vertex>', '#include <project_vertex>\nvWelt = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWelt; uniform vec4 uSpiegel;').replace('#include <opaque_fragment>', `#include <opaque_fragment>
      { float t = -dot(uSpiegel.xyz, vWelt) - uSpiegel.w, c = max(dot(normalize(cameraPosition - vWelt), uSpiegel.xyz), .08), weit = max(t, 0.) / c;
        gl_FragColor.rgb *= vec3(.62, .92, .90) * exp(-weit * vec3(3.2, .55, .60)); gl_FragColor.a = .90 * exp(-weit * 1.5) * (1. - pow(1. - c, 4.)) * smoothstep(-.10, -.02, t); }`); };
  c.customProgramCacheKey = () => 'unter-' + key; return c;
}
function stoff(alt, art, shared, ao) {
  const a = ART[art === 'kopf' ? 'haut' : art] ?? ART.haut, m = new THREE.MeshStandardMaterial({ map: alt.map, normalMap: alt.normalMap, metalness: 0, roughness: 0.5, side: art === 'lycra' || art === 'hose' || art === 'haare' || art === 'brauen' ? THREE.DoubleSide : THREE.FrontSide }); if (m.map) m.map.anisotropy = 4;
  if (m.normalMap) { m.normalMap.anisotropy = 4; const k = a.falten ?? 1; m.normalScale.set(k, k); }
  if (art === 'haare' || art === 'brauen') { m.alphaTest = art === 'brauen' ? 0.12 : 0.3; m.alphaToCoverage = true; }
  m.onBeforeCompile = (s) => {
    const arme = art === 'haut' || art === 'lycra' || art === 'hose'; Object.assign(s.uniforms, shared); if (arme) { s.uniforms.uArme = ARME; s.uniforms.uRumpf = RUMPF; } s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR; varying float vAo;' + (ao ? 'attribute vec4 color;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>\nvR = position; vAo = ' + (ao ? 'color.r;' : '1.;'));
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (arme ? 'uniform float uArme, uRumpf;\n' : '') + SKY_GLSL + RAUSCH).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n' + (arme ? OHNE_ARME : '')).replace('#include <lights_physical_pars_fragment>', '#include <lights_physical_pars_fragment>\n').replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>').replace('#include <opaque_fragment>', LICHT(a) + (art === 'haut' ? DECKEL : '') + '\n#include <opaque_fragment>').replace('#include <map_fragment>', '#include <map_fragment>\n{' + a.farbe + '}')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n{' + a.rau + '}').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + (a.beule ? `{ ${a.beule} normal = beule(normal, -vViewPosition, hh, 1.); }` : ''));
  };
  m.customProgramCacheKey = () => 'figur-' + art + ao; return m;
}

const KOPF = ['kopf', 'haare', 'augen', 'brauen'], blick = new THREE.Vector3(), brust = new THREE.Vector3(), UM = new THREE.Vector3(-1, 1, 1);
// datei: der Inhalt von surfer.glb, null wenn es sie nicht gibt
export async function ladeFigur(shared, datei) {
  const g = datei && await new GLTFLoader().parseAsync(datei, '').catch(() => null); if (!g) return null;
  const figur = new THREE.Group(), netze = {}; figur.add(g.scene);
  g.scene.traverse((o) => { if (o.isSkinnedMesh) netze[o.name] = o; });
  for (const [n, o] of Object.entries(netze)) { o.material = stoff(o.material, n === 'kopf' ? n : o.material.name || n, shared, !!o.geometry.attributes.color); o.frustumCulled = false; o.renderOrder = -3; }      // vor dem Wasser zeichnen: verdecktes Wasser kostet dann nichts
  const a = netze.augen.geometry; a.computeBoundingBox(); const koerper = new Koerper(g.scene, a.boundingBox.getCenter(new THREE.Vector3())), schulterblick = new Schulterblick(); let brett = null;
  for (const o of Object.values(netze)) { o.castShadow = o.receiveShadow = true; } figur.matrixAutoUpdate = false;
  // Durchscheinende Doppel für alles unter Wasser, nur beim Paddeln, Sitzen und Tauchen
  const spiegel = { value: new THREE.Vector4(0, 1, 0, 0) }, unter = []; let ub = [];
  const doppel = (o, r) => { const m = tauche(o.material, spiegel), d = o.isSkinnedMesh ? new THREE.SkinnedMesh(o.geometry, m) : new THREE.Mesh(o.geometry, m); if (o.isSkinnedMesh) d.bind(o.skeleton, o.bindMatrix); d.position.copy(o.position); d.quaternion.copy(o.quaternion); d.scale.copy(o.scale); d.name = o.name; d.frustumCulled = false; d.renderOrder = r; o.parent.add(d); return d; };
  for (const n of ['haut', 'hose', 'lycra']) unter.push(doppel(netze[n], 1.5));
  const falten = [...Object.values(netze), ...unter].map((o) => o.material).filter((m) => m.normalMap).map((m) => [m, m.normalScale.x]);
  figur.userData = {
    // bild: -1, wenn das Bild spiegelverkehrt steht. Die Falten messen ihre Richtung am Bildschirm, darum drehen sie mit
    seite(bild, vorn) { this.vorn = vorn; for (const [m, k] of falten) m.normalScale.setScalar(k * bild); for (const d of ub) if (d.name === 'schlaufen') d.scale.x = vorn; },
    koerper, an: true, eigen: false, vorn: 1,      // vorn: 1 = Bauch zur Welle (Goofy auf der Linken), -1 = Rücken zur Welle: dieselbe Figur, quer zum Brett gespiegelt. Den Umlaufsinn dreht Three.js selbst mit
    zeigen(an) { if (an && !this.an) koerper.neu(); this.an = an; },      // Körper ausgestellt: Brett und Wasser bleiben, wie sie sind
    neu: () => { koerper.neu(); schulterblick.neu(); ARME.value = RUMPF.value = -1; },
    arme: null,      // 'aus': beim Fahren keine Arme aus den eigenen Augen (?arme=aus)
    armeSichtbar(see, s, rig) { return this.arme !== 'aus' || (s.inTube && this.vorn > 0) || this.beschaeftigt(see, s, rig); },
    // Mit dem Rücken zur Welle liegen Shirt, Hose und vorderes Knie genau zwischen Auge und Wand und schoben sich bei jedem Turn von links ins Bild und wieder hinaus.
    // Darum ist dort beim Fahren nur der Arm zu sehen, der Rest erst, wenn man etwas tut oder hinschaut: im Wasser, beim Aufstehen und Durchtauchen, am Seil, beim Sturz, mit S über die Schulter und mit der Maus
    rumpfSichtbar(see, s, rig) { return this.vorn > 0 || this.beschaeftigt(see, s, rig); },
    beschaeftigt(see, s, rig) { return !this.eigen || see || koerper.mix < 1 || !!rig.griff || s.tief > 0 || s.status === 'wipeout' || rig.back > 0.05 || Math.abs(rig.schau[0]) + Math.abs(rig.schau[1]) > 0.05; },
    unterBrett: (g) => { ub.forEach((d) => { d.removeFromParent(); d.material.dispose(); }); ub = [...g.children].filter((o) => !o.userData.unter).map((o) => { o.renderOrder = -2; const d = doppel(o, 1.4); d.userData.unter = true; return d; }); },
    setBrett: (b) => { brett = b; koerper.setBrett(b); },
    update(dt, see, s, p, rig, t) {
      const e = this.vorn < 0 ? andersherum(eingabe(rig, see, s, p, t)) : eingabe(rig, see, s, p, t); schulterblick.halte(koerper, e, rig, dt, this.eigen && this.vorn < 0 && !see && !rig.griff && s.tief <= 0 && s.status !== 'wipeout' && koerper.mix >= 1); figur.visible = this.an && !(see && p.rolle && p.tief > 0.25);      // Turtle Roll: Das Brett liegt über einem, zu sehen ist nur Wasser
      const nass = see && rig.unter < 0.5; for (const d of unter) d.visible = nass; for (const d of ub) d.visible = nass; spiegel.value.copy(rig.spiegel);
      if (dt > 0 && this.an) koerper.update(dt, e); figur.matrix.copy(rig.leib); if (this.vorn < 0) figur.matrix.scale(UM); figur.matrixWorldNeedsUpdate = true;
      // Beide blenden in 0,2 s
      for (const [u, da] of [[ARME, this.armeSichtbar(see, s, rig)], [RUMPF, this.rumpfSichtbar(see, s, rig)]]) u.value = u.value < 0 || !this.eigen ? +da : clamp(u.value + (da ? dt : -dt) / 0.2);
      // Im harten Turn an der Lippe liegt man so weit draußen, dass der Blick am eigenen Rumpf entlanggeht und das Shirt das Bild füllt (sonst liegt die Brust mindestens 80 Grad daneben).
      // Für diese paar Bilder bleibt der Körper weg. Wer mit S über die Schulter oder mit der Maus an sich hinunterschaut, soll sich sehen
      if (!see && this.eigen && this.vorn > 0 && !rig.griff && rig.back < 0.02 && Math.abs(rig.schau[0]) + Math.abs(rig.schau[1]) < 0.05) { rig.cam.getWorldDirection(blick); brust.copy(koerper.b.spine_03.p).applyMatrix4(figur.matrix).sub(rig.kopf).normalize(); if (brust.dot(blick) > 0.2) figur.visible = false; }
    },
    // beide Fäuste im Raum des Bildes, für den Griff am Seil. Nach update() rufen
    faeuste: () => koerper.faeuste().map((f) => ({ p: f.p.applyMatrix4(figur.matrix), achse: f.achse.transformDirection(figur.matrix), flaeche: f.flaeche.applyMatrix4(figur.matrix) })),
    netze, kopf(an) { this.eigen = !an; KOPF.forEach((n) => { if (netze[n]) netze[n].visible = an; }); } };
  return figur;
}
