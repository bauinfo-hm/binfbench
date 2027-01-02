// Prüft die IFC-Modell-Umgebung: node tests/ifc.spec.mjs [chromium|firefox|webkit] [dist] [PFAD/hosting/bench-live]
// Mit dem Ordner des Dienstes (corneliuspreidel/iabi_server, dort vorher „npm ci“) läuft auch die Live-Runde.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', dienstordner] = process.argv.slice(2);
const wurzel = resolve(dist), KEY = 'TESTTESTTESTTESTTESTTEST', PORT = Number(process.env.PORT) || 18091, DIENST = `http://localhost:${PORT}`;
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname), datei = normalize(join(wurzel, pfad.endsWith('/') ? `${pfad}index.html` : pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  if (pfad === '/jupyter-lite.json') return o.end(JSON.stringify({ 'jupyter-config-data': { binfLive: `${DIENST}/live` } }));
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
// Firefox kann im Test nur mit Fenster 3D, ohne Bildschirm also „xvfb-run node …“.
const browser = await playwright[name].launch({ headless: name !== 'firefox', ...(name === 'firefox' ? { firefoxUserPrefs: { 'webgl.force-enabled': true } } : {}) });
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');

// Mit Fenster bekommt in Firefox nur das vorderste Bilder, dort läuft deshalb alles nacheinander.
const zugleich = async aufgaben => { if (name !== 'firefox') return Promise.all(aufgaben.map(a => a())); for (const a of aufgaben) await a(); };
const gleich = (ist, soll, was) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
const k = (s, n, exact = true) => s.getByRole('button', { name: n, exact });
const bereich = (s, n) => s.locator('.schiene').getByRole('button', { name: n }).click();
/** Was an ist, steht oben links und geht dort, mit demselben Knopf und mit Escape wieder aus. */
const ausschalten = () => pruefe('Schnitt, Messen und Farben gehen wieder aus', async mit => {
  const s = mit(await haus()), karten = () => s.locator('.karte h2').allTextContents(), an = n => s.locator('.werkzeugleiste').getByRole('button', { name: n });
  for (const aus of [() => an('Schnitt').click(), () => k(s, 'Schnitt ausschalten').click(), () => s.keyboard.press('Escape')]) {
    await an('Schnitt').click();
    await s.locator('.schnittgriff').waitFor();
    await aus();
    gleich([await karten(), await s.locator('.schnittgriff').count(), await an('Schnitt').getAttribute('aria-pressed')], [[], 0, 'false'], 'nach dem Ausschalten');
  }
  await an('Schnitt').click();
  await an('Einfärben').click();
  await s.getByLabel('Einfärben nach').selectOption({ index: 1 });
  await s.locator('.kartenkopf', { hasText: 'Einfärben' }).click();
  gleich(await karten(), ['Schnitt', 'Einfärben'], 'zugeklappt');
  await bild(s, 'karten-zu');
  await s.locator('.schnittgriff').click();
  await s.locator('.stufen').waitFor();
  await an('Messen').click();
  await an('Messen').click();
  await k(s, 'Farben ausschalten').click();
  gleich(await karten(), ['Schnitt'], 'nur noch Schnitt');
});
const kachel = (s, n) => s.locator('.kachel', { hasText: n }).click();
const offen = s => s.waitForFunction(() => !document.body.classList.contains('leer') && document.querySelector('.fortschritt')?.hidden);
const bild = (s, n) => process.env.BILDER && s.waitForTimeout(700).then(() => s.screenshot({ path: `${process.env.BILDER}/ifc-${n}.png` }));
const fremde = [];
const neu = async (optionen = {}) => {
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: { width: 1366, height: 768 }, serviceWorkers: 'block', ...optionen }), s = await kontext.newPage();
  s.setDefaultTimeout(15_000);
  s.abstuerze = [];
  s.on('pageerror', e => s.abstuerze.push(String(e)));
  s.on('request', r => !r.url().startsWith(basis) && !r.url().startsWith(DIENST) && !(s.ki && r.url().startsWith(s.ki)) && /^(http|ws)/.test(r.url()) && fremde.push(r.url()));
  return s;
};
const haus = async (optionen, anhang = '?beispiel') => {
  const s = await neu(optionen);
  await s.goto(`${basis}/ifc/${anhang}`);
  await offen(s);
  return s;
};
const lesbar = async (s, wo) => {
  await s.waitForTimeout(250);
  await s.evaluate(kontrast);
  gleich(await s.evaluate(() => window.kontrast().aus), {}, `${wo}: zu blass`);
  gleich(await s.evaluate(() => Math.max(0, document.scrollingElement.scrollWidth - innerWidth)), 0, `${wo}: breiter als der Bildschirm`);
};
let fehler = 0;
/** NUR=Wort lässt nur Prüfungen mit diesem Wort im Titel laufen. */
const pruefe = async (titel, tun) => {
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

const ansehen = () => pruefe('Beispielhaus öffnen, Bauteil wählen, schneiden, messen', async mit => {
  const s = mit(await neu());
  await s.goto(`${basis}/ifc/`);
  await bild(s, 'start');
  await k(s, 'Beispielhaus ansehen').click();
  await offen(s);
  await s.getByPlaceholder('Bauteil suchen').fill('Innenwand längs EG');
  await s.getByRole('button', { name: 'Innenwand längs EG', exact: true }).dblclick();
  await s.locator('.details').getByText('Pset_WallCommon').first().waitFor();
  gleich(await k(s, 'Durchsicht').getAttribute('aria-pressed'), 'true', 'verdecktes Bauteil scheint durch');
  await bild(s, 'bauteil');
  await k(s, 'Schnitt').click();
  await s.locator('.stufen').getByRole('button', { name: 'Erdgeschoss' }).click();
  await s.locator('.karte output').getByText('1,2 m').waitFor();
  const griff = await s.locator('.schnittgriff').boundingBox();
  await s.mouse.move(griff.x + 19, griff.y + 19);
  await s.mouse.down();
  await s.mouse.move(griff.x + 19, griff.y - 30, { steps: 4 });
  await s.mouse.up();
  await s.waitForFunction(() => parseFloat(document.querySelector('.karte output').value.replace(',', '.')) > 1.5);
  await bild(s, 'schnitt');
  await k(s, 'Zeichnung').click();
  await s.waitForFunction(() => document.querySelector('img.zeichnung')?.naturalWidth > 0);
  const [svg] = await Promise.all([s.waitForEvent('download'), k(s, 'Als SVG speichern').click()]);
  gleich(/<path|<polygon|<line/.test(readFileSync(await svg.path(), 'utf8')), true, 'Linien in der Zeichnung');
  await k(s, 'Messen').click();
  const f = await s.locator('canvas').boundingBox();
  for (const x of [0.45, 0.6]) await s.mouse.click(f.x + f.width * x, f.y + f.height * 0.55);
  await s.locator('.masszahl').getByText(/\d m/).waitFor();
});
const pruefen = () => pruefe('IDS, Kollisionen, Anmerkungen speichern und wieder laden', async mit => {
  const s = mit(await haus());
  await bereich(s, 'Prüfen');
  await kachel(s, 'Anforderungen');
  await k(s, 'Beispielprüfung', false).click();
  await s.locator('.bilanz').getByText('nicht erfüllt').waitFor();
  gleich(await s.locator('.pruefung').evaluateAll(l => l.filter(x => x.dataset.lage === 'schlecht').length), 3, 'nicht erfüllt');
  await bild(s, 'ids');
  await k(s, 'Alle Prüfungen').click();
  gleich(await s.locator('.kachel').nth(1).locator('.lage').textContent(), '3 von 6 erfüllt', 'Kachel');
  await kachel(s, 'Kollisionen');
  await k(s, 'Haustechnik dazuladen', false).click();
  await s.waitForFunction(() => document.querySelector('.paar select')?.options.length > 2 && document.querySelector('.fortschritt')?.hidden);
  await k(s, 'Suchen').click();
  await s.getByText('5 Stellen gefunden.').waitFor();
  await s.locator('.fund').first().click();
  await bild(s, 'kollision');
  await s.locator('.zeile:has(.fund)').first().getByRole('button', { name: 'Anmerken' }).click();
  await bereich(s, 'Anmerkungen');
  await s.locator('.anmerkung').first().waitFor();
  const [datei] = await Promise.all([s.waitForEvent('download'), k(s, 'Als BCF speichern').click()]);
  const z = mit(await haus({}));
  await bereich(z, 'Anmerkungen');
  const [wahl] = await Promise.all([z.waitForEvent('filechooser'), k(z, 'BCF-Datei laden').click()]);
  await wahl.setFiles({ name: 'a.bcfzip', mimeType: 'application/zip', buffer: readFileSync(await datei.path()) });
  await z.locator('.nadel').waitFor();
  await z.locator('.anmerkung').first().click();
  await z.locator('.details').getByText('Innenwand', { exact: false }).first().waitFor();
});
const anmerken = () => pruefe('Anmerkung an einer Stelle anlegen, beantworten, ändern', async mit => {
  const s = mit(await haus()), f = await s.locator('canvas').boundingBox();
  await k(s, 'Anmerken').click();
  await s.mouse.click(f.x + f.width * 0.5, f.y + f.height * 0.45);
  await s.locator('.nadel.offen').waitFor();
  await k(s, 'Frage').click();
  await s.getByLabel('Titel').fill('Stimmt das so?');
  await k(s, 'Anlegen').click();
  await s.locator('.anmerkung').click();
  await s.getByLabel('Antwort').fill('Ja.');
  await s.keyboard.press('Enter');
  await s.locator('.antwort').getByText('Ja.').waitFor();
  await k(s, 'erledigt').click();
  await k(s, 'Ändern').click();
  await s.getByLabel('Titel').fill('Stimmt so');
  await k(s, 'Ändern').click();
  await s.locator('.titelzeile').getByText('Stimmt so').waitFor();
  await s.locator('.nadel.erledigt').waitFor();
});
const liste = () => pruefe('Liste mit Summe, als CSV', async mit => {
  const s = mit(await haus());
  await bereich(s, 'Liste');
  await s.getByText('Summe über 14 Bauteile').waitFor();
  await s.getByLabel('Gruppieren nach').selectOption('Geschoss');
  gleich(await s.locator('.gruppenkopf').count(), 3, 'Gruppen');
  await s.getByLabel('Gruppieren nach').selectOption('');
  await s.getByLabel('Zeilen filtern').fill('material: kalk');
  await s.getByText('4 von 14').waitFor();
  await k(s, 'Nach Ansichtsfläche brutto einfärben').click();
  await s.locator('.werkzeugleiste [aria-pressed=true]', { hasText: 'Einfärben' }).waitFor();
  await s.getByLabel('Zeilen filtern').fill('');
  await s.getByText('14 Zeilen').waitFor();
  const hoch = () => s.locator('.unten').evaluate(x => x.offsetHeight), vorher = await hoch(), g = await s.locator('.griff.quer').boundingBox();
  await s.mouse.move(g.x + 300, g.y);
  await s.mouse.down();
  await s.mouse.move(g.x + 300, g.y - 100, { steps: 3 });
  await s.mouse.up();
  gleich(await hoch(), vorher + 100, 'Höhe nach dem Ziehen');
  const [datei] = await Promise.all([s.waitForEvent('download'), k(s, 'Als CSV speichern').click()]);
  gleich(readFileSync(await datei.path(), 'utf8').trim().split('\n').length >= 15, true, 'Zeilen im CSV');
});
const oeffnen = async (s, name, text) => {
  await s.goto(`${basis}/ifc/`);
  const [wahl] = await Promise.all([s.waitForEvent('filechooser'), k(s, 'IFC-Datei öffnen').click()]);
  await wahl.setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
  await offen(s);
};
const vergleich = () => pruefe('Zwei Fassungen vergleichen, Zeile in der Datei lesen', async mit => {
  const s = mit(await haus());
  await bereich(s, 'Prüfen');
  await kachel(s, 'Fassungen');
  await k(s, 'Umgeplante Fassung dazuladen').click();
  await s.getByText('47 unverändert').waitFor();
  gleich(await s.locator('.pruefung:visible .marke').allTextContents(), ['1', '8', '1'], 'neu, geändert, entfernt');
  await s.locator('.pruefung:visible summary').nth(1).click();
  await s.getByText('vorher F30, jetzt F60').waitFor();
  await k(s, 'Innenwand quer EG').click();
  await s.locator('.geaendert').getByText('um 0,50 m verschoben').waitFor();
  await bild(s, 'vergleich');
  await s.getByText('So steht es in der Datei').click();
  await s.locator('.zeilen code').getByText('=IFCWALL(').waitFor();
  await s.locator('.zeilen dd').getByRole('button', { name: 'IfcLocalPlacement' }).click();
  await s.locator('.zeilen code').getByText('=IFCLOCALPLACEMENT(').waitFor();
  await lesbar(s, 'Vergleich und Dateizeilen');
  await k(s, 'Zurück').click();
  await k(s, 'Vorher').click();
  await s.locator('.geaendert').waitFor({ state: 'hidden' });
});
const check = () => pruefe('Modell-Check findet eingebaute Fehler', async mit => {
  const s = mit(await neu());
  // Stütze 2 bekommt Kennung und Lage von Stütze 1, der Träger verliert Namen und Klasse.
  let text = readFileSync(new URL('../ifc/public/beispielhaus.ifc', import.meta.url), 'utf8');
  const [eins, zwei] = [...text.matchAll(/^#\d+=IFCCOLUMN\('([^']+)',\$,'[^']*',\$,\$,(#\d+),/gm)];
  text = text.replace(zwei[0], zwei[0].replace(zwei[1], eins[1]).replace(zwei[2], eins[2])).replace(/=IFCBEAM\(('[^']+'),\$,'[^']*'(.*)\.BEAM\.\);/, "=IFCBUILDINGELEMENTPROXY($1,$,$$$2.NOTDEFINED.);");
  await oeffnen(s, 'fehler.ifc', text);
  await bereich(s, 'Prüfen');
  await s.locator('.kachel').getByText('2 Fehler, 3 Hinweise').waitFor();
  await kachel(s, 'Modell-Check');
  await k(s, 'Als Anmerkungen').click();
  await s.getByText('5 Anmerkungen angelegt.').waitFor();
  await bereich(s, 'Anmerkungen');
  gleich(await s.locator('.anmerkung').count(), 5, 'Anmerkungen');
});
const schreiben = () => pruefe('IDS selbst schreiben, prüfen, speichern, wieder bearbeiten', async mit => {
  const s = mit(await haus()), f = s.locator('fieldset');
  await bereich(s, 'Prüfen');
  await kachel(s, 'Anforderungen');
  await k(s, 'Selbst schreiben', false).click();
  await k(s, 'Nur für manche davon').click();
  await f.nth(0).getByLabel('Angabe').selectOption('p:Pset_WallCommon|IsExternal');
  await f.nth(1).getByLabel('Angabe').selectOption('p:Pset_WallCommon|ThermalTransmittance');
  await f.nth(1).getByLabel('Bedingung').selectOption('max');
  await f.nth(1).getByRole('textbox').fill('0,2');
  const [datei] = await Promise.all([s.waitForEvent('download'), k(s, 'Als IDS-Datei speichern').click()]);
  gleich(/maxInclusive value="0.2"/.test(readFileSync(await datei.path(), 'utf8')), true, 'Grenze in der Datei');
  await k(s, 'Am Modell prüfen').click();
  await s.locator('.bilanz').getByText('nicht erfüllt').waitFor();
  await k(s, 'Anforderungen bearbeiten').click();
  gleich(await f.nth(1).getByRole('textbox').inputValue(), '0,2', 'Wert nach dem Bearbeiten');
});
const kosten = () => pruefe('Mengen nach Kostengruppe mit Preisen', async mit => {
  const s = mit(await haus());
  await bereich(s, 'Liste');
  await k(s, 'Mengen und Kosten').click();
  await s.getByLabel('Preis je m² für 331', { exact: false }).fill('1.000,50');
  await s.locator('.kosten .summe').getByText(/179\.145,53/).waitFor();
  await k(s, 'Gruppen einfärben').click();
  await bild(s, 'kosten');
});
const weiter = () => pruefe('Weiterarbeiten nach dem Neuladen, Link mit Modell fragt vorher', async mit => {
  const s = mit(await haus());
  const gemerkt = () => s.evaluate(() => new Promise(f => {
    indexedDB.open('binf-ifc').onsuccess = e => {
      const db = e.target.result;
      db.transaction('arbeit').objectStore('arbeit').count().onsuccess = a => (db.close(), f(a.target.result));
    };
  }));
  for (let i = 0; i < 40 && !(await gemerkt()); i++) await s.waitForTimeout(250);
  await s.goto(`${basis}/ifc/`);
  await k(s, 'Weiter', false).first().click();
  await offen(s);
  const z = mit(await neu());
  await z.goto(`${basis}/ifc/?modell=${encodeURIComponent('https://example.org/haus.ifc')}`);
  await z.getByText('haus.ifc von example.org').waitFor();
  await k(z, 'Abbrechen').click();
  await k(z, 'Beispielhaus ansehen').waitFor();
});
const lesen = () => pruefe('Kontrast und Breite, hell und dunkel, Laptop und Handy', mit => zugleich(['light', 'dark'].flatMap(colorScheme => [[1366, 768], [1100, 700], [390, 780]].map(([width, height]) => async () => {
  const wo = `${colorScheme}-${width}`, s = mit(await haus({ colorScheme, viewport: { width, height } }));
  for (const b of ['Aufbau', 'Prüfen', 'Anmerkungen', 'Liste', 'Live']) {
    if ((await s.locator('.schiene').getByRole('button', { name: b }).getAttribute('aria-pressed')) !== 'true') await bereich(s, b);
    const sehen = async zusatz => { await lesbar(s, `${wo} ${b}${zusatz}`); await bild(s, `${wo}-${b}${zusatz}`); };
    if (b === 'Prüfen') {
      await kachel(s, 'Modell-Check');
      await s.locator('.pruefung[data-lage=hinweis] summary').first().click();
      await sehen('-check');
      await k(s, 'Alle Prüfungen').click();
      await sehen('-kacheln');
      await kachel(s, 'Anforderungen');
      await k(s, 'Selbst schreiben', false).click();
      await k(s, 'Nur für manche davon').click();
      await sehen('-schreiben');
      await k(s, 'Zurück').click();
      await k(s, 'Beispielprüfung', false).click();
      await s.locator('.pruefung[data-lage=schlecht]:visible summary').first().click();
    }
    await sehen('');
    if (b === 'Liste') {
      await k(s, 'Mengen und Kosten').click();
      await s.locator('.kosten').waitFor();
      await sehen('-kosten');
    }
  }
}))));
const programmieren = () => pruefe('Programmieren: Zellen, Farben im Modell, Fehler, neue Datei, Übung, anhalten', async mit => {
  const s = mit(await haus());
  s.setDefaultTimeout(90_000);
  const legende = () => s.locator('.legende button').evaluateAll(l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
  const zelle = async (code, lage) => {
    await k(s, 'Code').click();
    await s.locator('.cm-content').last().fill(code);
    await s.keyboard.press('Control+Enter');
    await s.waitForFunction(x => document.activeElement.closest('.zelle')?.dataset.lage === x, lage);
    return s.locator('.zelle.code').last().locator('.ausgaben');
  };
  await bereich(s, 'Programmieren');
  await k(s, 'Ausführen').click();
  await s.locator('.ausgaben').getByText('14 Wände').waitFor();
  await s.locator('.kartenkopf', { hasText: 'Einfärben' }).click();
  gleich(await legende(), ['aus Python14', 'nicht betroffen30'], 'Legende');
  const wert = await zelle('waende[:2]', 'gut');
  await wert.locator('.verweis').first().click();
  await s.locator('.details h2').getByText('Außenwand Süd EG').waitFor();
  gleich(await (await zelle('viewer.auswahl(modell)[0].Name', 'gut')).innerText(), "'Außenwand Süd EG'", 'Auswahl in Python');
  await (await zelle('import pandas as pd\npd.DataFrame({"a": [1, 2], "b": ["<img src=x onerror=alert(1)>", ""]})', 'gut')).locator('td').first().waitFor();
  gleich(await s.locator('.ausgaben img').count(), 0, 'Bild aus fremdem HTML');
  const fehler = await zelle('x = 1\nwaende[0].Nam', 'fehler');
  await fehler.getByText('Ein IfcWall hat kein Attribut „Nam“.').waitFor();
  gleich(await s.locator('.fehlerzeile').textContent(), 'waende[0].Nam', 'markierte Zeile');
  await k(s, 'Code').click();
  await s.keyboard.type('modell.by_ty', { delay: 30 });
  await s.locator('.cm-tooltip-autocomplete').getByText('by_type').waitFor();
  for (const [w, h] of [[1366, 768], [390, 780]]) {
    await s.setViewportSize({ width: w, height: h });
    for (const farbe of ['hell', 'dunkel']) {
      await lesbar(s, `Programmieren ${farbe} ${w}`);
      await bild(s, `programm-${farbe}-${w}`);
      await s.locator('#kopf .design').click();
    }
  }
  await s.setViewportSize({ width: 1366, height: 768 });
  const datei = await zelle('waende[0].Name = "Neu"\nmodell.write("neu.ifc")', 'gut');
  await datei.getByRole('button', { name: 'Im Viewer öffnen' }).click();
  await s.waitForFunction(() => document.querySelector('.details .verteilung') && document.querySelector('.details strong').textContent === 'neu.ifc');
  await zelle('while True: pass', 'rechnet');
  await k(s, 'Anhalten').click();
  await s.getByText('Angehalten.').waitFor();
  await k(s, 'Übungen und Dateien').click();
  await s.getByRole('menuitem', { name: '1 Bauteile finden' }).click();
  await k(s, 'Ersetzen').click();
  await s.locator('.markdown').getByText('Aufgabe 1').waitFor();
  await k(s, 'Alles ausführen').click();
  await s.waitForFunction(() => [...document.querySelectorAll('.zelle.code')].every(z => z.dataset.lage === 'gut'));
  await s.reload();
  await offen(s);
  await bereich(s, 'Programmieren');
  await s.locator('.markdown').getByText('Aufgabe 1').waitFor();
});
/** Antwortet wie die GWDG, nach Plan. Jede Anfrage wird gemerkt, damit klar ist, was hinausging. */
const kiMock = async (s, plan) => {
  s.ki = 'https://chat-ai.academiccloud.de/v1/';
  const anfragen = [], h = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await s.route('https://chat-ai.academiccloud.de/**', r => {
    const a = r.request();
    if (a.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: h });
    if (a.url().endsWith('/models')) return a.headers().authorization === 'Bearer gut' ? r.fulfill({ headers: h, json: { data: [{ id: 'e5-embed' }, { id: 'qwen3-coder' }] } }) : r.fulfill({ status: 401, headers: h });
    anfragen.push(a.postDataJSON());
    const naechste = plan.shift(), d = typeof naechste === 'function' ? naechste(anfragen.at(-1)) : naechste;
    const stuecke = typeof d === 'string' ? d.match(/[\s\S]{1,9}/g).map(content => ({ content })) : [{ tool_calls: [{ index: 0, id: `a${anfragen.length}`, function: { name: d[0], arguments: JSON.stringify(d[1]) } }] }];
    return r.fulfill({ headers: { ...h, 'content-type': 'text/event-stream' }, body: `${stuecke.map(delta => `data: ${JSON.stringify({ choices: [{ delta }] })}`).join('\n\n')}\n\ndata: [DONE]\n\n` });
  });
  return anfragen;
};
const ki = () => pruefe('KI fragen: Zustimmung, Antworten zeigen ins Modell, Skript schreiben und nach Nachfrage ausführen', async mit => {
  const s = mit(await haus()), plan = [], anfragen = await kiMock(s, plan), ich = s.getByLabel('Deine Frage an die KI');
  const ergebnis = a => a.messages.at(-1).content, fragen = async f => { await ich.fill(f); await s.keyboard.press('Enter'); };
  await bereich(s, 'KI fragen');
  await s.locator('.kianfang').getByRole('button', { name: 'KI verbinden' }).click();
  await s.getByLabel('Schlüssel', { exact: true }).fill('falsch');
  await k(s, 'Verbinden').click();
  await s.getByText('nimmt den Schlüssel nicht an').waitFor();
  await s.getByLabel('Schlüssel', { exact: true }).fill('gut');
  await k(s, 'Verbinden').click();
  await s.waitForFunction(() => JSON.parse(localStorage.getItem('binfbench-ki-zugang'))?.modell === 'qwen3-coder');

  // Ohne Zustimmung erfährt die KI nicht einmal den Dateinamen.
  plan.push('Das kann ich nur allgemein sagen. ![x](https://boese.example/x.png) <img src=x onerror=alert(1)>');
  await fragen('Was ist eine Wand?');
  await s.locator('.erlaubnis').getByText('beispielhaus.ifc').waitFor();
  gleich(anfragen.length, 0, 'Anfragen vor der Zustimmung');
  await k(s, 'Ohne Modell fragen').click();
  await s.locator('.kiantwort').getByText('allgemein').waitFor();
  await k(s, 'Fragen').waitFor();
  gleich([/beispielhaus|Erdgeschoss/.test(JSON.stringify(anfragen)), 'tools' in anfragen[0], await s.locator('.kiantwort img').count()], [false, false, 0], 'ohne Zustimmung');

  // Mit Zustimmung: suchen, einfärben, Link zum Bauteil
  await k(s, 'Modell ist nicht freigegeben').click();
  plan.push(['bauteile_suchen', { klasse: 'IfcWall', eigenschaft: 'LoadBearing' }], ['einfaerben', { titel: 'Tragend', nach_werten_von: 'S1' }], ['bauteile_suchen', { klasse: 'IfcWall', eigenschaft: 'NetVolume', vergleich: 'groesser', wert: '5' }],
    a => `Ein Beispiel ist \`${/\n([0-3][\w$]{21}) /.exec(a.messages.find(m => m.role === 'tool').content)[1]}\`.`);
  await fragen('Welche Wände sind tragend?');
  await s.locator('.kiantwort .verweis').click();
  await s.waitForFunction(() => document.querySelector('.kiantwort .verweis').textContent === 'Außenwand Süd EG');
  gleich(ergebnis(anfragen[2]).split('\n').slice(0, 2), ['Suche S1: 14 Bauteile (Wände).', 'Werte von LoadBearing: ja: 12; nein: 2'], 'Ergebnis der Suche');
  gleich(await s.locator('.legende button').evaluateAll(l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim())), ['ja12', 'nein2', 'nicht betroffen30'], 'Legende');
  gleich(/Suche S2: \d+ Bauteile[\s\S]*Summe [\d,.]+ m³/.test(ergebnis(anfragen[4])), true, 'Mengen mit Summe');
  await k(s, 'KI schließen').click();
  await s.locator('.details h2').getByText('Außenwand Süd EG').waitFor();
  await bereich(s, 'KI fragen');
  for (const [w, h] of [[1366, 768], [390, 780]]) {
    await s.setViewportSize({ width: w, height: h });
    for (const farbe of ['hell', 'dunkel']) {
      await lesbar(s, `KI ${farbe} ${w}`);
      await bild(s, `ki-${farbe}-${w}`);
      await s.locator('#kopf .design').click();
    }
  }
  await s.setViewportSize({ width: 1366, height: 768 });

  // Bauen: Die KI schreibt eine Zelle. Ausgeführt und Eigenes geändert wird erst nach einem Klick.
  s.setDefaultTimeout(90_000);
  await k(s, 'Bauen').click();
  plan.push(['zelle_anlegen', { art: 'code', inhalt: 'anzahl = 6 * 7\nprint("Ergebnis", anzahl)' }], ['zelle_ausfuehren', { nummer: 2 }], ['zelle_aendern', { nummer: 1, inhalt: 'weg = 1' }], 'Fertig.\n\n```python\nprint("aus der Antwort")\n```');
  await fragen('Rechne etwas aus');
  await s.locator('.erlaubnis').getByText('Zelle 2 jetzt ausführen?').waitFor();
  gleich(await s.locator('.ausgaben:not(:empty)').count(), 0, 'Ausgaben vor der Nachfrage');
  await s.locator('.erlaubnis .haupt').click();
  await s.locator('.erlaubnis').getByText('deine Zelle 1').waitFor();
  gleich(ergebnis(anfragen.at(-1)), 'Gelaufen.\nErgebnis 42', 'Ergebnis der Zelle');
  await s.locator('.erlaubnis').getByRole('button', { name: 'Nicht' }).click();
  await k(s, 'Ins Programm').click();
  await s.locator('.zelle.code').nth(2).getByText('aus der Antwort').waitFor();
  gleich([await s.locator('.zelle.code').first().getByText('weg = 1').count(), await s.locator('.ausgaben:not(:empty)').count()], [0, 1], 'eigene Zelle unverändert, nichts von selbst gelaufen');

  // Stopp hilft auch gegen eine Endlosschleife, und die nächste Frage geht wieder.
  plan.push(['zelle_anlegen', { art: 'code', inhalt: 'while True: pass' }], ['zelle_ausfuehren', { nummer: 4 }], 'Wieder da.');
  await fragen('Endlos');
  await s.locator('.erlaubnis .haupt').click();
  await s.waitForFunction(() => document.querySelector('.zelle[data-lage=rechnet]'));
  await k(s, 'Stopp').click();
  await s.locator('.ki').getByText('Angehalten.').waitFor();
  await k(s, 'Anhalten').click();
  await fragen('Und jetzt?');
  await s.locator('.kiantwort').getByText('Wieder da.').waitFor();

  // Trennen löscht den Schlüssel, und ohne ihn geht der Weg über die Zwischenablage.
  await k(s, 'Trennen').click();
  await s.locator('dialog').getByRole('button', { name: 'Trennen' }).click();
  await s.getByText('dein Schlüssel ist gelöscht').first().waitFor();
  gleich(await s.evaluate(() => localStorage.getItem('binfbench-ki-zugang')), null, 'Schlüssel nach dem Trennen');
  await fragen('Ohne Schlüssel');
  await k(s, 'Ohne Schlüssel fragen').click();
  gleich(/# Meine Frage\nOhne Schlüssel$/.test(await s.getByLabel('Dieser Text wird kopiert').inputValue()), true, 'Text zum Kopieren');
});
/** So spricht eine Lektion mit dem eingebetteten Modell. */
const einbetten = () => pruefe('Eingebettet in eine Lektion: Modelle, Ansicht, Auswahl, Werkzeuge, IDS, nichts merken', async mit => {
  const s = mit(await neu()), rahmen = `<!doctype html><html lang="de"><title>Rahmen</title><body style="margin:0"><iframe title="Modell" src="ifc/?eingebettet" style="width:100%;height:700px;border:0"></iframe><script>
    const f = document.querySelector('iframe'), offen = new Map(); let n = 0; window.ereignisse = [];
    window.bereit = new Promise(r => addEventListener('message', e => { const d = e.data; if (e.source !== f.contentWindow) return;
      if (d.art === 'bereit') r(d); else if (offen.has(d.nr)) { offen.get(d.nr)(d.art === 'fehler' ? { fehler: d.text } : d.ergebnis); offen.delete(d.nr); } else ereignisse.push(d); }));
    window.tun = (tun, x = {}) => new Promise(r => { offen.set(++n, r); f.contentWindow.postMessage({ binfIfc: 1, nr: n, tun, ...x }, location.origin); });
  </script>`;
  await s.route(`${basis}/rahmen.html`, r => r.fulfill({ contentType: 'text/html', body: rahmen }));
  await s.goto(`${basis}/rahmen.html`);
  const tun = (was, x) => s.evaluate(([a, b]) => window.tun(a, b), [was, x]), i = s.frameLocator('iframe'), zahl = async o => o.count();
  await s.evaluate(() => window.bereit);
  const laden = (...namen) => s.evaluate(async l => window.tun('modelle', { modelle: await Promise.all(l.map(async name => ({ name, daten: await (await fetch(`ifc/${name}`)).blob() }))) }), namen);
  gleich((await laden('beispielhaus.ifc')).modelle, [{ name: 'beispielhaus.ifc', bauteile: 70 }], 'geladen');
  gleich([await zahl(i.locator('#kopf:visible')), await zahl(i.locator('.werkzeugleiste button:visible')), await zahl(i.locator('canvas.modellbild'))], [0, 0, 1], 'ohne Werkzeuge');

  // Ohne das Werkzeug „waehlen“ tut ein Klick nichts, mit ihm erfährt die Lektion, was gewählt ist.
  const mitte = { position: { x: 640, y: 380 } };
  await i.locator('canvas.modellbild').click(mitte);
  gleich(await s.evaluate(() => ereignisse.filter(e => e.art === 'auswahl').length), 0, 'Auswahl ohne Erlaubnis');
  await tun('werkzeuge', { werkzeuge: ['waehlen', 'eigenschaften', 'schnitt'] });
  await i.locator('canvas.modellbild').click(mitte);
  await s.waitForFunction(() => ereignisse.some(e => e.art === 'auswahl' && e.auswahl.length === 1 && /^[\w$]{22}$/.test(e.auswahl[0].guid)));
  await i.locator('.details h2').waitFor();
  gleich(await zahl(i.locator('.werkzeugleiste button:visible')), 1, 'nur Schnitt');
  gleich(/„fliegen“ gibt es nicht/.test((await tun('werkzeuge', { werkzeuge: ['fliegen'] })).fehler), true, 'unbekanntes Werkzeug');

  // Eine Ansicht geht hinaus und kommt genauso wieder herein, auch nach einem anderen Modell dazwischen.
  const wand = '0vusBcb2z8FgdHq2ZzEmb8', text = readFileSync(new URL('../ifc/public/beispielhaus.ifc', import.meta.url), 'utf8');
  const ids = art => [...text.matchAll(new RegExp(`=${art}\\('([^']{22})'`, 'g'))].map(x => x[1]);
  const ansicht = { ifcAnsicht: 1, kamera: { ort: [20, -15, 12], ziel: [5, 4, 2], format: 1.95 }, schnitt: { achse: 'hoehe', lage: 1.2, umgekehrt: false }, gruppen: { titel: 'Zwei Gruppen', liste: [{ name: 'Wände', farbe: '#0072b2', bauteile: ids('IFCWALL') }] }, auswahl: [wand], verborgen: ids('IFCDOOR').sort(), mass: [[0, 0, 0], [5, 0, 0]] };
  gleich(await tun('ansicht', { ansicht }), { fehlen: 0 }, 'Ansicht gesetzt');
  const sortiert = a => ({ ...a, kamera: { ...a.kamera, format: 0 }, verborgen: a.verborgen?.sort(), gruppen: a.gruppen && { ...a.gruppen, liste: a.gruppen.liste.map(g => ({ ...g, bauteile: g.bauteile.sort() })) } });
  const lesen = async () => sortiert((await tun('ansichtLesen')).ansicht);
  const erste = await lesen();
  gleich(Object.fromEntries(Object.entries(erste).sort()), Object.fromEntries(Object.entries(sortiert(ansicht)).sort()), 'Ansicht gelesen');
  await i.locator('.legende').getByText('Wände').waitFor();
  await bild(s, 'eingebettet');
  await laden('beispielhaus-technik.ifc');
  gleich(Object.entries(await lesen()).filter(x => x[1]).map(x => x[0]), ['ifcAnsicht', 'kamera'], 'neues Modell ohne Schnitt, Maß und Farben vom alten');
  // Eine neue Fassung derselben Planung hat andere Prüfsummen und Nummern, aber dieselben GlobalIds.
  await laden('beispielhaus-v02.ifc');
  const neuer = await tun('ansicht', { ansicht: { ...ansicht, auswahl: [wand, 'gibtesnichtgibtesnicht'] } });
  gleich([neuer.fehlen >= 1 && neuer.fehlen < 6, (await lesen()).auswahl], [true, [wand]], 'Ansicht in der neuen Fassung');
  gleich(await Promise.all([{ ifcAnsicht: 2 }, { ifcAnsicht: 1, auswahl: 'x' }, { ifcAnsicht: 1, kamera: { ort: [1], ziel: [] } }].map(async a => !!(await tun('ansicht', { ansicht: a })).fehler)), [true, true, true], 'falsche Ansichten');

  await tun('ansicht', { ansicht: { ifcAnsicht: 1, farben: 'LoadBearing' } });
  gleich(await i.locator('.legende p').textContent(), 'tragend oder nicht', 'Überschrift der Legende');

  // Prüfen
  await laden('beispielhaus.ifc');
  const r = await tun('pruefen', { ids: readFileSync(new URL('../ifc/public/beispielpruefung.ids', import.meta.url), 'utf8') });
  gleich([r.erfuellt, r.anforderungen.some(a => a.lage === 'schlecht' && a.durchgefallen[0].guid && a.durchgefallen[0].grund), r.anforderungen.some(a => a.lage === 'gut')], [false, true, true], 'Ergebnis der Prüfung');
  gleich(/nicht als IDS/.test((await tun('pruefen', { ids: '<quatsch' })).fehler), true, 'kaputte IDS');
  await tun('design', { design: 'dunkel' });
  await i.locator('html[data-design=dunkel]').waitFor();
  await bild(s, 'eingebettet-dunkel');

  // Der Beamer spiegelt das Bild, ohne das Modell ein zweites Mal zu laden.
  if (name !== 'webkit') {
    gleich(await s.evaluate(async () => {
      const v = document.createElement('video');
      v.muted = true;
      v.srcObject = document.querySelector('iframe').contentDocument.querySelector('canvas.modellbild').captureStream();
      await window.tun('neuZeichnen');
      await v.play();
      return v.videoWidth > 300;
    }), true, 'gespiegeltes Bild');
  }
  // Nachrichten von anderswo zählen nicht, und die eigene Arbeit bleibt unberührt.
  gleich(await s.evaluate(async () => {
    const w = document.querySelector('iframe').contentWindow, vorher = ereignisse.length;
    w.eval("postMessage({ binfIfc: 1, nr: 999, tun: 'ansichtLesen' }, location.origin)");
    await new Promise(r => setTimeout(r, 400));
    return [ereignisse.slice(vorher).some(e => e.nr === 999), (await indexedDB.databases()).some(d => d.name === 'binf-ifc')];
  }), [false, false], 'fremde Nachricht, gemerkte Arbeit');
});
const tasten = () => pruefe('Mit der Tastatur drehen, Auswahl aufheben', async mit => {
  const s = mit(await haus());
  await s.locator('canvas').focus();
  const sehen = () => s.locator('canvas').screenshot().then(b => b.toString('base64'));
  await s.waitForTimeout(700);
  const vorher = await sehen();
  await s.keyboard.press('ArrowLeft');
  await s.waitForTimeout(300);
  gleich((await sehen()) === vorher, false, 'Bild nach Pfeiltaste unverändert');
  await s.locator('.baum .blatt, .baum summary').nth(2).click();
  await s.keyboard.press('Escape');
  await s.locator('.details .verteilung').waitFor();
});
await zugleich([ansehen, pruefen, liste, vergleich, anmerken, ausschalten]);
await zugleich([check, schreiben, kosten, weiter, tasten]);
await zugleich([lesen]);
await zugleich([programmieren]);
await zugleich([ki, einbetten]);

if (dienstordner) {
  const hash = createHash('sha256').update(KEY).digest('hex'), SCHLUESSEL = join(mkdtempSync(join(tmpdir(), 'bench-ifc-')), 'liste');
  writeFileSync(SCHLUESSEL, `${hash}\t2027-01-01\tTest\n`);
  const dienst = spawn(process.execPath, ['dienst.js'], { cwd: dienstordner, env: { ...process.env, PORT, SEITE: DIENST, ERLAUBT: basis, SCHLUESSEL, INNEN: PORT + 100 }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => dienst.stdout.once('data', r));
  await pruefe('Live-Runde: verteilen, folgen, selbst erkunden, abstimmen, neu laden', async mit => {
    const v = mit(await neu()), a = mit(await neu({ viewport: { width: 1100, height: 700 } })), h = mit(await neu({ viewport: { width: 390, height: 780 }, hasTouch: true }));
    await v.addInitScript(s => { localStorage.setItem('binfbench-dozent', 'an'); localStorage.setItem('binfbench-live-schluessel', s); }, KEY);
    await v.goto(`${basis}/ifc/?beispiel`);
    await offen(v);
    await bereich(v, 'Live');
    const [beamer] = await Promise.all([v.context().waitForEvent('page'), k(v, 'Beamerfenster öffnen').click()]);
    await k(v, 'Live-Runde starten').click();
    const id = (await v.locator('.id').textContent()).replace(' ', '');
    await beamer.getByText(`${id.slice(0, 3)} ${id.slice(3)}`).waitFor();
    await bereich(v, 'Aufbau');
    const [wahl] = await Promise.all([v.waitForEvent('filechooser'), k(v, 'Modell hinzufügen').click()]);
    await wahl.setFiles(new URL('../ifc/public/beispielhaus-technik.ifc', import.meta.url).pathname);
    await v.locator('.modelle').getByText('beispielhaus-technik.ifc').waitFor();
    await bereich(v, 'Live');
    await k(v, 'Modell verteilen').click();
    await k(v, 'Verteilen').click();
    await v.getByText('verteilt', { exact: true }).waitFor();
    for (const s of [a, h]) {
      await s.goto(`${basis}/ifc/?live=${id}`);
      await k(s, 'Modelle holen').click();
      await k(s, 'Folgen').waitFor();
    }
    const zurueck = s => k(s, 'Zurück zur Ansicht von vorn');
    await bereich(v, 'Prüfen');
    await kachel(v, 'Kollisionen');
    await k(v, 'Suchen').click();
    await v.locator('.fund').first().click();
    for (const s of [a, h]) await s.waitForFunction(() => document.querySelector('.details h2')?.textContent.startsWith('2 Bauteile'));
    await a.waitForTimeout(900);
    gleich([await zurueck(a).isHidden(), await zurueck(h).isHidden()], [true, true], 'folgen noch');
    await bild(a, 'live-folgt');
    await bild(h, 'live-handy');
    await bereich(v, 'Liste');
    await k(v, 'Mengen und Kosten').click();
    await k(v, 'Gruppen einfärben').click();
    await a.locator('.werkzeugleiste [aria-pressed=true]', { hasText: 'Einfärben' }).waitFor();
    await a.locator('.kartenkopf', { hasText: 'Einfärben' }).click();
    await a.locator('.legende').getByText('331 Tragende Außenwände').waitFor();
    const f = await a.locator('canvas').boundingBox();
    await a.mouse.move(f.x + 200, f.y + 200);
    await a.mouse.down();
    await a.mouse.move(f.x + 300, f.y + 220, { steps: 4 });
    await a.mouse.up();
    await zurueck(a).click();
    await zurueck(a).waitFor({ state: 'hidden' });
    await bereich(v, 'Live');
    await k(v, 'Abstimmen lassen').click();
    await v.getByLabel('Frage', { exact: true }).fill('Trägt diese Wand?');
    await v.locator('dialog select').selectOption('A');
    await k(v, 'Stellen').click();
    await a.getByRole('button', { name: 'A Ja' }).click();
    await h.getByRole('button', { name: 'B Nein' }).click();
    await a.getByText('Gezählt').waitFor();
    await k(v, 'Schließen und auflösen').click();
    await a.getByText('Richtig.', { exact: true }).waitFor();
    await bild(v, 'live-vorn');
    await bild(beamer, 'live-beamer');
    await lesbar(a, 'Live, Studierende');
    await lesbar(v, 'Live, Lehrperson');
    await v.reload();
    await v.getByText(`${id.slice(0, 3)} ${id.slice(3)}`).waitFor();
    await offen(v);
    await k(v, 'Runde beenden').click();
    await k(v, 'Beenden').click();
    await a.getByText('Die Live-Runde ist beendet').first().waitFor();
  });
  dienst.kill();
}
await pruefe('Nichts kommt von fremden Servern', async () => gleich([...new Set(fremde)], [], 'Anfragen nach außen'));
await browser.close();
server.close();
console.log(fehler ? `${fehler} fehlgeschlagen` : 'Alles in Ordnung');
process.exit(fehler ? 1 : 0);
