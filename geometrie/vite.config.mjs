import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ZIEL = resolve('dist');
const pakete = new Map();

/** Merkt sich, welche Pakete im Bau landen. Daraus entsteht lizenzen.html, siehe werkzeuge/lizenzen.py. */
const lizenzen = {
  name: 'lizenzen',
  generateBundle(_, bau) {
    for (const modul of Object.values(bau).flatMap(t => t.moduleIds ?? [])) {
      const ordner = modul.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
      if (!ordner || pakete.has(ordner) || !existsSync(join(ordner, 'package.json'))) continue;
      const p = JSON.parse(readFileSync(join(ordner, 'package.json'), 'utf8'));
      const texte = readdirSync(ordner).filter(n => /licen[cs]e|copying|notice/i.test(n)).map(n => readFileSync(join(ordner, n), 'utf8'));
      pakete.set(ordner, { name: p.name, versionInfo: p.version, licenseId: p.license, extractedText: texte.join('\n\n') });
    }
  },
  closeBundle() { writeFileSync(join(ZIEL, 'third-party-licenses.json'), JSON.stringify({ packages: [...pakete.values()] })); }
};
// Prüfsummen als Hex-Zahl: Daran erkennt werkzeuge/version.py, dass sich eine Datei nie ändert.
const namen = { hashCharacters: 'hex', entryFileNames: 'teile/[name]-[hash:10].js', chunkFileNames: 'teile/[name]-[hash:10].js', assetFileNames: 'teile/[name]-[hash:10][extname]' };

export default {
  base: './',
  plugins: [lizenzen],
  build: { target: 'es2022', outDir: ZIEL, emptyOutDir: true, chunkSizeWarningLimit: 1500, modulePreload: { polyfill: false }, rolldownOptions: { output: namen } }
};
