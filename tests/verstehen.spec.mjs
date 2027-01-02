// Prüft „IFC verstehen“ (ifc/?verstehen): node tests/verstehen.spec.mjs [chromium|firefox|webkit] [dist]
// NUR=Wort lässt nur Prüfungen mit diesem Wort laufen, BILDER=Ordner legt Bilder ab.
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2), wurzel = resolve(dist);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname), datei = normalize(join(wurzel, pfad.endsWith('/') ? `${pfad}index.html` : pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`, seite = `${basis}/ifc/?verstehen`;
const browser = await playwright[name].launch({ headless: name !== 'firefox', ...(name === 'firefox' ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {}) });
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');
const inhalte = JSON.parse(readFileSync(join(wurzel, 'ifc/verstehen/grundlagen.json'), 'utf8')), uebungen = inhalte.kapitel.flatMap(k => k.uebungen);

const gleich = (ist, soll, was) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
const k = (s, n, exact = true) => s.getByRole('button', { name: n, exact });
const bild = (s, n) => process.env.BILDER && s.waitForTimeout(600).then(() => s.screenshot({ path: `${process.env.BILDER}/verstehen-${n}.png` }));
const fremde = [];
const neu = async (optionen = {}) => {
  const s = await (await browser.newContext({ locale: 'de-DE', viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', ...optionen })).newPage();
  s.setDefaultTimeout(15_000);
  s.abstuerze = [];
  s.on('pageerror', e => s.abstuerze.push(String(e)));
  s.on('request', r => !r.url().startsWith(basis) && /^(http|ws)/.test(r.url()) && fremde.push(r.url()));
  return s;
};
const auf = async (s, nr) => {
  await s.goto(nr ? `${seite}#${nr}` : seite);
  await s.locator(nr ? '.fuss' : '.uebungskarten').first().waitFor();
};
const lesbar = async (s, wo) => {
  await s.waitForTimeout(250);
  await s.evaluate(kontrast);
  gleich(await s.evaluate(() => window.kontrast().aus), {}, `${wo}: zu blass`);
  gleich(await s.evaluate(() => Math.max(0, document.scrollingElement.scrollWidth - innerWidth)), 0, `${wo}: breiter als der Bildschirm`);
};
/** Ersetzt im Editor etwas, wie jemand, der tippt */
const tippen = async (s, zeile, alt, neuerText) => {
  const z = s.locator('.cm-line', { hasText: zeile }).first();
  await z.evaluate((n, a) => {
    const lauf = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    const auswahl = getSelection();
    let text = '';
    const knoten = [];
    while (lauf.nextNode()) { knoten.push([lauf.currentNode, text.length]); text += lauf.currentNode.data; }
    const von = text.lastIndexOf(a), ort = p => { const [t, ab] = knoten.findLast(([, q]) => q <= p); return [t, p - ab]; };
    document.querySelector('.cm-content').focus({ preventScroll: true });
    auswahl.setBaseAndExtent(...ort(von), ...ort(von + a.length));
  }, alt);
  await s.waitForTimeout(120);
  await s.keyboard.insertText(neuerText);
};

let fehler = 0;
const pruefe = (titel, tun) => async () => {
  if (process.env.NUR && !titel.includes(process.env.NUR)) return;
  const t = Date.now(), seiten = [];
  try {
    await tun(s => (seiten.push(s), s));
    gleich(seiten.flatMap(s => s.abstuerze), [], 'Fehler auf der Seite');
    console.log(`ok      ${titel} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 10).join('\n        ')}`);
  }
  await Promise.all(seiten.map(s => s.context().close()));
};

/** Jede Übung von vorn bis hinten. So ist sicher, dass jede Aufgabe lösbar ist und jede Lösung eine gültige Datei ergibt. */
const durchgehen = (rest, von) => pruefe(`Alle Übungen lassen sich lösen (${rest + 1} von ${von})`, async mit => {
  const s = mit(await neu());
  for (const [i, u] of uebungen.entries()) {
    if (i % von !== rest) continue;
    await auf(s, i + 1);
    await s.locator('.fuehrung h2', { hasText: u.titel }).waitFor();
    for (const [n, x] of u.schritte.entries()) {
      const wo = `${u.titel}, Schritt ${n + 1}`;
      if (x.frage) {
        const a = s.locator('.antworten button'), falsch = x.frage.richtig ? 0 : 1;
        await a.nth(falsch).click();
        await s.locator('.daneben').waitFor();
        await a.nth(x.frage.richtig).click();
      }
      if (x.finde || x.ziele) {
        gleich(await s.locator('.aufgabe.gut').count(), 0, `${wo}: schon gelöst, bevor jemand etwas getan hat`);
        await k(s, 'Lösung zeigen').click();
      }
      (x.frage || x.finde || x.ziele) && await s.locator('.aufgabe.gut').waitFor().catch(() => { throw new Error(`${wo}: Die Lösung zählt nicht.`); });
      gleich(await s.locator('.textstand').textContent(), '', `${wo}: Meldung am Text`);
      await k(s, 'Weiter').click();
    }
    await s.getByText('Das nimmst du mit').waitFor();
  }
  await auf(s);
  gleich(await s.locator('.uebungskarten .erledigt').count(), uebungen.filter((_, i) => i % von === rest).length, 'geschaffte Übungen auf der Übersicht');
});

const verknuepft = pruefe('Modell, Text, Tabelle und Beziehungen zeigen dasselbe, Ändern zeichnet neu', async mit => {
  const s = mit(await neu());
  await auf(s);
  await bild(s, 'uebersicht');
  await lesbar(s, 'Übersicht');
  await s.getByRole('link', { name: 'Modell und Text' }).click();
  await s.locator('.fuss').waitFor();
  // Die Tür ist im Anfangsblick rechts von der Mitte zu sehen.
  const b = await s.locator('canvas.modellbild').boundingBox();
  await s.waitForTimeout(700);
  await s.mouse.click(b.x + b.width * 0.66, b.y + b.height * 0.6);
  await s.locator('.aufgabe.gut').waitFor();
  gleich(await s.locator('.werte header strong').textContent(), '#320 IfcDoor', 'Tabelle nach dem Klick auf die Tür');
  await s.locator('.cm-line.dran', { hasText: '#320=IFCDOOR' }).waitFor();
  gleich(await s.locator('.kasten[aria-current=true] small').textContent(), '#320', 'Bild der Beziehungen');
  // Wer zeigt auf die Tür? Ihre Beziehungen, und dahinter die Öffnung.
  gleich((await s.locator('.kasten.beziehung small').allTextContents()).sort(), ['#330', '#80'], 'Beziehungen der Tür');
  await s.locator('.kasten', { hasText: '#330' }).click();
  await s.locator('.cm-line.dran', { hasText: '#330=IFCRELFILLSELEMENT' }).waitFor();
  await lesbar(s, 'Übung');

  const foto = () => s.locator('canvas.modellbild').screenshot();
  await auf(s, 2);
  await k(s, 'Schritt 3').click();
  await s.waitForTimeout(700);
  const vorher = await foto();
  await tippen(s, '#206=IFCEXTRUDEDAREASOLID', '2.5', '2,8');
  await s.locator('.textstand.schlecht', { hasText: 'Zahlen haben hier einen Punkt' }).waitFor();
  gleich(Buffer.compare(vorher, await foto()), 0, 'mit einem Fehler im Text bleibt das Modell stehen');
  await bild(s, 'fehler');
  await tippen(s, '#206=IFCEXTRUDEDAREASOLID', '2,8', '3.');
  await s.locator('.aufgabe.gut').waitFor();
  await s.waitForTimeout(900);
  const nachher = await foto();
  gleich(Buffer.compare(vorher, nachher) !== 0, true, 'das Modell ändert sich mit dem Text');
  await k(s, 'Ursprünglicher Text').click();
  await s.locator('.cm-line', { hasText: '#206=IFCEXTRUDEDAREASOLID(#107,$,#11,2.5);' }).waitFor();
  await s.waitForTimeout(900);
  gleich(Buffer.compare(nachher, await foto()) !== 0, true, 'und mit dem Zurücksetzen wieder');
});

const neben = pruefe('Die Modellansicht bleibt, wie sie ist, und führt in einem eigenen Tab hierher', async mit => {
  const s = mit(await neu());
  await s.goto(`${basis}/ifc/?beispiel`);
  await s.waitForFunction(() => !document.body.classList.contains('leer') && document.querySelector('.fortschritt')?.hidden);
  await s.waitForTimeout(2200); // so lange wartet die Modellansicht, bis sie ihren Stand merkt
  const [tab] = await Promise.all([s.context().waitForEvent('page'), s.getByRole('link', { name: 'IFC verstehen' }).first().click()]);
  await tab.getByRole('heading', { name: 'IFC verstehen', level: 2 }).waitFor();
  await tab.getByRole('link', { name: 'Typ und Exemplar' }).click();
  await tab.locator('.fuss').waitFor();
  await s.reload();
  await s.goto(`${basis}/ifc/`);
  await k(s, 'Weiterarbeiten').waitFor();
  gleich(/beispielhaus\.ifc/.test(await s.locator('.weiter').textContent()), true, 'zuletzt geöffnet ist noch das Modell von vorher');
});

const eigenes = pruefe('Eigene Datei aufschlüsseln, eigene Übung vormachen, speichern, öffnen', async mit => {
  const s = mit(await neu({ acceptDownloads: true }));
  await auf(s);
  const wahl = s.waitForEvent('filechooser');
  await k(s, 'IFC-Datei aufschlüsseln').click();
  await (await wahl).setFiles(join(wurzel, 'ifc/beispielhaus.ifc'));
  await s.locator('.werte header strong').waitFor();
  gleich(await s.locator('.fuehrung').count(), 0, 'ohne Aufgaben');
  await s.goBack();
  await s.locator('.uebungskarten').first().waitFor();

  await auf(s, 10);
  await s.locator('.kasten', { hasText: '#104' }).click();
  await tippen(s, '#107=IFCRECTANGLEPROFILEDEF', '4.', '5.');
  await s.waitForTimeout(500);
  await k(s, 'IFC-Grundlagen').click();
  await k(s, 'Dozentenmodus einschalten').click();
  await k(s, 'Eigene Übungen').click();
  await s.getByLabel('Name der Sammlung').fill('Meine Übungen');
  await s.getByLabel('Titel').fill('Wand verlängern');
  await s.getByLabel(/^Text\. #12/).fill('Mach die Wand <b>5 m</b> lang, siehe #107.');
  await k(s, 'Meine Änderung ist die Lösung').click();
  gleich(await s.locator('.erstellen .ziel > span').allTextContents(), ['#107 XDim'], 'erkanntes Ziel');
  await bild(s, 'erstellen');
  await lesbar(s, 'Eigene Übungen');
  await s.getByLabel(/^Markierte Zeilen/).fill('#9999');
  await k(s, 'Ausprobieren').click();
  await s.locator('.erstellen .warnung', { hasText: 'Zeile #9999 gibt es in diesem Modell nicht' }).waitFor();
  await s.getByLabel(/^Markierte Zeilen/).fill('#107');
  const laden = s.waitForEvent('download');
  await k(s, 'Datei speichern').click();
  const datei = await laden;
  gleich(datei.suggestedFilename(), 'meine-uebungen.json', 'Dateiname');
  const pfad = await datei.path();
  await k(s, 'Ausprobieren').click();
  await s.locator('.fuehrung h2', { hasText: 'Wand verlängern' }).waitFor();
  gleich([await s.locator('.schritt b').count(), await s.locator('.schritt p').first().textContent()], [0, 'Mach die Wand <b>5 m</b> lang, siehe #107.'], 'Text kommt nie als HTML hinein');
  await k(s, 'Lösung zeigen').click();
  await s.locator('.aufgabe.gut').waitFor();

  const t = mit(await neu());
  await auf(t);
  const oeffnen = async f => {
    await t.locator('.inhalte').click();
    const w = t.waitForEvent('filechooser');
    await k(t, 'Datei öffnen').click();
    await (await w).setFiles(f);
  };
  await oeffnen({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"anders"}') });
  await t.getByText('Das ist keine Datei mit Übungen').waitFor();
  await k(t, 'Verstanden').click();
  await oeffnen(pfad);
  await t.getByRole('link', { name: 'Wand verlängern' }).click();
  await t.locator('.fuehrung h2', { hasText: 'Wand verlängern' }).waitFor();
});

const geraete = pruefe('Dunkel, am Handy und auf kleinen Laptops', async mit => {
  const d = mit(await neu({ colorScheme: 'dark', viewport: { width: 1280, height: 640 } }));
  await auf(d, 6);
  await k(d, 'Schritt 2').click();
  await bild(d, 'dunkel');
  await lesbar(d, 'dunkel');
  const h = mit(await neu({ viewport: { width: 390, height: 780 }, ...(name === 'firefox' ? {} : { hasTouch: true }) }));
  await auf(h, 5);
  await h.waitForTimeout(600);
  gleich(await h.evaluate(() => document.querySelector('main').scrollTop), 0, 'am Handy beginnt die Übung oben');
  await bild(h, 'handy');
  await h.evaluate(() => document.querySelector('.textseite').scrollIntoView());
  await h.waitForTimeout(500);
  const [z, r] = [await h.locator('.cm-line.dran').first().boundingBox(), await h.locator('.cm-scroller').boundingBox()];
  gleich(z.y >= r.y - 1 && z.y < r.y + r.height, true, 'am Handy steht der Text an der markierten Zeile');
  await lesbar(h, 'Handy');
});

const teile = [verknuepft, neben, eigenes, geraete, ...[0, 1, 2].map(i => durchgehen(i, 3))];
// In Firefox bekommt nur das vorderste Fenster Bilder. Sonst immer zwei zugleich, mehr bremst das Zeichnen zu sehr.
const arbeiter = async () => { for (let t = teile.shift(); t; t = teile.shift()) await t(); };
await Promise.all([...Array(name === 'firefox' ? 1 : 3)].map(arbeiter));
if (fremde.length) { fehler++; console.log(`FEHLER  Anfragen nach außen: ${[...new Set(fremde)].join(' ')}`); }
await browser.close();
server.close();
console.log(fehler ? `${fehler} fehlgeschlagen` : 'Alles in Ordnung');
process.exitCode = fehler ? 1 : 0;
