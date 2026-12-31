// Prüft die gebaute Seite im echten Browser: node tests/bench.spec.mjs [chromium|firefox|webkit] [dist]
import { createServer } from 'node:http';
import { createReadStream, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const PFAD = '/binfbench/'; // wie auf GitHub Pages in einem Unterordner
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  if (pfad === '/moodle') {
    antwort.setHeader('Content-Type', 'text/html');
    return antwort.end(`<a id="a" target="_blank" rel="noopener" href="${PFAD}lab/index.html?path=BINF1%2F01_Einstieg.ipynb">Öffnen</a>`);
  }
  let datei = normalize(join(wurzel, pfad.slice(PFAD.length - 1)));
  try {
    if (!pfad.startsWith(PFAD) || !datei.startsWith(wurzel)) throw 0;
    if (statSync(datei).isDirectory()) datei = join(datei, 'index.html');
    statSync(datei);
  } catch {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;

const browser = await playwright[name].launch();
const kontext = await browser.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
const fremd = new Set();
kontext.on('request', r => {
  const h = new URL(r.url());
  if (h.protocol.startsWith('http') && h.host !== new URL(basis).host) fremd.add(h.host);
});
let fehler = 0;
const pruefe = async (titel, tun) => {
  if (nur && !titel.includes(nur)) return;
  const start = Date.now();
  try {
    await tun();
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 12).join('\n        ')}`);
    await kontext.pages().at(-1)?.screenshot({ path: `test-results/${name}-${fehler}.png` }).catch(() => {});
  }
};
const gleich = (ist, soll, was) => {
  if (ist !== soll) throw new Error(`${was}: erwartet ${JSON.stringify(soll)}, bekommen ${JSON.stringify(ist)}`);
};
const oeffnen = async (pfad, app = 'lab') => {
  const seite = await kontext.newPage();
  await seite.goto(`${basis}${PFAD}${app}/index.html${pfad ? `?path=${encodeURIComponent(pfad)}` : ''}`);
  await seite.locator('#binf-leiste').waitFor({ timeout: 60_000 });
  if (pfad) await seite.locator('.jp-Notebook:visible .jp-CodeCell').first().waitFor({ timeout: 60_000 });
  return seite;
};
const zelle = (seite, n) => seite.locator('.jp-Notebook:visible .jp-CodeCell').nth(n);
const ausfuehren = async (seite, n, eingaben = []) => {
  const z = zelle(seite, n);
  await z.locator('.cm-content').click();
  await seite.keyboard.press('Shift+Enter');
  for (const text of eingaben) {
    const feld = z.locator('input.jp-Stdin-input');
    await feld.waitFor({ timeout: 90_000 });
    await feld.fill(text);
    await feld.press('Enter');
    await seite.waitForTimeout(300);
  }
  await seite.waitForFunction(
    i => {
      const nb = [...document.querySelectorAll('.jp-Notebook')].find(e => e.offsetParent);
      const p = nb.querySelectorAll('.jp-CodeCell')[i].querySelector('.jp-InputPrompt').textContent;
      return /\[\d+\]/.test(p);
    }, n, { timeout: 180_000 });
  await seite.waitForTimeout(300);
  if (await z.locator('.jp-OutputArea-output[data-mime-type="application/vnd.jupyter.error"], .jp-RenderedText[data-mime-type="application/vnd.jupyter.stderr"]').count()) {
    throw new Error(`Zelle ${n}: ${(await z.locator('.jp-OutputArea').innerText()).slice(-900)}`);
  }
  return (await z.locator('.jp-OutputArea').innerText().catch(() => '')).trim();
};

await pruefe('Startseite listet alle Notebooks', async () => {
  const seite = await kontext.newPage();
  await seite.goto(basis + PFAD);
  await seite.locator('.kurse li').first().waitFor();
  const anzahl = ['BINF1', 'BINF2'].flatMap(k => readdirSync(join(wurzel, 'files', k)).filter(d => d.endsWith('.ipynb'))).length;
  gleich(await seite.locator('.kurse li').count(), anzahl, 'Notebooks');
  await seite.goto(basis + PFAD + 'moodle.html');
  await seite.locator('#datei').selectOption('BINF1/04_Funktionen.ipynb');
  gleich(await seite.locator('#url').inputValue(), `${basis}${PFAD}lab/index.html?path=BINF1%2F04_Funktionen.ipynb`, 'Link');
  await seite.close();
});

await pruefe('Klick in Moodle öffnet das Notebook', async () => {
  const moodle = await kontext.newPage();
  await moodle.goto(basis + '/moodle');
  const [seite] = await Promise.all([kontext.waitForEvent('page'), moodle.click('#a')]);
  await zelle(seite, 0).waitFor({ timeout: 60_000 });
  gleich(await ausfuehren(seite, 0), 'Hallo Bauinformatik!', 'Ausgabe');
  await seite.close();
  await moodle.close();
});

const eingaben = { 'BINF1/02_Variablen_und_Eingabe.ipynb': { 0: ['Stütze', '98.1'] } };
const ohneNetz = new Set(['BINF2/03_REST.ipynb']); // hängt an einem fremden Dienst
for (const kurs of ['BINF1', 'BINF2']) {
  for (const datei of readdirSync(join(wurzel, 'files', kurs)).filter(d => d.endsWith('.ipynb')).sort()) {
    const pfad = `${kurs}/${datei}`;
    if (ohneNetz.has(pfad)) continue;
    await pruefe(`${pfad} läuft durch`, async () => {
      const seite = await oeffnen(pfad);
      const zellen = JSON.parse(readFileSync(join(wurzel, 'files', pfad))).cells.filter(z => z.cell_type === 'code');
      for (let i = 0; i < zellen.length; i++) await ausfuehren(seite, i, eingaben[pfad]?.[i]);
      if (datei.startsWith('07')) await seite.locator('.jp-RenderedImage img').first().waitFor();
      if (datei.startsWith('08')) await seite.locator('.widget-slider, .jupyter-widgets').first().waitFor();
      if (datei.startsWith('05_Punkt')) await seite.locator('.js-plotly-plot').first().waitFor({ timeout: 30_000 });
      await seite.close();
    });
  }
}

const tippen = async (seite, n, text) => {
  await zelle(seite, n).locator('.cm-content').click();
  await seite.keyboard.press('ControlOrMeta+a');
  await seite.keyboard.type(text);
};
const NB = 'BINF1/03_Kontrollstrukturen.ipynb';
let sicherung;

await pruefe('Eigene Änderungen überstehen das Neuladen', async () => {
  let seite = await oeffnen(NB);
  await tippen(seite, 1, 'mein_stand = 42');
  await seite.keyboard.press('ControlOrMeta+s');
  await seite.waitForTimeout(1500);
  await seite.close();
  seite = await oeffnen(NB);
  gleich((await zelle(seite, 1).locator('.cm-content').innerText()).trim(), 'mein_stand = 42', 'Zelle');
  const [laden] = await Promise.all([seite.waitForEvent('download'), seite.click('#binf-leiste button:text-is("Sichern")')]);
  sicherung = `test-results/${name}-sicherung.zip`;
  await laden.saveAs(sicherung);
  await seite.close();
});

await pruefe('Zurücksetzen holt die Kursfassung und behält eine Kopie', async () => {
  const seite = await oeffnen(NB);
  await seite.click('#binf-leiste button:text-is("Zurücksetzen")');
  await seite.click('.jp-Dialog button:has-text("Zurücksetzen")');
  await seite.waitForFunction(() => !document.querySelector('.jp-Notebook')?.innerText.includes('mein_stand'), null, { timeout: 15_000 });
  await seite.locator('.jp-DirListing-item', { hasText: /03_Kontrollstrukturen_\d{4}/ }).first().waitFor({ timeout: 15_000 });
  await seite.close();
});

await pruefe('Sicherung lässt sich in einem frischen Browser laden', async () => {
  const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await frisch.newPage();
  await seite.goto(`${basis}${PFAD}lab/index.html?path=${encodeURIComponent(NB)}`);
  await zelle(seite, 1).waitFor({ timeout: 60_000 });
  const [wahl] = await Promise.all([seite.waitForEvent('filechooser'), seite.click('#binf-leiste button:text-is("Laden")')]);
  await wahl.setFiles(sicherung);
  await seite.waitForFunction(() => document.querySelector('.jp-Notebook')?.innerText.includes('mein_stand'), null, { timeout: 15_000 });
  await frisch.close();
});

if (name === 'chromium') {
  await pruefe('Verbundener Ordner bekommt Änderungen und wird eingelesen', async () => {
    // Den Auswahldialog kann kein Test bedienen, deshalb steht hier ein Ordner im Browserspeicher.
    const frisch = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
    const seite = await frisch.newPage();
    await seite.addInitScript(() => {
      window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Test', { create: true });
    });
    await seite.goto(`${basis}${PFAD}lab/index.html?path=${encodeURIComponent(NB)}`);
    await zelle(seite, 1).waitFor({ timeout: 60_000 });
    await seite.evaluate(async () => {
      let o = await window.showDirectoryPicker();
      o = await o.getDirectoryHandle('BINF-Bench', { create: true });
      const s = await (await o.getFileHandle('von_zuhause.py', { create: true })).createWritable();
      await s.write('x = 1\n');
      await s.close();
    });
    await seite.click('#binf-leiste button:text-is("Ordner verbinden")');
    await seite.locator('#binf-leiste button:text-is("Ordner verbunden")').waitFor({ timeout: 20_000 });
    await tippen(seite, 1, 'im_ordner = 7');
    await seite.keyboard.press('ControlOrMeta+s');
    const lesen = pfad => seite.evaluate(async p => {
      let o = await (await window.showDirectoryPicker()).getDirectoryHandle('BINF-Bench');
      const teile = p.split('/');
      const letzter = teile.pop();
      try {
        for (const t of teile) o = await o.getDirectoryHandle(t);
        return await (await (await o.getFileHandle(letzter)).getFile()).text();
      } catch { return ''; }
    }, pfad);
    for (let i = 0; !(await lesen(NB)).includes('im_ordner = 7'); i++) {
      if (i > 20) throw new Error('Änderung kam nicht im Ordner an');
      await seite.waitForTimeout(500);
    }
    gleich(await lesen('BINF1/01_Einstieg.ipynb'), '', 'unveränderte Kursdatei im Ordner');
    await seite.locator('.jp-DirListing-item', { hasText: 'BINF1' }).first().waitFor().catch(() => {});
    const inhalt = await seite.evaluate(() => fetch('about:blank').catch(() => null).then(() => new Promise(r => {
      const o = indexedDB.open('binfbench-inhalte');
      o.onsuccess = () => {
        const db = o.result;
        const q = db.transaction('files').objectStore('files').getAllKeys();
        q.onsuccess = () => r(q.result);
      };
    })));
    if (!inhalt.includes('von_zuhause.py')) throw new Error(`Datei aus dem Ordner fehlt: ${inhalt}`);
    await frisch.close();
  });
}

await pruefe('Notebook-Ansicht läuft', async () => {
  const seite = await oeffnen('BINF1/01_Einstieg.ipynb', 'notebooks');
  gleich(await ausfuehren(seite, 0), 'Hallo Bauinformatik!', 'Ausgabe');
  await seite.close();
});

console.log(`Fremde Server: ${[...fremd].join(', ') || 'keine'}`);
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
