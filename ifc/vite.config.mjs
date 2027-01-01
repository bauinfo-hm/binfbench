import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ZIEL = resolve('dist');
const pakete = new Map();

/** Merkt sich, welche Pakete wirklich im Bau landen. Daraus entsteht lizenzen.html, siehe werkzeuge/lizenzen.py. */
const lizenzen = () => ({
  name: 'lizenzen',
  generateBundle(_, bau) {
    for (const teil of Object.values(bau)) {
      for (const modul of teil.moduleIds ?? []) {
        const ordner = modul.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)?.[1];
        if (ordner && !pakete.has(ordner) && existsSync(join(ordner, 'package.json'))) {
          const p = JSON.parse(readFileSync(join(ordner, 'package.json'), 'utf8'));
          const texte = readdirSync(ordner).filter(n => /licen[cs]e|copying|notice/i.test(n)).map(n => readFileSync(join(ordner, n), 'utf8'));
          const quelle = p.license === 'MPL-2.0' ? `, Quellcode: ${String(p.repository?.url ?? p.repository ?? '').replace(/^git\+|\.git$/g, '')}` : '';
          pakete.set(ordner, { name: p.name, versionInfo: p.version, licenseId: p.license + quelle, extractedText: texte.join('\n\n') });
        }
      }
    }
  }
});

/** ifc-lite bringt Rechenkerne für Ausgabeformate mit, die hier niemand aufruft. Zusammen wären es gut 25 MB. */
const aufraeumen = {
  name: 'aufraeumen',
  closeBundle() {
    const ordner = join(ZIEL, 'teile');
    for (const name of existsSync(ordner) ? readdirSync(ordner) : []) {
      if (/^ifc-lite-.+\.wasm$/.test(name)) rmSync(join(ordner, name));
    }
    writeFileSync(join(ZIEL, 'third-party-licenses.json'), JSON.stringify({ packages: [...pakete.values()] }));
  }
};

// Prüfsummen als Hex-Zahl: Daran erkennt werkzeuge/version.py, dass sich eine Datei nie ändert.
const namen = { hashCharacters: 'hex', entryFileNames: 'teile/[name]-[hash:10].js', chunkFileNames: 'teile/[name]-[hash:10].js', assetFileNames: 'teile/[name]-[hash:10][extname]' };

export default {
  base: './',
  // Die Live-Verbindung ist dieselbe Datei wie in der Programmierumgebung. Dort kommt die Adresse des Dienstes aus JupyterLab.
  resolve: { alias: { '@jupyterlab/coreutils': resolve('src/einstellungen.ts') } },
  plugins: [lizenzen(), aufraeumen],
  worker: { format: 'es', plugins: () => [lizenzen()], rolldownOptions: { output: namen } },
  build: { target: 'es2022', outDir: ZIEL, emptyOutDir: true, chunkSizeWarningLimit: 2500, modulePreload: { polyfill: false }, rolldownOptions: { output: namen } }
};
