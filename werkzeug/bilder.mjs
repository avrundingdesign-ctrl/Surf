// Macht Bilder vom laufenden Spiel: node werkzeug/bilder.mjs <art> <ziel ohne Endung> ["query"] [ansichten]
//   welle     feste Kameras an der Bruchstelle: vorn, schraeg, nah, oben, hinten, rohr (aus der Tube auf den Einschlag der Lippe)
//   fahrt     aus Sicht des Surfers im Cutback und beim Blick zurück
//   tube      aus der Tube nach vorn und zurück
//   paddel    ein Kreislauf im Wasser: warten, anpaddeln, aufstehen, Rückweg, Duckdive, dazu je ein Bild vor und nach dem Wechsel der Bezugswelle
//   uebergang Stellen, an denen zwei Sektionen ineinander übergehen
//   linse     Wasser auf der Linse: sturz, duck, kabbel. Je ein Bild unter Wasser, dann so viele Sekunden nach dem Auftauchen, wie im Namen steht.
//             Ansichten wählen aus, dazu "aus" für dieselben Bilder ohne Wasser und "folge" für zwölf Bilder im Abstand von 0,1 s, beginnend beim Auftauchen. GROSS=1 davor: volle Größe
//   tauchen   Duckdive mit Meeresboden, sechs Bilder kurz nacheinander. Statt Ansichten der Ort am Riff: z,e (vorgegeben -60,18). SAAT, ZAHL, SCHRITT und GROSS davor ändern Set, Zahl und Abstand der Bilder und ihre Größe
//   duckdive  der ganze Duckdive als Tafeln, alle 1/12 s ein Bild, 20 je Tafel: augen (aus den eigenen Augen), seite und hinten (Kamera neben und hinter dem Brett, Wasser ausgeblendet, die Linie ist die Oberfläche), blick (nach unten auf Hände und Brett),
//             nass (von der Seite mit Wasser). Davor: VOR Sekunden vor dem Schaum drücken (0.6), HALT Sekunden halten (2), LENKT=a oder d dabei drücken, ORT z,e am Riff (-60,22), SAAT, ZAHL Bilder (40), RUHIG=1 ohne Welle, GROSS=1 neun große Bilder je Tafel, AB Sekunden überspringen, DAVOR ein Stück JavaScript, das vorher läuft. Gewürfelt wird immer gleich, zwei Läufe lassen sich vergleichen
//   schaum    das Weißwasser aus der Nähe, je drei Bilder im Abstand von 1/30 s und immer derselbe Moment: d1, d2, d4, d8, d12 (so viele Meter davor), tief (Auge knapp über dem Wasser),
//             tube (aus der Tube nach hinten), schulter (Blick zurück beim Fahren), liegen (die Walze rollt auf einen zu)
//   kueste    Blick zum Land am echten Spot, z. B. bilder.mjs kueste bild "spot=pipeline": strand, entlang, nah, totale, augen, lineup. Mit "folge" als Ansicht sechs Bilder kurz nacheinander beim Vorbeifahren
//   meer      läuft das Meer bis zum Horizont? Je vier Bilder im Abstand von 1,5 s: lineup (Blick des Paddlers), offen (2 m über dem Wasser aufs Meer), voraus und raus (beim Fahren nach vorn und über die Schulter der Welle)
// Beispiel: node werkzeug/bilder.mjs welle bild "nur=weich" vorn,nah     (nur=hohl|steil|zu|weich hält eine Sektion fest)
import { chrome, FREI, SPIEL } from './chrome.mjs';
const [, , art = 'welle', ziel = 'bild', q = '', only = ''] = process.argv, AUS = `document.querySelectorAll('#hud,#tip,#end').forEach((e) => (e.style.display = 'none'));`;
const SICHT = { vorn: [[17, 2.2, 6], [4, 1.2, 6]], schraeg: [[13, 2.0, -7], [3.5, 1.2, 6]], nah: [[9.5, 1.5, 1], [4.5, 1.3, 7]], oben: [[16, 9, 10], [3, 0.5, 10]], hinten: [[-7, 5, -4], [4, 1, 8]], rohr: [[1.9, 1.2, 1.5], [3.4, 0.3, 6]] };
const KUESTE = { strand: [[10, 3, -10], [90, 9, 60], 35], entlang: [[12, 6, -10], [120, 8, -40], 50], nah: [[30, 2, -20], [130, 6, -60], 28], totale: [[-14, 9, 25], [120, 14, -50], 72] };
const TUBE = [[[2.2, 1.3, 3], [2.4, 1.2, -8]], [[2.2, 1.3, -1], [2.6, 1.2, 9]], [[9, 1.6, -2], [3.5, 1.2, 12]], [[16, 5, 26], [2, 1, 10]]];
// Bei „schaum“ würfelt das Spiel immer gleich und jede Ansicht beginnt neu, damit sich zwei Läufe Bild für Bild vergleichen lassen. nahe(d, dz, y) stellt die Kamera d Meter vor die Fläche, dz Meter hinter die Bruchstelle:
// Dafür malt der Schaum einmal seine Entfernung statt seiner Farbe in ein kleines Bild
const FEST = `(()=>{let q=7;window.wuerfel=()=>{q=7};Math.random=()=>{q=(q+0x6D2B79F5)|0;let t=Math.imul(q^(q>>>15),1|q);t=(t+Math.imul(t^(t>>>7),61|t))^t;return((t^(t>>>14))>>>0)/4294967296};const r=requestAnimationFrame.bind(window);window.requestAnimationFrame=(f)=>f.name==='frame'?1:r(f)})();`;      // auch im Menü läuft nichts los, bevor es gebraucht wird
const NAHE = `window.frisch=(sek)=>{wuerfel();S.spray.leeren();S.spray.carry={};S.spray.i=0;S.restart('ride',3);S.run(sek,P)};window.WW=__szurf.scene.children.find((m)=>m.userData.gischt);window.weit=(()=>{const m=WW.material.clone(),K=__szurf.camera.constructor,R=__szurf.renderer;m.uniforms=WW.material.uniforms;m.alphaToCoverage=false;m.fragmentShader=m.fragmentShader.replace(/gl_FragColor = [\\s\\S]*$/,'gl_FragColor = vec4(floor(dist) / 255., fract(dist), 0., 1.); }');
  return()=>{const alt=WW.material,g=R.getContext(),h=__szurf.scene.children.map((o)=>[o,o.visible]);for(const[o]of h)o.visible=o===WW;WW.material=m;const c=R.getClearColor({set(){return this},copy(){return this}});R.setClearColor(0,1);R.render(__szurf.scene,__szurf.camera);const p=new Uint8Array(4);g.readPixels(g.drawingBufferWidth>>1,g.drawingBufferHeight>>1,1,1,g.RGBA,g.UNSIGNED_BYTE,p);WW.material=alt;for(const[o,v]of h)o.visible=v;return p[0]+p[1]/255}})();
window.nahe=(d,dz=5,y=1.25,hoch=.95)=>{const a=[15,y,dz-1],b=[4,hoch,dz];frei(a,b);const w=weit(),l=Math.hypot(b[0]-a[0],b[1]-a[1],1),k=(w-d)/l;frei(a.map((v,i)=>v+(b[i]-v)*k),b.map((v,i)=>v+(b[i]-a[i])*k),70);return+w.toFixed(2)};`;
await chrome(async ({ ev, bild, seite, cmd }) => {
  if (['schaum', 'duckdive'].includes(art)) await cmd('Page.addScriptToEvaluateOnNewDocument', { source: FEST });
  await seite(`${SPIEL}?fenster=1&skala=1&${q}`); await ev(FREI + AUS + `window.S=__szurf;window.P=(s)=>S.pilot.read(s,1/60);S.restart('ride',3);S.run(${art === 'fahrt' ? 3 : 6},P)`);
  const foto = async (n, gr = 0.5) => { await bild(`${ziel}_${n}.jpg`, gr); console.log(`${ziel}_${n}.jpg`); }, los = (n) => ev(`S.restart('ride',${n});S.run(2,P)`);
  if (art === 'welle') for (const [n, [a, b]] of Object.entries(SICHT)) { if (only && !only.split(',').includes(n)) continue; await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)})`); await foto(n); }
  if (art === 'tube') for (const [i, [a, b]] of TUBE.entries()) { await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)},75)`); await foto(i); }
  if (art === 'fahrt') for (let i = 0, n = 0; i < 260 && n < 4; i++) {
    const s = JSON.parse(await ev(`(()=>{const r=S.run(.1,P),s=S.surfer;return JSON.stringify({s:r.s,st:r.status,h:s.h[2]})})()`)); if (s.st !== 'ride') { await los(4 + i); continue; }
    if (s.h > 0.55 && s.s > -13) { await foto(n++); await ev('S.run(.35,P)'); }
    else if (n === 2 && s.s > -7 && s.h < -0.7) { await ev('S.run(.7,()=>({steer:0,back:true,crouch:false}))'); await foto(n++); await ev('S.run(1,P)'); }
  }
  if (art === 'paddel') {
    await ev(`document.querySelector('#hud').style.display='';document.querySelector('#hud').classList.add('on');document.querySelector('#tip').style.display='';document.querySelector('#wipe').style.display='';window.L=S.lauf;window.WW=(p)=>S.pilotW.read(p,1/240);S.restart('paddeln',2)`);
    const lauf = (sek, w = 'null') => ev(`(()=>{const a=L.lineup.bezug;S.run(${sek},P,null,${w});const p=L.paddler;return JSON.stringify({modus:L.modus,z:p.zustand,x:+p.x.toFixed(1),e:+p.e.toFixed(1),riff:Math.round(p.z),g:p.gleitet,tief:p.tief,neu:a!==L.lineup.bezug,h:p.h[0],stand:S.surfer.time})})()`).then(JSON.parse), da = new Set(), einmal = async (n, wenn, s) => { if (!wenn || da.has(n)) return; da.add(n); if (only && !only.split(',').includes(n)) return; await foto('paddel_' + n); console.log('   ', JSON.stringify(s)); };
    await lauf(0.1); await einmal('1start', true, {}); let vor = null;
    for (let i = 0; i < 2400 && da.size < 13; i++) {
      const s = await lauf(1 / 15), see = s.modus === 'paddeln', raus = da.has('6ende');
      await einmal('2welle_kommt', see && s.x < 34 && s.x > 0 && s.h < 0, s); await einmal('3anpaddeln', see && s.h > 0.5 && s.x < 12, s); await einmal('4gleiten', see && s.g, s); await einmal('5pop', !see && s.stand > 0.15, s); await einmal('5stehen', !see && s.stand > 0.7, s);
      if (da.has('5stehen')) await einmal('6ende', see, s); if (raus) { await einmal('7rueckweg', s.x > 60 && s.riff > -225, s); await einmal('8schaum_kommt', s.x < 24 && s.x > 13 && s.e > 0 && s.h < 0, s); await einmal('9tauchen', s.z === 'tauchen' && s.tief > 0.5 && s.x > 0, s); await einmal('9unter', s.z === 'tauchen' && s.tief > 0.9 && s.x < 3, s); }
      if (raus && see && s.x < -21 && !da.has('a_vor_wechsel')) { let q = s; while (!q.neu && q.modus === 'paddeln') { if (q.x < -24.8) await einmal('a_vor_wechsel', true, q); q = await lauf(1 / 60); } await einmal('b_nach_wechsel', true, q); }
    }
    const w = `(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false})`; await ev(`S.restart('paddeln',2)`); await lauf(1, w); await ev(`S.input.keys.add('KeyW')`); await lauf(0.2, w);
  }
  if (art === 'linse') {
    const an = only ? only.split(',') : ['sturz', 'duck', 'kabbel'], folge = an.includes('folge'), warten = `(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false})`;
    await ev(`document.querySelector('#wipe').style.display='';window.M=S.linse.modell;window.L=S.lauf;window.W0=${warten};{let z=7;M.z=()=>((z=(z*16807)%2147483647)/2147483647);}${an.includes('aus') ? 'S.linse.zeichne=()=>{};' : ''}`);
    const stand = () => ev(`JSON.stringify({film:+M.film.toFixed(2),filmT:+M.filmT.toFixed(2),tropfen:M.tropfen.filter((d)=>!d.wartet).length,tief:+(L.paddler.tief||0).toFixed(2),wipe:+document.querySelector('#wipe').style.opacity,modus:L.modus,art:M.letztes})`);
    const zeiten = async (name, bis) => {      // bis: Bedingung im Browser, ab der die Zeit zählt
      for (let i = 0; i < 900 && !(await ev(bis)); i++) await ev(`S.run(1/60-1e-4,P,null,window.WW)`); let t = 0;
      for (const z of folge ? Array.from({ length: 12 }, (_, i) => 0.05 + i * 0.1) : name === 'kabbel' ? [0.1, 0.5, 1, 2] : name === 'duck' ? [0.2, 0.5, 1, 2, 4] : [0.2, 0.5, 1, 2, 4, 7]) { await ev(`S.run(${(z - t - 1e-4).toFixed(4)},P,null,window.WW)`); t = z; await foto(`${name}_${z.toFixed(folge ? 2 : 1)}s`, +process.env.GROSS || 0.5); console.log('   ', await stand()); }
    };
    const sturz = `S.surfer.fall('Test')`, auf = folge ? `L.paddler.weg&&L.paddler.tief<.8` : `M.letztes!==null&&!M.drunter`;
    if (an.includes('sturz')) { await ev(`window.WW=null;S.restart("ride",3);S.run(4,P);${sturz};S.run(1.2,P,null,WW)`); await foto('sturz_unter'); console.log('   ', await stand()); await zeiten('sturz', auf); }
    if (an.includes('duck')) { await ev(`S.restart('paddeln',2);S.run(1,P,null,W0);L.paddler.setzen(-60,18);window.WW=null`); for (let i = 0; i < 1500 && !(await ev(`M.drunter&&L.paddler.tief>.95`)); i++) await ev(`S.run(1/60-1e-4,P,null,WW)`); await foto('duck_unter'); console.log('   ', await stand()); await zeiten('duck', auf); }
    if (an.includes('kabbel')) { await ev(`S.restart('paddeln',2);window.WW=W0;S.run(3,P,null,W0);L.paddler.nass=1;L.paddler.spritzer=1`); await zeiten('kabbel', 'true'); }
  }
  if (art === 'meer') {
    const will = (n) => !only || only.split(',').includes(n), W0 = `()=>({a:false,d:false,sitz:true,tauch:false,auf:false})`, folge = async (n, stell, schritt) => { for (let i = 0; i < 4; i++) { if (i) await ev(schritt); if (stell) await ev(stell); await foto(`${n}_${i}`); } };
    if (will('lineup') || will('offen')) { await ev(`window.L=S.lauf;S.restart('paddeln',2);S.run(2,P,null,${W0})`); if (will('lineup')) await folge('lineup', '', `S.run(1.5,P,null,${W0})`);
      if (will('offen')) await folge('offen', `(()=>{const c=S.camera,p=S.lauf.paddler,oz=Math.round(S.surfer.z/64)*64;c.position.set(p.x-6,2.2,c.position.z);c.up.set(0,1,0);c.fov=60;c.lookAt(p.x-200,1.2,c.position.z-120);c.updateProjectionMatrix();c.updateMatrixWorld();S.renderer.render(S.scene,c)})()`, `S.run(1.5,P,null,${W0})`); }
    if (will('voraus')) { await ev(`S.restart('ride',3);S.run(4,P)`); await folge('voraus', '', `S.run(1.5,P)`); }
    if (will('raus')) { await ev(`S.restart('ride',3);S.run(4,P)`); await folge('raus', `frei([-9,4.2,-22],[-120,1.5,-190],60)`, `S.run(1.5,P)`); }
  }
  if (art === 'tauchen') {
    const [zz, e] = (only || '-60,18').split(',').map(Number); for (let i = 0; i < 120 && !(await ev('!!S.riff?.da')); i++) await new Promise((r) => setTimeout(r, 250)); if (!(await ev('!!S.riff?.da'))) console.log('FEHLER: kein Meeresboden');
    await ev(`window.L=S.lauf;window.W0=()=>({a:false,d:false,sitz:false,tauch:false,auf:false});S.restart('paddeln',+(${JSON.stringify(process.env.SAAT || '2')}));S.run(1,P,null,W0);L.paddler.setzen(${zz},${e})`); for (let i = 0; i < 1500 && !(await ev(`L.paddler.zustand!=='liegen'&&L.paddler.tief>.45`)); i++) await ev(`S.run(1/60-1e-4,P)`);
    for (let i = 0; i < +(process.env.ZAHL || 6); i++) { await foto('t' + i, +process.env.GROSS || 0.5); console.log('   ', await ev(`(()=>{const p=L.paddler,c=S.camera.position;return JSON.stringify({art:p.zustand,tief:+p.tief.toFixed(2),e:+p.e.toFixed(1),z:+p.z.toFixed(1),auge:+c.y.toFixed(2),wasser:S.riff&&+S.riff.mitte?.toFixed(2),trueb:S.riff&&+S.riff.trueb.toFixed(2),ecken:S.renderer.info.render.triangles,rufe:S.renderer.info.render.calls})})()`)); await ev(`S.run(${+process.env.SCHRITT || 0.35}-1e-4,P)`); }
  }
  if (art === 'duckdive') {
    const E = process.env, [z, e] = (E.ORT || '-60,22').split(',').map(Number), will = (only || 'augen,seite').split(','), [B, H, SP, ZE] = E.GROSS ? [660, 412, 3, 3] : [400, 250, 5, 4], JE = SP * ZE, zahl = +(E.ZAHL || 40), vor = +(E.VOR || 0.6), halt = +(E.HALT || 2);
    for (let i = 0; i < 120 && !(await ev('!!S.riff?.da')); i++) await new Promise((r) => setTimeout(r, 250)); if (!(await ev('!!S.riff?.da'))) console.log('FEHLER: kein Meeresboden');
    if (E.DAVOR) await ev(E.DAVOR);
    await ev(`wuerfel();window.L=S.lauf;S.spray.leeren();S.restart('paddeln',${+(E.SAAT || 2)});window.D=${JSON.stringify({ vor, halt, a: E.LENKT === 'a', d: E.LENKT === 'd', ruhig: !!E.RUHIG })};D.ab=-1;D.t=0;
      window.TASTE=()=>{const p=L.paddler;D.t+=1/240;const o={a:false,d:false,sitz:false,tauch:false,auf:false},da=(p.x-9.3*S.wave.L)/8;if(D.ab<0&&(D.ruhig?D.t>1.5:da<D.vor&&p.x>0&&p.x<60&&S.wave.sAt(p.z)>2))D.ab=D.t;const u=D.t-D.ab;o.tauch=D.ab>=0&&u<D.halt;if(D.ab>=0&&u>.4&&u<D.halt+.6){o.a=D.a;o.d=D.d}return o};
      S.run(.5,P,null,TASTE);L.paddler.setzen(${z},${e});D.t=0;D.ab=-1;`);
    for (let i = 0; i < 3000 && !(await ev(`(()=>{for(let k=0;k<6&&D.ab<0;k++)S.run(1/60-1e-4,P,null,TASTE);return D.ab>=0})()`)); i++);
    await ev(`(()=>{const B=${B},H=${H},SP=${SP},JE=${JE};window.TAFEL=Object.fromEntries(${JSON.stringify(will)}.map((n)=>[n,[]]));const V=S.camera.position.constructor,W=S.scene.children.find(o=>o.material?.uniforms?.uGridZ),blatt=(n,i)=>{const l=TAFEL[n],k=Math.floor(i/JE);if(!l[k]){const c=document.createElement('canvas');c.width=B*SP;c.height=H*${ZE};l[k]=c.getContext('2d')}return l[k]};
      window.STELL=(n)=>{const e=S.board.matrix.elements,p=L.paddler,c=S.camera,h=[Math.cos(p.psi),Math.sin(p.psi)],r=[-h[1],h[0]],oz=Math.round(p.z/64)*64,q=n==='hinten'?[-2.6*h[0],-2.6*h[1]]:[2.7*r[0],2.7*r[1]],m=[p.p[0],p.p[1],p.p[2]-oz];
        S.figur.userData.kopf(true);c.near=.08;c.position.set(m[0]+q[0]-(n==='hinten'?0:.35*h[0]),m[1]+(n==='hinten'?.55:.25),m[2]+q[1]-(n==='hinten'?0:.35*h[1]));c.up.set(0,1,0);c.fov=n==='hinten'?40:46;c.lookAt(m[0]-(n==='hinten'?0:.35*h[0]),m[1]+.18,m[2]-(n==='hinten'?0:.35*h[1]));c.updateProjectionMatrix();c.updateMatrixWorld()};
      window.MALE=(n,i)=>{const x=blatt(n,i),k=i%JE,X=(k%SP)*B,Y=Math.floor(k/SP)*H,R=S.renderer,p=L.paddler;let y=null;if(n==='augen'||n==='blick'){R.render(S.scene,S.camera);if(S.linse.modell.nass)S.linse.zeichne()}else{const c=S.camera,alt=[c.position.clone(),c.quaternion.clone(),c.up.clone(),c.fov];STELL(n);const weg=n==='nass'?[]:S.scene.children.filter(o=>o===W||o===S.nachbarn||o.userData?.gischt||o.userData?.see||o.renderOrder===5).map(o=>[o,o.visible]);for(const[o]of weg)o.visible=false;R.render(S.scene,c);
          y=new V(p.p[0],p.f.y,c.position.z).lerp(new V(p.p[0],p.f.y,p.p[2]-Math.round(p.z/64)*64),1).project(c).y;for(const[o,v]of weg)o.visible=v;c.position.copy(alt[0]);c.quaternion.copy(alt[1]);c.up.copy(alt[2]);c.fov=alt[3];c.updateProjectionMatrix();c.updateMatrixWorld();S.figur.userData.kopf(false)}
        x.drawImage(R.domElement,X,Y,B,H);if(y!==null&&Math.abs(y)<1){x.strokeStyle='#ffd040';x.lineWidth=1;x.beginPath();x.moveTo(X,Y+H*(1-y)/2);x.lineTo(X+B,Y+H*(1-y)/2);x.stroke()}x.strokeStyle='#000';x.strokeRect(X+.5,Y+.5,B-1,H-1);x.fillStyle='rgba(0,0,0,.55)';x.fillRect(X+4,Y+4,150,16);x.fillStyle='#fff';x.font='12px monospace';x.fillText((D.t-D.ab).toFixed(2)+' s '+p.zustand.slice(0,4)+' '+p.tief.toFixed(2)+(p.weg&&p.zustand==='tauchen'?' hoch':''),X+8,Y+16)}})()`);
    if (E.AB) await ev(`S.run(${+E.AB},P,null,TASTE)`);
    for (let i = 0; i < zahl; i++) { if (will.includes('blick')) await ev(`Object.assign(S.input.maus,{an:true,x:0,y:-.75})`); for (const n of will) await ev(`MALE('${n}',${i})`); if (E.ZAHLEN) console.log('   ', await ev(`(()=>{const p=L.paddler,c=S.camera.position;return JSON.stringify({t:+(D.t-D.ab).toFixed(2),x:+p.x.toFixed(1),s:+p.f.s.toFixed(1),y:+p.f.y.toFixed(2),teppich:+p.teppich().toFixed(2),brett:+p.p[1].toFixed(2),auge:+c.y.toFixed(2),psi:+(p.psi*57.3).toFixed(0),trueb:+(S.riff?.trueb??0).toFixed(2),ev:p.event?.type})})()`)); await ev(`S.run(1/12-1e-4,P,null,TASTE)`); }
    const { writeFileSync } = await import('node:fs'); for (const n of will) for (let k = 0; k < Math.ceil(zahl / JE); k++) { const d = await ev(`TAFEL['${n}'][${k}].canvas.toDataURL('image/jpeg',.86)`); writeFileSync(`${ziel}_${n}${k}.jpg`, Buffer.from(d.split(',')[1], 'base64')); console.log(`${ziel}_${n}${k}.jpg`); }
  }
  if (art === 'schaum') {
    const will = (n) => !only || only.split(',').includes(n), folge = async (n, stell, schritt = `S.run(1/30,P)`) => { for (let i = 0; i < 3; i++) { if (i) await ev(schritt); if (stell) await ev(stell); await foto(`${n}_${i}`); } };
    await ev(NAHE);
    for (const d of [1, 2, 4, 8, 12]) if (will('d' + d)) { await ev('frisch(6)'); await folge('d' + d, `nahe(${d})`); }
    if (will('tief')) { await ev('frisch(6)'); await folge('tief', `nahe(1.5,7,.45,.6)`); } if (will('tube')) { await ev('frisch(6)'); await folge('tube', `frei([2.2,1.3,-1],[2.6,1.2,9],75)`); }
    if (will('schulter')) { await ev(`frisch(4);S.run(1.1,()=>({steer:0,back:true,crouch:false}))`); await folge('schulter', '', `S.run(1/30,()=>({steer:0,back:true,crouch:false}))`); }
    if (will('liegen')) {      // im Wasser liegen und aufs Meer schauen, bis die Walze da ist. Ausgelöst wird nach der Entfernung des gezeichneten Schaums: Ändert sich seine Form, ist es ein anderer Augenblick
      await ev(`frisch(.1);S.restart('paddeln',2);window.L=S.lauf;window.still=()=>({a:false,d:false,sitz:false,tauch:false,auf:false});S.run(.5,P,null,still);{const p=L.paddler,z=S.wave.zBreak+9;p.setzen(z,0);p.setzen(z,(L.lineup.eAt(p.x+1,z)-L.lineup.eAt(p.x,z))*(24-p.x))}`);
      for (const x of [6, 4, 2.5, 1.2]) { await ev(`(()=>{for(let i=0;i<900;i++){S.run(1/60,P,null,still);const d=weit();if(d>0&&d<${x})break}S.run(1/60,P,null,still)})()`); await foto(`liegen_${x}`); }
    }
  }
  if (art === 'kueste') {
    const will = (n) => !only || only.split(',').includes(n); await ev(`S.restart('ride',3);S.run(3,P)`); if (will('augen')) await foto('augen', 0.75);
    for (const [n, [a, b, f]] of Object.entries(KUESTE)) if (will(n)) { await ev(`frei(${JSON.stringify(a)},${JSON.stringify(b)},${f})`); await foto(n, 0.75); }
    if (only === 'folge') for (let i = 0; i < 6; i++) { await ev(`S.run(.1,P);frei([12,2,-10],[120,8,-20],40)`); await foto('folge' + i, 0.5); }
    if (will('lineup')) { await ev(`S.restart('paddeln',2);S.run(1.5,P,null,(p)=>({a:false,d:false,sitz:false,tauch:false,auf:false}));(()=>{const c=S.camera,p=c.position.clone();c.position.y=Math.max(p.y,1.2);c.up.set(0,1,0);c.fov=60;c.lookAt(p.x+100,8,p.z-10);c.updateProjectionMatrix();c.updateMatrixWorld();S.renderer.render(S.scene,c)})()`); await foto('lineup', 0.75); }
  }
  if (art === 'uebergang') for (let i = 0, n = 0, alt = null; i < 400 && n < 6; i++) {
    const r = JSON.parse(await ev(`(()=>{S.run(.12,P);if(S.surfer.status!=='ride'){S.restart('ride',5+${i});S.run(1,P)}const w=S.wave;for(let d=3;d<9;d+=.4){const m=w.mixAt(w.zBreak+d);if(m.a!==m.b&&m.m>.4&&m.m<.6)return JSON.stringify({d,a:m.a,b:m.b})}return 'null'})()`));
    if (!r || `${r.a}-${r.b}` === alt) continue; alt = `${r.a}-${r.b}`; await ev(`frei([15,3.2,${r.d}],[3,.8,${r.d}],62)`); await foto(n++);
  }
});
