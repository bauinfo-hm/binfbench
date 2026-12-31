// Prüft Vorschläge, Hinweise, Aufräumen und Debugger im echten Browser: node tests/editor.spec.mjs [chromium|firefox|webkit] [Teil des Titels]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', nur = ''] = process.argv.slice(2);
const wurzel = resolve('dist');
const NOTEBOOK = readFileSync('tests/material/Editor.ipynb');
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  // Das Testnotebook liegt nicht in der Seite, sondern kommt nur hier dazu.
  if (pfad === '/files/Editor.ipynb') return antwort.end(NOTEBOOK);
  if (pfad === '/api/contents/all.json') {
    const liste = JSON.parse(readFileSync(join(wurzel, pfad)));
    liste.content.push({ ...liste.content.find(e => e.type === 'notebook'), name: 'Editor.ipynb', path: 'Editor.ipynb', size: NOTEBOOK.length });
    return antwort.end(JSON.stringify(liste));
  }
  let datei = normalize(join(wurzel, pfad));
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
const warteschlange = [];
const pruefe = (...was) => void warteschlange.push(was);
async function pruefen(titel, tun, app = 'lab') {
  if (nur && !titel.includes(nur)) return;
  const start = Date.now();
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE' });
  const seite = await kontext.newPage();
  seite.setDefaultTimeout(20_000);
  const meldungen = [];
  seite.on('pageerror', e => meldungen.push(String(e)));
  seite.on('console', m => m.type() === 'error' && meldungen.push(m.text()));
  try {
    await seite.goto(`${basis}/${app}/index.html?ansicht=experte&path=Editor.ipynb`);
    await zelle(seite, 0).waitFor({ timeout: 60_000 });
    await tun(seite);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 8).join('\n        ')}\n        ${meldungen.slice(0, 5).join('\n        ').slice(0, 1500)}`);
  }
  await seite.screenshot({ path: `test-results/editor-${titel.replace(/\W+/g, '_')}.png` }).catch(() => {});
  await kontext.close();
}
const enthaelt = (ist, soll) => {
  if (!ist.includes(soll)) throw new Error(`„${soll}“ fehlt in: ${ist.slice(0, 600)}`);
};
const zelle = (seite, n) => seite.locator('.jp-Notebook .jp-CodeCell').nth(n);
const code = (seite, n) => zelle(seite, n).locator('.cm-content');
const bank = seite => seite.locator('#binf-werkbank');
const ausfuehren = async (seite, n) => {
  await code(seite, n).click();
  await seite.keyboard.press('Control+Enter');
  await zelle(seite, n).locator('.jp-InputPrompt', { hasText: /\[\d+\]/ }).waitFor({ timeout: 45_000 });
};
const ansEnde = async (seite, n) => {
  await code(seite, n).click();
  await seite.keyboard.press('Control+End');
};
/** Mitte eines Wortes im Code, denn CodeMirror zeichnet nicht jedes Wort als eigenes Element. */
const wort = async (seite, n, text) => {
  const [x, y] = await code(seite, n).evaluate((e, text) => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const i = w.currentNode.data.indexOf(text);
      if (i >= 0) {
        const r = document.createRange();
        r.setStart(w.currentNode, i);
        r.setEnd(w.currentNode, i + text.length);
        const b = r.getBoundingClientRect();
        return [b.x + b.width / 2, b.y + b.height / 2];
      }
    }
    return [0, 0];
  }, text);
  return { hover: () => seite.mouse.move(x, y, { steps: 5 }), click: () => seite.mouse.click(x, y) };
};
const vorschlaege = seite => seite.locator('.jp-Completer:not(.lm-mod-hidden) .jp-Completer-match');
const lage = async (seite, text) => bank(seite).locator('.binf-lage', { hasText: text }).waitFor({ timeout: 15_000 });

// Jede Prüfung ist ein eigener Eintrag, drei laufen gleichzeitig. Mehr überlasten den Rechner.
[
  pruefe('Vorschläge ohne ausgeführten Code', async seite => {
    await ansEnde(seite, 4);
    await seite.keyboard.type('pd.read_cs', { delay: 60 });
    await vorschlaege(seite).getByText('read_csv', { exact: true }).waitFor({ timeout: 30_000 });
    await seite.locator('.jp-Completer-docpanel .binf-doku').waitFor();
    await seite.waitForTimeout(300);
    await seite.screenshot({ path: 'test-results/editor-vorschlag.png' });
    await seite.keyboard.press('Enter');
    enthaelt(await code(seite, 4).innerText(), 'pd.read_csv');
    await seite.keyboard.type('(');
    await seite.locator('.binf-signatur b', { hasText: 'filepath' }).waitFor({ timeout: 10_000 });
    await seite.screenshot({ path: 'test-results/editor-signatur.png' });
  }),
  pruefe('Enter beendet die Zeile, wenn alles getippt ist', async seite => {
    await ansEnde(seite, 4);
    await seite.keyboard.type('i = 5', { delay: 60 });
    await seite.keyboard.press('Enter');
    await seite.keyboard.type('pass', { delay: 60 });
    await seite.waitForTimeout(1500);
    await seite.keyboard.press('Enter');
    await seite.keyboard.type('i', { delay: 60 });
    await seite.keyboard.press('Escape');
    const text = await code(seite, 4).innerText();
    if (text !== 'i = 5\npass\ni') throw new Error(JSON.stringify(text));
  }),
  pruefe('Hinweise, Erklärung und Aufräumen', async seite => {
    await seite.locator('.cm-lintRange-error', { hasText: 'summme' }).waitFor({ timeout: 30_000 });
    await seite.locator('.cm-lintRange-error', { hasText: 'summme' }).hover();
    await seite.locator('.cm-diagnostic', { hasText: 'gibt es noch nicht' }).waitFor();
    await seite.screenshot({ path: 'test-results/editor-hinweis.png' });
    await seite.mouse.move(5, 5);
    await (await wort(seite, 1, 'flaeche')).hover();
    await seite.locator('.binf-doku', { hasText: 'Fläche eines Rechtecks' }).waitFor({ timeout: 10_000 });
    await seite.getByRole('button', { name: 'Code aufräumen' }).click();
    await code(seite, 3).filter({ hasText: 'x = [1, 2, 3]' }).waitFor({ timeout: 20_000 });
  }),
  pruefe('Umbenennen und Springen', async seite => {
    await seite.locator('.cm-lintRange-error').first().waitFor({ timeout: 30_000 });
    await (await wort(seite, 1, 'flaeche')).click();
    await seite.keyboard.press('F2');
    await seite.locator('.jp-Dialog input').fill('rechteck');
    await seite.keyboard.press('Enter');
    await code(seite, 0).filter({ hasText: 'def rechteck' }).waitFor({ timeout: 10_000 });
    enthaelt(await code(seite, 1).innerText(), 'rechteck(i, 2)');
    await seite.keyboard.down('Control');
    await (await wort(seite, 1, 'rechteck')).click();
    await seite.keyboard.up('Control');
    await seite.waitForTimeout(500);
    await seite.keyboard.type('neu');
    enthaelt(await code(seite, 0).innerText(), 'def neu(');
  }),
  pruefe('Spaltennamen aus laufendem Python und Variablenliste', async seite => {
    await ausfuehren(seite, 0);
    await ausfuehren(seite, 2);
    await seite.locator('.jp-SideBar [title="Variablen und Debugger"], .lm-TabBar-tab[title="Variablen und Debugger"]').first().click();
    await bank(seite).getByText('2 Zeilen × 2 Spalten: laenge, breite').waitFor({ timeout: 10_000 });
    await ansEnde(seite, 4);
    await seite.keyboard.type("df['", { delay: 100 });
    await vorschlaege(seite).getByText('laenge').waitFor({ timeout: 10_000 });
  }),
  pruefe('input() beim Debuggen und Neustart von Python', async seite => {
    await ausfuehren(seite, 0);
    await ansEnde(seite, 4);
    await seite.keyboard.insertText('name = input("Name: ")\nprint("Hallo", name)');
    await seite.keyboard.press('Escape');
    await code(seite, 4).click();
    await seite.getByRole('button', { name: 'Debuggen', exact: true }).click();
    await lage(seite, 'kommt Zeile 1');
    await seite.keyboard.press('F10');
    await seite.locator('input.jp-Stdin-input').fill('Ada');
    await seite.locator('input.jp-Stdin-input').press('Enter');
    await lage(seite, 'kommt Zeile 2');
    enthaelt(await bank(seite).innerText(), "'Ada'");
    // Mitten im Debuggen neu starten
    await seite.locator('.jp-Toolbar [data-jp-item-name="restart"]').click();
    await seite.locator('.jp-Dialog button.jp-mod-accept').click();
    await bank(seite).getByText('Führ eine Zelle aus').waitFor();
    await ausfuehren(seite, 0);
    await code(seite, 4).click();
    await seite.getByRole('button', { name: 'Debuggen', exact: true }).click();
    await lage(seite, 'kommt Zeile 1');
  }),
  pruefe('Eigene Python-Datei', async seite => {
    await seite.locator('.jp-DirListing-content').click({ button: 'right', position: { x: 60, y: 300 } });
    await seite.locator('.lm-Menu-itemLabel', { hasText: /Neue Datei/ }).click();
    await seite.locator('.jp-DirListing-editor').fill('hilfe.py');
    await seite.keyboard.press('Enter');
    await seite.locator('.jp-DirListing-item', { hasText: 'hilfe.py' }).dblclick();
    await seite.locator('.jp-FileEditor .cm-content').click();
    await seite.keyboard.insertText('def halbe(x):\n    """Halbiert x."""\n    return x / 2\n');
    await seite.keyboard.press('Control+s');
    await seite.waitForTimeout(1000);
    await seite.locator('.lm-TabBar-tab', { hasText: 'Editor.ipynb' }).click();
    await ansEnde(seite, 4);
    await seite.keyboard.insertText('import hilfe\n');
    await seite.keyboard.type('hilfe.ha', { delay: 80 });
    await vorschlaege(seite).filter({ hasText: 'halbe' }).waitFor();
  }),
  ...['lab', 'notebooks'].map(app => pruefe(`Debugger in ${app}`, async seite => {
    await ausfuehren(seite, 0);
    await code(seite, 1).click();
    await seite.getByRole('button', { name: 'Debuggen', exact: true }).click();
    await lage(seite, 'kommt Zeile 1');
    await seite.keyboard.press('Enter');
    await lage(seite, 'kommt Zeile 2');
    await seite.keyboard.press('F10');
    await lage(seite, 'kommt Zeile 3');
    await seite.keyboard.press('F11');
    await lage(seite, 'kommt Zeile 5');
    enthaelt(await bank(seite).locator('.binf-kette').innerText(), 'flaeche()');
    await bank(seite).locator('.binf-ausdruck input').fill('b + h * 10');
    await seite.keyboard.press('Enter');
    await bank(seite).locator('.binf-antwort', { hasText: '20' }).waitFor();
    if (await zelle(seite, 0).locator('.binf-zeile').count() !== 1) throw new Error('Zeile in der Funktion nicht markiert');
    await seite.screenshot({ path: `test-results/editor-debugger-${app}.png` });
    await seite.keyboard.press('Shift+F11');
    await lage(seite, 'kommt Zeile 4');
    enthaelt(await bank(seite).innerText(), 'flaeche() hat zurückgegeben: 0');
    await bank(seite).getByText('Zurückblättern').click();
    await lage(seite, 'Rückblick');
    await bank(seite).getByText('Vor ▶').click();
    // Haltepunkt in Zeile 5 setzen, während das Programm steht
    await zelle(seite, 1).locator('.binf-punkte .cm-gutterElement').nth(5).click();
    await seite.keyboard.press('F8');
    await lage(seite, 'kommt Zeile 5');
    enthaelt(await bank(seite).innerText(), 'summe');
    await seite.keyboard.press('F8');
    await zelle(seite, 1).locator('.jp-OutputArea', { hasText: 'Summe 6' }).waitFor({ timeout: 10_000 });
    if (await seite.locator('.jp-Stdin').count()) throw new Error('Eingabefeld des Debuggers ist sichtbar');
    // Fehler und Abbruch
    await code(seite, 3).click();
    await seite.getByRole('button', { name: 'Debuggen', exact: true }).click();
    await lage(seite, 'kommt Zeile 1');
    await seite.keyboard.press('F8');
    await lage(seite, 'NameError');
    await seite.keyboard.press('Shift+F8');
    await zelle(seite, 3).locator('.jp-OutputArea', { hasText: 'Debuggen beendet' }).waitFor({ timeout: 10_000 });
    await ausfuehren(seite, 2);
  }, app))
];
await Promise.all([1, 2, 3].map(async () => {
  while (warteschlange.length) await pruefen(...warteschlange.shift());
}));

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
