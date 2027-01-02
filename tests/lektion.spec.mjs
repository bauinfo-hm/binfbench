// Prüft Lektionen im Browser: node tests/lektion.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { readFileSync, createReadStream, mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

import { lesen, ohneNotizen, zusammenbauen } from '../extensions/lektion/src/format.ts';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const pfad = decodeURIComponent(new URL(anfrage.url, 'http://x').pathname);
  const datei = normalize(join(wurzel, pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  if (pfad === '/jupyter-lite.json') {
    const text = JSON.parse(readFileSync(datei, 'utf8'));
    text['jupyter-config-data'].exposeAppInBrowser = true;
    return antwort.end(JSON.stringify(text));
  }
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
mkdirSync('test-results', { recursive: true });

const material = datei => readFileSync(new URL(`material/lektion/${datei}`, import.meta.url), 'utf8');
const NOTEBOOK = '04_python_funktionen.ipynb';
const LEKTION = '04_python_funktionen.lektion';
// Was Studierende bekommen: nur ein Notebook
const SELBST = '04_python_funktionen_selbststudium.ipynb';
const selbst = JSON.stringify(zusammenbauen(ohneNotizen(lesen(material(LEKTION))), JSON.parse(material(NOTEBOOK)), () => crypto.randomUUID().slice(0, 13)));
// Nur „Bildschirme“ läuft mit nachgestellten Bildschirmen, dafür braucht der Browser andere Startwerte.
const mehrere = nur === 'Bildschirme' && name === 'chromium';
const browser = await playwright[name].launch(mehrere ? { args: ['--screen-info={0,0 1440x900 label=Laptop}{1440,0 1920x1080 label=Beamer}{-1280,0 1280x1024 label=Zusatz}'] } : {});
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};

const pruefe = async (titel, tun, { leer = false, ohneLektion = false, dozent = false, ...optionen } = {}) => {
  if (!titel.includes(nur) || mehrere !== titel.startsWith('Bildschirme')) return;
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, deviceScaleFactor: process.env.BILDER ? 2 : 1, serviceWorkers: 'block', colorScheme: process.env.DUNKEL ? 'dark' : 'light', ...optionen, ...(mehrere ? { viewport: null, deviceScaleFactor: undefined } : {}) });
  // Der Live-Dienst hat eigene Tests, hier ist er nicht erreichbar.
  await kontext.route('https://bench.bauinformatik.de/**', r => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
  const seite = await kontext.newPage();
  const start = Date.now();
  const kaputt = [];
  try {
    await seite.goto(`${basis}/lab/index.html${dozent ? '?modus=dozent' : ''}`);
    await seite.waitForFunction(() => window.jupyterapp?.shell.widgets('main').next().value, null, { timeout: 60_000 });
    await seite.evaluate(async dateien => {
      const c = window.jupyterapp.serviceManager.contents;
      for (const [path, content] of dateien) {
        await c.save(path, path.endsWith('.ipynb') ? { type: 'notebook', format: 'json', content: JSON.parse(content), path, name: path } : { type: 'file', format: 'text', content, path, name: path });
      }
    }, leer ? [] : dozent ? [[NOTEBOOK, material(NOTEBOOK)], ...(ohneLektion ? [] : [[LEKTION, material(LEKTION)]])] : [[SELBST, selbst]]);
    // JupyterLab selbst meldet beim Start Fehler ohne Text, WebKit dort manchmal auch ein fehlendes Element.
    await seite.waitForFunction(() => window.jupyterapp.restored.then(() => true));
    // Schließt man ein Notebook, das JupyterLab gerade noch aufbaut, meldet JupyterLab selbst „insertWidget“.
    seite.on('pageerror', e => !/^\[?undefined\]?$/.test(e?.message) && !(/insertWidget/.test(e?.message) && /_updateForDeferMode/.test(e?.stack)) && (kaputt.push(String(e?.message)), process.env.LAUT && console.log(titel.slice(0, 12), Date.now() - start, e)));
    await tun(seite, kontext);
    wahr(!kaputt.length, `Fehler auf der Seite: ${kaputt.join(' | ')}`);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 20).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/lektion-${name}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
const oeffnen = (seite, path) => seite.evaluate(p => window.jupyterapp.commands.execute('docmanager:open', { path: p }), path).catch(() => {});
const bild = async (seite, was) => process.env.BILDER && seite.screenshot({ path: `${process.env.BILDER}/${was}.png` });
/** Text hat in jedem Design genug Kontrast. Das dunkle prüft man mit DUNKEL=1. */
const lesbar = async (seite, wo) => {
  await seite.waitForTimeout(300);
  await seite.evaluate(readFileSync(new URL('kontrast.js', import.meta.url), 'utf8'));
  const blass = Object.entries(await seite.evaluate(() => window.kontrast().aus)).filter(([wer]) => !wer.includes('jp-InputPrompt'));
  wahr(!blass.length, `${wo}: zu blass\n${blass.map(b => b.join(' ')).join('\n')}`);
};
const fuss = seite => seite.locator('.binf-lektion-fuss');
const weiter = async seite => {
  await seite.locator('.binf-lektion-fuss [data-tun=weiter]:enabled').click();
};
const springe = (seite, nr) => seite.getByLabel('Zu einem Schritt springen').selectOption(String(nr - 1));
const sichtbar = seite => seite.locator('.jp-NotebookPanel:visible .jp-Cell:visible').allInnerTexts().then(t => t.join('\n'));
/** Startet die Vorführung und liefert das Fenster für den Beamer. Nur Chromium fragt nach den Bildschirmen. */
const vorfuehren = async (seite, kontext, knopf) => {
  const fenster = kontext.waitForEvent('page', { timeout: 40_000 });
  await knopf.click();
  if (name === 'chromium') {
    const dialog = seite.locator('.binf-bildschirme-dialog');
    if (!mehrere) await dialog.getByText('meldet nur einen Bildschirm').waitFor({ timeout: 30_000 });
    await dialog.getByRole('button', { name: 'Vorführung starten' }).click();
  }
  return fenster;
};
/** Schreibt in die letzte sichtbare Codezelle. */
const schreibe = async (seite, code) => {
  await seite.locator('.jp-NotebookPanel:visible .jp-CodeCell:visible .cm-content').last().click();
  await seite.keyboard.press('ControlOrMeta+A');
  await seite.keyboard.insertText(code);
};

/** Aufgaben, die auf keinen Bildschirm ganz passen */
const GROSS = {
  format: 'binf-lektion', version: 1, titel: 'Groß', notebook: 'gross.ipynb', schritte: [
    { art: 'gemeinsam', titel: 'Langes Programm', zellen: [], minuten: 5, notiz: 'Erst fragen, dann tippen.', auftrag: '**Aufgabe:** ' + 'Ein Träger trägt mehrere Lasten, und für jede wird das Moment berechnet. '.repeat(8),
      code: ['def momente(l):', ...Array.from({ length: 44 }, (_, i) => `    m${i + 1} = ${i + 1} * l  # Zeile ${i + 2}${i === 20 ? ' mit einem sehr langen Kommentar, der über den rechten Rand hinausgeht und deshalb seitlich gerollt werden muss, ENDE' : ''}`), '    return m44', '', 'for l in range(30):', '    print("Ergebnis", l, momente(l))'].join('\n'),
      luecken: [{ von: 3, bis: 3, text: 'Anfang' }, { von: 24, bis: 24, text: 'Mitte' }, { von: 45, bis: 45, text: 'Ende' }] },
    { art: 'ordnen', titel: 'Viele Zeilen', zellen: [], auftrag: 'Ordne die Zeilen.', code: ['def summe(a, b):', ...'cdefghijklmn'.split('').map((n, i) => `    ${n} = ${i} + a`), '    return n'].join('\n') },
    { art: 'erklaeren', titel: 'Lange Antworten', zellen: [], auftrag: '## Umfrage', frage: 'Welche dieser Aussagen trifft auf dein Programm zu, wenn du es mit mehreren Trägern aufrufst?', antworten: Array.from({ length: 6 }, (_, i) => `Aussage ${i + 1}: ${'Das Programm rechnet jeden Träger einzeln. '.repeat(3)}`) },
    { art: 'werte', titel: 'Lange Tabelle', zellen: [], start: Array.from({ length: 12 }, (_, i) => `a = ${i}`).join('\n'), tabelle: { namen: ['a'], zeilen: Array.from({ length: 12 }, (_, i) => ({ zeile: i + 1, werte: [String(i)] })) } }
  ]
};
const ablegen = (seite, name, lektion) => seite.evaluate(async ([name, text]) => {
  const c = window.jupyterapp.serviceManager.contents;
  await c.save(`${name}.ipynb`, { type: 'notebook', format: 'json', content: { cells: [], metadata: {}, nbformat: 4, nbformat_minor: 5 }, path: `${name}.ipynb`, name: `${name}.ipynb` });
  await c.save(`${name}.lektion`, { type: 'file', format: 'text', content: text, path: `${name}.lektion`, name: `${name}.lektion` });
}, [name, JSON.stringify(lektion)]);

const sqlAblegen = seite => seite.evaluate(async dateien => {
  for (const [path, content] of dateien) await window.jupyterapp.serviceManager.contents.save(path, { type: 'file', format: 'text', content, path, name: path });
}, ['baustelle.sql', 'baustelle.lektion'].map(d => [d, material(d)]));

await Promise.all([
  pruefe('Selbststudium: vorhersagen, springen, prüfen, Lösung, Rückblick', async seite => {
    await oeffnen(seite, SELBST);
    await fuss(seite).getByText('Das kannst du danach').waitFor({ timeout: 30_000 });
    wahr(!(await seite.getByRole('button', { name: /Vorführen|Bearbeiten/ }).count()), 'Studierende sehen den Dozentenmodus');
    wahr(!(await sichtbar(seite)).includes('printHello'), 'Späterer Code ist schon zu sehen');
    await weiter(seite); // Merke
    await fuss(seite).getByText('Merke:').waitFor();
    await weiter(seite);
    await fuss(seite).getByRole('button', { name: /Eine Fehlermeldung/ }).click();
    await bild(seite, 'vorhersagen');
    await weiter(seite);
    await fuss(seite).getByText('Das kam anders heraus').waitFor({ timeout: 90_000 });
    await weiter(seite);
    await seite.locator('.binf-lektion-zeile').waitFor();
    await bild(seite, 'erklaerung');

    // Sprung zur Aufgabe: Vorheriges ist nachgeholt, die Lösung bleibt verborgen.
    await springe(seite, 14);
    wahr(!(await sichtbar(seite)).includes('0.3 * volumen'), 'Lösung ist zu sehen');
    await schreibe(seite, 'def beton_mischung(volumen):\n    return 0,3 * volumen, 0.5 * volumen, 0.2 * volumen');
    await fuss(seite).getByRole('button', { name: 'Prüfen', exact: true }).click();
    await fuss(seite).getByText('0 von 3 Prüfungen stimmen').waitFor({ timeout: 60_000 });
    await schreibe(seite, 'def beton_mischung(volumen):\n    return 0.3 * volumen, 0.5 * volumen, 0.2 * volumen');
    await fuss(seite).getByRole('button', { name: 'Tipp zeigen' }).click();
    await fuss(seite).getByText('Zerlege die Aufgabe').waitFor();
    await fuss(seite).getByRole('button', { name: 'Prüfen', exact: true }).click();
    await fuss(seite).getByText('Alle Prüfungen stimmen').waitFor({ timeout: 60_000 });
    await bild(seite, 'pruefen');
    await fuss(seite).getByRole('button', { name: 'Lösung zeigen' }).click();
    wahr((await sichtbar(seite)).includes('Eine mögliche Lösung'), 'Lösung fehlt');

    await springe(seite, 15);
    await fuss(seite).getByRole('button', { name: 'Prüfen', exact: true }).click();
    await fuss(seite).getByText('Kommazahlen schreibt man in Python mit Punkt').first().waitFor({ timeout: 60_000 });

    // Der Schritt nutzt nichts aus früheren Zellen, aber eigene Einträge bleiben nach dem Neuladen.
    await seite.getByLabel('Zu einem Schritt springen').selectOption({ label: 'Rückblick' });
    await fuss(seite).getByText('Das nimmst du mit').waitFor();
    await fuss(seite).getByRole('button', { name: /Schritt 15/ }).waitFor();
    wahr(!(await fuss(seite).innerText()).includes('Schritt 14:'), 'Gelöste Aufgabe steht noch offen');
    await bild(seite, 'rueckblick');
    await seite.evaluate(() => window.jupyterapp.commands.execute('docmanager:save'));
    await seite.reload();
    await fuss(seite).getByText('Das nimmst du mit').waitFor({ timeout: 60_000 });
  }),

  pruefe('Schrittweise gibt es nur für Python, nicht für SQL', async seite => {
    const schritt = (titel, start) => ({ art: 'nachvollziehen', titel, zellen: [], start });
    await ablegen(seite, 'sql', { format: 'binf-lektion', version: 1, titel: 'SQL', notebook: 'sql.ipynb', schritte: [schritt('Python', 'a = 1'), schritt('SQL', '%%sql\nSELECT 1')] });
    await oeffnen(seite, 'sql.lektion');
    await seite.getByRole('button', { name: 'Ausprobieren' }).click();
    const knopf = fuss(seite).getByRole('button', { name: 'Schrittweise ausführen' });
    await knopf.waitFor();
    await springe(seite, 2);
    await knopf.waitFor({ state: 'detached' });
  }, { dozent: true }),

  pruefe('Vorgeführter Tab ist markiert, der Weg zurück ist ein Klick', async (seite, kontext) => {
    await oeffnen(seite, LEKTION);
    await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    const tab = seite.locator('.lm-TabBar-tab.binf-vorgefuehrt');
    wahr(await tab.count() === 1 && (await tab.innerText()).includes('_vorfuehrung'), 'Der vorgeführte Tab ist nicht markiert');
    await bild(seite, 'tab-vorn');
    const zurueck = seite.getByRole('button', { name: 'Zurück zur Vorführung' });
    wahr(!(await zurueck.count()), 'Hinweis steht da, obwohl die Vorführung vorn liegt');
    await oeffnen(seite, NOTEBOOK);
    await zurueck.waitFor();
    await lesbar(seite, 'Tab der Vorführung');
    await bild(seite, 'tab-dahinter');
    await zurueck.click();
    await zurueck.waitFor({ state: 'detached' });
    wahr(await seite.evaluate(() => window.jupyterapp.shell.currentWidget.context.path.includes('_vorfuehrung')), 'Die Vorführung liegt nicht vorn');
    await seite.locator('#binf-regie').getByRole('button', { name: 'Beenden' }).click();
    await tab.waitFor({ state: 'detached' });
  }, { dozent: true }),

  pruefe('Übungen: Werte eintragen, Zeilen ordnen, Fehler finden', async seite => {
    await oeffnen(seite, SELBST);
    await fuss(seite).waitFor({ timeout: 30_000 });
    const pruefen = fuss(seite).getByRole('button', { name: 'Prüfen', exact: true });
    await springe(seite, 6);
    await fuss(seite).getByText('etwa 3 Minuten').waitFor();
    await fuss(seite).getByLabel('a nach Zeile 5').fill('3');
    await fuss(seite).getByLabel('zahl nach Zeile 1').fill('4');
    await pruefen.click();
    await fuss(seite).getByText('1 von 10 Werten stimmen').waitFor();
    await bild(seite, 'werte');
    await lesbar(seite, 'werte');
    // Eingetragenes bleibt beim Blättern.
    await springe(seite, 7);
    await springe(seite, 6);
    wahr((await fuss(seite).getByLabel('zahl nach Zeile 1').inputValue()) === '4', 'Eingabe ist weg');
    const soll = { 'a nach Zeile 1': '3', 'zahl nach Zeile 1': '3', 'a nach Zeile 2': '3', 'zahl nach Zeile 2': '3', 'ergebnis nach Zeile 2': '6.0', 'a nach Zeile 6': '3', 'b nach Zeile 6': '6', 'a nach Zeile 7': '7', 'b nach Zeile 7': '6' };
    await fuss(seite).getByLabel('a nach Zeile 5').fill('3');
    for (const [feld, wert] of Object.entries(soll)) await fuss(seite).getByLabel(feld).fill(wert);
    await pruefen.click();
    await fuss(seite).getByText('Alle Werte stimmen').waitFor();

    // Ordnen: einmal mit der Tastatur, den Rest mit Ziehen
    await springe(seite, 12);
    const zeilen = fuss(seite).locator('.binf-uebung-zeilen li');
    const texte = async () => (await zeilen.locator('code').allInnerTexts()).map(t => t.trim());
    wahr(!(await sichtbar(seite)).includes('flaeche * dicke'), 'Lösung ist zu sehen');
    await pruefen.click();
    await fuss(seite).getByText(/Womit muss|passt es/).waitFor();
    await bild(seite, 'ordnen');
    await lesbar(seite, 'ordnen');
    const ziel = ['def wand_volumen(laenge, hoehe, dicke):', 'flaeche = laenge * hoehe', 'volumen = flaeche * dicke', 'return volumen', 'beton = wand_volumen(10, 2.5, 0.25)', 'print(beton)'];
    while ((await texte()).indexOf(ziel[0]) > 0) await fuss(seite).getByRole('button', { name: `Nach oben: ${ziel[0]}` }).press('Enter');
    for (let i = 1; i < ziel.length; i++) {
      const von = (await texte()).indexOf(ziel[i]);
      if (von === i) continue;
      const a = await zeilen.nth(von).boundingBox();
      const b = await zeilen.nth(i).boundingBox();
      await seite.mouse.move(a.x + 15, a.y + a.height / 2);
      await seite.mouse.down();
      await seite.mouse.move(b.x + 15, b.y + b.height / 2, { steps: 8 });
      await seite.mouse.move(b.x + 15, b.y + 3);
      await seite.mouse.up();
    }
    wahr((await texte()).join() === ziel.join(), (await texte()).join(' / '));
    await pruefen.click();
    await seite.locator('.jp-OutputArea-output:visible', { hasText: '6.25' }).waitFor({ timeout: 90_000 });
    await fuss(seite).getByText('Geschafft').waitFor();
    await bild(seite, 'geordnet');

    // Fehler finden: mit dem Knopf daneben, mit einem Klick in den Code getroffen, dann verbessern
    await springe(seite, 15);
    await fuss(seite).getByRole('button', { name: 'Zeile 1' }).click();
    await fuss(seite).getByText('In Zeile 1 steckt er nicht').waitFor();
    await seite.locator('.jp-NotebookPanel:visible .jp-CodeCell:visible .cm-line').nth(1).click();
    await fuss(seite).getByText('Genau, der Fehler steckt in').waitFor();
    await bild(seite, 'fehler');
    await lesbar(seite, 'fehler');
    await schreibe(seite, 'def zement(volumen):\n    return 0.3 * volumen');
    await pruefen.click();
    await fuss(seite).getByText('Alle Prüfungen stimmen').waitFor({ timeout: 60_000 });
    await seite.getByLabel('Zu einem Schritt springen').selectOption({ label: 'Rückblick' });
    wahr(!/Schritt (6|12|15):/.test(await fuss(seite).innerText()), 'Geschaffte Übung steht noch offen');
  }),

  pruefe('Lücken: gemeinsam füllen, leeres Skript findet dieselbe Stelle', async (seite, kontext) => {
    await oeffnen(seite, LEKTION);
    const geheim = ['1.25 * volumen', 'locker / ladung', 'return fahrten', 'print(lkw_fahrten'];
    const [weg] = await Promise.all([seite.waitForEvent('download'), seite.getByRole('button', { name: 'Leeres Skript' }).click()]);
    wahr(weg.suggestedFilename() === '04_python_funktionen_skript.ipynb', weg.suggestedFilename());
    const skript = readFileSync(await weg.path(), 'utf8');
    wahr(!geheim.some(g => skript.includes(g)) && !skript.includes('"notiz"') && skript.split('"loesungCode"').length === 2, `Im Skript steht: ${geheim.filter(g => skript.includes(g))}`);

    const beamer = await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    await beamer.setViewportSize({ width: 1600, height: 900 });
    const regie = seite.locator('#binf-regie');
    await regie.getByRole('button', { name: /^13\. / }).click();
    await beamer.getByText('Diese Lücken füllen wir gemeinsam').waitFor();
    await regie.getByText('locker = 1.25 * volumen').waitFor();
    const amBeamer = () => beamer.locator('body').innerText();
    let text = await amBeamer();
    wahr(!geheim.some(g => text.includes(g)), 'Lösung ist auf dem Beamer');

    // Lücke 1 tippt die Lehrperson selbst: Das Getippte ersetzt den Platzhalter.
    await seite.keyboard.press('PageDown');
    await beamer.getByText('Schritt 13, Lücke 1').waitFor();
    await beamer.locator('.binf-lektion-zeile', { hasText: '# Lücke 1' }).waitFor();
    await seite.keyboard.insertText('locker = volumen * 1.25');
    await beamer.locator('.cm-content', { hasText: 'locker = volumen * 1.25' }).waitFor();
    await bild(seite, 'regie-luecke');
    await bild(beamer, 'beamer-luecke');
    await lesbar(seite, 'Lücken');
    // Lücke 2 ohne Umweg, „Weiter“ füllt sie.
    await seite.keyboard.press('PageDown');
    await beamer.getByText('Schritt 13, Lücke 2').waitFor();
    text = await amBeamer();
    wahr(!text.includes('locker / ladung') && !text.includes('1.25 * volumen'), 'Code der Lücke ist zu früh auf dem Beamer');
    await seite.keyboard.press('PageDown');
    await beamer.locator('.cm-content', { hasText: 'fahrten = locker / ladung' }).waitFor();
    wahr(!text.includes('mal 0.25'), 'Erklärung ist auf dem Beamer');
    await regie.getByText('Viele rechnen mal 0.25').waitFor();
    // Lücke 3 angefangen, dann wird die Zeit knapp: Der Knopf ersetzt den Versuch.
    for (const nr of [3, 4]) {
      await seite.keyboard.press('PageDown');
      await beamer.getByText(`Schritt 13, Lücke ${nr}`).waitFor();
      if (nr === 3) await seite.keyboard.insertText('return lad');
      await regie.getByRole('button', { name: `Lücke ${nr} füllen` }).click();
    }
    await beamer.waitForFunction(() => !document.querySelector('.binf-publikum-zellen').innerText.includes('return lad'), null, { timeout: 3000 }); // Der Versuch ist weg
    await seite.keyboard.press('PageDown');
    await beamer.locator('.jp-OutputArea-output', { hasText: '36.0' }).waitFor({ timeout: 90_000 });
    await regie.getByRole('button', { name: 'Beenden' }).click();

    // Noch einmal, diesmal ganz ohne Zeit: alle auf einmal
    await seite.locator('.lm-TabBar-tab', { hasText: LEKTION }).click();
    await seite.locator('.binf-lektion-seite').getByRole('button', { name: 'Vorführen', exact: true }).click();
    const neuer = kontext.waitForEvent('page');
    await seite.getByRole('button', { name: 'Neu beginnen' }).click();
    if (name === 'chromium') await seite.locator('.binf-bildschirme-dialog').getByRole('button', { name: 'Vorführung starten' }).click();
    const zweiter = await neuer;
    await regie.getByRole('button', { name: /^13\. / }).click();
    await regie.getByRole('button', { name: 'Alle füllen' }).click();
    await zweiter.locator('.cm-content', { hasText: 'print(lkw_fahrten(grube))' }).waitFor();
    await seite.keyboard.press('PageDown');
    await zweiter.locator('.jp-OutputArea-output', { hasText: '36.0' }).waitFor({ timeout: 90_000 });
    await regie.getByRole('button', { name: 'Beenden' }).click();

    // Studierende: nur die eine Datei, andere Umgebung ohne Dozentenmodus
    const andere = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, deviceScaleFactor: process.env.BILDER ? 2 : 1, serviceWorkers: 'block' });
    const studi = await andere.newPage();
    await studi.goto(`${basis}/lab/index.html`);
    await studi.waitForFunction(() => window.jupyterapp?.restored.then(() => true), null, { timeout: 60_000 });
    const [wahl] = await Promise.all([studi.waitForEvent('filechooser'), studi.locator('.jp-FileBrowser jp-button:has(svg[data-icon="ui-components:file-upload"])').first().click()]);
    await wahl.setFiles({ name: '04_python_funktionen_skript.ipynb', mimeType: 'application/json', buffer: Buffer.from(skript) });
    await studi.locator('.jp-DirListing-item', { hasText: '_skript' }).dblclick();
    await fuss(studi).waitFor({ timeout: 30_000 });
    await springe(studi, 13);
    await fuss(studi).getByRole('button', { name: 'Lücke 2' }).click();
    await studi.locator('.binf-lektion-zeile', { hasText: '# Lücke 2: Wie viele Ladungen' }).waitFor();
    await studi.keyboard.insertText('fahrten = locker / ladung');
    wahr(/# Lücke 2.*\n\s*fahrten = locker \/ ladung\n/.test((await studi.locator('.jp-CodeCell:visible .cm-line').allInnerTexts()).join('\n')), 'Getipptes ersetzt den Platzhalter nicht');
    wahr(!(await fuss(studi).getByRole('button', { name: 'Lösung zeigen' }).count()), 'Skript bietet eine Lösung an, die es nicht hat');
    await bild(studi, 'skript');
    await andere.close();
  }, { dozent: true }),

  pruefe('Studierende sehen nur den Schalter, sonst nichts für Lehrende', async (seite, kontext) => {
    const nichts = async wo => {
      const text = (await seite.locator('body').innerText()).replace(/Dozentenmodus einschalten|Dozentenmodus ist aus[^]*wieder ein\./g, '');
      wahr(!/Dozent|Vorführ|Referent|Bearbeiten|Leeres Skript|gibt es eine Lektion|Lektion zu diesem/.test(text), `${wo}: ${text.match(/.*(Dozent|Vorführ|Referent|Bearbeiten|Skript|Lektion).*/)?.[0]}`);
    };
    const mehr = async () => {
      await seite.locator('#binf-mehr').click();
      await seite.locator('.lm-Menu-item').first().waitFor();
    };
    const schalter = seite.locator('.lm-Menu-item', { hasText: 'Dozentenmodus' });
    const durchsehen = async () => {
      await oeffnen(seite, NOTEBOOK);
      await seite.locator('.jp-NotebookPanel:visible .jp-Cell').first().waitFor();
      await seite.waitForTimeout(600);
      await nichts('Notebook');
      await mehr();
      await nichts('Mehr');
      await seite.keyboard.press('Escape');
      await oeffnen(seite, LEKTION);
      await seite.getByText('Diese Datei ist für Lehrende').waitFor();
      await nichts('Lektion');
    };
    // Einschalten unter „Mehr“ und wieder aus
    await oeffnen(seite, NOTEBOOK);
    await seite.getByText('Zu diesem Notebook gibt es eine Lektion').waitFor();
    await mehr();
    await schalter.click();
    await seite.getByText('Dozentenmodus ist aus').waitFor();
    await durchsehen();
    await bild(seite, 'lektion-ohne-modus');
    await mehr();
    await bild(seite, 'mehr');
    await schalter.click();
    await seite.getByText('Dozentenmodus ist an').waitFor();
    await seite.getByRole('button', { name: 'Vorführen', exact: true }).waitFor();
    await bild(seite, 'lektion-mit-modus');
    await mehr();
    await schalter.click();
    await seite.getByRole('button', { name: 'Vorführen', exact: true }).waitFor({ state: 'detached' });
    // Auch von der Lektion aus, und der Link in einem zweiten Tab schaltet das offene Fenster um.
    await seite.getByRole('button', { name: 'Dozentenmodus einschalten' }).click();
    await seite.getByRole('button', { name: 'Vorführen', exact: true }).waitFor();
    await mehr();
    await schalter.click();
    await seite.getByText('Diese Datei ist für Lehrende').waitFor();
    const tab = await kontext.newPage();
    await tab.goto(`${basis}/lab/index.html?modus=dozent`);
    await seite.getByRole('button', { name: 'Vorführen', exact: true }).waitFor();
    await tab.close();
    await mehr();
    await schalter.click();
    // Das Notebook mit den Schritten läuft ohne den Modus.
    await seite.evaluate(([p, t]) => window.jupyterapp.serviceManager.contents.save(p, { type: 'notebook', format: 'json', content: JSON.parse(t), path: p, name: p }), [SELBST, selbst]);
    await oeffnen(seite, SELBST);
    await fuss(seite).getByText('Das kannst du danach').waitFor({ timeout: 30_000 });
    await nichts('Laufende Lektion');
  }, { dozent: true }),

  pruefe('Hochgeladen: Lektion starten, wieder öffnen und vorführen', async (seite, kontext) => {
    // Hochgeladene Dateien liegen anders im Speicher als gespeicherte.
    const [wahl] = await Promise.all([seite.waitForEvent('filechooser'), seite.locator('.jp-FileBrowser jp-button:has(svg[data-icon="ui-components:file-upload"])').first().click()]);
    await wahl.setFiles([NOTEBOOK, LEKTION].map(d => fileURLToPath(new URL(`material/lektion/${d}`, import.meta.url))));
    // Die Liste ordnet sich neu, wenn die zweite Datei ankommt.
    await seite.locator('.jp-DirListing-item', { hasText: LEKTION }).waitFor();
    await seite.locator('.jp-DirListing-item', { hasText: NOTEBOOK }).waitFor();
    await seite.waitForTimeout(500);
    await seite.locator('.jp-DirListing-item', { hasText: LEKTION }).dblclick();
    await seite.getByRole('button', { name: 'Ausprobieren' }).click();
    await fuss(seite).getByText('Das kannst du danach').waitFor({ timeout: 30_000 });
    await seite.locator('.lm-TabBar-tab', { hasText: LEKTION }).click();
    await seite.locator('.binf-lektion-seite').getByRole('button', { name: 'Bearbeiten' }).click();
    await seite.locator('.binf-lektion-seite .binf-lektion-titel').nth(1).click();
    await seite.locator('.binf-lektion-zellen label', { hasText: 'printHello' }).first().waitFor();
    await seite.locator('.binf-lektion-seite').getByRole('button', { name: 'Fertig' }).click();
    await vorfuehren(seite, kontext, seite.locator('.binf-lektion-seite').getByRole('button', { name: 'Vorführen', exact: true }));
    await seite.locator('#binf-regie').getByText('Wo rechnet ihr im Studium').waitFor({ timeout: 30_000 });
  }, { dozent: true, leer: true }),

  pruefe('Nach dem Sprung kennt Python die früheren Schritte', async seite => {
    await oeffnen(seite, SELBST);
    await fuss(seite).waitFor({ timeout: 30_000 });
    await springe(seite, 16);
    await schreibe(seite, 'print(plusThree(1), beton_mischung(2))');
    await seite.keyboard.press('Shift+Enter');
    await seite.locator('.jp-OutputArea-output', { hasText: 'input: 1' }).first().waitFor({ timeout: 90_000 });
    wahr((await sichtbar(seite)).includes('0.4'), await sichtbar(seite));
    await seite.getByRole('button', { name: 'Alles zeigen' }).click();
    await seite.locator('.jp-NotebookPanel:visible .jp-Cell:visible', { hasText: 'printHello' }).first().waitFor();
    await seite.getByRole('button', { name: 'Als Lektion zeigen' }).click();
    wahr(!(await sichtbar(seite)).includes('printHello'), 'Zurück zur Lektion');
  }),

  pruefe('Referentenansicht: Publikumsfenster zeigt live mit, Notizen bleiben hier', async (seite, kontext) => {
    await oeffnen(seite, LEKTION);
    const beamer = await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    await beamer.setViewportSize({ width: 1600, height: 900 });
    const regie = seite.locator('#binf-regie');
    await regie.getByText('Wo rechnet ihr im Studium').waitFor();
    wahr(/\d\d:\d\d/.test(await regie.locator('.binf-regie-zeit strong').innerText()), 'Uhrzeit fehlt');
    wahr(/\/ 67 min/.test(await regie.locator('.binf-regie-zeit').innerText()), await regie.locator('.binf-regie-zeit').innerText());
    await beamer.getByText('Was ist eine Funktion?').first().waitFor();
    wahr(!(await beamer.locator('body').innerText()).includes('Wo rechnet ihr'), 'Notiz ist auf dem Beamer');

    // Auflösen, erklären, eine Variante zeigen, einen Hinweis einblenden
    await regie.getByRole('button', { name: /^4\. / }).click();
    await beamer.getByText('Schritt 4 von 16').waitFor();
    await seite.keyboard.press('PageDown');
    await beamer.locator('.jp-OutputArea-output', { hasText: '6' }).waitFor({ timeout: 90_000 });
    await beamer.keyboard.press('PageDown'); // auch wenn das Fenster auf dem Beamer vorn liegt
    await beamer.locator('.binf-lektion-zeile').waitFor();
    await regie.locator('.binf-regie-gleich', { hasText: 'Zeile 2:' }).waitFor();
    await bild(seite, 'regie');
    await lesbar(seite, 'regie');
    await bild(beamer, 'beamer');
    await regie.getByRole('button', { name: 'return fehlt' }).click();
    await beamer.locator('.jp-CodeCell .cm-content', { hasText: 'result = 3', hasNotText: 'return' }).waitFor();
    await regie.getByRole('button', { name: /gibt eine Funktion/ }).click();
    await beamer.getByText('Das heißt: kein Wert').waitFor();
    await regie.getByRole('button', { name: 'Zurück zum Ausgang' }).click();
    await beamer.locator('.jp-CodeCell .cm-content', { hasText: 'return 3' }).waitFor();

    // Eigenarbeit startet mit „Weiter“, danach geht es Zeile für Zeile durch die Tabelle.
    await regie.getByRole('button', { name: /^6\. / }).click();
    await regie.getByRole('button', { name: 'Nächstes zeigen' }).click();
    await beamer.locator('.binf-lektion-uhr', { hasText: /(3:00|2:5\d)/ }).waitFor();
    await bild(seite, 'regie-arbeit');
    await lesbar(seite, 'Referentenansicht mit Eigenarbeit');
    await bild(beamer, 'beamer-arbeit');
    for (let i = 0; i < 3; i++) await seite.keyboard.press('PageDown');
    await beamer.locator('.binf-jetzt', { hasText: 'Zeile 2' }).waitFor();
    wahr(!(await beamer.locator('.binf-lektion-uhr').count()), 'Uhr läuft nach der Eigenarbeit weiter');
    await bild(beamer, 'beamer-werte');
    await regie.getByRole('button', { name: /^12\. / }).click();
    await beamer.locator('.binf-uebung-zeilen li').first().waitFor();
    await seite.locator('.binf-uebung-zeilen li button').nth(1).click();
    await beamer.waitForTimeout(150);
    wahr((await beamer.locator('.binf-uebung-zeilen li').first().innerText()).trim() === (await seite.locator('.binf-uebung-zeilen li').first().innerText()).trim(), 'Verschieben kommt auf dem Beamer nicht an');
    await bild(beamer, 'beamer-ordnen');
    await regie.getByRole('button', { name: 'Zeiger' }).hover();
    await seite.locator('.binf-tipp', { hasText: 'roter Punkt' }).waitFor();
    await bild(seite, 'regie-tipp');

    // Live programmieren, Zeiger, schwarzer Bildschirm, Variablen
    await regie.getByRole('button', { name: /^14\. / }).click();
    wahr((await regie.innerText()).includes('0.3 * volumen'), 'Lösung fehlt in der Referentenansicht');
    wahr(!(await beamer.locator('body').innerText()).includes('0.3 * volumen'), 'Lösung ist auf dem Beamer');
    await schreibe(seite, 'x = 41 + 1');
    await beamer.locator('.jp-CodeCell .cm-content', { hasText: 'x = 41 + 1' }).waitFor();
    await regie.getByRole('button', { name: 'Zeiger' }).click();
    await seite.locator('.jp-NotebookPanel:visible .jp-CodeCell:visible .cm-line').last().hover();
    await beamer.locator('.binf-publikum-punkt.binf-an').waitFor();
    const punkt = await beamer.locator('.binf-publikum-punkt').boundingBox();
    const zeile = await beamer.locator('.jp-CodeCell .cm-line').last().boundingBox();
    wahr(Math.abs(punkt.y + punkt.height / 2 - (zeile.y + zeile.height / 2)) < zeile.height, `Zeiger daneben: ${JSON.stringify([punkt, zeile])}`);
    await seite.keyboard.press('Shift+Enter');
    await regie.getByRole('button', { name: 'Variablen' }).click();
    await beamer.locator('.binf-publikum-seite', { hasText: '42' }).waitFor({ timeout: 60_000 });
    await bild(beamer, 'beamer-variablen');
    await regie.getByRole('button', { name: 'Schwarz' }).click();
    await beamer.locator('.binf-publikum-schwarz').waitFor();
    await regie.getByRole('button', { name: 'Schwarz' }).click();
    await beamer.locator('.binf-publikum-schwarz').waitFor({ state: 'hidden' });
    await beamer.close();
    await regie.getByRole('button', { name: 'Publikumsfenster öffnen' }).waitFor();
    await regie.getByRole('button', { name: 'Beenden' }).click();
    await regie.waitFor({ state: 'detached' });
  }, { dozent: true }),

  pruefe('Gleichlauf: große Aufgabe auf einem 14-Zoll-Notebook', async (seite, kontext) => {
    await ablegen(seite, 'gross', GROSS);
    await oeffnen(seite, 'gross.lektion');
    const beamer = await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    await beamer.setViewportSize({ width: 1920, height: 1080 });
    const regie = seite.locator('#binf-regie');
    await regie.waitFor();
    /** Erste und letzte ganz sichtbare Codezeile, hier und vorn. Was hier abgeblendet ist, zählt nicht. */
    const zeilen = async () => {
      await seite.waitForTimeout(250);
      const lesen = (s, kasten, grenze) => s.evaluate(([kasten, grenze]) => {
        const k = document.querySelector(kasten).getBoundingClientRect();
        const g = grenze && document.querySelector(grenze);
        const unten = g && !g.hidden ? g.getBoundingClientRect().top : k.bottom;
        const sicht = [...document.querySelectorAll(`${kasten} .cm-line`)].filter(z => {
          const r = z.getBoundingClientRect();
          const rund = grenze ? 0.5 : 3; // vorn ist die Schrift größer, ein Bruchteil eines Punkts hier sind dort mehrere
          return r.height && r.top >= k.top - rund && r.bottom <= unten + rund;
        }).map(z => z.textContent);
        return { oben: sicht[0], unten: sicht.at(-1), alle: sicht };
      }, [kasten, grenze]);
      return { hier: await lesen(seite, '.jp-NotebookPanel:not(.lm-mod-hidden) .jp-WindowedPanel-outer', '.binf-publikum-grenze'), vorn: await lesen(beamer, '.binf-publikum-zellen') };
    };
    /** Alles, was die Lehrperson sieht, sehen auch die Studierenden, spätestens nach einer Sekunde. */
    const gleich = async was => {
      for (let i = 0; ; i++) {
        const { hier, vorn } = await zeilen();
        const fehlt = hier.alle.filter(z => !vorn.alle.includes(z));
        if (hier.alle.length && !fehlt.length) return hier;
        wahr(i < 3, `${was}: vorn fehlt „${fehlt.join(' | ')}“, dort steht ${vorn.oben} bis ${vorn.unten}`);
      }
    };
    await beamer.waitForFunction(() => { // Codeschrift, auch im dunklen Design
      const e = document.querySelector('.jp-CodeCell .cm-scroller');
      return e && getComputedStyle(e).fontFamily.includes('monospace');
    }, null, { timeout: 5000 });
    const rollen = async weg => {
      const k = await seite.locator('.jp-NotebookPanel:visible .jp-WindowedPanel-outer').boundingBox();
      await seite.mouse.move(k.x + k.width / 2, k.y + k.height / 2);
      // Firefox rollt je Dreh höchstens eine Seite.
      for (let i = 0; i < (Math.abs(weg) > 999 ? 6 : 1); i++) await seite.mouse.wheel(0, weg), await seite.waitForTimeout(30);
    };
    await bild(seite, '14-code');
    await bild(beamer, '14-code-beamer');
    for (const groesse of [0, 3, -5]) {
      for (let i = 0; i < Math.abs(groesse); i++) await regie.getByRole('button', { name: groesse > 0 ? 'Schrift größer' : 'Schrift kleiner' }).click();
      await rollen(-9000);
      for (let i = 0; i < 9; i++) {
        await rollen(137);
        await gleich(`Schrift ${groesse}, ${i + 1}-mal gerollt`);
        if (i === 3) await bild(seite, `14-mitte${groesse}`), await bild(beamer, `14-mitte${groesse}-beamer`);
      }
      await rollen(9000);
      wahr((await gleich(`Schrift ${groesse}, ganz unten`)).unten.includes('print("Ergebnis"'), 'Das Ende lässt sich nicht nach vorn holen');
    }
    // Lücken: Beide Fenster springen zur selben Stelle, auch beim Tippen. Danach darf man wieder wegrollen.
    await rollen(-9000);
    for (const nr of [1, 2, 3]) {
      await seite.waitForTimeout(800);
      await seite.keyboard.press('PageDown');
      await beamer.getByText(`Schritt 1, Lücke ${nr}`).waitFor();
      await seite.waitForTimeout(300);
      await bild(seite, `14-luecke${nr}`);
      const lage = await gleich(`Lücke ${nr}`);
      wahr(lage.alle.some(z => z.includes(`# Lücke ${nr}`)), `Lücke ${nr} ist nicht im Bild, sondern ${lage.oben} bis ${lage.unten}`);
      await seite.keyboard.insertText(`x = ${nr}`);
      for (let i = 0; i < 12; i++) await seite.keyboard.press('Enter'), await seite.keyboard.type('y = 1');
      await seite.keyboard.type(` # getippt ${nr}`);
      wahr((await gleich(`Getippt in Lücke ${nr}`)).alle.some(z => z.includes(`# getippt ${nr}`)), 'Getipptes ist nicht im Bild');
      if (nr === 2) await bild(seite, '14-luecke'), await bild(beamer, '14-luecke-beamer');
    }
    await seite.waitForTimeout(1000); // Getipptes hält die Ansicht noch 700 ms (RUHE in publikum.ts).
    await rollen(-9000);
    wahr((await gleich('Weggerollt')).alle.some(z => z.includes('def momente')) , 'Die Ansicht springt zurück');
    await seite.waitForTimeout(900);
    wahr((await gleich('Weggerollt, später')).alle.some(z => z.includes('def momente')), 'Die Ansicht springt später zurück');
    // Lange Zeile nach rechts
    await seite.locator('.jp-NotebookPanel:visible .jp-CodeCell:visible .cm-scroller').first().evaluate(e => (e.scrollLeft = 9999));
    await beamer.waitForTimeout(200);
    const rechts = await beamer.locator('.cm-scroller').first().evaluate(e => [e.scrollLeft + e.clientWidth, e.scrollWidth]);
    wahr(rechts[1] - rechts[0] < 12, `Seitlich nicht mitgerollt: ${rechts}`);

    // Übungen und lange Antworten stehen vorn ganz im Bild, „Weiter“ ist hier immer erreichbar.
    for (const [nr, was] of [[2, 'ordnen'], [3, 'antworten'], [4, 'werte']]) {
      await regie.getByRole('button', { name: new RegExp(`^${nr}\\. `) }).click();
      await seite.waitForTimeout(500);
      await bild(seite, `14-${was}`);
      await bild(beamer, `14-${was}-beamer`);
      const fehlt = await beamer.locator('footer').evaluate(f => f.scrollHeight - f.clientHeight);
      wahr(fehlt <= 1, `${was}: vorn fehlen unten ${fehlt} Punkte`);
      const k = await seite.locator('.binf-lektion-fuss [data-tun=weiter]').boundingBox();
      wahr(k.y + k.height <= seite.viewportSize().height, `${was}: „Weiter“ ist nicht im Bild`);
    }
    await regie.getByRole('button', { name: 'Beenden' }).click();
    await seite.locator('#jp-top-panel').waitFor();
    wahr(!(await seite.locator('.binf-publikum-grenze, .binf-publikum-nachlauf').count()), 'Reste nach dem Beenden');
  }, { dozent: true, viewport: { width: 1280, height: 600 } }),

  pruefe('Ganze Vorlesung: jeder Schritt mit der Fernbedienung, Pannen, Arbeitszeit, Mitschrift', async (seite, kontext) => {
    await oeffnen(seite, LEKTION);
    const beamer = await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    await beamer.setViewportSize({ width: 1600, height: 900 });
    const regie = seite.locator('#binf-regie');
    const { schritte } = JSON.parse(material(LEKTION));
    const notizen = schritte.map(s => s.notiz).filter(Boolean);
    const bereit = () => seite.locator('.binf-lektion-fuss [data-tun=weiter]:enabled, .binf-lektion-fuss button:has-text("von vorn")').first().waitFor({ timeout: 90_000 });
    const gesehen = new Set();
    let arbeit = 0;
    let gezeigt = false;
    for (let i = 0; i < 90 && !gesehen.has('Rückblick'); i++) {
      await bereit();
      await beamer.waitForTimeout(90);
      const text = await beamer.locator('body').innerText();
      const loesung = beamer.locator('.jp-CodeCell .cm-line', { hasText: 'Eine mögliche Lösung' });
      if (await beamer.locator('.binf-lektion-uhr').count()) arbeit++;
      if (await loesung.count()) {
        await beamer.waitForTimeout(200);
        const unten = await beamer.locator('footer').boundingBox();
        const { y } = await beamer.locator('.jp-CodeCell').last().locator('.cm-line').nth(5).boundingBox();
        wahr(y > 40 && y < unten.y, `Lösung ist auf dem Beamer nicht im Bild: ${y}`);
        gezeigt = true;
      }
      gesehen.add(text.match(/Schritt \d+ von 16|Rückblick/)[0]);
      wahr(!notizen.some(n => text.includes(n)), 'Notiz ist auf dem Beamer');
      if (process.env.BILDER) await beamer.screenshot({ path: `${process.env.BILDER}/gang-${String(i).padStart(2, '0')}.png` });
      if (!gesehen.has('Rückblick')) await seite.keyboard.press('PageDown');
    }
    wahr(gezeigt, 'Lösung kam nicht');
    wahr(arbeit === schritte.filter(s => s.arbeitszeit).length, `Eigenarbeit lief ${arbeit} mal`);
    wahr(gesehen.size === 17, `Nicht alle Schritte: ${[...gesehen].join(', ')}`);

    // Endlosschleife beim Vorprogrammieren: Neustart, danach läuft auch der nächste Schritt wieder.
    await regie.getByRole('button', { name: /^11\. / }).click();
    await schreibe(seite, 'while True:\n    pass');
    await seite.keyboard.press('Shift+Enter');
    await seite.waitForTimeout(1500);
    await seite.getByRole('button', { name: 'Neustart' }).click();
    await seite.locator('.jp-Dialog button.jp-mod-accept, .jp-Dialog button.jp-mod-warn').last().click({ timeout: 5000 }).catch(() => {});
    await regie.getByRole('button', { name: /^4\. / }).click();
    await seite.locator('.jp-NotebookPanel:visible .jp-OutputArea-output:visible').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
    await schreibe(seite, 'print("läuft", 6 * 7)');
    await fuss(seite).getByRole('button', { name: /Ausführen/ }).first().click();
    await beamer.locator('.jp-OutputArea-output', { hasText: 'läuft 42' }).waitFor({ timeout: 60_000 });

    // Zeit zum Arbeiten
    await regie.getByRole('button', { name: '5 min', exact: true }).click();
    await beamer.getByText(/^(5:00|4:5\d)$/).waitFor();
    await regie.getByRole('button', { name: '+1 min' }).click();
    await beamer.getByText(/^5:5\d$/).waitFor();
    await bild(beamer, 'beamer-zeit');
    await regie.getByRole('button', { name: 'Zeit beenden' }).click();
    await beamer.locator('.binf-lektion-uhr').waitFor({ state: 'hidden' });

    // Mitschrift: live geschriebener Code ja, Notizen nein
    const [datei] = await Promise.all([seite.waitForEvent('download'), regie.getByRole('button', { name: 'Mitschrift herunterladen' }).click()]);
    wahr(datei.suggestedFilename() === '04_python_funktionen_mitschrift.ipynb', datei.suggestedFilename());
    const heft = readFileSync(await datei.path(), 'utf8');
    wahr(heft.includes('6 * 7') && heft.includes('**Merke:**') && !heft.includes('binf_lektion'), 'Mitschrift stimmt nicht');
    wahr(!notizen.some(n => heft.includes(n)), 'Notiz in der Mitschrift');

    // Seite versehentlich neu geladen: An derselben Stelle geht es weiter, die Zeit läuft weiter.
    await seite.evaluate(() => window.jupyterapp.commands.execute('docmanager:save'));
    await seite.reload();
    await fuss(seite).waitFor({ timeout: 60_000 });
    await vorfuehren(seite, kontext, seite.locator('.binf-lektion-kopf').getByRole('button', { name: 'Vorführen' }));
    await regie.locator('[aria-current]', { hasText: '4. ' }).waitFor({ timeout: 30_000 });
    wahr(!/^0:0\d/.test(await regie.locator('.binf-regie-stand span').innerText()), 'Zeit beginnt von vorn');
  }, { dozent: true }),

  pruefe('Bildschirme: wählen, tauschen, Vollbild, Beamer weg und wieder da', async (seite, kontext) => {
    const cdp = await browser.newBrowserCDPSession();
    const { targetInfos } = await cdp.send('Target.getTargets');
    await cdp.send('Browser.grantPermissions', { permissions: ['windowManagement'], browserContextId: targetInfos.find(t => t.type === 'page' && t.url.startsWith(basis)).browserContextId });
    const wo = s => s.evaluate(() => [screenX, screenY, outerWidth, outerHeight, !!document.fullscreenElement].join());
    const bis = async (s, soll) => {
      for (let i = 0; i < 50 && (await wo(s)) !== soll; i++) await s.waitForTimeout(100);
      wahr((await wo(s)) === soll, `Fenster steht bei ${await wo(s)} statt ${soll}`);
    };
    await oeffnen(seite, LEKTION);
    await seite.getByRole('button', { name: 'Vorführen', exact: true }).click();
    const dialog = seite.locator('.binf-bildschirme-dialog');
    const wer = (gruppe, schirm) => dialog.getByRole('group', { name: gruppe }).getByRole('button', { name: schirm });
    const an = async k => wahr((await k.getAttribute('aria-pressed')) === 'true', 'Falscher Bildschirm vorgeschlagen');
    await wer(/Studierenden/, 'Beamer').waitFor({ timeout: 30_000 });
    await an(wer(/^Du/, 'Laptop'));
    await wer(/Studierenden/, 'Laptop').click(); // nimmt den eigenen: tauscht
    await an(wer(/Studierenden/, 'Laptop'));
    await bild(seite, 'bildschirme-getauscht');
    await wer(/^Du/, 'Laptop').click();
    await dialog.locator('.binf-bildschirme-skizze').getByRole('button', { name: 'Beamer' }).click();
    await an(wer(/Studierenden/, 'Beamer'));
    await bild(seite, 'bildschirme');
    const [beamer] = await Promise.all([kontext.waitForEvent('page'), dialog.getByRole('button', { name: 'Vorführung starten' }).click()]);
    await bis(beamer, '1440,0,1920,1080,false');
    const regie = seite.locator('#binf-regie');
    await weiter(seite); // Der erste Klick macht das Bild für die Studierenden groß.
    await bis(beamer, '1440,0,1920,1080,true');
    await bild(beamer, 'beamer-voll');
    await bild(seite, 'regie-bildschirme');

    // Während der Vorführung auf einen anderen Bildschirm
    await regie.getByRole('button', { name: 'Bildschirme' }).click();
    await an(wer(/Studierenden/, 'Beamer'));
    await wer(/Studierenden/, 'Zusatz').click();
    await dialog.getByRole('button', { name: 'Übernehmen' }).click();
    await bis(beamer, '-1280,0,1280,1024,false');
    await weiter(seite);
    await bis(beamer, '-1280,0,1280,1024,true');

    // Kabel ab und wieder dran
    const seitenCdp = await kontext.newCDPSession(seite);
    const { screenInfos } = await seitenCdp.send('Emulation.getScreenInfos');
    await seitenCdp.send('Emulation.removeScreen', { screenId: screenInfos.find(s => s.label === 'Zusatz').id });
    await seite.getByText('nicht mehr verbunden').waitFor();
    await seitenCdp.send('Emulation.addScreen', { left: -1280, top: 0, width: 1280, height: 1024, label: 'Zusatz' });
    await seite.getByText('wieder da.').waitFor();
    await bis(beamer, '-1280,0,1280,1024,false');

    // Uhr
    await regie.getByRole('button', { name: 'Anhalten' }).click();
    await regie.getByText('angehalten').waitFor();
    await regie.getByRole('button', { name: 'Weiterlaufen' }).click();
    await regie.getByRole('button', { name: 'Auf null' }).click();
    await regie.getByText(/^0:0[0-3]/).waitFor();
    await regie.getByRole('button', { name: 'Beenden' }).click();
    wahr(beamer.isClosed() || await beamer.waitForEvent('close').then(() => true), 'Fenster bleibt offen');
  }, { dozent: true }),

  pruefe('Ein Bildschirm: große Schrift, Tipps und Lösung mit Weiter', async seite => {
    await oeffnen(seite, LEKTION);
    await seite.getByRole('button', { name: 'Vorführen auf einem Bildschirm' }).click();
    await seite.locator('body.binf-vorfuehren').waitFor({ timeout: 30_000, state: 'attached' });
    await fuss(seite).waitFor();
    wahr(!(await seite.locator('#jp-top-panel').isVisible()), 'Kopfzeile stört');
    wahr((await seite.locator('.binf-lektion-inhalt').evaluate(e => parseFloat(getComputedStyle(e).fontSize))) >= 24, 'Schrift ist klein');
    await seite.keyboard.press('PageDown');
    await fuss(seite).getByText('Merke:').waitFor();
    await seite.keyboard.press('ArrowRight');
    await fuss(seite).getByText('Was siehst du, wenn').waitFor();
    await bild(seite, 'ein-bildschirm');
    await seite.keyboard.press('PageUp');
    await fuss(seite).getByText('Merke:').waitFor();
    await springe(seite, 14);
    for (let i = 0; i < 6; i++) await seite.keyboard.press('PageDown');
    await seite.locator('.jp-CodeCell:visible', { hasText: '0.3 * volumen' }).waitFor({ timeout: 15_000 });
    await seite.getByRole('button', { name: 'Beenden' }).click();
    await seite.locator('#jp-top-panel').waitFor();
  }, { dozent: true }),

  pruefe('Nachvollziehen: Debugger zeigt die Zeile in der Lektion', async seite => {
    await oeffnen(seite, SELBST);
    await fuss(seite).waitFor({ timeout: 30_000 });
    await springe(seite, 5);
    await fuss(seite).getByRole('button', { name: 'Schrittweise ausführen' }).click();
    await seite.locator('.binf-werkbank').getByText('Angehalten').waitFor({ timeout: 90_000 });
    await bild(seite, 'nachvollziehen');
    await seite.locator('.binf-werkbank').getByRole('button', { name: 'Weiterlaufen' }).click();
    await seite.locator('.jp-OutputArea-output:visible', { hasText: 'the result is 8' }).waitFor();
  }, { serviceWorkers: 'allow' }), // Darüber läuft die Rückfrage des Debuggers.

  pruefe('Lektion erstellen, bearbeiten, erneut starten', async seite => {
    await oeffnen(seite, NOTEBOOK);
    await seite.locator('.jp-NotebookPanel:visible .jp-Cell').first().waitFor();
    await seite.locator('#binf-mehr').click();
    await seite.locator('.lm-Menu-item', { hasText: 'Lektion zu diesem Notebook' }).click();
    const s = seite.locator('.binf-lektion-seite');
    await s.getByRole('heading', { name: 'Schritte' }).waitFor();
    await s.locator('.binf-lektion-titel').nth(1).click();
    await s.getByLabel(/Merke/).fill('Mein Satz');
    await s.getByLabel(/^Was passiert/).selectOption('vorhersagen');
    await s.getByLabel(/Antworten zur Auswahl/).fill('3\n6');
    await s.getByLabel(/Nummer der richtigen/).fill('2');
    await s.getByLabel(/^Notiz für dich/).fill('Nur für mich');
    await bild(seite, 'bearbeiten');
    const [weg] = await Promise.all([seite.waitForEvent('download'), s.getByRole('button', { name: 'Fürs Selbststudium' }).click()]);
    const ohne = readFileSync(await weg.path(), 'utf8');
    wahr(weg.suggestedFilename() === SELBST && !!JSON.parse(ohne).cells, weg.suggestedFilename());
    wahr(ohne.includes('Mein Satz') && !ohne.includes('Nur für mich'), 'Notiz in der Fassung für Studierende');
    // Lücken: Zeilen anklicken, benachbarte trennen, beschreiben
    await s.locator('.binf-lektion-titel').nth(3).click();
    await s.getByLabel(/^Was passiert/).selectOption('gemeinsam');
    await s.getByLabel(/^Oder eigener Code/).fill('def f(x):\n    y = 2 * x\n    return y\n\nprint(f(3))');
    await s.getByRole('button', { name: 'y = 2 * x' }).click();
    await s.getByRole('button', { name: 'return y' }).click();
    await s.getByRole('button', { name: 'Ab Zeile 3 eigene Lücke' }).click();
    await s.getByLabel(/^Lücke 2: Was kommt/).fill('Ergebnis zurückgeben');
    await bild(seite, 'luecken-bearbeiten');
    // Eine reine Frage, aus dazugenommenen Angaben. Kopiert und eingefügt ist sie ein zweites Mal da.
    await s.getByRole('button', { name: 'Schritt hinzufügen' }).click();
    await s.getByLabel('Titel', { exact: true }).last().fill('Kurze Frage');
    await s.getByRole('button', { name: '+ Frage' }).click();
    await seite.keyboard.type('Was macht return?');
    await s.getByRole('button', { name: '+ Antworten zur Auswahl' }).click();
    await seite.keyboard.type('Es gibt aus\nEs gibt zurück');
    await s.getByLabel(/Nummer der richtigen/).fill('2');
    await bild(seite, 'frage-bearbeiten');
    await s.getByRole('button', { name: 'Schritt kopieren' }).click();
    await s.getByRole('button', { name: '„Kurze Frage“ einfügen' }).click();
    wahr(await s.locator('.binf-lektion-titel', { hasText: 'Kurze Frage' }).count() === 2, 'Kopierter Schritt fehlt');
    await s.locator('.binf-lektion-titel', { hasText: 'Kurze Frage' }).last().click();
    // Fragen aus einer früheren Lektion, hier aus SQL
    await sqlAblegen(seite);
    await s.getByRole('button', { name: 'Mit Wiederholung beginnen' }).click();
    await s.locator('.binf-lektion-wiederholung input').first().waitFor();
    await bild(seite, 'wiederholung-waehlen'); await lesbar(seite, 'Wiederholung');
    const fragen = await s.locator('.binf-lektion-wiederholung input:checked').count();
    await s.getByRole('button', { name: 'An den Anfang setzen' }).click();
    wahr(fragen > 1 && await s.locator('.binf-lektion-titel', { hasText: 'Weißt du noch?' }).count() === fragen, `${fragen} Fragen`);
    await s.getByRole('button', { name: 'Fertig' }).click();
    await s.getByRole('button', { name: 'Ausprobieren' }).click();
    await fuss(seite).waitFor({ timeout: 30_000 });
    await bild(seite, 'wiederholung');
    await seite.getByLabel('Zu einem Schritt springen').selectOption({ label: await seite.getByLabel('Zu einem Schritt springen').locator('option', { hasText: 'Kurze Frage' }).first().innerText() });
    await fuss(seite).getByText('Frage', { exact: true }).waitFor();
    await fuss(seite).getByRole('button', { name: 'Es gibt zurück' }).click();
    await fuss(seite).getByRole('button', { name: 'Auflösen' }).click();
    await fuss(seite).getByText('Richtig.').waitFor();
    await bild(seite, 'frage-geloest');
    const datei = JSON.parse(await seite.evaluate(async p => (await window.jupyterapp.serviceManager.contents.get(p, { content: true, type: 'file', format: 'text' })).content, LEKTION));
    wahr(datei.schritte[fragen + 1].merke === 'Mein Satz' && datei.schritte[fragen + 1].richtig === 2, JSON.stringify(datei.schritte[fragen + 1]));
    wahr(JSON.stringify(datei.schritte[fragen + 3].luecken.map(l => [l.von, l.bis, l.text ?? ''])) === '[[2,2,""],[3,3,"Ergebnis zurückgeben"]]', JSON.stringify(datei.schritte[fragen + 3]));
    // Noch einmal starten: fortsetzen oder neu, der alte Stand bleibt.
    await oeffnen(seite, LEKTION);
    await s.getByRole('button', { name: 'Ausprobieren' }).click();
    await seite.getByRole('button', { name: 'Neu beginnen' }).click();
    await fuss(seite).last().waitFor({ timeout: 30_000 });
    const namen = await seite.evaluate(async () => (await window.jupyterapp.serviceManager.contents.get('', { content: true })).content.map(d => d.name));
    wahr(namen.filter(n => n.includes('_meine_lektion')).length === 2, namen.join(', '));
  }, { ohneLektion: true, dozent: true }),

  pruefe('SQL-Lektion: vorführen ohne Python, Datenbank auch auf dem Beamer', async (seite, kontext) => {
    await sqlAblegen(seite);
    await oeffnen(seite, 'baustelle.lektion');
    const beamer = await vorfuehren(seite, kontext, seite.getByRole('button', { name: 'Vorführen', exact: true }));
    const db = seite.locator('.binf-db'), vorn = beamer.locator('.binf-publikum-seite'), gehe = nr => seite.locator('.binf-regie-ablauf button').nth(nr - 1).click();
    await vorn.getByText('Die Datenbank ist noch leer').waitFor();
    // Ein Sprung holt den Code davor nach, offene Aufgaben vertritt ihre Lösung.
    await gehe(5);
    await vorn.getByText('Holzbau Weiß').waitFor();
    await fuss(seite).getByRole('button', { name: 'Ausführen', exact: true }).click();
    await vorn.getByText('lieferant_id').waitFor();
    await seite.locator('#binf-regie').getByRole('button', { name: 'Beziehungen', exact: true }).click();
    await vorn.locator('path.linie').first().waitFor();
    const schief = await beamer.evaluate(() => [...document.querySelectorAll('.cm-editor')].flatMap(e => {
      const zeilen = [...e.querySelectorAll('.cm-line')], nummern = [...e.querySelectorAll('.cm-lineNumbers .cm-gutterElement')].filter(n => n.style.visibility !== 'hidden');
      if (!nummern.length) return []; // Text hat keine Nummern.
      if (nummern.length !== zeilen.length) return [`${zeilen.length} Zeilen, ${nummern.length} Nummern`];
      return zeilen.map((z, i) => Math.abs(z.getBoundingClientRect().top - nummern[i].getBoundingClientRect().top)).filter(a => a > 3);
    }));
    wahr(!schief.length, `Zeilennummern stehen auf dem Beamer neben der falschen Zeile: ${schief}`);
    await bild(beamer, 'sql-beziehungen');
    await seite.locator('#binf-regie').getByRole('button', { name: 'Tabellen', exact: true }).click();
    await gehe(12);
    await db.getByText('Brettschichtholz').waitFor();
    for (let i = 0; i < 4; i++) await weiter(seite);
    await fuss(seite).locator('[data-tun=weiter]:enabled', { hasText: 'Code ausführen' }).click();
    await vorn.locator('.binf-db-anders').waitFor();
    wahr(await vorn.locator('.binf-db-anders').allInnerTexts().then(t => t.join()) === 'geliefert', 'Auf dem Beamer ist nicht genau die geänderte Stelle markiert');
    await seite.getByRole('button', { name: 'Ohne WHERE', exact: true }).click();
    await fuss(seite).getByRole('button', { name: 'Ausführen', exact: true }).click();
    await vorn.locator('.binf-db-anders').nth(3).waitFor();
    await lesbar(seite, 'SQL vorn'); await lesbar(beamer, 'SQL Beamer');
    await bild(seite, 'sql-regie'); await bild(beamer, 'sql-beamer');
    // Ein zweiter Lauf beginnt beim Stand davor, sonst bliebe alles geliefert.
    await seite.getByRole('button', { name: 'Zurück zum Ausgang' }).click();
    await fuss(seite).getByRole('button', { name: 'Ausführen', exact: true }).click();
    await vorn.locator('.binf-db-anders').nth(1).waitFor({ state: 'detached' });
    wahr((await db.getByRole('cell', { name: 'bestellt' }).count()) === 3, 'Wiederholen rechnet nicht vom Stand davor');
    wahr(!(await seite.evaluate(() => [...window.jupyterapp.serviceManager.sessions.running()].length)), 'Python läuft mit');
    const laden = seite.waitForEvent('download');
    await seite.getByRole('button', { name: 'Mitschrift herunterladen' }).click();
    const datei = await laden;
    wahr(datei.suggestedFilename() === 'baustelle_mitschrift.sql', datei.suggestedFilename());
    const text = readFileSync(await datei.path(), 'utf8');
    wahr(text.includes('WHERE id = 3;') && text.includes('Merke:') && !text.includes('LEFT JOIN'), text);
  }, { dozent: true, leer: true }),

  pruefe('SQL-Lektion: Skript und Selbststudium', async seite => {
    await sqlAblegen(seite);
    await oeffnen(seite, 'baustelle.lektion');
    const laden = async was => {
      const warten = seite.waitForEvent('download');
      await seite.getByRole('button', { name: was }).click();
      const d = await warten;
      return [d.suggestedFilename(), readFileSync(await d.path(), 'utf8')];
    };
    const [[skript, sql], [selbst, nb]] = [await laden('Leeres Skript'), await laden('Fürs Selbststudium')];
    wahr(skript === 'baustelle_skript.sql' && selbst === 'baustelle_selbststudium.ipynb', `${skript} ${selbst}`);
    await seite.evaluate(async ([s, sql, n, nb]) => {
      const c = window.jupyterapp.serviceManager.contents;
      await c.save(s, { type: 'file', format: 'text', content: sql, path: s, name: s });
      await c.save(n, { type: 'notebook', format: 'json', content: JSON.parse(nb), path: n, name: n });
      await window.jupyterapp.commands.execute('binfbench-lektion:dozent');
    }, [skript, sql, selbst, nb]);
    await oeffnen(seite, skript);
    await seite.locator('.binf-sql:visible .cm-content').getByText('Schritt 1').first().waitFor();
    await bild(seite, 'sql-skript');
    await oeffnen(seite, selbst);
    await fuss(seite).getByText('Das kannst du danach').waitFor();
    await springe(seite, 9);
    await seite.locator('.binf-db:visible').getByText('Kies').waitFor();
    wahr(!(await seite.getByRole('button', { name: 'Schrittweise' }).count()), 'Ein Knopf für Python steht da');
    await fuss(seite).getByRole('button', { name: 'Prüfen' }).click();
    await seite.locator('.jp-Cell:visible').getByText('Die Spalte „geliefert“ gibt es hier nicht').waitFor();
    await schreibe(seite, "SELECT material FROM lieferungen WHERE status = 'geliefert'");
    await fuss(seite).getByRole('button', { name: 'Prüfen' }).click();
    await fuss(seite).getByText('Geschafft.').waitFor();
    await bild(seite, 'sql-selbst'); await lesbar(seite, 'SQL Selbststudium');
    await springe(seite, 4);
    await schreibe(seite, "INSERT INTO lieferanten (id, name, ort) VALUES (1, 'Betonwerk Nord', 'Garching'), (2, 'Stahl Huber', 'Dachau'), (4, 'Glas Maier', 'Augsburg');");
    await fuss(seite).getByRole('button', { name: 'Prüfen' }).click();
    await fuss(seite).getByText('In der Tabelle „lieferanten“ stehen 3 Zeilen, erwartet: 4.').waitFor();
    await schreibe(seite, "INSERT INTO lieferanten (id, name, ort) VALUES (1, 'Betonwerk Nord', 'Garching'), (2, 'Stahl Huber', 'Dachau'), (4, 'Glas Maier', 'Augsburg'), (3, 'Holzbau Weiß', 'Freising');");
    await fuss(seite).getByRole('button', { name: 'Prüfen' }).click();
    await fuss(seite).getByText('Geschafft.').waitFor();
    // Nach dem Schließen und Öffnen steht noch dasselbe da, und der nächste Schritt baut darauf auf.
    await seite.evaluate(async () => { const w = window.jupyterapp.shell.currentWidget; await w.context.save(); w.dispose(); });
    await oeffnen(seite, selbst);
    await seite.locator('.binf-db:visible').getByText('Holzbau Weiß').waitFor();
    await springe(seite, 15);
    await seite.locator('.binf-db:visible').getByText('Kies').waitFor();
    await fuss(seite).getByRole('button', { name: 'Ausführen', exact: true }).click();
    await seite.locator('.jp-Cell:visible').getByText('5 Zeilen').waitFor();
    wahr((await seite.locator('.binf-db:visible').getByRole('cell', { name: 'Glas Maier' }).count()) === 1, 'Die Zeilen stehen doppelt in der Datenbank');
  }, { dozent: true, leer: true }),

  pruefe('SQL-Lektion: aus einer SQL-Datei erstellen, mit vorhandener Datenbank', async seite => {
    await seite.evaluate(async () => {
      const c = window.jupyterapp.serviceManager.contents;
      const text = (path, content) => c.save(path, { type: 'file', format: 'text', content, path, name: path });
      await text('fragen.sql', '-- Datenbank: bestand.db\n\n/* ## Was ist da? */\n\nSELECT * FROM t;\n\nDELETE FROM t;\n');
      await text('anlegen.sql', '-- Datenbank: bestand.db\nCREATE TABLE t (a TEXT);\nINSERT INTO t VALUES (\'Ziegel\');\n');
    });
    await oeffnen(seite, 'anlegen.sql');
    await seite.locator('.binf-sql:visible').getByRole('button', { name: /^Alle/ }).click();
    await seite.locator('.binf-sql:visible').getByText('1 Zeile eingefügt').waitFor();
    await oeffnen(seite, 'fragen.sql');
    await seite.locator('.binf-sql:visible .cm-content').getByText('Was ist da').waitFor();
    await seite.getByRole('button', { name: 'Mehr', exact: true }).click();
    await seite.getByText('Lektion zu dieser SQL-Datei …').click();
    await seite.getByText('Wie beginnt die Datenbank?').waitFor();
    await bild(seite, 'sql-formular'); await lesbar(seite, 'SQL Formular');
    await seite.getByRole('button', { name: 'Ausprobieren' }).click();
    await seite.locator('.binf-db:visible').getByText('Ziegel').waitFor();
    await springe(seite, 2);
    await weiter(seite);
    await seite.locator('.binf-db:visible tr[data-art=weg]').getByText('Ziegel').waitFor();
    await seite.locator('.binf-db:visible').getByRole('button', { name: 'Zurücksetzen' }).click();
    await seite.locator('.binf-db:visible tr:not([data-art])').getByText('Ziegel').waitFor();
    await oeffnen(seite, 'fragen.sql');
    await seite.getByText('Zu dieser SQL-Datei gibt es eine Lektion.').waitFor();
    await oeffnen(seite, 'bestand.db');
    await seite.locator('.binf-sql:visible').getByText('Ziegel').waitFor(); // Das Original bleibt, wie es war.
  }, { dozent: true, leer: true }),

  pruefe('Handy und dunkles Design', async seite => {
    await oeffnen(seite, SELBST);
    await fuss(seite).getByText('Das kannst du danach').waitFor({ timeout: 30_000 });
    await springe(seite, 2);
    await fuss(seite).getByText('Was siehst du').waitFor();
    await bild(seite, 'handy');
    const breite = await seite.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    wahr(breite <= 0, `Seite ragt ${breite} Punkte hinaus`);
    wahr(await seite.locator('.binf-lektion-fuss [data-tun=weiter]').isVisible(), 'Weiter ist nicht zu sehen');
    for (const nr of [6, 12]) {
      await springe(seite, nr);
      await fuss(seite).locator('.binf-uebung').waitFor();
      await bild(seite, `handy-${nr}`);
      const rechts = await fuss(seite).locator('.binf-uebung :is(th, button)').evaluateAll(l => Math.max(...l.map(e => e.getBoundingClientRect().right)));
      wahr(rechts <= 390, `Übung in Schritt ${nr} ist rechts abgeschnitten: ${rechts}`);
      wahr((await seite.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `Übung in Schritt ${nr} ragt hinaus`);
    }
  }, { viewport: { width: 390, height: 780 }, colorScheme: 'dark', ...(name === 'firefox' ? {} : { hasTouch: true }) })
]);
// 3D rechnet hier ohne Grafikkarte und nähme den anderen Fällen die Zeit, deshalb zum Schluss und allein.
await pruefe('IFC-Modell: einstellen, vorführen mit Beamer, suchen und weitergeben', async (seite, kontext) => {
  await seite.evaluate(async () => {
    const c = window.jupyterapp.serviceManager.contents;
    await c.save('haus.ifc', { type: 'file', format: 'text', path: 'haus.ifc', name: 'haus.ifc', content: await (await fetch('../ifc/beispielhaus.ifc')).text() });
    await c.save('modell.ipynb', { type: 'notebook', format: 'json', path: 'modell.ipynb', name: 'modell.ipynb', content: { nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python', display_name: 'Python' } }, cells: [{ id: 'a', cell_type: 'markdown', source: '# Wände', metadata: {} }] } });
    await c.save('modell.lektion', { type: 'file', format: 'text', path: 'modell.lektion', name: 'modell.lektion', content: JSON.stringify({ format: 'binf-lektion', version: 1, titel: 'Modell', notebook: 'modell.ipynb', schritte: [
      { art: 'loesen', titel: 'Bauteil finden', auftrag: 'Welches Bauteil ist gemeint?' }, { art: 'erklaeren', titel: 'Schnitt', auftrag: 'So liegen die Räume.', modell: 'haus.ifc', ansicht: { ifcAnsicht: 1, schnitt: { achse: 'hoehe', lage: 1.2, umgekehrt: false }, farben: 'LoadBearing', mass: [[0, 0, 0], [5, 0, 0]], auswahl: ['gibtesnichtgibtesnicht'] } }, { art: 'erklaeren', titel: 'Ohne Modell', auftrag: 'Nur Text.' }] }) });
  });
  const lesenDatei = () => seite.evaluate(async () => JSON.parse((await window.jupyterapp.serviceManager.contents.get('modell.lektion', { content: true })).content).schritte[0]);
  await oeffnen(seite, 'modell.lektion');
  const form = seite.locator('.binf-lektion-seite:visible');
  await form.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await form.locator('.binf-lektion-titel').first().click();
  await form.getByRole('button', { name: '+ IFC-Modell' }).click();
  await form.getByLabel('haus.ifc').check();
  const dialog = seite.locator('.binf-modell-einstellen'), drin = dialog.frameLocator('iframe').locator('canvas.modellbild');
  const mitte = async bild => { const b = await bild.boundingBox(); await bild.click({ position: { x: b.width / 2, y: b.height / 2 } }); };
  await bild(seite, 'ifc-formular');
  await form.getByRole('button', { name: 'Bauteile suchen lassen …' }).click();
  await drin.waitFor({ timeout: 60_000 });
  await dialog.locator('.binf-modell-meldung').waitFor({ state: 'hidden', timeout: 60_000 });
  await mitte(drin);
  await dialog.getByText('1 gewählt').waitFor();
  await bild(seite, 'ifc-einstellen');
  await dialog.getByRole('button', { name: 'Auswahl als Lösung übernehmen' }).click();
  await form.getByText('1 Bauteil ist zu finden.').waitFor();
  await form.getByRole('button', { name: 'Ansicht einstellen …' }).click();
  await dialog.locator('.binf-modell-meldung').waitFor({ state: 'hidden', timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Ansicht übernehmen' }).click();
  await form.getByText('Gespeichert: So beginnt der Schritt.').waitFor();
  await lesbar(seite, 'Formular mit Modell');
  await seite.evaluate(() => window.jupyterapp.commands.execute('docmanager:save'));
  const s = await lesenDatei();
  wahr(s.modell === 'haus.ifc' && s.gesucht.length === 1 && s.ansicht.ifcAnsicht === 1 && !s.ansicht.auswahl?.length, `Nicht gespeichert: ${JSON.stringify(s)}`);

  // Weitergeben: Das Modell steckt im Notebook, die Lösung nicht im Leeren Skript.
  const holen = async knopf => { const [weg] = await Promise.all([seite.waitForEvent('download'), form.getByRole('button', { name: knopf }).click()]); return JSON.parse(readFileSync(await weg.path(), 'utf8')); };
  const skript = await holen('Leeres Skript'), heft = await holen('Fürs Selbststudium');
  wahr(skript.metadata.binf_modelle['haus.ifc'] && !JSON.stringify(skript).includes(s.gesucht[0]), 'Leeres Skript: Modell fehlt oder Lösung steht darin');

  const beamer = await vorfuehren(seite, kontext, form.getByRole('button', { name: 'Vorführen', exact: true }));
  const modell = seite.locator('.jp-NotebookPanel:visible .binf-modell'), film = beamer.locator('.binf-publikum-seite video');
  // Hell ist der Hintergrund, bunt das Modell. Ein schwarzes oder leeres Bild hat nur eine Farbe.
  const farben = () => film.evaluate(v => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const k = c.getContext('2d'); k.drawImage(v, 0, 0, 64, 48); return new Set([...new Uint32Array(k.getImageData(0, 0, 64, 48).data.buffer)]).size; });
  await beamer.waitForFunction(() => document.querySelector('.binf-publikum-seite video')?.videoWidth > 100, null, { timeout: 60_000 });
  await seite.waitForTimeout(700);
  wahr(await farben() > 20, 'Auf dem Beamer ist kein Modell');
  await bild(seite, 'ifc-regie'); await bild(beamer, 'ifc-beamer');
  await lesbar(seite, 'Modell vorn'); await lesbar(beamer, 'Modell Beamer');
  const rahmen = await modell.locator('iframe').elementHandle();
  await seite.locator('#binf-regie').getByText('Auflösung: die gesuchten Bauteile im Modell').first().waitFor();
  await weiter(seite);
  await seite.waitForTimeout(500);
  await bild(beamer, 'ifc-aufloesung');
  await seite.locator('.binf-regie-ablauf button').nth(1).click();
  await seite.waitForTimeout(700);
  await beamer.locator('.binf-publikum-legende li').first().waitFor(); await beamer.locator('.binf-publikum-mass', { hasText: '5' }).waitFor();
  await modell.getByText('1 Bauteil fehlt in diesem Modell').waitFor();
  await bild(seite, 'ifc-schnitt-vorn'); await bild(beamer, 'ifc-schnitt');
  await lesbar(beamer, 'Legende');
  wahr(await farben() > 20, 'Nach dem Schritt ist kein Modell auf dem Beamer');
  await seite.locator('.binf-regie-ablauf button').nth(2).click();
  await modell.waitFor({ state: 'hidden' }); await film.waitFor({ state: 'hidden' });
  await seite.locator('.binf-regie-ablauf button').nth(0).click();
  await film.waitFor();
  await seite.waitForTimeout(700);
  wahr(await farben() > 20, 'Zurück beim Modell bleibt der Beamer leer');
  wahr(await rahmen.evaluate(f => f.isConnected), 'Das Modellfenster ist neu entstanden');
  await beamer.close();

  // Studierende: nur ihr Notebook, kein Modell daneben
  const studi = await kontext.newPage();
  await studi.goto(`${basis}/lab/index.html`);
  await studi.waitForFunction(() => window.jupyterapp?.restored.then(() => true), null, { timeout: 60_000 });
  await studi.evaluate(async content => {
    const c = window.jupyterapp.serviceManager.contents;
    await c.delete('haus.ifc');
    await c.save('heft.ipynb', { type: 'notebook', format: 'json', path: 'heft.ipynb', name: 'heft.ipynb', content });
  }, heft);
  await oeffnen(studi, 'heft.ipynb');
  const innen = studi.frameLocator('.jp-NotebookPanel:not(.lm-mod-hidden) .binf-modell iframe').locator('canvas.modellbild');
  await innen.waitFor({ timeout: 60_000 });
  await studi.locator('.jp-NotebookPanel:visible .binf-modell-meldung').waitFor({ state: 'hidden', timeout: 60_000 });
  await fuss(studi).getByRole('button', { name: 'Auswahl prüfen' }).click();
  await fuss(studi).getByText('Du hast noch nichts gewählt').waitFor();
  await bild(studi, 'ifc-studi');
  await studi.getByRole('button', { name: 'Lösung im Modell zeigen' }).click();
  wahr(!(await studi.getByRole('button', { name: 'Auswahl prüfen' }).count()), 'Die gezeigte Lösung ließe sich prüfen');
  await studi.getByRole('button', { name: 'Lösung ausblenden' }).click();
  await studi.waitForTimeout(500);
  await mitte(innen);
  await studi.waitForTimeout(300);
  await fuss(studi).getByRole('button', { name: 'Auswahl prüfen' }).click();
  await bild(studi, 'ifc-geprueft');
  await fuss(studi).getByText('Du hast noch nichts gewählt').waitFor({ state: 'detached' });
  await fuss(studi).getByText('Geschafft.').waitFor();

  // Im Leeren Skript ist das Modell auch zu sehen, die Lösung nicht.
  await studi.evaluate(content => window.jupyterapp.serviceManager.contents.save('skript.ipynb', { type: 'notebook', format: 'json', path: 'skript.ipynb', name: 'skript.ipynb', content }), skript);
  await oeffnen(studi, 'skript.ipynb');
  await studi.locator('.jp-NotebookPanel:visible .binf-modell-kopf', { hasText: 'haus.ifc' }).waitFor();
  await innen.waitFor({ timeout: 60_000 });
  await bild(studi, 'ifc-skript');
  wahr(!(await studi.getByRole('button', { name: 'Lösung im Modell zeigen' }).count()), 'Leeres Skript zeigt die Lösung');
}, { leer: true, dozent: true });
await pruefe('KI: Bilder erkennen im Schritt, Beamer gleich, eigener Fotosatz im Notebook', async (seite, kontext) => {
  await seite.evaluate(async () => {
    const c = window.jupyterapp.serviceManager.contents;
    const datei = (path, content) => c.save(path, { type: 'file', format: 'text', path, name: path, content });
    await datei('risse.json', await (await fetch('../ki/bilder/beispiele/risse.json')).text());
    await c.save('ki.ipynb', { type: 'notebook', format: 'json', path: 'ki.ipynb', name: 'ki.ipynb', content: { nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python', display_name: 'Python' } }, cells: [] } });
    await datei('ki.lektion', JSON.stringify({ format: 'binf-lektion', version: 1, titel: 'KI', notebook: 'ki.ipynb', schritte: [
      { art: 'loesen', titel: 'Sammeln', auftrag: 'Sortiert die Fotos.' }, { art: 'loesen', titel: 'Austricksen', auftrag: 'Täuscht sie.', anwendung: { name: 'ki-bilder', datei: 'risse.json', start: { station: 'austricksen' } } }, { art: 'erklaeren', titel: 'Weiter', auftrag: 'Was fällt auf?', anwendung: { name: 'ki-bilder', datei: 'risse.json' } }, { art: 'erklaeren', titel: 'Ende', auftrag: 'Nur Text.' }] }));
  });
  await oeffnen(seite, 'ki.lektion');
  const form = seite.locator('.binf-lektion-seite:visible'), dialog = seite.locator('.binf-modell-einstellen');
  await form.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
  await form.locator('.binf-lektion-titel').first().click();
  await form.getByRole('button', { name: '+ KI: Bilder erkennen' }).click();
  await form.getByLabel('Fotosatz').selectOption('risse.json');
  await form.getByRole('button', { name: 'Anfang einstellen …' }).click();
  await dialog.locator('.binf-modell-meldung').waitFor({ state: 'hidden', timeout: 60_000 });
  await bild(seite, 'ki-einstellen');
  await dialog.getByRole('button', { name: 'So beginnt der Schritt' }).click();
  await form.getByText('Gespeichert: So beginnt der Schritt.').waitFor();
  await form.getByLabel('Fotosatz').scrollIntoViewIfNeeded(); await bild(seite, 'ki-formular'); await lesbar(seite, 'Formular mit KI');
  const [weg] = await Promise.all([seite.waitForEvent('download'), form.getByRole('button', { name: 'Leeres Skript' }).click()]);
  const skript = JSON.parse(readFileSync(await weg.path(), 'utf8'));
  wahr(skript.metadata.binf_modelle?.['risse.json'], 'Der Fotosatz fehlt im Leeren Skript');

  const beamer = await vorfuehren(seite, kontext, form.getByRole('button', { name: 'Vorführen', exact: true }));
  const gehe = nr => seite.locator('.binf-regie-ablauf button').nth(nr - 1).click();
  const hier = seite.frameLocator('.jp-NotebookPanel:visible .binf-modell:visible iframe'), vorn = beamer.frameLocator('.binf-publikum-seite iframe');
  const station = f => f.locator('#schritte [aria-current]').innerText();
  const gleichauf = async was => { for (let i = 0; i < 100; i++) { const [a, b] = await Promise.all([station(hier), station(vorn)].map(p => p.catch(() => null))); if (a && a === b && (!was || a.includes(was))) return; await seite.waitForTimeout(200); } throw new Error(`Beamer zeigt eine andere Station: ${await station(hier)} / ${await station(vorn)}`); };
  await gleichauf();
  await gehe(2);
  await gleichauf('Austricksen');
  await bild(seite, 'ki-regie'); await bild(beamer, 'ki-beamer');
  // Was hier geklickt wird, kommt vorn an. Der nächste Schritt macht an derselben Stelle weiter.
  await hier.locator('#schritte button').first().click();
  const erste = await station(hier);
  await gleichauf(erste);
  await gehe(3);
  await seite.waitForTimeout(500);
  wahr(await station(hier) === erste, 'Ohne eigenen Anfang springt der Schritt zurück');
  await gehe(4);
  await beamer.locator('.binf-publikum-seite iframe').waitFor({ state: 'detached' });
  await gehe(3);
  await gleichauf(erste);
  await beamer.close();

  const studi = await kontext.newPage();
  await studi.goto(`${basis}/lab/index.html`);
  await studi.waitForFunction(() => window.jupyterapp?.restored.then(() => true), null, { timeout: 60_000 });
  await studi.evaluate(async content => {
    const c = window.jupyterapp.serviceManager.contents;
    await c.delete('risse.json');
    await c.save('skript.ipynb', { type: 'notebook', format: 'json', path: 'skript.ipynb', name: 'skript.ipynb', content });
  }, skript);
  await oeffnen(studi, 'skript.ipynb');
  await studi.locator('.jp-NotebookPanel:visible').getByLabel('Zu einem Schritt springen').selectOption('1');
  await studi.frameLocator('.jp-NotebookPanel:visible .binf-modell iframe').locator('#schritte [aria-current]', { hasText: 'Austricksen' }).waitFor({ timeout: 60_000 });
  await bild(studi, 'ki-studi');
}, { leer: true, dozent: true });
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
