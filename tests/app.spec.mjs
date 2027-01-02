// Prüft die BINF Bench als installierte App: Start ohne Internet, neue Versionen, Anleitung je Gerät.
// node tests/app.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
// „Installiert“ ist nachgestellt (navigator.standalone), das Installieren selbst kann nur ein echtes Gerät zeigen.
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

import { roboterStarten, verbinden } from './roboter.mjs';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json'
};
let netz = 'an'; // an, aus, haengt
let aufheben = true;
let fassung = null; // andere Fassung vortäuschen
const server = createServer((anfrage, antwort) => {
  if (netz === 'aus') return anfrage.socket.destroy();
  if (netz === 'haengt') return;
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname).slice(1);
  const datei = normalize(join(wurzel, pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  // Wie GitHub Pages. Ohne Internet zählt nur die eigene Kopie, dort soll der Browser nichts selbst aufheben.
  antwort.setHeader('Cache-Control', aufheben ? 'max-age=600' : 'no-store');
  if (fassung && ['version.json', 'app-dateien.json', 'jupyter-lite.json'].includes(pfad)) {
    const inhalt = JSON.parse(readFileSync(datei, 'utf8'));
    if (pfad === 'jupyter-lite.json') inhalt['jupyter-config-data'].binfVersion = fassung;
    else inhalt.version = fassung;
    if (pfad === 'app-dateien.json') delete inhalt.dateien['jupyter-lite.json']; // Prüfsumme passt nicht zur vorgetäuschten Datei
    return antwort.end(JSON.stringify(inhalt));
  }
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}/`;

const browser = await playwright[name].launch();
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};
const pruefe = async (titel, optionen, tun) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ locale: 'de-DE', ...optionen });
  const seite = await kontext.newPage();
  const start = Date.now();
  try {
    await tun(seite, kontext);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 8).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/app-${name}-${fehler}.png` }).catch(() => {});
  }
  netz = 'an';
  aufheben = true;
  fassung = null;
  await kontext.close();
};
const alsApp = kontext => kontext.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
const lab = `${basis}lab/index.html?path=Willkommen.ipynb`;
const version = async seite => {
  const lesen = () => JSON.parse(document.getElementById('jupyter-config-data').textContent).binfVersion;
  await seite.waitForFunction(lesen);
  return seite.evaluate(lesen);
};
const stand = seite => seite.evaluate(async () => {
  const a = await (await caches.open('binf-app')).match(new URL('../__app__/stand', location.href).href);
  return a ? (await a.json()).version : null;
});
const bisStand = async (seite, erwartet) => {
  for (let i = 0; ; i++) {
    const jetzt = await stand(seite);
    if (erwartet ? jetzt === erwartet : jetzt) return jetzt;
    wahr(i < 120, `Kopie fehlt, Stand: ${jetzt}`);
    await seite.waitForTimeout(500);
  }
};
/** Wartet, bis auch die übrigen Pakete da sind. */
const bisRuhe = async seite => {
  for (let alt = -1, neu = 0; alt !== neu; ) {
    alt = neu;
    await seite.waitForTimeout(2500);
    neu = await seite.evaluate(async () => (await (await caches.open('binf-app')).keys()).length);
  }
};
const rechnen = async (seite, code, ausgabe) => {
  const zelle = seite.locator('.jp-Notebook .jp-CodeCell').first();
  await zelle.locator('.cm-content').click({ timeout: 60_000 });
  await seite.keyboard.press('ControlOrMeta+a');
  await seite.keyboard.type(code);
  await seite.keyboard.press('Control+Enter');
  await zelle.locator('.jp-OutputArea-output', { hasText: ausgabe }).waitFor({ timeout: 90_000 });
};

await pruefe('App startet ohne Internet und rechnet mit pandas', {}, async (seite, kontext) => {
  aufheben = false;
  await alsApp(kontext);
  await seite.goto(lab);
  await bisStand(seite);
  await seite.getByText('startet ab jetzt auch ohne Internet').waitFor({ timeout: 10_000 });
  await bisRuhe(seite);
  netz = 'aus';
  await seite.goto(lab);
  await rechnen(seite, "import pandas as pd; print('Summe', pd.Series([20, 22]).sum())", 'Summe 42');
});

await pruefe('Roboter-Umgebung ohne Internet', {}, async (seite, kontext) => {
  const roboter = await roboterStarten(basis.slice(0, -1));
  try {
    aufheben = false;
    await alsApp(kontext);
    // Wer nur die Programmierumgebung geöffnet hatte, hat am Rechner trotzdem alles dabei. Die Umgebung selbst war noch nie offen.
    await seite.goto(lab);
    await bisStand(seite);
    await bisRuhe(seite);
    netz = 'aus';
    await seite.goto(`${basis}workshop/index.html?workshop=robotik`);
    const zeile = seite.locator('#binf-roboter');
    await seite.locator('.jp-NotebookPanel').getByRole('button', { name: 'Roboter', exact: true }).click({ timeout: 60_000 });
    await zeile.getByRole('button', { name: 'Verbinden' }).first().click();
    await zeile.getByText('startet auch ohne Internet').waitFor();
    // Auch das Einrichten braucht kein Internet.
    await zeile.getByText('Roboter zum ersten Mal einrichten').click();
    const laden = seite.waitForEvent('download');
    await zeile.getByRole('button', { name: 'Einrichtung herunterladen' }).click();
    wahr((await laden).suggestedFilename() === 'Roboter-einrichten.ipynb', 'Einrichtung');
    await verbinden(seite, roboter);
    await zeile.getByText('Mit Roboter 3 verbunden').waitFor();
    await zeile.getByText('Internet: nein').waitFor();
    // Erst virtuell, dann auf dem Roboter, alles ohne Internet
    const ausfuehren = async text => {
      const zelle = seite.locator('.jp-Notebook .jp-CodeCell').filter({ has: seite.locator('.cm-content', { hasText: text }) }).first();
      await zelle.locator('.cm-content').click();
      await seite.keyboard.press('Shift+Enter');
    };
    await ausfuehren('strecke_zeigen()');
    await ausfuehren('ausprobieren');
    await seite.getByText('Fahrt ansehen').waitFor({ timeout: 90_000 });
    await seite.locator('.jp-Notebook .jp-CodeCell', { hasText: 'ausprobieren' }).first().getByRole('button', { name: 'Auf dem Roboter' }).click();
    await zeile.getByText('Das Programm ist zu Ende').waitFor({ timeout: 15_000 });
  } finally {
    roboter.beenden();
  }
});

await pruefe('App startet trotz hängendem Netz', {}, async (seite, kontext) => {
  await alsApp(kontext);
  await seite.goto(lab);
  await bisStand(seite);
  await bisRuhe(seite);
  netz = 'haengt';
  const start = Date.now();
  await seite.goto(lab, { waitUntil: 'commit' });
  await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 30_000 });
  wahr(Date.now() - start < 20_000, `Start dauert ${Date.now() - start} ms`);
});

await pruefe('App holt beim Start die neueste Version', {}, async (seite, kontext) => {
  // WebKit nimmt eine Seite, die es vor dem Service Worker geladen hat, bis zu zehn Minuten aus dem eigenen Speicher.
  aufheben = name !== 'webkit';
  await alsApp(kontext);
  await seite.goto(lab);
  const alt = await bisStand(seite);
  wahr((await version(seite)) === alt, 'Fassung der Kopie passt nicht zur Seite');
  // Während die App offen ist, erscheint der Knopf, beim nächsten Start ist die neue Fassung da.
  await bisRuhe(seite);
  fassung = 'neuneuneuneu';
  await seite.goto(lab);
  wahr((await version(seite)) === fassung, 'startet mit der alten Fassung');
  wahr(!(await seite.locator('#binf-version').isVisible()), 'Knopf für neue Version, obwohl sie schon läuft');
  await bisStand(seite, fassung);
});

await pruefe('Offene App bietet neue Version an', {}, async (seite, kontext) => {
  await alsApp(kontext);
  await seite.goto(lab);
  await bisStand(seite);
  await seite.goto(lab);
  await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 60_000 });
  wahr(!(await seite.locator('#binf-version').isVisible()), 'Knopf ohne neue Version');
  fassung = 'neuneuneuneu';
  await seite.clock.install();
  await seite.clock.fastForward(11 * 60_000);
  await seite.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await seite.locator('#binf-version button').waitFor({ timeout: 10_000 }).catch(() => { throw new Error('Knopf „Neue Version laden“ fehlt'); });
}
);

await pruefe('Im gewöhnlichen Tab entsteht keine Kopie', {}, async seite => {
  await seite.goto(lab);
  await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 60_000 });
  await seite.waitForTimeout(7000);
  wahr(!(await seite.evaluate(() => caches.has('binf-app'))), 'Kopie angelegt');
});

const kennung = geraet => playwright.devices[geraet].userAgent;
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) ';
await pruefe('Anleitung passt zu Gerät und Browser', { viewport: { width: 320, height: 640 } }, async (seite, kontext) => {
  await seite.goto(`${basis}installieren.html`);
  for (const [was, erwartet, ua, plattform, finger] of [
    ['iPhone', 'iphone', kennung('iPhone 15'), 'iPhone', 5],
    ['iPhone, Chrome', 'iphone', kennung('iPhone 15').replace('Version/', 'CriOS/').concat(), 'iPhone', 5],
    ['iPhone, in anderer App', 'innen', kennung('iPhone 15').replace(/ Version\/.*/, ' Mobile/15E148'), 'iPhone', 5],
    ['iPad meldet sich als Mac', 'ipad', `${MAC}605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, 'MacIntel', 5],
    ['Mac, Safari', 'safari', `${MAC}605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15`, 'MacIntel', 0],
    ['Mac, Chrome', 'chrome', `${MAC}537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36`, 'MacIntel', 0],
    ['Windows, Edge', 'edge', `${WIN}AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0`, 'Win32', 0],
    ['Windows, Firefox', 'firefoxWindows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0', 'Win32', 0],
    ['Linux, Firefox', 'firefoxSonst', 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0', 'Linux x86_64', 0],
    ['Android, Chrome', 'android', kennung('Pixel 7'), 'Linux armv8l', 5],
    ['Android, Samsung', 'samsung', kennung('Galaxy S9+').replace('Chrome/', 'SamsungBrowser/25.0 Chrome/'), 'Linux armv8l', 5],
    ['Android, Firefox', 'firefoxAndroid', 'Mozilla/5.0 (Android 14; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0', 'Linux armv8l', 5]
  ]) {
    const art = await seite.evaluate(a => binfApp.erkennen(...a), [ua, plattform, finger]);
    wahr(art === erwartet, `${was}: ${art} statt ${erwartet}`);
  }
  wahr(await seite.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Seite ist breiter als 320 px');
  // Erlaubt der Browser das Installieren, wird aus den Schritten ein Knopf.
  await seite.evaluate(() => dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => (window.gefragt = true), userChoice: Promise.resolve({ outcome: 'dismissed' }) })));
  await seite.getByRole('button', { name: 'Jetzt installieren' }).click();
  wahr(await seite.evaluate(() => window.gefragt), 'Rückfrage des Browsers fehlt');
  await alsApp(kontext);
  await seite.reload();
  await seite.getByText('gerade als App').waitFor({ timeout: 5000 });
});

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
