// Prüft die Block-Ansicht im echten Browser: node tests/bloecke.spec.mjs [chromium|firefox|webkit] [Teil des Titels]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', nur = ''] = process.argv.slice(2);
const wurzel = resolve('dist');
const NOTEBOOK = readFileSync('tests/material/Bloecke.ipynb');
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  // Das Testnotebook liegt nicht in der Seite, sondern kommt nur hier dazu.
  if (pfad === '/files/Bloecke.ipynb') return antwort.end(NOTEBOOK);
  if (pfad === '/api/contents/all.json') {
    const liste = JSON.parse(readFileSync(join(wurzel, pfad)));
    liste.content.push({ ...liste.content.find(e => e.type === 'notebook'), name: 'Bloecke.ipynb', path: 'Bloecke.ipynb', size: NOTEBOOK.length });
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
async function pruefen(titel, tun, geraet = {}) {
  if (nur && !titel.includes(nur)) return;
  const start = Date.now();
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, locale: 'de-DE', ...geraet });
  const seite = await kontext.newPage();
  seite.setDefaultTimeout(20_000);
  const meldungen = [];
  seite.on('pageerror', e => meldungen.push(String(e)));
  seite.on('console', m => m.type() === 'error' && meldungen.push(m.text()));
  try {
    await seite.goto(`${basis}/lab/index.html?path=Bloecke.ipynb&ansicht=${geraet.ansicht ?? 'experte'}`);
    await zelle(seite, 0).waitFor({ timeout: 60_000 });
    await tun(seite);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 8).join('\n        ')}\n        ${meldungen.slice(0, 5).join('\n        ').slice(0, 1500)}`);
  }
  await seite.screenshot({ path: `test-results/bloecke-${titel.replace(/\W+/g, '_')}.png` }).catch(() => {});
  await kontext.close();
}
const enthaelt = (ist, soll) => {
  if (!ist.includes(soll)) throw new Error(`„${soll}“ fehlt in: ${ist.slice(0, 600)}`);
};
const zelle = (seite, n) => seite.locator('.jp-Notebook .jp-CodeCell').nth(n);
const code = (seite, n) => zelle(seite, n).locator('.cm-content');
const text = async (seite, n) => {
  await zelle(seite, n).locator('.cm-line').first().waitFor(); // Zellen erscheinen erst nach und nach
  return zelle(seite, n).locator('.cm-line').evaluateAll(l => l.map(e => e.textContent).join('\n'));
};
const block = (seite, n, t) => zelle(seite, n).locator('.blocklyBlockCanvas .blocklyText', { hasText: t }).first();
const meldung = (seite, n) => zelle(seite, n).locator('.binf-bl-meldung').innerText();
const kopf = (seite, n, name) => zelle(seite, n).getByRole('button', { name, exact: true });
const oeffnen = async (seite, n) => {
  await zelle(seite, n).locator('.cm-content').click();
  await seite.locator('.jp-Toolbar-item[data-jp-item-name=bloecke]').click();
  await zelle(seite, n).locator('.blocklySvg .blocklyText', { hasText: 'Start' }).waitFor();
};
const gleich = (ist, soll) => {
  if (ist !== soll) throw new Error(`Erwartet:\n${soll}\nerhalten:\n${ist}`);
};
/** Wartet, bis der Code etwas enthält oder nicht mehr enthält. */
const bis = async (seite, n, soll, da = true) => {
  for (let i = 0; i < 40; i++) {
    if ((await text(seite, n)).includes(soll) === da) return;
    await seite.waitForTimeout(100);
  }
  throw new Error(`„${soll}“ ${da ? 'fehlt in' : 'steht noch in'}:\n${await text(seite, n)}`);
};
/** Zieht einen Block aus der Leiste und lässt ihn unter dem Block mit dem Text `ziel` los. */
const ziehen = async (seite, n, gruppe, muster, ziel, dx = 0, dy = 0) => {
  await zelle(seite, n).locator('.blocklyToolboxCategory', { hasText: gruppe }).click();
  const von = await zelle(seite, n).locator('.blocklyFlyout .blocklyText', { hasText: muster }).first().boundingBox();
  const nach = await block(seite, n, ziel).boundingBox();
  await seite.mouse.move(von.x + 5, von.y + 5);
  await seite.mouse.down();
  await seite.mouse.move(nach.x + dx, nach.y + 60 + dy, { steps: 10 });
  await seite.mouse.move(nach.x + dx + 5, nach.y + 35 + dy, { steps: 5 });
  await seite.mouse.up();
};

[
  pruefe('Blöcke ändern den Code', async seite => {
    const vorher = await text(seite, 0);
    await oeffnen(seite, 0);
    await seite.waitForTimeout(400);
    gleich(await text(seite, 0), vorher);
    await block(seite, 0, /^10$/).click();
    await seite.keyboard.type('15,5');
    await seite.keyboard.press('Enter');
    await bis(seite, 0, 'flaeche > 15.5:');
    gleich(await text(seite, 0), vorher.replace('> 10', '> 15.5'));
    await ziehen(seite, 0, 'Ausgabe', /gib.aus/, /Text.mit/, -58);
    await bis(seite, 0, 'print("Hallo")');
    gleich(await text(seite, 0), vorher.replace('> 10', '> 15.5') + '\nprint("Hallo")');
    await seite.screenshot({ path: 'test-results/bloecke-gezogen.png' });
    await kopf(seite, 0, 'Rückgängig').click();
    await bis(seite, 0, 'Hallo', false);
    await block(seite, 0, 'Start').click();
    await seite.keyboard.press('Control+Enter');
    await zelle(seite, 0).locator('.jp-OutputArea-output', { hasText: 'Summe: 20' }).waitFor({ timeout: 45_000 });
  }),
  pruefe('Getippter Code ändert die Blöcke', async seite => {
    await oeffnen(seite, 0);
    await zelle(seite, 0).locator('.cm-content').click();
    await seite.keyboard.press('Control+Home');
    await seite.keyboard.type('neu = 7\n');
    await block(seite, 0, /^neu$/).waitFor();
    await seite.keyboard.type('if (');
    await zelle(seite, 0).locator('.binf-bl-meldung', { hasText: 'Schreibfehler' }).waitFor();
    for (let i = 0; i < 4; i++) await seite.keyboard.press('Control+z');
    await zelle(seite, 0).locator('.binf-bl-meldung', { hasText: 'Klick auf' }).waitFor();
    // Tasten in den Blöcken dürfen weder das Notebook noch den Code treffen.
    await block(seite, 0, 'ändere').click();
    gleich((await zelle(seite, 0).locator('.binf-block-zeile').allTextContents()).join(), '        summe += flaeche');
    await seite.keyboard.press('Delete');
    await bis(seite, 0, 'summe += flaeche', false);
    const danach = await text(seite, 0);
    const zellen = await seite.locator('.jp-Notebook .jp-Cell').count();
    for (const taste of ['b', 'd', 'd', 'a']) await seite.keyboard.press(taste);
    await seite.waitForTimeout(300);
    gleich(await text(seite, 0), danach);
    gleich(await seite.locator('.jp-Notebook .jp-Cell').count(), zellen);
    // Playwrights WebKit gibt sich als Mac aus, dort macht Blockly mit der Befehlstaste rückgängig.
    for (let i = 0; i < 5; i++) await seite.keyboard.press(name === 'webkit' ? 'Meta+z' : 'Control+z');
    await bis(seite, 0, 'summe += flaeche');
  }),
  pruefe('Aus leerer Zelle bauen, erweitern und wieder öffnen', async seite => {
    await oeffnen(seite, 1);
    await seite.waitForTimeout(300);
    await ziehen(seite, 1, 'Wenn', /^wenn$/, 'Start', -5, 5);
    await bis(seite, 1, 'if x > 0:\n    pass');
    const plus = await zelle(seite, 1).locator('.blocklyBlockCanvas .blocklyImageField image').evaluateAll(
      bilder => bilder.map(b => b.getBoundingClientRect().toJSON()).find(b => b.width)
    );
    await seite.mouse.click(plus.x + plus.width / 2, plus.y + plus.height / 2);
    await bis(seite, 1, 'elif ...:');
    enthaelt(await meldung(seite, 1), 'Lücke');
    await kopf(seite, 1, 'Rückgängig').click();
    await bis(seite, 1, 'elif', false);
    // Ein loser Block läuft nicht mit, geht aber auch nicht verloren.
    await ziehen(seite, 1, 'Variablen', /^setze$/, 'Start', 230, 40);
    await zelle(seite, 1).locator('.binf-bl-meldung', { hasText: 'hängt noch nicht' }).waitFor();
    gleich(await text(seite, 1), 'if x > 0:\n    pass');
    await seite.screenshot({ path: 'test-results/bloecke-lose.png' });
    await kopf(seite, 1, 'Nur Python').click();
    await zelle(seite, 1).locator('.binf-bl').waitFor({ state: 'detached' });
    await oeffnen(seite, 1);
    await block(seite, 1, /^setze$/).waitFor();
    await kopf(seite, 1, 'Nur Blöcke').click();
    if (await zelle(seite, 1).locator('.cm-content').isVisible()) throw new Error('Der Python-Code ist noch zu sehen.');
    await seite.keyboard.press('Control+s');
    await seite.locator('.jp-Notebook').waitFor();
    await seite.getByRole('button', { name: /speichern/i }).first().click();
    await seite.waitForTimeout(1500);
    await seite.reload();
    await zelle(seite, 1).locator('.blocklySvg .blocklyText', { hasText: /^setze$/ }).first().waitFor({ timeout: 30_000 });
  }),
  pruefe('Python ohne eigenen Block bleibt wörtlich', async seite => {
    const vorher = await text(seite, 3);
    await oeffnen(seite, 3);
    await block(seite, 3, 'matplotlib').waitFor();
    await block(seite, 3, /^3$/).click();
    await seite.keyboard.type('4');
    await seite.keyboard.press('Enter');
    await bis(seite, 3, 'f(4)');
    gleich(await text(seite, 3), vorher.replace('f(3)', 'f(4)'));
  }),
  pruefe('Einfache Ansicht und Startkarte', async seite => {
    await zelle(seite, 0).locator('.cm-content').click();
    await seite.locator('.binf-notebookleiste').getByRole('button', { name: 'Blöcke' }).click();
    await block(seite, 0, 'Start').waitFor();
    await seite.waitForTimeout(600);
    await seite.screenshot({ path: 'test-results/bloecke-einfach.png' });
    // Ohne Notebook öffnet die Startkarte ein neues mit Blöcken.
    await seite.locator('.lm-TabBar-tabCloseIcon').first().click();
    const verwerfen = seite.locator('.jp-Dialog-button', { hasText: 'Verwerfen' });
    await verwerfen.or(seite.locator('.binf-start')).first().waitFor();
    if (await verwerfen.isVisible()) await verwerfen.click();
    await seite.locator('.binf-start').getByText('Mit Blöcken programmieren').click();
    await block(seite, 0, 'Start').waitFor();
    enthaelt(await meldung(seite, 0), 'Zieh Blöcke');
    await seite.waitForTimeout(600);
    await seite.screenshot({ path: 'test-results/bloecke-startkarte.png' });
  }, { ansicht: 'einfach' }),
  pruefe('Debugger zeigt den Block', async seite => {
    await oeffnen(seite, 0);
    await zelle(seite, 0).locator('.jp-InputPrompt').click();
    // Gleich nach dem Öffnen: Der Debugger wartet selbst, bis Python bereit ist.
    await seite.getByRole('button', { name: 'Debuggen' }).click();
    await seite.locator('.binf-lage', { hasText: 'Zeile' }).waitFor({ timeout: 45_000 });
    for (let i = 0; i < 2; i++) {
      await seite.locator('[data-tun=drueber]').click();
      await seite.waitForTimeout(700);
    }
    await zelle(seite, 0).locator('.fuer.blocklyHighlighted').waitFor();
    await seite.screenshot({ path: 'test-results/bloecke-debugger.png' });
  }),
  name === 'chromium' && pruefe('Handy mit Touch', async seite => {
    await zelle(seite, 1).locator('.cm-content').tap();
    await seite.locator('.binf-notebookleiste').getByRole('button', { name: 'Blöcke' }).tap();
    await zelle(seite, 1).locator('.blocklySvg .blocklyText', { hasText: 'Start' }).waitFor();
    await seite.waitForTimeout(400);
    await seite.screenshot({ path: 'test-results/bloecke-handy.png' });
    await zelle(seite, 1).locator('.blocklyToolboxCategory', { hasText: 'Ausgabe' }).tap();
    await seite.waitForTimeout(400);
    await seite.screenshot({ path: 'test-results/bloecke-handy-leiste.png' });
    const von = await zelle(seite, 1).locator('.blocklyFlyout .blocklyText', { hasText: /gib.aus/ }).first().boundingBox();
    const nach = await block(seite, 1, 'Start').boundingBox();
    const c = await seite.context().newCDPSession(seite);
    const finger = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await finger('touchStart', von.x + 6, von.y + 6);
    for (let i = 1; i <= 12; i++) await finger('touchMove', von.x + ((nach.x + 5 - von.x) * i) / 12, von.y + ((nach.y + 40 - von.y) * i) / 12);
    await finger('touchEnd');
    await bis(seite, 1, 'print("Hallo")');
    await seite.waitForTimeout(400);
    await seite.screenshot({ path: 'test-results/bloecke-handy-fertig.png' });
  }, { ansicht: 'einfach', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })
];
await Promise.all([1, 2, 3].map(async () => {
  while (warteschlange.length) await pruefen(...warteschlange.shift());
}));
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
