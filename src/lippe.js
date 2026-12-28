// Die Lippe reißt auf und schlägt ungleich ein. Nur Aussehen, die Fahrphysik kennt es nicht (wie beim Seegang). Alles hier ist geschätzt, nicht simuliert.
//
// In der Tabelle fällt die Lippe an jeder Stelle genau gleich. Ohne das hier trifft sie das Wasser auf einer schnurgeraden Kante.
// Drei Dinge brechen sie auf, alle hängen am Platz über Grund (za), damit nichts am Kamm entlangwandert:
//   wurf   so viel weiter oder kürzer und früher oder später fliegt sie hier, -1 bis 1, Bögen von 1,5 bis 8 m
//   zunge  so weit läuft ihr Rand hier als dünnes Blatt aus, 0 bis 1, Zungen von 0,8 bis 2 m Breite
//   rand   Schaumwulst dort, wo sie einschlägt: brodelt und ist überall anders hoch. Darüber steht Gischt in Schüben (createEinschlag)
import * as THREE from 'three';
import { GISCHT_FS } from './spray.js';
import { WAVE } from './wave.js';
import { RUHE } from './wind.js';

const REICH = 0.11, FRUEH = 0.42;                  // Anteil der Wurfweite, Meter in s (0,08 s Unterschied im Fall)
// fern: Das Netz wird mit dem Abstand gröber und wandert mit der Kamera. Feines muss vorher verschwinden, sonst flimmert die Kante
export const LIPPE_GLSL = /* glsl */`
float wurf(float z, float fern){ return .46 * sin(z * .83 + 1.1 + .9 * sin(z * .31)) + .32 * (1. - smoothstep(30., 65., fern)) * sin(z * 1.97 + .6 * sin(z * .77 + 2.)) + .22 * (1. - smoothstep(10., 24., fern)) * sin(z * 4.3 + 1.7 * sin(z * .53)); }
float zunge(float z, float fern){ float a = .5 + .5 * sin(z * 3.3 + 1.5 * sin(z * .91)), b = .5 + .5 * sin(z * 8.1 + 1.6 * sin(z * 1.7 + 1.)); return mix(.42, a, 1. - smoothstep(12., 30., fern)) * .70 + mix(.5, b, 1. - smoothstep(3., 9., fern)) * .30; }
// So kräftig schlägt sie an dieser Stelle ein: ab der Berührung, bis die Tube zusammengefallen ist. hoch = Höhe ihrer Spitze, im Weißwasser hängt die nicht mehr im Wasser
float schlag(float sn, float hoch){ return smoothstep(-.5, .8, sn) * (1. - smoothstep(6., 13., sn)) * smoothstep(1., .3, hoch); }
float landet(float x, float za, float fern){ return x + ${REICH} * wurf(za, fern) * max(0., x - .5 * uMass.x); }`;

// Gehört in punkt() von water.js: s und a.x im Maß der Tabelle, sn und za im Maß der Übungswelle
export const PUNKT_GLSL = /* glsl */`
  float sn = s / uMass.y; gRand = 0.;
  if (sn > -16. && sn < 16. && i < int(uCrest.z)){
    float za = uSeite * (z + uOz) / uMass.x, fern = abs(z - cameraPosition.z) / uMass.x, u = float(i), ruhig = smoothstep(.7, 2.2, distance(vec2(a.x + uVor, z), uBoard.xz));      // am Brett bleibt die Lippe, wo die Physik sie hat
    if (i > int(uCrest.x) + 2){
      float w = smoothstep(uCrest.x + 2., uCrest.y - 6., u) * (1. - smoothstep(uCrest.y + 6., uCrest.z, u)) * ruhig, d = u - uCrest.y, ad = abs(d), s2 = s + w * ${FRUEH} * uMass.y * wurf(za * .86 + 9., fern);
      if (ad < 30.){
        // Ihre Spitze endet in der Tabelle stumpf, bis zu 40 cm dick. Hier wird sie dünn und schießt an jeder Stelle verschieden weit voraus (vor = quer zur Dicke), bis sie im Wasser steckt
        float an = smoothstep(-8., -3., sn) * ruhig, ab = 5. * an, e = ab + ad * (30. - ab) / 30., rest = 1. - ad / 30.; if (d < 0.) e = -e; vec4 c, cb;
        zwischen(uCrest.y + e, s2, ty, m, a, b); zwischen(uCrest.y - e, s2, ty, m, c, cb); vec2 quer = d < 0. ? c.xy - a.xy : a.xy - c.xy, vor = vec2(quer.y, -quer.x) / max(length(quer), 1e-4);
        a = mix(.5 * (a + c), a, mix(1., smoothstep(-2., 30., ad), an)); a.xy += vor * uMass.x * an * (1. - smoothstep(-.3, 1., sn)) * rest * rest * (.06 + .52 * zunge(za, fern));
      } else reihe(i, s2, ty, m, a, b);
      a.x = mix(a.x, landet(a.x, za, fern), w);
      a.w = max(a.w, smoothstep(-1.2, .2, sn) * smoothstep(1.1, .1, a.y / uMass.x) * (.50 + .45 * zunge(za * .6 + 4., fern)) * w);      // kurz vor dem Wasser reißt sie weiß auf
    } else if (sn > -.5 && sn < 13. && a.x > 0.){
      vec4 t, tb; reihe(int(uCrest.y), s, ty, m, t, tb); float q = (a.x - landet(t.x, za, fern)) / uMass.x + .18;
      if (abs(q) < 2.4){
        float da = schlag(sn, t.y / uMass.x) * ruhig, breit = q < 0. ? .62 : .85, x = a.x / uMass.x;
        float n1 = noise3(vec3((x + uT * 1.3) * 1.1, uT * 1.7, za * 1.15)), n2 = noise3(vec3((x + uT * 1.6) * 2.1, uT * 2.6, za * 2.4));
        gRand = uMass.x * da * exp(-q * q / (breit * breit)) * (.05 + .33 * smoothstep(.22, .85, n1) * (.55 + .9 * n2) + .14 * n2) * clamp(t.x / (3.4 * uMass.x), .4, 1.15);
        a.w = max(a.w, da * smoothstep(1.7, .3, abs(q) / (breit * 1.6) + (n1 - .5) * 1.5));
      }
    }
  }`;

// Gischt am Einschlag, ganz auf der Grafikkarte gerechnet: Jeder Tropfen hat seinen festen Platz über Grund, springt von der Einschlaglinie hoch, fällt und beginnt von vorn.
// Innen springt er zur Wand hin, sonst steckte er hinter der Lippe. Es kommt in Schüben, jede Stelle für sich. wasser: das große Netz, von ihm kommen Tabelle und Sektionen
const TROPFEN = 4600, JE = 0.015;                            // so viele, und so viel Meter Kamm für jeden: zusammen 70 m rund um die Kamera
export function createEinschlag(wasser, waveGlsl, uPx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: TROPFEN * 3 }, (_, i) => (i % 3 ? 0 : i / 3 - TROPFEN / 2)), 3));
  const mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...wasser.material.uniforms, uVor: { value: 0 }, uPx }, transparent: true, depthWrite: false, defines: { ...wasser.material.defines },
    vertexShader: /* glsl */`
      uniform float uGridZ, uPx; varying vec3 vL; varying float vF, vN;
      ${waveGlsl}
      vec4 zufall(float n){ return fract(sin(mod(n, 3571.) * vec4(12.9898, 78.233, 37.719, 4.581) + vec4(0., 1.7, 3.1, 5.3)) * 43758.5453); }
      void main(){
        gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vL = vec3(0.); vF = vN = 0.;
        float D = ${JE} * uMass.x, k = floor(uSeite * (uGridZ + uOz) / D) + position.x; vec4 r = zufall(k); float zg = (k + r.x) * D, z = uSeite * zg - uOz, za = zg / uMass.x, s, m; ivec2 ty; sec(z, s, ty, m);
        #ifdef GIPFEL
        float gq = gQ; s /= sqrt(gq);
        #endif
        float sn = s / uMass.y; if (sn < -.4 || sn > 12.) return;
        vec4 t, tb; reihe(int(uCrest.y), s, ty, m, t, tb);
        float da = schlag(sn, t.y / uMass.x), leben = mix(.50, 1.05, r.y), f = uT / uMass.y / leben + r.z * 7., nr = floor(f), alt = (f - nr) * leben; if (da < .02) return;
        vec4 q = zufall(k * 1.37 + nr * 17.); bool innen = q.x < .74, dunst = q.y < .72, nebel = q.y < .40;      // Dunst, Schwärme feiner Tropfen, einzelne Tropfen
        float schub = smoothstep(.22, .74, noise3(vec3(za * .85, uT / uMass.y - alt, 3.))), hoch = ((nebel ? .9 : 1.2) + (nebel ? 2.0 : 3.4) * q.z * (.2 + .8 * schub)) * (.75 + .25 * da), weg = (dunst ? .25 + .9 * q.w : .3 + 2.3 * q.w * q.w);
        float y = .04 + .30 * r.w * schub + hoch * alt - (nebel ? 2.2 : 4.4) * alt * alt, x = landet(t.x, za, abs(z - cameraPosition.z) / uMass.x) / uMass.x + (innen ? -.24 - .74 * max(y, 0.) - weg * alt : .06 + weg * alt);
        if (y < -.03) return;
        vec3 p = vec3(vec2(x, y) * uMass.x, z);
        #ifdef GIPFEL
        p.x = dehne(p.x, gq); p.y *= gq;
        #endif
        p.y *= uSteigt; float l = alt / leben, gross = (nebel ? .22 + .32 * r.w : dunst ? .12 + .20 * r.w : .008 + .022 * q.w) * (1. + (dunst ? 1.4 : .3) * l) * uMass.x, deck = (nebel ? .46 + .30 * schub : .95) * min(1., l * 9.) * pow(1. - l, 1.2) * da * (.35 + .65 * schub);
        vec4 e = viewMatrix * vec4(p, 1.); vF = smoothstep(.45, 1.5, -e.z); vL = vec3(gross, deck, dunst ? fract(r.w * 13.) * .99 + .005 : 2.); gl_Position = projectionMatrix * e; vec4 vorn = projectionMatrix * (e + vec4(0., 0., min(.30 * uMass.x, -.3 * e.z), 0.)); gl_Position.z = vorn.z / vorn.w * gl_Position.w;      // etwas näher, sonst schneidet das Wasser gerade Kanten in die Wolken
        gl_PointSize = clamp(gross * uPx / max(-e.z, .1), 1.5, 150.);
        if (!dunst) vL.y *= vF; else vN = smoothstep(9., 5., -e.z) * smoothstep(7., 18., gl_PointSize) * (nebel ? .25 : 1.);
      }`,
    fragmentShader: GISCHT_FS,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}

// Die Fahne: Der Wind reißt Gischt von der Kante und weht sie über den Rücken der Welle aufs Meer. Ganz auf der Grafikkarte, jeder Tropfen hat seinen festen Platz über Grund.
// Gerechnet: Die Welle läuft dem ablandigen Wind entgegen, an der Kante ist die Luft darum schon bei schwachem Wind rund 11 m/s schnell (uLuft). Damit treibt die Fahne davon.
// Geschätzt, nach dem Bild gesetzt: wie viel Wasser abreißt (uFahne), wie hoch der Aufwind vor der Wand es hebt und wie lange es schwebt
const FAHNE = 14000, JE_FAHNE = 0.0062, LAEUFT = 5.2;            // so viele, so viel Meter Kamm für jeden (zusammen 87 m), und so schnell läuft der Bruch in s, 1/s
export const fahnenkraft = (wind) => { const U = -wind.auf; return U < 0 ? 0.10 * Math.max(0, 1 + U / 1.5) : 0.10 + 0.90 * (1 - Math.exp(-((U / 5.2) ** 1.25))); };      // U: ablandiger Anteil, m/s
export function createFahne(wasser, waveGlsl, uPx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: FAHNE * 3 }, (_, i) => (i % 3 ? 0 : i / 3 - FAHNE / 2)), 3));
  const eigen = { uVor: { value: 0 }, uPx, uFahne: { value: 0 }, uLuft: { value: new THREE.Vector2(-11, 0) } }, mesh = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { ...wasser.material.uniforms, ...eigen }, transparent: true, depthWrite: false, defines: { ...wasser.material.defines },
    vertexShader: /* glsl */`
      uniform float uGridZ, uPx, uFahne; uniform vec2 uLuft; varying vec3 vL; varying vec2 vZug; varying float vPx;
      ${waveGlsl}
      vec4 zufall(float n){ return fract(sin(mod(n, 3571.) * vec4(12.9898, 78.233, 37.719, 4.581) + vec4(0., 1.7, 3.1, 5.3)) * 43758.5453); }
      void main(){
        gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vL = vec3(0.); vPx = 0.; vZug = vec2(1., 0.); if (uFahne < .01) return;
        float D = ${JE_FAHNE} * uMass.x, k = floor(uSeite * (uGridZ + uOz) / D) + position.x; vec4 r = zufall(k + .37 * floor(k / 3571.)); float zg = (k + r.x) * D, z = uSeite * zg - uOz, za = zg / uMass.x, s, m; ivec2 ty; sec(z, s, ty, m);
        #ifdef GIPFEL
        float gq = gQ; if (gq < .25) return; s /= sqrt(gq);
        #endif
        bool tropfen = r.w > .72; float leben = tropfen ? mix(.8, 1.7, r.y) : mix(.8, 2.6, r.y * r.y), f = uT / leben + r.z * 7., nr = floor(f), alt = (f - nr) * leben, l = alt / leben;
        float sa = s / uMass.y - ${LAEUFT} * alt; if (sa < -20. || sa > 3.) return;      // da stand die Welle, als dieser Tropfen abriss
        vec4 q = zufall(k * 1.37 + nr * 17.), t, t2, tb; reihe(int(uCrest.y), sa * uMass.y, ty, m, t, tb); reihe(int(uCrest.x), sa * uMass.y, ty, m, t2, tb); if (t2.y > t.y && (sa < -3. || q.w > .55)) t = t2;
        float T = uT - alt, schub = smoothstep(.26, .66, noise3(vec3(za * .30, T * .8, 7.))) * (.25 + .75 * smoothstep(.28, .66, noise3(vec3(za * 1.6, T * 2.6, 3.))));
        float hoch = t.y * uSteigt, da = smoothstep(-20., -6., sa) * smoothstep(3., .6, sa) * smoothstep(.5, 2.1, hoch), menge = uFahne * da * (.25 + .95 * schub); if (q.x > menge) return;
        float W = length(uLuft), auf = .30 * W * (.45 + 1.1 * q.y) * (.6 + .4 * schub), e; vec3 p = vec3(t.x, hoch, z), zug;
        if (tropfen){ e = (1. - exp(-.7 * alt)) / .7; zug = vec3(0., (.8 + 2.2 * q.z + .45 * auf) * exp(-.7 * alt) - 8.8 * e, 0.); zug.xz = uLuft * (1.05 - exp(-.7 * alt)); p.xz += uLuft * (alt - e); p.x += (1. - 2.5 * q.z) * e; p.y += (.8 + 2.2 * q.z + .45 * auf) * e - 8.8 * (alt - e) / .7; }
        else { zug = vec3(0., auf * exp(-alt / .5) - .5, 0.); zug.xz = uLuft * (1.05 - exp(-2.8 * alt)); e = (1. - exp(-2.8 * alt)) / 2.8; p.xz += uLuft * (alt - e) * (.75 + .35 * q.z); p.x += 1.2 * e; p.y += .05 + auf * .5 * (1. - exp(-alt / .5)) - (.25 + .75 * q.w) * alt; }
        p.xz += (vec2(noise3(vec3(za * .9, T, alt * 1.6)), noise3(vec3(za * .9, T + 9., alt * 1.6))) - .5) * 1.5 * alt;      // Wirbel hinter der Kante
        #ifdef GIPFEL
        p.x = dehne(p.x, gq); p.y *= gq;
        #endif
        float gross = tropfen ? .010 + .024 * q.y * q.y : .22 + .30 * q.y + (.45 + .90 * q.w) * alt, deck = tropfen ? .85 * min(1., l * 14.) * smoothstep(1., .7, l) : (.20 + .46 * uFahne) * min(1., alt * 9.) * pow(1. - l, 1.2) * (.45 + .55 * schub);
        vec4 v = viewMatrix * vec4(p, 1.); vL = vec3(gross, deck * smoothstep(.5, tropfen ? 1.5 : 4., -v.z), tropfen ? 2. : fract(r.w * 13.) * .99 + .005);
        gl_Position = projectionMatrix * v; gl_PointSize = clamp(gross * uPx / max(-v.z, .1), 1.2, 220.); vPx = gl_PointSize;
        { vec4 w = projectionMatrix * (v + viewMatrix * vec4(zug * .02, 0.)); vec2 d = (w.xy / w.w - gl_Position.xy / gl_Position.w) * vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.); vZug = d / max(length(d), 1e-6); }
      }`,
    // Weiche Schlieren, in Windrichtung gezogen. Runde Tupfer sahen aus wie Watte
    fragmentShader: /* glsl */`varying vec3 vL; varying vec2 vZug; varying float vPx;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5); }
      float n(vec2 x){ vec2 i = floor(x), f = fract(x); f = f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 c = vec2(gl_PointCoord.x * 2. - 1., 1. - gl_PointCoord.y * 2.); float a = vL.y, r, t = 1.; vec2 q = vec2(dot(c, vZug), dot(c, vec2(-vZug.y, vZug.x)));
        if (vL.z > 1.5) { r = q.x * q.x + q.y * q.y * 7.; if (r > 1.) discard; a *= smoothstep(1., .5, r); t = smoothstep(-.6, .6, c.y); }
        else { r = q.x * q.x + q.y * q.y * 4.5; if (r > 1.) discard; t = n(q * vec2(1.6, 6.) + vL.z * 57.) * .6 + n(q * vec2(4., 15.) + vL.z * 91.) * .4; a *= (1. - r) * (1. - r) * smoothstep(.12, .85, t) * 1.5;
          // Aus der Nähe ist sie kein Schleier, sondern feiner Regen: Körner von wenigen Bildpunkten, etwas in die Länge gezogen
          float nah = smoothstep(35., 110., vPx), korn = n(q * vPx * vec2(.07, .19) + vL.z * 311.) * .7 + n(q * vPx * vec2(.16, .40) + vL.z * 173.) * .3; a *= mix(1., .25 + 2.6 * smoothstep(.50, .78, korn), nah); }
        gl_FragColor = vec4(mix(vec3(.80,.86,.92), vec3(1.10,1.06,.99), t), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.userData.wind = (wind) => { eigen.uFahne.value = fahnenkraft(wind) * wind.boe; eigen.uLuft.value.set(-WAVE.c - RUHE.kmh / 3.6 + wind.mehr[0], wind.mehr[1]); };
  mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}
