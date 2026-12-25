// Das fertige Spiel liegt unter https://www.trin-clothing.de/surf-it/play/, darum sind alle Pfade relativ.
import { readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC = new URL('./public/', import.meta.url).pathname, NUR_HIER = ['welle_colab.bin'];      // nur für ?welle=colab beim Entwickeln
const groessen = Object.fromEntries(readdirSync(decodeURI(PUBLIC)).map((n) => [n, statSync(join(decodeURI(PUBLIC), n)).size]));

export default {
  base: './',
  define: { __GROESSEN__: JSON.stringify(groessen) },           // für die Ladeanzeige, siehe src/laden.js
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  plugins: [{ name: 'ohne-versuche', apply: 'build', closeBundle() { for (const n of NUR_HIER) rmSync(new URL(`./dist/${n}`, import.meta.url), { force: true }); } }],
};
