// Prüft die Workshops neben der Programmierumgebung: node tests/workshop.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

import { roboterStarten, verbinden } from './roboter.mjs';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const datei = normalize(join(wurzel, decodeURIComponent(new URL(anfrage.url, 'http://x').pathname).replace(/\/$/, '/index.html')));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) {
    antwort.statusCode = 404;
    return antwort.end();
  }
  antwort.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(antwort);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
mkdirSync('test-results', { recursive: true });

const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');
const browser = await playwright[name].launch();
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};
const pruefe = async (titel, tun, { adresse = '/workshop/index.html?workshop=robotik', groesse = { width: 1280, height: 600 }, ...mehr } = {}) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: groesse, serviceWorkers: 'allow', acceptDownloads: true, ...mehr });
  const seite = await kontext.newPage();
  const start = Date.now();
  const stoerungen = [];
  seite.on('pageerror', e => stoerungen.push(e.message));
  try {
    await seite.goto(basis + adresse);
    await tun(seite, kontext);
    wahr(!stoerungen.length, `Fehler auf der Seite: ${stoerungen}`);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 20).join('\n        ')}`);
  }
  await seite.screenshot({ path: `test-results/workshop-${name}-${titel.replace(/\W+/g, '_')}.png` }).catch(() => {});
  await kontext.close();
};

const fenster = s => s.locator('#binf-parcours');
const bereit = async s => {
  await fenster(s).locator('.binf-parcours-bild').waitFor({ timeout: 90_000 });
};
const zelle = (s, text) => s.locator('.jp-Notebook .jp-CodeCell').filter({ has: s.locator('.cm-content', { hasText: text }) }).first();
const ausfuehren = async (s, text, neu) => {
  const z = zelle(s, text);
  await z.scrollIntoViewIfNeeded();
  await z.locator('.cm-content').click();
  if (neu) {
    await s.keyboard.press('ControlOrMeta+A');
    await s.keyboard.insertText(neu);
  }
  const feld = s.locator('.jp-Notebook .jp-Cell.jp-mod-active');
  const id = await feld.getAttribute('data-windowed-list-index');
  await s.keyboard.press('Shift+Enter');
  return s.locator(`.jp-Notebook [data-windowed-list-index="${id}"]`);
};
const dateien = (s, ordner = '') => s.evaluate(async o => {
  const db = await new Promise(r => { const a = indexedDB.open(o); a.onsuccess = () => r(a.result); });
  const namen = [...db.objectStoreNames];
  if (!namen.includes('files')) return [];
  return new Promise(r => { const a = db.transaction('files').objectStore('files').getAllKeys(); a.onsuccess = () => r(a.result); });
}, ordner);

await pruefe('Startseite führt in beide Umgebungen', async s => {
  wahr(await s.locator('.eingaenge li').count() === (statSync(join(wurzel, 'ifc/index.html'), { throwIfNoEntry: false }) ? 6 : 5), 'Zahl der Eingänge');
  wahr((await s.request.get(`${basis}/roboter/raspbot_bench.py`)).ok(), 'Das Programm für den Roboter fehlt');
  await s.getByRole('link', { name: 'Roboter-Umgebung öffnen' }).click();
  await fenster(s).waitFor({ timeout: 60_000 });
  await s.locator('#binf-marke').click();
  await s.getByRole('link', { name: 'Programmierumgebung öffnen' }).click();
  await s.getByRole('button', { name: /Python-Crashkurs/ }).waitFor({ timeout: 60_000 });
  wahr(!(await s.evaluate(() => [...document.scripts].some(x => x.src.includes('binfbench-workshop')))), 'Die Programmierumgebung lädt die Workshop-Erweiterung');
  wahr(!(await s.locator('#filebrowser', { hasText: 'Robotik-Workshop' }).count()), 'Workshop-Ordner in der Programmierumgebung');
}, { adresse: '/index.html' });

await pruefe('Strecke, Fahrt und Ergebnis', async s => {
  await bereit(s);
  await fenster(s).getByLabel('Deine Matrikelnummer').fill('12345678');
  await fenster(s).getByRole('button', { name: 'Strecke holen' }).click();
  await fenster(s).getByText('Deine Strecke', { exact: true }).waitFor({ timeout: 30_000 });
  await ausfuehren(s, 'strecke_zeigen()');
  let z = await ausfuehren(s, 'ausprobieren');
  await z.getByText('Fahrt ansehen').waitFor({ timeout: 60_000 });
  wahr(!(await z.getByText('bestanden').count()), 'Ausprobieren wird bewertet');
  await ausfuehren(s, 'from collections');
  z = await ausfuehren(s, /^fahren\(run\)$/);
  await z.getByText('Noch nicht bestanden').waitFor({ timeout: 90_000 });
  await z.getByText('Angehalten und gewarnt: 1 von').waitFor();
  const knopf = fenster(s).getByRole('button', { name: 'Pause' });
  await knopf.click();
  const regler = fenster(s).getByLabel('Stelle der Fahrt');
  await regler.fill('100');
  await fenster(s).getByText('10,0 s', { exact: true }).waitFor();
  wahr(!(await s.content()).includes('12345678'), 'Die Matrikelnummer steht auf der Seite');
  wahr((await s.locator('#binf-seiten button', { hasText: 'Variablen' }).getAttribute('aria-disabled')) === 'false', 'Nach einem Klick im Parcours gilt das Notebook nicht mehr als geöffnet');
  // Die Fahrt bleibt mit dem Notebook erhalten
  await s.keyboard.press('ControlOrMeta+S');
  await s.waitForTimeout(1500);
  await s.goto(`${basis}/workshop/index.html?path=Robotik-Workshop/Robotik-Workshop.ipynb`);
  await bereit(s);
  // Was nicht zu sehen ist, baut JupyterLab nicht auf.
  await s.locator('.jp-Notebook').hover();
  for (let i = 0; i < 40 && !(await s.getByText('Noch nicht bestanden').count()); i++) {
    await s.mouse.wheel(0, 400);
    await s.waitForTimeout(150);
  }
  await s.getByText('Fahrt ansehen').last().click();
  await fenster(s).getByRole('button', { name: 'Pause' }).waitFor({ timeout: 30_000 });
});

await pruefe('Echter Roboter', async s => {
  const roboter = await roboterStarten(basis, '--code', '123456');
  try {
    await bereit(s);
    wahr(!(await fenster(s).getByText('Verbinden').count()), 'Im Parcours geht es um den echten Roboter');
    // Ohne Verbindung führt der Knopf an der Zelle zum Verbinden
    await zelle(s, 'ausprobieren').scrollIntoViewIfNeeded();
    await zelle(s, 'ausprobieren').getByText('Kein Roboter verbunden').waitFor();
    await s.screenshot({ path: 'test-results/roboter-zelle-ohne.png' });
    await zelle(s, 'ausprobieren').getByRole('button', { name: 'Auf dem Roboter' }).click();
    await s.locator('#binf-roboter').getByText('Suche den Roboter').waitFor();
    // Nur sein Jupyter antwortet: eingeschaltet, aber noch nicht eingerichtet
    const jupyter = createServer((_, antwort) => antwort.writeHead(405).end()).listen(8889, '127.0.0.1');
    const leer = await verbinden(s, { port: 1999 });
    await leer.getByText('sein Programm für die Bench antwortet nicht').waitFor();
    await leer.getByText('Run All Cells').waitFor();
    await s.screenshot({ path: 'test-results/roboter-leer.png' });
    jupyter.close();
    jupyter.closeAllConnections();
    await leer.getByText('Unter localhost:1999 antwortet kein Roboter').waitFor({ timeout: 15_000 });
    // Die Adresse seines Jupyter führt zum Roboter, und eine erfolglose bleibt nicht gemerkt
    await verbinden(s, { port: '8889/lab?' });
    await leer.getByText('Unter localhost antwortet kein Roboter').waitFor({ timeout: 15_000 });
    wahr(!(await s.evaluate(() => localStorage.getItem('binfbench-roboter'))), 'falsche Adresse gemerkt');
    await leer.getByRole('button', { name: 'Trennen' }).click();
    const r = await verbinden(s, roboter);
    await r.getByText('verlangt einen Zugangscode').waitFor();
    await verbinden(s, roboter, '123456');
    await r.getByText('Mit Roboter 3 verbunden').waitFor();
    for (const text of ['Internet: ja', 'Abstand', 'Fernbedienung', 'Eingeschaltet seit']) await r.getByText(text).first().waitFor();
    await r.getByAltText('Bild der Kamera').waitFor();
    // Von Hand: fährt nur, solange gedrückt ist
    const vor = r.getByRole('button', { name: 'Vorwärts' });
    await vor.hover();
    await s.mouse.down();
    await s.waitForTimeout(1200);
    await r.getByText('80, 80, 80, 80').waitFor();
    await s.mouse.up();
    await r.getByText('stehen', { exact: true }).waitFor();
    await r.getByLabel('Höhe').fill('60');
    await r.getByRole('button', { name: 'Blau' }).click();
    await s.screenshot({ path: 'test-results/roboter-tafel.png' });
    // Das eigene Programm
    const klick = async (text, name) => {
      const z = zelle(s, text);
      await z.scrollIntoViewIfNeeded();
      await z.getByRole('button', { name }).click();
      return z;
    };
    await ausfuehren(s, 'strecke_zeigen()');
    wahr(!(await zelle(s, 'strecke_zeigen()').getByRole('button', { name: 'Auf dem Roboter' }).isVisible()), 'Knopf an einer Zelle, die nicht fährt');
    let z = await klick('ausprobieren', 'Auf dem Roboter');
    await r.getByText('Roboter 3 fährt', { exact: true }).waitFor({ timeout: 60_000 });
    wahr(await vor.isDisabled(), 'Von Hand fahren, während das Programm läuft');
    await z.getByText('geht an den echten Roboter').waitFor();
    await s.screenshot({ path: 'test-results/roboter-zelle.png' });
    await r.getByText('Das Programm ist zu Ende').waitFor({ timeout: 10_000 });
    wahr((await r.getByText(/Abstand in mm/).count()) === 2, 'Ausgaben vom Roboter fehlen');
    wahr(!(await z.getByText('Fahrt ansehen').count()), 'Der virtuelle Rover ist mitgefahren');
    // Dieselbe Zelle fährt danach wieder virtuell, mit dem Knopf wie mit Umschalt + Enter
    await klick('ausprobieren', 'Im Parcours');
    await z.getByText('Fahrt ansehen').waitFor({ timeout: 60_000 });
    await (await ausfuehren(s, 'ausprobieren')).getByText('Fahrt ansehen').waitFor({ timeout: 60_000 });
    wahr(!(await z.getByText('geht an den echten').count()), 'Umschalt + Enter fuhr auf dem Roboter');
    // Eine Zelle, die run(bot) nur beschreibt, fährt mit den Knöpfen auch
    z = await klick('from collections', 'Im Parcours');
    await z.getByText('Fahrt ansehen').waitFor({ timeout: 90_000 });
    await klick('from collections', 'Auf dem Roboter');
    await r.getByText('Roboter 3 fährt', { exact: true }).waitFor();
    await zelle(s, 'from collections').getByRole('button', { name: 'Roboter stoppen' }).click();
    await r.getByText('Angehalten.').waitFor();
    await s.evaluate(kontrast);
    const { aus } = await s.evaluate(() => window.kontrast());
    const blass = Object.entries(aus).filter(([wer]) => !wer.includes('jp-InputPrompt'));
    wahr(!blass.length, `zu blass: ${blass.map(b => b.join(' ')).join(', ')}`);
    await r.getByRole('button', { name: 'Noch einmal fahren' }).click();
    await r.getByText('Der Roboter fährt „run“').waitFor();
    roboter.beenden(); // wie ein Wechsel des WLANs
    await r.getByText('nicht erreichbar').waitFor();
    await roboter.neu();
    await r.getByText('Mit Roboter 3 verbunden').waitFor({ timeout: 10_000 });
    await r.getByRole('button', { name: 'Trennen' }).click();
    await r.getByText('Kein Roboter verbunden').waitFor();
    // Sperrt der Browser das lokale Netz, geht es über die Seite des Roboters
    await s.route(`http://localhost:${roboter.port}/**`, weg => weg.abort());
    await verbinden(s, roboter, '123456');
    const [klein] = await Promise.all([s.waitForEvent('popup'), r.getByRole('button', { name: 'Über ein Fenster verbinden' }).click()]);
    await r.getByText('Mit Roboter 3 verbunden').waitFor();
    await klein.getByText('Lass dieses Fenster offen').waitFor();
    await r.getByRole('button', { name: 'Trennen' }).click();
  } finally {
    roboter.beenden();
  }
}, { groesse: { width: 1512, height: 860 } });

await pruefe('Fehler, Testen und Abgabe', async (s, kontext) => {
  await bereit(s);
  await ausfuehren(s, 'strecke_zeigen()');
  const kaputt = 'schnell = 80\n\ndef run(bot):\n    print("los")\n    bot.set_motors(schnell, schnell, schnell, schnell)\n    bot.sleep(1)\n    halt_an()';
  await ausfuehren(s, 'from collections', kaputt);
  let z = await ausfuehren(s, /^fahren\(run\)$/);
  await z.getByText('halt_an').first().waitFor({ timeout: 60_000 });
  await z.getByText('Fahrt ansehen').waitFor();
  await fenster(s).getByRole('button', { name: /los/ }).waitFor();
  await ausfuehren(s, 'halt_an()', 'schnell = 80  # Kommentar\n\ndef run(bot):\n    bot.set_motors(schnell, schnell, schnell, schnell)\n    bot.sleep(1)\n    bot.stop()\n    bot.sleep(0.5)');
  z = await ausfuehren(s, 'testen(run)');
  await z.getByText('0 von 5 Strecken geschafft').waitFor({ timeout: 90_000 });
  await z.screenshot({ path: 'test-results/testen.png' });
  await z.getByRole('button', { name: 'Ansehen' }).nth(3).click();
  await fenster(s).getByRole('button', { name: 'Pause' }).waitFor();
  wahr((await fenster(s).getByLabel('Welche Fahrt?').inputValue()) === '3', 'falsche Fahrt gewählt');
  z = await ausfuehren(s, 'abgabe(run)');
  const laden = s.waitForEvent('download');
  await z.getByRole('button', { name: 'controller.py herunterladen' }).click({ timeout: 60_000 });
  const inhalt = readFileSync(await (await laden).path(), 'utf8');
  wahr(inhalt.startsWith('schnell = 80  # Kommentar') && !inhalt.includes('raspbot'), `Abgabe: ${inhalt}`);
});

await pruefe('Eigener Speicher neben der Bench', async (s, kontext) => {
  await bereit(s);
  const bench = await kontext.newPage();
  await bench.goto(`${basis}/lab/index.html?path=Willkommen.ipynb`);
  await bench.locator('.jp-Notebook .jp-CodeCell').first().waitFor({ timeout: 60_000 });
  wahr(!(await bench.getByRole('button', { name: 'Parcours' }).count()), 'Knopf „Parcours“ in der Programmierumgebung');
  // Beide schreiben eine Datei gleichen Namens, von Python aus
  for (const [seite, wort] of [[bench, 'BENCH'], [s, 'WORKSHOP']]) {
    await seite.bringToFront();
    const c = seite.locator('.jp-Notebook .jp-CodeCell').first();
    await c.locator('.cm-content').click();
    await seite.keyboard.press('ControlOrMeta+A');
    await seite.keyboard.insertText(`open("/drive/gleich.txt", "w").write("${wort}"); print("fertig", "${wort}")`);
    await seite.keyboard.press('Shift+Enter');
    await seite.getByText(`fertig ${wort}`, { exact: true }).waitFor({ timeout: 90_000 });
  }
  const dbs = (await s.evaluate(async () => (await indexedDB.databases()).map(d => d.name)));
  wahr(dbs.some(d => d.includes('binfbench-inhalte')) && dbs.some(d => d.includes('binfbench-workshop-inhalte')), `Datenbanken: ${dbs}`);
  const [a, b] = [await dateien(s, dbs.find(d => d.includes('binfbench-inhalte'))), await dateien(s, dbs.find(d => d.includes('binfbench-workshop-inhalte')))];
  wahr(a.includes('gleich.txt') && !a.some(x => x.includes('Robotik')), `Bench: ${a}`);
  wahr(b.includes('gleich.txt') && b.some(x => x.includes('Robotik')), `Workshop: ${b}`);
});

await pruefe('Eigene Arbeit bleibt, Zurücksetzen geht', async s => {
  await bereit(s);
  await ausfuehren(s, 'from collections', '# meine Arbeit');
  await s.keyboard.press('ControlOrMeta+S');
  await s.waitForTimeout(1500);
  await s.goto(`${basis}/workshop/index.html?workshop=robotik`);
  await zelle(s, '# meine Arbeit').waitFor({ timeout: 60_000 });
  await bereit(s);
  await s.locator('#binf-mehr').click();
  await s.getByText('Diese Aufgabe zurücksetzen …').click();
  await s.getByRole('button', { name: 'Zurücksetzen' }).click();
  await zelle(s, 'from collections').waitFor({ timeout: 20_000 });
});

await pruefe('Dozentenmodus prüft Abgaben', async s => {
  await s.getByRole('button', { name: /für Lehrende/ }).click({ timeout: 60_000 });
  const z = zelle(s, 'bewerten(');
  await z.waitFor({ timeout: 60_000 });
  await ausfuehren(s, 'bewerten(', 'import os\nos.makedirs("a/Erika_1_assignsubmission_file_")\nopen("a/Erika_1_assignsubmission_file_/controller.py", "w").write("def run(bot):\\n    bot.sleep(1)")\nfrom raspbot import bewerten\nbewerten("a", [7])');
  await s.getByText('Erika: 0 von 1 bestanden').waitFor({ timeout: 90_000 });
  wahr(!(await fenster(s).count()), 'Parcours beim Prüfen');
}, { adresse: '/workshop/index.html?modus=dozent' });

await pruefe('Handy', async s => {
  await s.locator('.jp-Notebook').waitFor({ timeout: 60_000 });
  await s.waitForTimeout(3000);
  await s.getByRole('button', { name: 'Parcours' }).first().click();
  await bereit(s);
  const breite = await s.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  wahr(breite, 'Seite läuft seitlich hinaus');
}, { groesse: { width: 390, height: 780 }, hasTouch: true, ...(name === 'firefox' ? {} : { isMobile: true }) });

for (const [colorScheme, titel] of [['dark', 'Dunkel'], ['light', 'Hell']]) {
  await pruefe(`${titel}: alle Texte sind lesbar`, async s => {
    await bereit(s);
    await ausfuehren(s, 'strecke_zeigen()');
    await ausfuehren(s, 'from collections');
    const z = await ausfuehren(s, /^fahren\(run\)$/);
    await z.getByText('Fahrt ansehen').waitFor({ timeout: 60_000 });
    await fenster(s).getByRole('button', { name: 'Pause' }).click();
    await fenster(s).getByLabel('Stelle der Fahrt').fill('190'); // kurz vor dem Hindernis, mit Warnfarben
    await s.waitForTimeout(400);
    await s.evaluate(kontrast);
    const { n, aus } = await s.evaluate(() => window.kontrast());
    const blass = Object.entries(aus).filter(([wer]) => !wer.includes('jp-InputPrompt'));
    wahr(n && !blass.length, `zu blass: ${blass.map(b => b.join(' ')).join(', ')}`);
  }, { colorScheme, groesse: { width: 1512, height: 860 } });
}

await pruefe('Link für Moodle', async s => {
  await s.locator('#kurs option', { hasText: 'Robotik' }).waitFor({ state: 'attached' });
  await s.locator('#kurs').selectOption({ label: 'Robotik-Workshop' });
  wahr((await s.locator('#url').inputValue()).endsWith('/workshop/index.html?workshop=robotik'), await s.locator('#url').inputValue());
  await s.locator('#kurs').selectOption('crashkurs');
  wahr((await s.locator('#url').inputValue()).endsWith('/lab/index.html?kurs=crashkurs'), await s.locator('#url').inputValue());
}, { adresse: '/moodle.html' });

await browser.close();
server.close();
process.exit(fehler ? 1 : 0);
