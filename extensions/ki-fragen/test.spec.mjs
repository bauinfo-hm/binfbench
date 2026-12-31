// Prüft die KI-Seitenleiste in der gebauten Seite: node extensions/ki-fragen/test.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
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
// Eine gespielte KI an der Adresse der GWDG. Beim Bauen legt sie zwei Zellen an, führt eine aus und fasst zusammen.
const letzteKennung = anfrage => /Kennung ([\w-]+)/.exec(anfrage.messages.at(-1).content)[1];
const antworten = [
  () => ({ name: 'zelle_anlegen', arguments: { art: 'text', inhalt: 'Größtes **Moment** in Feldmitte' } }),
  a => ({ name: 'zelle_anlegen', arguments: { art: 'code', inhalt: 'moment = 10 * 6**2 / 8\nprint(moment, "kNm")', nach: letzteKennung(a) } }),
  a => ({ name: 'zelle_ausfuehren', arguments: { id: letzteKennung(a) } })
];
// Dasselbe in SQL: einfügen, ausführen, um Zeilen bitten.
const antwortenSql = [
  () => ({ name: 'anweisung_einfuegen', arguments: { sql: '-- Aufträge je Firma\nSELECT f.name, count(*) AS anzahl FROM firmen f JOIN auftraege a ON a.firma_id = f.id GROUP BY f.id;' } }),
  a => ({ name: 'anweisung_ausfuehren', arguments: { nummer: Number(/Anweisung (\d+)/.exec(a.messages.at(-1).content)[1]) } }),
  () => ({ name: 'ergebnis_zeilen_lesen', arguments: {} })
];
const gwdg = anfragen => async route => {
  const r = route.request();
  const kopf = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  if (r.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: kopf });
  if (r.headers().authorization !== 'Bearer richtig') return route.fulfill({ status: 401, headers: kopf, body: '{}' });
  if (r.url().endsWith('/models')) {
    return route.fulfill({ headers: kopf, json: { data: [{ id: 'e5-mistral-7b-instruct' }, { id: 'glm-5.3-flash' }, { id: 'qwen3-coder-next' }] } });
  }
  const anfrage = r.postDataJSON();
  anfragen.push(anfrage);
  const anzahl = anfrage.messages.filter(m => m.role === 'tool').length;
  const schritt = anfrage.tools && (anfrage.tools[0].function.name === 'anweisung_einfuegen' ? antwortenSql : antworten)[anzahl]?.(anfrage);
  // Beim Üben stellt sie Aufgaben und prüft, was sie als Lösung zu sehen bekommt.
  if (anfrage.messages[0].content.includes('Übungspartner')) {
    const neu = anfrage.messages.at(-1).content.startsWith('Stell mir eine neue Aufgabe');
    const n = anfragen.filter(a => a.messages.at(-1).content.startsWith('Stell mir eine neue Aufgabe')).length;
    const text = neu ? `### Aufgabe: Betondecke ${n}\nEine Decke ist 6 m lang, 4 m breit und 0,2 m dick. Berechne mit einer \`for\`-Schleife ...` : '**Richtig.** Rückmeldung.';
    return route.fulfill({ headers: { ...kopf, 'content-type': 'text/event-stream' }, body: `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: text } }] })}\n\ndata: [DONE]\n\n` });
  }
  const delta = schritt
    ? { role: 'assistant', tool_calls: [{ index: 0, id: `w${anzahl}`, type: 'function', function: { name: schritt.name, arguments: JSON.stringify(schritt.arguments) } }] }
    : { role: 'assistant', content: anfrage.tools ? 'Fertig: Das **Moment** beträgt 45 kNm.' : 'Die erste Zeile legt die `laenge` fest.' };
  const teil = (d, ende) => `data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', created: 1, model: anfrage.model, choices: [{ index: 0, delta: d, finish_reason: ende }] })}\n\n`;
  await route.fulfill({ headers: { ...kopf, 'content-type': 'text/event-stream' }, body: teil(delta, null) + teil({}, schritt ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n' });
};

const fall = async (titel, app, tun) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const seite = await kontext.newPage();
  seite.setDefaultTimeout(15_000);
  const anfragen = [];
  try {
    await kontext.route('https://chat-ai.academiccloud.de/**', gwdg(anfragen));
    // Es soll niemand echte Dienste aufrufen: Tabs und Zwischenablage werden nur mitgeschrieben.
    await seite.addInitScript(() => {
      window.tabs = [];
      window.kopien = [];
      window.open = url => (window.tabs.push(url), {});
      navigator.clipboard.writeText = async t => void window.kopien.push(t);
    });
    const laden = async () => {
      await seite.goto(`${basis}/${app}/index.html?ansicht=experte&path=Willkommen.ipynb`);
      await seite.locator('.jp-Notebook:visible .jp-CodeCell').nth(1).waitFor({ timeout: 40_000 });
      await seite.locator('.jp-Toolbar-item[data-jp-item-name="ki-fragen"]:visible').waitFor();
    };
    await laden();
    await tun(seite, anfragen, laden);
    console.log(`ok      ${titel}`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n${String(e.message).slice(0, 1500)}`);
    await seite.screenshot({ path: `test-results/ki-fehler-${app}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
const knopf = seite => seite.locator('.jp-Toolbar-item[data-jp-item-name="ki-fragen"]:visible');
const dialog = seite => seite.locator('.jp-Dialog');

const leiste = seite => seite.locator('#binf-ki-leiste');
const funktion = (seite, name) => leiste(seite).getByRole('button', { name, exact: true });
const ausgabe = (seite, text) => seite.locator('.jp-Notebook:visible .jp-OutputArea-output', { hasText: text });
const gleich = (ist, soll) => {
  if (ist !== soll) throw new Error(`erwartet ${soll}, bekommen ${ist}`);
};

const verbinden = app => async (seite, anfragen, laden) => {
  const gedrueckt = soll => seite.locator(`.jp-Toolbar-item[data-jp-item-name="ki-fragen"]:visible jp-button[aria-pressed="${soll}"]`).waitFor({ timeout: 5000 });
  await knopf(seite).click();
  await leiste(seite).waitFor();
  await gedrueckt(true);
  await knopf(seite).click();
  await leiste(seite).waitFor({ state: 'hidden' });
  await gedrueckt(false);
  await knopf(seite).click();
  await seite.locator('.jp-Notebook:visible .jp-CodeCell').first().click();
  await funktion(seite, 'Zelle erklären').click();
  await dialog(seite).locator('[name=schluessel]').fill('falsch');
  await dialog(seite).getByRole('button', { name: 'Verbinden', exact: true }).click();
  await dialog(seite).locator('[role=alert]', { hasText: 'nimmt den Schlüssel nicht an' }).waitFor();
  await seite.screenshot({ path: `test-results/ki-verbinden-${app}.png` });
  await dialog(seite).locator('[name=schluessel]').fill('richtig');
  await dialog(seite).getByRole('button', { name: 'Verbinden', exact: true }).click();

  // Lernen: Die KI sieht das Notebook, bekommt aber keine Werkzeuge zum Schreiben.
  await leiste(seite).locator('.binf-ki-antwort code', { hasText: 'laenge' }).waitFor({ timeout: 10_000 });
  await seite.screenshot({ path: `test-results/ki-lernen-${app}.png` });
  gleich(anfragen[0].tools, undefined);
  gleich(anfragen[0].model, 'qwen3-coder-next');
  enthaelt(anfragen[0].messages[0].content, 'Schreib nie die Lösung');
  enthaelt(anfragen[0].messages[0].content, '(Code, ausgewählt)\nlaenge = 5.0');

  // Bauen: schreibt sofort, läuft erst nach Zustimmung.
  await funktion(seite, 'Bauen').click();
  await leiste(seite).locator('textarea').fill('Berechne das Moment eines Einfeldträgers mit 10 kN/m und 6 m.');
  await leiste(seite).locator('textarea').press('Enter');
  await funktion(seite, 'Ausführen').waitFor({ timeout: 10_000 });
  gleich(await seite.locator('.jp-Notebook:visible .jp-MarkdownCell strong', { hasText: 'Moment' }).count(), 1);
  gleich(await ausgabe(seite, '45.0 kNm').count(), 0);
  await seite.screenshot({ path: `test-results/ki-bauen-${app}.png` });
  await funktion(seite, 'Ausführen').click();
  await ausgabe(seite, '45.0 kNm').first().waitFor({ timeout: 100_000 });
  await leiste(seite).locator('.binf-ki-antwort strong', { hasText: 'Moment' }).waitFor({ timeout: 10_000 });
  gleich(anfragen.at(-1).messages.at(-1).content, '45.0 kNm');
  await seite.screenshot({ path: `test-results/ki-fertig-${app}.png` });

  await laden(); // die Verbindung übersteht das Neuladen, bis jemand sie trennt
  if (!(await leiste(seite).isVisible())) await knopf(seite).click();
  await funktion(seite, 'Trennen').click();
  await funktion(seite, 'Verbinden').waitFor();
  gleich(await seite.evaluate(() => localStorage.getItem('binfbench-ki-zugang')), null);
};

const ablehnen = async (seite, anfragen) => {
  await seite.evaluate(() => localStorage.setItem('binfbench-ki-zugang', JSON.stringify({ anbieter: 'gwdg', url: 'https://chat-ai.academiccloud.de/v1', schluessel: 'richtig', modell: 'm' })));
  await knopf(seite).click();
  await funktion(seite, 'Bauen').click();
  await funktion(seite, 'Nächster Schritt').click();
  await funktion(seite, 'Nicht').click();
  await leiste(seite).getByText('Ausführen: abgelehnt').waitFor();
  await leiste(seite).locator('.binf-ki-antwort strong').waitFor();
  enthaelt(anfragen.at(-1).messages.at(-1).content, 'Abgelehnt');
  gleich(await ausgabe(seite, '45.0 kNm').count(), 0);

  await funktion(seite, 'Neues Gespräch').click();
  await funktion(seite, 'Nächster Schritt').click();
  await funktion(seite, 'Ausführen').waitFor();
  await funktion(seite, 'Stopp').click();
  await leiste(seite).getByText('Angehalten.').waitFor();
  await funktion(seite, 'Senden').waitFor();
  gleich(await funktion(seite, 'Ausführen').count(), 0);
};

const kopieren = async (seite, anfragen) => {
  const zellen = seite.locator('.jp-Notebook:visible .jp-CodeCell');
  await zellen.nth(1).locator('.cm-content').click();
  await seite.keyboard.press('ControlOrMeta+a');
  await seite.keyboard.type('volumen = hoehe * 2');
  await seite.keyboard.press('Shift+Enter'); // springt in die nächste Zelle
  await ausgabe(seite, 'NameError').first().waitFor({ timeout: 100_000 });
  await knopf(seite).click();
  await funktion(seite, 'Fehler verstehen').click();
  await dialog(seite).getByRole('button', { name: 'Ohne Schlüssel fragen' }).click();
  await dialog(seite).getByRole('button', { name: 'Kopieren und Gemini öffnen' }).click();
  await seite.waitForFunction(() => window.tabs.length === 1 && window.kopien.length === 1);
  const { tabs, kopien } = await seite.evaluate(() => ({ tabs: window.tabs, kopien: window.kopien }));
  enthaelt(tabs[0], 'gemini.google.com');
  for (const teil of ['keine fertige Lösung', '## Eine Tabelle', 'volumen = hoehe * 2', 'NameError', 'Was bedeutet die Fehlermeldung']) enthaelt(kopien[0], teil);
  enthaelt(kopien[0], 'Ein Diagramm', false);
  gleich(anfragen.length, 0);
};

const zugang = { anbieter: 'gwdg', url: 'https://chat-ai.academiccloud.de/v1', schluessel: 'richtig', modell: 'm' };
const befehl = async (seite, text) => {
  await seite.keyboard.press('ControlOrMeta+Shift+c');
  await seite.locator('.lm-CommandPalette-input').fill(text);
  await seite.locator('.lm-CommandPalette-item', { hasText: text }).first().click();
};
/** Keine einzige Zeile der Beispieldatenbank darf ohne Zustimmung in einer Anfrage stehen. */
const ohneZeilen = anfragen => {
  for (const wert of ['Isarbr', 'Huber', 'Stahl We', 'Widerlager', '890000', '2025-04-22']) enthaelt(JSON.stringify(anfragen), wert, false);
};
const sql = async (seite, anfragen) => {
  await seite.evaluate(z => localStorage.setItem('binfbench-ki-zugang', JSON.stringify(z)), zugang);
  await knopf(seite).click();
  await leiste(seite).getByText('Es geht um: Willkommen.ipynb').waitFor();
  await befehl(seite, 'Neue SQL-Datei');
  await seite.locator('.jp-Dialog-button', { hasText: 'Anlegen' }).click();
  const flaeche = seite.locator('.binf-sql:visible .binf-sql-flaeche');
  await flaeche.getByRole('button', { name: /Beispiel ausprobieren/ }).click();
  await seite.locator('.binf-sql:visible .binf-sql-stand', { hasText: 'Gespeichert' }).waitFor({ timeout: 40_000 });
  await leiste(seite).getByText('Es geht um: Abfragen.sql').waitFor();

  // Lernen: Aufbau, SQL und Fehlermeldung gehen mit, Zeilen nicht.
  await seite.locator('.binf-sql:visible .cm-content').click();
  await seite.keyboard.press('ControlOrMeta+End');
  await seite.keyboard.type("\nINSERT INTO firmen (name, gewerk) VALUES ('Geheim', 'x');\nSELECT nam FROM projekte;");
  await seite.keyboard.press('Escape');
  await seite.keyboard.press('ControlOrMeta+Enter');
  await flaeche.getByRole('alert').waitFor({ timeout: 15_000 });
  await funktion(seite, 'Fehler verstehen').click();
  await leiste(seite).locator('.binf-ki-antwort code').waitFor({ timeout: 10_000 });
  const system = anfragen[0].messages[0].content;
  for (const teil of ['CREATE TABLE projekte', '5 Zeilen', 'no such column: nam', '(ausgewählt)\nSELECT nam FROM projekte;', 'Schreib nie die fertige Abfrage']) enthaelt(system, teil);
  enthaelt(system, 'Geheim', false);
  gleich(anfragen[0].tools, undefined);
  await seite.screenshot({ path: 'test-results/ki-sql-lernen.png' });

  // Bauen: Einfügen geht sofort, Ausführen und Zeilen erst nach Zustimmung.
  await funktion(seite, 'Bauen').click();
  await leiste(seite).locator('textarea').fill('Wie viele Aufträge hat jede Firma?');
  await leiste(seite).locator('textarea').press('Enter');
  await funktion(seite, 'Ausführen').waitFor({ timeout: 10_000 });
  await seite.screenshot({ path: 'test-results/ki-sql-bauen.png' });
  await funktion(seite, 'Ausführen').click();
  await funktion(seite, 'Zeilen senden').waitFor({ timeout: 15_000 });
  await flaeche.locator('td', { hasText: 'Huber Bau' }).waitFor();
  enthaelt(anfragen.at(-1).messages.at(-1).content, '4 Zeilen mit den Spalten name, anzahl');
  ohneZeilen(anfragen);
  await seite.screenshot({ path: 'test-results/ki-sql-zeilen.png' });
  await funktion(seite, 'Nicht').click();
  await leiste(seite).locator('.binf-ki-antwort strong').waitFor();
  enthaelt(anfragen.at(-1).messages.at(-1).content, 'Abgelehnt');
  ohneZeilen(anfragen);
  await funktion(seite, 'Neues Gespräch').click();
  await leiste(seite).locator('textarea').fill('Noch einmal');
  await leiste(seite).locator('textarea').press('Enter');
  await funktion(seite, 'Ausführen').click();
  await funktion(seite, 'Zeilen senden').click();
  await leiste(seite).locator('.binf-ki-antwort strong').waitFor();
  enthaelt(anfragen.at(-1).messages.at(-1).content, 'Huber Bau | 3');

  // Datenbankansicht: erklären geht, zum Bauen führt ein Knopf ins SQL-Dokument.
  const bisher = anfragen.length;
  await funktion(seite, 'Neues Gespräch').click();
  await seite.locator('.jp-DirListing-item', { hasText: 'Baustellen.db' }).dblclick();
  await leiste(seite).getByText('Es geht um: Baustellen.db').waitFor();
  await flaeche.locator('td', { hasText: 'Huber Bau' }).or(flaeche.locator('td').first()).first().waitFor({ timeout: 15_000 });
  await funktion(seite, 'Lernen').click();
  await funktion(seite, 'Tabellen erklären').click();
  await leiste(seite).locator('.binf-ki-antwort code').waitFor({ timeout: 10_000 });
  enthaelt(anfragen.at(-1).messages[0].content, 'Die geöffnete Datenbank');
  ohneZeilen(anfragen.slice(bisher));
  await seite.screenshot({ path: 'test-results/ki-datenbank.png' });
  await funktion(seite, 'Bauen').click();
  gleich(await funktion(seite, 'Senden').isDisabled(), true);
  await funktion(seite, 'SQL-Datei öffnen').click();
  await leiste(seite).getByText('Es geht um: Baustellen.sql').waitFor({ timeout: 15_000 });
  await funktion(seite, 'Neue Abfrage').waitFor();

  // Der Befehl ist ein Schalter, auch wenn kein Notebook vorn liegt.
  await befehl(seite, 'KI fragen');
  await leiste(seite).waitFor({ state: 'hidden' });
  await befehl(seite, 'KI fragen');
  await leiste(seite).waitFor();
};
/** Der Knopf „Fragen“ in der oberen Leiste der einfachen Ansicht gilt auch für SQL-Dokumente. */
const einfach = async seite => {
  await seite.locator('#binf-umschalter').click();
  await befehl(seite, 'Neue SQL-Datei');
  await seite.locator('.jp-Dialog-button', { hasText: 'Anlegen' }).click();
  await seite.locator('.binf-sql:visible').getByRole('button', { name: /Beispiel ausprobieren/ }).click();
  const oben = seite.locator('#jp-top-panel').getByRole('button', { name: 'Fragen', exact: true });
  await oben.click();
  await leiste(seite).getByText('Es geht um: Abfragen.sql').waitFor();
  await funktion(seite, 'Abfrage erklären').waitFor();
  gleich(await oben.getAttribute('aria-pressed'), 'true');
  await seite.screenshot({ path: 'test-results/ki-sql-einfach.png' });
  await oben.click();
  await leiste(seite).waitFor({ state: 'hidden' });
  gleich(await oben.getAttribute('aria-pressed'), 'false');
};
const kursNotebook = {
  nbformat: 4, nbformat_minor: 5, metadata: { kernelspec: { name: 'python', display_name: 'Python (Pyodide)', language: 'python' } },
  cells: [
    ['markdown', '# Kontrollstrukturen\nWorum es geht'], ['markdown', '## Verzweigung (`if` Operator)\nBedingungen'], ['code', 'if hoehe > 3:\n    print("hoch")'],
    ['markdown', '## Schleifen (`for` und `while` Operator)\nWiederholen'], ['code', 'for i in range(3):\n    print(i)'],
    ['markdown', '## (*nicht prüfungsrelevant*) Extras\nNur zum Spaß']
  ].map(([cell_type, source], i) => ({ id: `z${i}`, cell_type, metadata: {}, source, ...(cell_type === 'code' ? { outputs: [], execution_count: null } : {}) }))
};
const ueben = async (seite, anfragen) => {
  await seite.evaluate(z => localStorage.setItem('binfbench-ki-zugang', JSON.stringify(z)), zugang);
  await seite.locator('#binf-umschalter').click();
  await seite.locator('#jp-top-panel').getByRole('button', { name: 'Fragen', exact: true }).click();
  await funktion(seite, 'Üben').click();
  const wahl = name => leiste(seite).locator(`select[name=${name}]`);
  await wahl('notebook').locator('option:checked', { hasText: 'Willkommen' }).waitFor({ state: 'attached' });

  // Neue Notebooks stehen von selbst in der Auswahl.
  const [datei] = await Promise.all([
    seite.waitForEvent('filechooser'),
    seite.locator('.jp-FileBrowser jp-button:has(svg[data-icon="ui-components:file-upload"])').first().click()
  ]);
  await datei.setFiles([{ name: '03_kontrollstrukturen.ipynb', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(kursNotebook)) }]);
  await wahl('notebook').locator('option', { hasText: '03_kontrollstrukturen' }).waitFor({ state: 'attached' });
  await wahl('notebook').selectOption({ label: '03_kontrollstrukturen' });
  await wahl('bereich').locator('option', { hasText: 'Extras' }).waitFor({ state: 'attached' });
  gleich((await wahl('bereich').locator('option').allInnerTexts()).map(t => t.trim()).join('|'),
    'Ganzes Notebook|Verzweigung (if Operator)|Schleifen (for und while Operator)|(nicht prüfungsrelevant) Extras');
  await wahl('bereich').selectOption('3');
  await leiste(seite).getByText('als nicht prüfungsrelevant gekennzeichnet').waitFor();
  await wahl('bereich').selectOption('2');
  await wahl('art').selectOption('programmieren');
  await wahl('stufe').selectOption('leicht');
  await seite.screenshot({ path: 'test-results/ki-ueben-wahl.png' });
  await funktion(seite, 'Neue Aufgabe').click();
  await leiste(seite).locator('.binf-ki-antwort h3', { hasText: 'Betondecke 1' }).waitFor();
  const system = anfragen[0].messages[0].content;
  for (const teil of ['for i in range(3)', 'Eine Aufgabe, bei der die Studierenden selbst Code', 'ein einziger Gedanke']) enthaelt(system, teil);
  enthaelt(system, 'hoch', false);
  gleich(anfragen[0].tools, undefined);

  // Ohne Lösung wird nichts gesendet, eine Antwort im Feld genügt.
  await funktion(seite, 'Lösung prüfen').click();
  await leiste(seite).getByText('Schreib deine Antwort unten ins Feld').waitFor();
  gleich(anfragen.length, 1);

  // Im Notebook lösen, ausführen und prüfen lassen
  await funktion(seite, 'Im Notebook lösen').click();
  const heft = seite.locator('.jp-NotebookPanel:visible');
  await heft.locator('.jp-MarkdownCell h3', { hasText: 'Betondecke 1' }).waitFor({ timeout: 20_000 });
  await heft.locator('.jp-CodeCell.jp-mod-active .cm-content').click();
  await seite.keyboard.type('print("Volumen", round(6 * 4 * 0.2, 2))');
  await seite.keyboard.press('Shift+Enter');
  await ausgabe(seite, 'Volumen 4.8').first().waitFor({ timeout: 100_000 });
  await funktion(seite, 'Lösung prüfen').click();
  await leiste(seite).locator('.binf-ki-antwort strong', { hasText: 'Richtig' }).waitFor();
  for (const teil of ['round(6 * 4 * 0.2, 2)', 'Ausgabe:\nVolumen 4.8', 'for i in range(3)']) enthaelt(anfragen.at(-1).messages[0].content, teil);
  gleich(anfragen.at(-1).messages.length, 4);
  await seite.screenshot({ path: 'test-results/ki-ueben-geprueft.png' });

  // Die nächste Aufgabe beginnt frisch, kennt aber die Titel, und kommt hinter die erste ins Heft.
  await funktion(seite, 'Nächste Aufgabe').click();
  await leiste(seite).locator('.binf-ki-antwort h3', { hasText: 'Betondecke 2' }).waitFor();
  gleich(anfragen.at(-1).messages.length, 2);
  enthaelt(anfragen.at(-1).messages[0].content, 'nicht wiederholen: Betondecke 1');
  await funktion(seite, 'Im Notebook lösen').click();
  await heft.locator('.jp-MarkdownCell h3', { hasText: 'Betondecke 2' }).waitFor();
  gleich(await heft.locator('.jp-MarkdownCell h3').count(), 2);
  await funktion(seite, 'Im Notebook lösen').click();
  gleich(await heft.locator('.jp-MarkdownCell h3').count(), 2);
  await funktion(seite, 'Tipp geben').click();
  await leiste(seite).locator('.binf-ki-antwort strong').nth(1).waitFor();
  enthaelt(anfragen.at(-1).messages[0].content, '(noch nichts)');
  await leiste(seite).locator('textarea').fill('4,8 Kubikmeter');
  await funktion(seite, 'Lösung prüfen').click();
  await leiste(seite).locator('.binf-ki-antwort strong').nth(2).waitFor();
  enthaelt(anfragen.at(-1).messages.at(-1).content, '4,8 Kubikmeter');

  // „Neues Gespräch“ räumt auf, die anderen Modi gehen wie vorher.
  await funktion(seite, 'Neues Gespräch').click();
  await funktion(seite, 'Neue Aufgabe').waitFor();
  gleich(await wahl('notebook').isVisible(), true);
  await funktion(seite, 'Lernen').click();
  await leiste(seite).getByText('Es geht um: Meine Aufgaben.ipynb').waitFor();
  gleich(await wahl('notebook').isVisible(), false);
};
await Promise.all([
  fall('lab: verbinden, lernen, bauen, trennen', 'lab', verbinden('lab')),
  fall('notebooks: verbinden, lernen, bauen, trennen', 'notebooks', verbinden('notebooks')),
  fall('lab: ablehnen und anhalten', 'lab', ablehnen),
  fall('lab: ohne Schlüssel kopieren', 'lab', kopieren),
  fall('lab: SQL-Dokument und Datenbank', 'lab', sql),
  fall('lab: Knopf der einfachen Ansicht bei SQL', 'lab', einfach),
  fall('lab: Üben mit Aufgaben aus Notebooks', 'lab', ueben)
]);
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
