// Misst den Ton, ohne dass jemand zuhören muss: node werkzeug/ton.mjs <ziel ohne Endung> ["query"] [sekunden] [paddeln]
// Der Autopilot fährt (mit „paddeln" von vorn aus dem Line-up), der Klang wird so schnell wie möglich gerechnet und als
// <ziel>.wav gespeichert, dazu <ziel>.json mit dem, was der Surfer gerade tat. Die Datei lässt sich ganz normal anhören.
import { writeFileSync } from 'node:fs'; import { chrome, SPIEL } from './chrome.mjs';
const [, , ziel = 'ton', q = '', sek = '40', art = 'ride'] = process.argv, RATE = 44100;
await chrome(async ({ ev, seite }) => {
  await seite(`${SPIEL}?fenster=1&skala=0.5&${q}`);
  const n = await ev(`(async()=>{const S=window.S=__szurf,P=(s)=>S.pilot.read(s,1/60),T=${+sek},c=new OfflineAudioContext(2,T*${RATE},${RATE});S.sound.laut=.7;S.sound.start(c);S.restart('${art}',3);S.run(0,P);window.L=[];
    for(let k=0;k<T*30-1;k++)c.suspend(k/30).then(()=>{S.run(1/30,P);const w=S.lauf.wer,s=S.surfer;L.push([+c.currentTime.toFixed(3),S.mode,w.f.s,+!!w.air,+(S.mode==='ride'&&s.inTube),w.tief||0,w.w]);c.resume()});
    const b=await c.startRendering();const o=new Int16Array(b.length*2);let spitze=0;for(let ch=0;ch<2;ch++){const d=b.getChannelData(ch);for(let i=0;i<b.length;i++){spitze=Math.max(spitze,Math.abs(d[i]));o[i*2+ch]=Math.max(-1,Math.min(1,d[i]))*32767}}window.O=new Uint8Array(o.buffer);window.spitze=spitze;return O.length})()`);
  const teile = []; for (let i = 0; i < n; i += 3e5) teile.push(Buffer.from(await ev(`(()=>{let s='';const a=O.subarray(${i},${i + 3e5});for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s)})()`), 'base64'));
  const d = Buffer.concat(teile), k = Buffer.alloc(44); k.write('RIFF', 0); k.writeUInt32LE(36 + d.length, 4); k.write('WAVEfmt ', 8); k.writeUInt32LE(16, 16); k.writeUInt16LE(1, 20); k.writeUInt16LE(2, 22); k.writeUInt32LE(RATE, 24); k.writeUInt32LE(RATE * 4, 28); k.writeUInt16LE(4, 32); k.writeUInt16LE(16, 34); k.write('data', 36); k.writeUInt32LE(d.length, 40);
  writeFileSync(ziel + '.wav', Buffer.concat([k, d])); writeFileSync(ziel + '.json', await ev('JSON.stringify(L)')); console.log(`${ziel}.wav  ${sek} s, Spitze ${(await ev('spitze')).toFixed(2)}`);
}, { w: 640, h: 400 });
