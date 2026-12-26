// Das Skelett aus der Figur, ohne Browser. Für figur.mjs und seil.mjs
import { readFileSync } from 'node:fs'; import * as THREE from 'three';
export function skelett(datei = new URL('../public/surfer.glb', import.meta.url)) {
  const d = readFileSync(datei), j = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString()), kn = new Set(j.skins[0].joints), o = j.nodes.map((n, i) => { const x = kn.has(i) ? new THREE.Bone() : new THREE.Object3D(); x.name = n.name; if (n.translation) x.position.fromArray(n.translation); if (n.rotation) x.quaternion.fromArray(n.rotation); if (n.scale) x.scale.fromArray(n.scale); return x; });
  j.nodes.forEach((n, i) => (n.children ?? []).forEach((c) => o[i].add(o[c]))); const w = new THREE.Group(); j.scenes[0].nodes.forEach((i) => w.add(o[i])); const a = j.accessors[j.meshes[j.nodes.find((n) => n.name === 'augen').mesh].primitives[0].attributes.POSITION]; return { wurzel: w, auge: new THREE.Vector3(...a.min).add(new THREE.Vector3(...a.max)).multiplyScalar(0.5) };
}
