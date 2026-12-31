// Prüft Handy, Tablet und Start des Sprachdienstes: node tests/geraete.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
// Die Geräte sind nachgestellt (Bildschirmgröße, Touch, Browserkennung), nicht echt.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const datei = normalize(join(wurzel, decodeURIComponent(new URL(anfrage.url, 'http://x').pathname)));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));

const browser = await playwright[name].launch();
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};
const pruefe = async (titel, geraet, tun, ansicht = 'einfach') => {
  if (!titel.includes(nur)) return;
  const { isMobile, defaultBrowserType, ...rest } = playwright.devices[geraet] ?? { viewport: { width: 1366, height: 768 } };
  // Firefox kennt in Playwright keinen Mobilmodus.
  const kontext = await browser.newContext({ locale: 'de-DE', ...rest, ...(name === 'firefox' ? {} : { isMobile }) });
  const seite = await kontext.newPage();
  const dienst = [];
  const zeiten = {};
  const start = Date.now();
  seite.on('request', r => r.url().includes('pyright.worker.js') && dienst.push(Date.now()));
  try {
    await seite.goto(`http://localhost:${server.address().port}/lab/index.html?path=Willkommen.ipynb&ansicht=${ansicht}`);
    await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 60_000 });
    await seite.waitForTimeout(1500);
    await tun({
      seite, dienst, zeiten,
      zelle: n => seite.locator('.jp-Notebook .jp-CodeCell').nth(n),
      knopf: text => seite.locator('#binf-handy-leiste button', { hasText: text })
    });
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 8).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/geraete-${name}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};

for (const [geraet, ansicht] of [['Pixel 7', 'einfach'], ['iPhone SE', 'einfach'], ['iPhone 15 landscape', 'einfach'], ['Pixel 7', 'experte']]) {
  await pruefe(`${geraet}, ${ansicht}: rechnen, Dateien und Seitenleisten`, geraet, async ({ seite, dienst, zelle, knopf }) => {
    const breite = seite.viewportSize().width;
    wahr((await seite.locator('.jp-Notebook').boundingBox()).width > breite * 0.85, 'Notebook nutzt nicht die volle Breite');
    for (const k of await seite.locator('#binf-handy-leiste button').all()) {
      const { x, width, height } = await k.boundingBox();
      wahr(width >= 44 && height >= 44 && x + width <= breite + 1, `Knopf zu klein oder abgeschnitten: ${await k.innerText()}`);
    }
    await zelle(0).locator('.cm-content').tap();
    await knopf('Ausführen').tap();
    await zelle(0).locator('.jp-OutputArea-output', { hasText: 'Fläche: 16.0 m²' }).waitFor({ timeout: 90_000 });
    wahr(!dienst.length, 'Sprachdienst startet ohne Tippen');

    for (const [text, id] of [['Dateien', '#filebrowser'], ['Fragen', '#binf-ki-leiste'], ['Variablen', '#binf-werkbank']]) {
      await knopf(text).tap();
      await seite.locator(id).waitFor({ timeout: 5000 });
      wahr((await seite.locator(id).boundingBox()).width > breite * 0.9, `${text} nutzt nicht die volle Breite`);
      wahr(!(await seite.evaluate(() => scrollX || document.documentElement.scrollWidth > innerWidth)), `${text}: Seite ist breiter als der Bildschirm`);
      await knopf(text).tap();
      await seite.locator(id).waitFor({ state: 'hidden', timeout: 5000 });
    }
    await knopf('Dateien').tap();
    await seite.locator('.jp-DirListing-item', { hasText: 'Willkommen.ipynb' }).tap();
    await seite.locator('#filebrowser').waitFor({ state: 'hidden', timeout: 5000 });

    await zelle(0).locator('.cm-content').tap();
    await seite.keyboard.press('ControlOrMeta+a');
    await seite.keyboard.type('gibt_es_nicht + 1');
    await zelle(0).locator('.cm-lintRange-error').first().waitFor({ timeout: 40_000 });

    // Alles in der Kopfzeile lässt sich durch Schieben erreichen, auch der Wechsel der Ansicht.
    for (const k of await seite.locator('#jp-top-panel button:visible').all()) {
      await k.scrollIntoViewIfNeeded();
      const { x, width } = await k.boundingBox();
      wahr(x >= -1 && x + width <= breite + 1, `nicht erreichbar: ${await k.innerText()}`);
    }
    if (ansicht === 'einfach') {
      await seite.locator('#binf-mehr').tap();
      await seite.locator('.lm-Menu-item', { hasText: 'Zur Expertenansicht wechseln' }).tap();
    } else {
      await seite.locator('#binf-umschalter').tap();
    }
    await seite.locator('#jp-MainMenu').waitFor({ state: ansicht === 'einfach' ? 'visible' : 'hidden', timeout: 5000 });
    wahr(await knopf('Ausführen').isVisible(), 'Leiste unten fehlt nach dem Wechsel der Ansicht');
  }, ansicht);
}

for (const ansicht of ['einfach', 'experte']) await pruefe(`iPad, ${ansicht}: Knöpfe in der Kopfzeile sind erreichbar`, 'iPad (gen 7)', async ({ seite, zelle }) => {
  for (const k of await seite.locator('#jp-top-panel button:visible').all()) {
    const { x, width } = await k.boundingBox();
    wahr(x >= 0 && x + width <= seite.viewportSize().width, `abgeschnitten: ${await k.innerText()}`);
  }
  await zelle(0).locator('.cm-content').tap();
  await seite.locator(ansicht === 'einfach' ? '.binf-notebookleiste .binf-haupt' : '.jp-Toolbar-item[data-jp-item-name="run"]').tap();
  await zelle(0).locator('.jp-OutputArea-output', { hasText: '16.0' }).waitFor({ timeout: 90_000 });
}, ansicht);

await pruefe('Computer: Sprachdienst startet nach Python von selbst', '', async ({ seite, dienst }) => {
  wahr(!(await seite.locator('#binf-handy-leiste').isVisible()), 'Handyleiste auf dem Computer');
  wahr(await seite.locator('#filebrowser').isVisible(), 'Dateiliste fehlt');
  for (let i = 0; !dienst.length; i++) {
    wahr(i < 60, 'Sprachdienst startet nicht');
    await seite.waitForTimeout(1000);
  }
  await seite.setViewportSize({ width: 400, height: 800 });
  await seite.locator('#binf-handy-leiste').waitFor({ timeout: 5000 });
  await seite.setViewportSize({ width: 1366, height: 768 });
  await seite.locator('.jp-SideBar.jp-mod-left').waitFor({ timeout: 5000 });
  await seite.locator('#jp-main-statusbar').waitFor({ timeout: 5000 });
}, 'experte');

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
