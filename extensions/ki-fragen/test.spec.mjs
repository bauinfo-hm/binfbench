// Prüft den Knopf „KI fragen“ in der gebauten Seite: node extensions/ki-fragen/test.spec.mjs [chromium|firefox|webkit] [dist]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((anfrage, antwort) => {
  let datei = normalize(join(wurzel, decodeURIComponent(new URL(anfrage.url, 'http://x').pathname)));
  try {
    if (!datei.startsWith(wurzel)) throw 0;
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
mkdirSync('test-results', { recursive: true });

const browser = await playwright[name].launch();
let fehler = 0;
const enthaelt = (text, teil, soll = true) => {
  if (text.includes(teil) !== soll) throw new Error(`${soll ? 'fehlt' : 'zu viel'}: ${teil}\n${text}`);
};
const fall = async (app, { gesperrt = false } = {}) => {
  const titel = `${app}${gesperrt ? ', Zwischenablage und Popups gesperrt' : ''}`;
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const seite = await kontext.newPage();
  try {
    // Es soll niemand echte Dienste aufrufen: Tabs und Zwischenablage werden nur mitgeschrieben.
    await seite.addInitScript(zu => {
      window.tabs = [];
      window.kopien = [];
      window.open = url => (window.tabs.push(url), zu ? null : {});
      navigator.clipboard.writeText = async t => {
        if (zu) throw new Error('gesperrt');
        window.kopien.push(t);
      };
      document.addEventListener('copy', () => window.kopien.push(document.activeElement.value));
    }, gesperrt);
    await seite.goto(`${basis}/${app}/index.html?path=Willkommen.ipynb`);
    const zellen = seite.locator('.jp-Notebook:visible .jp-CodeCell');
    await zellen.nth(1).waitFor({ timeout: 60_000 });
    const knopf = seite.locator('.jp-Toolbar-item[data-jp-item-name="ki-fragen"]:visible');
    await knopf.waitFor();

    await zellen.nth(1).locator('.cm-content').click();
    await seite.keyboard.press('ControlOrMeta+a');
    await seite.keyboard.type('volumen = hoehe * 2');
    await seite.keyboard.press('Shift+Enter'); // springt in die nächste Zelle
    await zellen.nth(1).locator('.jp-OutputArea-output', { hasText: 'NameError' }).first().waitFor({ timeout: 50_000 });
    await knopf.click();

    const dialog = seite.locator('.jp-Dialog');
    await dialog.locator('[name=frage]').fill('Warum geht das nicht?');
    const text = await dialog.locator('[name=text]').inputValue();
    enthaelt(text, 'Schreib mir keine fertige Lösung');
    enthaelt(text, '## Eine Tabelle'); // die Aufgabe
    enthaelt(text, 'Ein Diagramm', false);
    enthaelt(text, 'volumen = hoehe * 2');
    enthaelt(text, 'NameError');
    enthaelt(text, 'Warum geht das nicht?');
    enthaelt(text, '\x1b', false);
    if (!gesperrt) {
      await seite.screenshot({ path: `test-results/ki-${app}-${name}.png` });
      if (!(await dialog.locator('[value=lernen]').isVisible())) throw new Error('Auswahl oben abgeschnitten');
      await dialog.locator('[value=bauen]').check();
      await dialog.locator('[name=dienst]').selectOption('copilot');
    }
    await dialog.locator('button.jp-mod-accept').click();
    await seite.waitForFunction(() => window.tabs.length === 1 && window.kopien.length >= 1);
    const { tabs, kopien } = await seite.evaluate(() => ({ tabs: window.tabs, kopien: window.kopien }));
    enthaelt(tabs[0], gesperrt ? 'gemini.google.com' : 'm365.cloud.microsoft');
    enthaelt(kopien[0], gesperrt ? 'keine fertige Lösung' : 'zusammen ein Programm bauen');
    enthaelt(kopien[0], 'NameError');
    if (gesperrt) await seite.locator('button:has-text("Gemini öffnen")').waitFor();
    else {
      await knopf.click(); // die Wahl bleibt gemerkt
      if ((await dialog.locator('[name=dienst]').inputValue()) !== 'copilot') throw new Error('Dienst nicht gemerkt');
    }
    console.log(`ok      ${titel}`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n${String(e.message).slice(0, 2500)}`);
    await seite.screenshot({ path: `test-results/ki-fehler-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
await Promise.all([fall('lab'), fall('notebooks'), fall('lab', { gesperrt: true })]);
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
