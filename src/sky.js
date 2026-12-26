// Himmel, Sonne und Küste als eine Formel: für den Hintergrund und für die Spiegelung im Wasser
import * as THREE from 'three';

export const SUN = new THREE.Vector3(-0.50, 0.40, -0.77).normalize();

export const SKY_GLSL = /* glsl */`
uniform vec3 uSun; uniform vec4 uTief; uniform float uTrueb; uniform highp float uCoastZ; uniform float uSeite; uniform float uT; uniform sampler2D tFoam;
const vec3 SUNCOL = vec3(1.0, .83, .62);
vec3 haze(vec3 d){
  float s = max(dot(normalize(vec3(d.x, .02, d.z)), normalize(vec3(uSun.x, .02, uSun.z))), 0.);
  return mix(vec3(.50,.63,.74), vec3(.98,.83,.66), pow(s, 3.) * .85);
}
vec3 skyBase(vec3 d){
  float y = max(d.y, 0.), s = max(dot(d, uSun), 0.);
  vec3 c = mix(haze(d), vec3(.10,.27,.55), 1. - exp(-y * 3.4));
  c = mix(c, vec3(.045,.15,.40), smoothstep(.35, 1., y));
  return c + SUNCOL * (pow(s, 7.) * .22 + pow(s, 60.) * .45);
}
float ridge(float z, float f, float seed){
  float x = z * f + seed;
  return texture2D(tFoam, vec2(x, seed)).b * .7 + texture2D(tFoam, vec2(x * 4.3, seed * 1.7)).b * .24 + texture2D(tFoam, vec2(x * 17., seed)).a * .06;
}
vec3 coast(vec3 d, vec3 c){
  if (d.x < .02 || d.y > .16) return c;                     // höher ragt keine Küste
  vec3 hz = haze(d);
  for (int i = 0; i < 3; i++){
    float D = i == 0 ? 3800. : i == 1 ? 1700. : 620.;
    float z = uSeite * (uCoastZ + D * d.z / d.x), el = d.y / d.x * D;
    float h = i == 0 ? 90. + 420. * ridge(z, .00011, .13) : i == 1 ? 10. + 190. * ridge(z, .00027, .61) : 3. + 26. * ridge(z, .0011, .37);
    float edge = smoothstep(h + D * .0016, h - D * .0016, el);
    vec3 col = i == 0 ? vec3(.20,.29,.36) : i == 1 ? vec3(.10,.17,.16) : vec3(.045,.085,.05);
    col *= .8 + .5 * texture2D(tFoam, vec2(z * .004, el * .012)).a;
    if (i == 2) col = mix(vec3(.62,.52,.38), col, smoothstep(3.0, 5.0, el));
    float fog = i == 0 ? .74 : i == 1 ? .46 : .20;
    c = mix(c, mix(col, hz, fog), edge * smoothstep(.02, .12, d.x));
  }
  return c;
}
vec3 clouds(vec3 d, vec3 c){
  if (d.y < .03) return c;
  vec2 p = d.xz * vec2(1., uSeite) / (d.y + .12) * .035 + vec2(uT * .00035, 0.);
  float n = texture2D(tFoam, p).b * .62 + texture2D(tFoam, p * 3.1 + .3).b * .26 + texture2D(tFoam, p * 9.7).a * .12;
  float k = smoothstep(.50, .74, n) * smoothstep(.03, .22, d.y);
  float s = max(dot(d, uSun), 0.);
  vec3 lit = mix(vec3(.80,.84,.90), vec3(1.25,1.06,.86), pow(s, 4.));
  return mix(c, lit * (1.05 - .35 * smoothstep(.6, .85, n)), k * .62);
}
// Blick ins Wasser hinein, wenn das Auge untergetaucht ist. uTief: Farbe, dazu wie schnell alles darin verschwindet, je m (riff.js)
vec3 wassertiefe(vec3 d){ float wolke = uTrueb > 0. ? 1. + uTrueb * 1.9 * (texture2D(tFoam, vec2(d.x + .5 * d.y, d.z - .4 * d.y) * .21 + uT * vec2(.055, .035)).b - .5) : 1.;      // aufgewirbelte Luftblasen ziehen in Schwaden vorbei
  return wolke * uTief.rgb * mix(vec3(1.), vec3(.19,.22,.28), smoothstep(0., .75, -d.y)) * (1. + .5 * pow(max(dot(normalize(vec3(d.x, .3, d.z)), uSun), 0.), 3.)); }
// billige Fassung für Spiegelungen
vec3 cloudsLite(vec3 d, vec3 c){
  float n = texture2D(tFoam, d.xz * vec2(1., uSeite) / (d.y + .12) * .035).b;
  return mix(c, vec3(.92,.90,.88), smoothstep(.46, .72, n) * smoothstep(.03, .25, d.y) * .5);
}
vec3 skyFull(vec3 d){
  vec3 c = clouds(d, skyBase(d));
  #ifndef ECHTE_KUESTE
  c = coast(d, c);
  #endif
  float s = dot(d, uSun);
  return c + SUNCOL * smoothstep(.99955, .99985, s) * 14.;
}`;

export function createSky(shared, echteKueste = false) {
  const m = new THREE.ShaderMaterial({
    uniforms: shared, defines: echteKueste ? { ECHTE_KUESTE: 1 } : {}, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform float uUnter, uSee; ${SKY_GLSL}
      void main(){ vec3 d = normalize(vD); float ab = -d.y; vec3 tief = wassertiefe(d); d.y = max(d.y, 0.0005); vec3 c = skyFull(d);
      // Unter dem Horizont ist kein Himmel, sondern Wasser. Zu sehen nur, wenn das Auge eintaucht (uUnter), sonst liegt dort immer die Oberfläche
      c = mix(c, tief, smoothstep(mix(mix(.05, .02, uSee), -.007, uUnter), mix(mix(.15, .05, uSee), -.003, uUnter), ab));
      c = mix(c, tief, smoothstep(.9, 1., uUnter)); gl_FragColor = vec4(c, 1.);      // ganz unter Wasser: Durch feine Lücken in der Wasserdecke blitzte sonst heller Himmel
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), m);
  mesh.frustumCulled = false; mesh.renderOrder = 1;   // nach dem Wasser: verdeckter Himmel kostet nichts
  return mesh;
}
