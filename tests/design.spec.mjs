// Prüft helles und dunkles Design, Kontrast und Tastatur: node tests/design.spec.mjs [chromium|firefox|webkit] [dist]
import { createServer } from 'node:http';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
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
const adresse = `http://localhost:${server.address().port}`;
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');

const browser = await playwright[name].launch();
let fehler = 0;
const pruefe = async (titel, geraet, tun) => {
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: { width: 1366, height: 768 }, colorScheme: geraet });
  const seite = await kontext.newPage();
  const abstuerze = [];
  seite.on('pageerror', e => abstuerze.push(e.message));
  try {
    await tun(seite);
    gleich(abstuerze.join('\n'), '', 'Fehler auf der Seite');
    console.log(`ok      ${titel}`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 12).join('\n        ')}`);
  }
  await kontext.close();
};
const gleich = (ist, soll, was) => {
  if (ist !== soll) throw new Error(`${was}: ${ist} statt ${soll}`);
};
const design = seite => seite.evaluate(() => document.documentElement.dataset.design);
const wartenAuf = (seite, soll) => seite.waitForFunction(
  s => document.documentElement.dataset.design === s && document.body.dataset.jpThemeLight === String(s === 'hell'), soll, { timeout: 15_000 });
const lesbar = async (seite, wo) => {
  await seite.waitForTimeout(400);
  await seite.screenshot(); // WebKit ohne Fenster rechnet manche Farben erst beim Zeichnen aus
  await seite.evaluate(kontrast);
  const { n, aus } = await seite.evaluate(() => window.kontrast());
  // Die Nummer der gewählten Zelle ist absichtlich unsichtbar, dort steht der Startknopf.
  const blass = Object.entries(aus).filter(([wer]) => !wer.includes('jp-InputPrompt'));
  if (!n) throw new Error(`${wo}: kein Text gefunden`);
  if (blass.length) throw new Error(`${wo}: zu blass\n${blass.map(b => b.join(' ')).join('\n')}`);
};

for (const [geraet, soll] of [['light', 'hell'], ['dark', 'dunkel']]) {
  await pruefe(`${soll}: Farben des Geräts gelten, alle Texte sind lesbar`, geraet, async seite => {
    await seite.goto(`${adresse}/index.html`);
    gleich(await design(seite), soll, 'Startseite');
    await lesbar(seite, 'Startseite');
    for (const datei of ['moodle', 'installieren', 'impressum', 'datenschutz', 'lizenzen']) {
      await seite.goto(`${adresse}/${datei}.html`);
      gleich(await design(seite), soll, datei);
      await lesbar(seite, datei);
    }
    await seite.goto(`${adresse}/lab/index.html`);
    await seite.locator('.binf-start button').first().waitFor({ timeout: 60_000 });
    await wartenAuf(seite, soll);
    await lesbar(seite, 'Start');
    await seite.locator('.binf-start button', { hasText: 'Einführung' }).click();
    await seite.locator('.jp-Notebook .jp-CodeCell').first().waitFor();
    await lesbar(seite, 'Notebook');
    await seite.locator('#binf-seiten button', { hasText: 'Fragen' }).click();
    await lesbar(seite, 'KI fragen');
    await seite.locator('#binf-ki-leiste [data-modus=ueben]').click();
    await seite.locator('#binf-ki-leiste .binf-ki-ja:enabled').waitFor();
    await lesbar(seite, 'Üben');
    await seite.locator('#binf-seiten button', { hasText: 'Variablen' }).click();
    await lesbar(seite, 'Variablen');
    await seite.locator('#binf-seiten button', { hasText: 'Hilfe' }).click();
    await lesbar(seite, 'Hilfe');
    await seite.locator('.binf-notebookleiste button', { hasText: 'Blöcke' }).click();
    await seite.locator('.binf-bl').first().waitFor();
    await lesbar(seite, 'Blöcke');
    await seite.locator('#binf-mehr').click();
    await lesbar(seite, 'Menü');
    await seite.locator('.lm-Menu-item', { hasText: 'Neue SQL-Datei' }).click();
    await seite.locator('.binf-sql-start button', { hasText: 'Beispiel' }).click();
    await seite.locator('.binf-sql-liste strong').first().waitFor();
    await lesbar(seite, 'SQL');
    await seite.locator('.binf-sql-reiter button', { hasText: 'Beziehungen' }).click();
    await lesbar(seite, 'Beziehungen');
    // Fehlermeldungen von Python sind für Anfänger das Wichtigste.
    await seite.locator('#binf-einfach-links button', { hasText: 'Neues Notebook' }).click();
    const zelle = seite.locator('.jp-Notebook:visible .jp-CodeCell').first();
    await zelle.locator('.cm-content').click();
    await seite.keyboard.insertText('laenge = 5\nlaenge / 0');
    await seite.keyboard.press('Shift+Enter');
    await zelle.locator('.ansi-red-fg').first().waitFor({ timeout: 60_000 });
    await zelle.locator('.binf-erklaerung').waitFor();
    await lesbar(seite, 'Fehlermeldung');
    await seite.locator('#binf-umschalter').click();
    await lesbar(seite, 'Expertenansicht');
  });
}

await pruefe('Umschalten mit der Tastatur bleibt nach dem Neuladen und gilt auf der Startseite', 'light', async seite => {
  await seite.goto(`${adresse}/lab/index.html`);
  await seite.locator('.binf-start button').first().waitFor({ timeout: 60_000 });
  await wartenAuf(seite, 'hell');
  await seite.locator('#binf-design button').focus();
  await seite.keyboard.press('Enter');
  await wartenAuf(seite, 'dunkel');
  gleich(await seite.locator('#binf-design button').innerText(), 'Hell', 'Beschriftung');
  await seite.reload();
  await seite.locator('.binf-start button').first().waitFor({ timeout: 60_000 });
  await wartenAuf(seite, 'dunkel');
  await seite.goto(`${adresse}/index.html`);
  gleich(await design(seite), 'dunkel', 'Startseite');
  await seite.locator('button.design').click();
  gleich(await design(seite), 'hell', 'Startseite nach dem Klick');
  await seite.goto(`${adresse}/lab/index.html`);
  await wartenAuf(seite, 'hell');
});

await pruefe('Der Fokus ist auf jedem Knopf der Kopfzeile zu sehen und kehrt aus dem Menü zurück', 'light', async seite => {
  await seite.goto(`${adresse}/lab/index.html`);
  await seite.locator('.binf-start button').first().waitFor({ timeout: 60_000 });
  await seite.waitForTimeout(1000);
  await seite.locator('#binf-marke').focus();
  await seite.keyboard.press('Shift');
  for (const k of await seite.locator('#jp-top-panel button:visible').all()) {
    await k.focus();
    const ring = await k.evaluate(e => getComputedStyle(e).outlineStyle);
    if (ring === 'none') throw new Error(`kein Rahmen: ${await k.innerText()}`);
  }
  await seite.locator('#binf-mehr').focus();
  await seite.keyboard.press('Enter');
  await seite.locator('.lm-Menu').waitFor();
  await seite.keyboard.press('Escape');
  await seite.waitForFunction(() => document.activeElement?.id === 'binf-mehr', null, { timeout: 3000 });
});

await browser.close();
server.close();
console.log(fehler ? `${fehler} Fehler` : 'Alles in Ordnung');
process.exit(fehler ? 1 : 0);
