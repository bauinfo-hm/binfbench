// Prüft die KI-Seitenleiste in der gebauten Seite: node extensions/ki-fragen/test.spec.mjs [chromium|firefox|webkit] [dist]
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
// Eine gespielte KI an der Adresse der GWDG. Beim Bauen legt sie zwei Zellen an, führt eine aus und fasst zusammen.
const letzteKennung = anfrage => /Kennung ([\w-]+)/.exec(anfrage.messages.at(-1).content)[1];
const antworten = [
  () => ({ name: 'zelle_anlegen', arguments: { art: 'text', inhalt: 'Größtes **Moment** in Feldmitte' } }),
  a => ({ name: 'zelle_anlegen', arguments: { art: 'code', inhalt: 'moment = 10 * 6**2 / 8\nprint(moment, "kNm")', nach: letzteKennung(a) } }),
  a => ({ name: 'zelle_ausfuehren', arguments: { id: letzteKennung(a) } })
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
  const schritt = anfrage.tools && antworten[anzahl]?.(anfrage);
  const delta = schritt
    ? { role: 'assistant', tool_calls: [{ index: 0, id: `w${anzahl}`, type: 'function', function: { name: schritt.name, arguments: JSON.stringify(schritt.arguments) } }] }
    : { role: 'assistant', content: anfrage.tools ? 'Fertig: Das **Moment** beträgt 45 kNm.' : 'Die erste Zeile legt die `laenge` fest.' };
  const teil = (d, ende) => `data: ${JSON.stringify({ id: '1', object: 'chat.completion.chunk', created: 1, model: anfrage.model, choices: [{ index: 0, delta: d, finish_reason: ende }] })}\n\n`;
  await route.fulfill({ headers: { ...kopf, 'content-type': 'text/event-stream' }, body: teil(delta, null) + teil({}, schritt ? 'tool_calls' : 'stop') + 'data: [DONE]\n\n' });
};

const fall = async (titel, app, tun) => {
  const kontext = await browser.newContext({ viewport: { width: 1360, height: 850 }, deviceScaleFactor: 2, locale: 'de-DE' });
  const seite = await kontext.newPage();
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
  await ausgabe(seite, '45.0 kNm').first().waitFor({ timeout: 50_000 });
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

  await funktion(seite, 'Neu').click();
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
  await ausgabe(seite, 'NameError').first().waitFor({ timeout: 50_000 });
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
await Promise.all([
  fall('lab: verbinden, lernen, bauen, trennen', 'lab', verbinden('lab')),
  fall('notebooks: verbinden, lernen, bauen, trennen', 'notebooks', verbinden('notebooks')),
  fall('lab: ablehnen und anhalten', 'lab', ablehnen),
  fall('lab: ohne Schlüssel kopieren', 'lab', kopieren)
]);
await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
