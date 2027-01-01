// Prüft die Live-Runde mit dem echten Dienst: node tests/live.spec.mjs PFAD/hosting/bench-live [chromium|firefox|webkit] [dist]
// Der Dienst liegt in corneliuspreidel/iabi_server. Dort vorher „npm ci“.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, mkdtempSync, existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [ordner, name = 'chromium', dist = 'dist'] = process.argv.slice(2);
if (!ordner) throw new Error('Pfad zum Dienst fehlt, siehe erste Zeile dieser Datei.');
const wurzel = resolve(dist), KEY = 'TESTTESTTESTTESTTESTTEST', PORT = Number(process.env.PORT) || 18090, DIENST = `http://localhost:${PORT}`;
// Dozentenschlüssel, wie sie der Dienst liest: Hash, Datum, Name
const SCHLUESSEL = join(mkdtempSync(join(tmpdir(), 'bench-live-')), 'liste');
const schluessel = (...liste) => writeFileSync(SCHLUESSEL, liste.map((k, i) => `${createHash('sha256').update(k).digest('hex')}\t2027-01-01\tTest ${i + 1}\n`).join(''));
schluessel(KEY);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml' };
let adresse = `${DIENST}/live`;
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname), datei = normalize(join(wurzel, pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  if (pfad === '/jupyter-lite.json') {
    const t = JSON.parse(readFileSync(datei, 'utf8'));
    Object.assign(t['jupyter-config-data'], { exposeAppInBrowser: true, binfLive: adresse });
    return o.end(JSON.stringify(t));
  }
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}`;
let dienst;
const starten = async () => {
  dienst = spawn(process.execPath, ['dienst.js'], { cwd: ordner, env: { ...process.env, PORT, SEITE: DIENST, ERLAUBT: basis, SCHLUESSEL, INNEN: PORT + 100 }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => dienst.stdout.once('data', r));
};
await starten();
mkdirSync('test-results', { recursive: true });
const wahr = (b, was) => { if (!b) throw new Error(was); };
const browser = await playwright[name].launch();
const material = n => readFileSync(new URL(`material/lektion/${n}`, import.meta.url), 'utf8');
const ablegen = (s, d) => s.evaluate(async d => { for (const [path, content] of d) await window.jupyterapp.serviceManager.contents.save(path, path.endsWith('.ipynb') ? { type: 'notebook', format: 'json', content: JSON.parse(content), path, name: path } : { type: 'file', format: 'text', content, path, name: path }); }, d);
const vorfuehren = async (s, lektion) => {
  await s.evaluate(p => window.jupyterapp.commands.execute('docmanager:open', { path: p }), lektion).catch(() => {});
  const fenster = s.context().waitForEvent('page', { timeout: 40_000 });
  await s.getByRole('button', { name: 'Vorführen', exact: true }).click();
  if (name === 'chromium') await s.locator('.binf-bildschirme-dialog').getByRole('button', { name: 'Vorführung starten' }).click();
  return fenster;
};
const NB = '04_python_funktionen.ipynb', LE = '04_python_funktionen.lektion', gesendet = [], empfangen = [], kaputt = [];
const bench = async (anhang = '', optionen = {}, vorher = () => {}) => {
  const k = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, serviceWorkers: 'block', colorScheme: process.env.DUNKEL ? 'dark' : 'light', ...optionen }), s = await k.newPage();
  s.on('websocket', w => { w.on('framesent', f => gesendet.push(String(f.payload))); w.on('framereceived', f => empfangen.push(String(f.payload))); });
  s.on('pageerror', e => !/^\[?undefined\]?$/.test(e?.message) && kaputt.push(String(e?.message)));
  await vorher(s);
  await s.goto(`${basis}/lab/index.html${anhang}`);
  await s.waitForFunction(() => window.jupyterapp?.shell.widgets('main').next().value, null, { timeout: 60_000 });
  await s.waitForFunction(() => window.jupyterapp.restored.then(() => true));
  return s;
};
const bild = (s, n) => process.env.BILDER && s.screenshot({ path: `${process.env.BILDER}/live-${n}.png` });
const lesbar = async (s, wo) => {
  await s.waitForTimeout(300);
  await s.evaluate(readFileSync(new URL('kontrast.js', import.meta.url), 'utf8'));
  const blass = Object.entries(await s.evaluate(() => window.kontrast().aus)).filter(([w]) => !w.includes('jp-InputPrompt'));
  wahr(!blass.length, `${wo}: zu blass\n${blass.map(b => b.join(' ')).join('\n')}`);
};
// NUR=Wort wählt Schritte nach ihrem Namen, NUR_LEKTION=1 zusammen mit LEKTION (siehe unten) lässt alles andere aus
const schritt = async (was, tun) => { if ((process.env.NUR_LEKTION && !was.startsWith('Jede')) || (process.env.NUR && !was.includes(process.env.NUR))) return; const t = Date.now(); await tun(); console.log(`ok      ${was} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };

// Schritte der Probe-Lektion mit Übungen
const UEBUNGEN = [
  [/^6\. /, async l => { await l.locator('input').first().fill('Max Mustermann'); await l.getByRole('button', { name: 'Abgeben' }).click(); await l.getByText('Abgegeben').waitFor(); }, 'werte'],
  [/^15\. /, l => l.locator('.binf-live-code button').nth(1).click(), 'fehler'],
  [/^14\. /, l => l.getByRole('button', { name: 'Ich bin fertig' }).click(), 'fertig']
];
const ORT = 'Live-Material/Funktionen/04_python_funktionen.ipynb', GEMEINSAM = 12;
const lesen = (s, p) => s.evaluate(async p => (await window.jupyterapp.serviceManager.contents.get(p, { content: true })).content, p);
const code = s => s.evaluate(i => [...window.jupyterapp.shell.currentWidget.content.widgets].map(z => z.model).filter(m => m.type === 'code' && m.getMetadata('binf_lektion')?.schritt === i).map(m => m.sharedModel.getSource()).join('\n----\n'), GEMEINSAM);
const tippen = (s, nr, text) => s.evaluate(([i, nr, text]) => {
  const p = [...window.jupyterapp.shell.widgets('main')].find(w => w.content?.widgets && w.context.path.endsWith('.ipynb'));
  const m = p.content.widgets.map(z => z.model).find(m => m.type === 'code' && m.getMetadata('binf_lektion')?.schritt === i), z = m.sharedModel.getSource().split('\n');
  z[z.findIndex(x => x.includes(`# Lücke ${nr}:`)) + 1] = text; m.sharedModel.setSource(z.join('\n'));
}, [GEMEINSAM, nr, text]);
let lehre, beamer, regie, studi, handy, id;
try {
  await schritt('Lehrperson startet die Runde aus der Referentenansicht', async () => {
    lehre = await bench('?modus=dozent');
    await ablegen(lehre, [[NB, material(NB)], [LE, material(LE)]]);
    beamer = await vorfuehren(lehre, LE);
    regie = lehre.locator('#binf-regie');
    await regie.locator('.binf-live-punkt[data-lage=gut]').waitFor();
    await bild(lehre, 'bereit');
    await regie.getByRole('button', { name: 'Live-Runde starten' }).click();
    await lehre.locator('.jp-Dialog input').fill('falsch');
    await lehre.keyboard.press('Enter');
    await lehre.getByText('Dieser Schlüssel stimmt nicht').waitFor();
    await lehre.locator('.jp-Dialog input').fill(KEY);
    await lehre.keyboard.press('Enter');
    id = (await beamer.locator('.binf-live-gross strong').innerText()).replace(' ', '');
    wahr(/^[2-9A-Z]{6}$/.test(id), id);
    await bild(beamer, 'beamer-gross');
  });
  await schritt('Studierende: Bench über den Knopf „Live“, Handy über den Link', async () => {
    studi = await bench('', { serviceWorkers: 'allow' }); // Python findet den Ordner des Materials nur über den Service Worker.
    await studi.getByRole('button', { name: 'Live', exact: true }).click();
    const feld = studi.getByLabel('ID vom Beamer');
    await feld.fill('O0');
    await studi.keyboard.press('Enter');
    await studi.getByText('sechs Zeichen').waitFor();
    await bild(studi, 'beitritt'); await lesbar(studi, 'Beitritt');
    await feld.fill(`${id.slice(0, 3)} ${id.slice(3).toLowerCase()}`);
    await studi.keyboard.press('Enter');
    await studi.getByText('Du bist dabei').waitFor();
    const k = await browser.newContext({ viewport: { width: 390, height: 760 } });
    handy = await k.newPage();
    await handy.goto(`${adresse}#${id}`);
    await handy.getByText('Du bist dabei').waitFor();
    await regie.locator('.binf-live-da', { hasText: '2' }).waitFor();
  });
  await schritt('Frage eines Schritts beantworten, in der Bench und am Handy', async () => {
    await regie.getByRole('button', { name: /^4\. / }).click();
    await regie.getByRole('button', { name: 'Abstimmen lassen' }).click();
    await studi.locator('#binf-live-leiste').getByRole('button', { name: '6' }).click();
    await handy.getByRole('button', { name: '33' }).click();
    await studi.getByRole('button', { name: 'Ich komme nicht mit' }).click();
    await regie.locator('.binf-live-zeichen', { hasText: 'Ich komme nicht mit: 1' }).waitFor();
    await beamer.locator('.binf-live-anzahl', { hasText: '2 von 2' }).waitFor();
    wahr(!(await beamer.locator('.binf-live-ergebnis').count()), 'Beamer verrät den Zwischenstand');
    await studi.waitForTimeout(300);
    wahr(await studi.evaluate(() => { const l = document.getElementById('binf-live-leiste'); return l.scrollWidth <= l.clientWidth + 1; }), `Inhalt läuft über: ${await studi.evaluate(() => { const l = document.getElementById('binf-live-leiste'); return [l.scrollHeight, l.clientHeight, l.style.cssText]; })}`);
    await bild(lehre, 'regie'); await bild(studi, 'bench'); await bild(beamer, 'beamer-offen');
    await lesbar(lehre, 'Referentenansicht'); await lesbar(studi, 'Leiste');
    await regie.getByRole('button', { name: 'Schließen und Ergebnis zeigen' }).click();
    await beamer.locator('.binf-live-ergebnis', { hasText: '50 %' }).first().waitFor();
    await studi.getByText('Die Abstimmung ist geschlossen').waitFor();
    wahr(!(await studi.locator('#binf-live-leiste [data-richtig]').count()), 'Lösung schon verraten');
  });
  await schritt('Auflösung und nächster Schritt folgen der Vorführung', async () => {
    await regie.getByRole('button', { name: 'Nächstes zeigen' }).click();
    await studi.locator('#binf-live-leiste [data-richtig]', { hasText: '6' }).waitFor();
    await studi.getByText('Richtig.', { exact: true }).waitFor();
    await handy.getByText('Richtig ist B').waitFor();
    await bild(beamer, 'beamer-ergebnis');
    await regie.getByRole('button', { name: /^12\. / }).click();
    await studi.getByText('Du bist dabei').waitFor();
    await bild(beamer, 'beamer-ordnen');
  });
  await schritt('Übungen in der Seitenleiste, Live-Ansicht mit Verlauf', async () => {
    const leiste = studi.locator('#binf-live-leiste'), mit = regie.getByRole('button', { name: 'Alle mitmachen lassen' }), zu = regie.getByRole('button', { name: 'Schließen und Ergebnis zeigen' });
    await mit.click(); // Zeilen ordnen
    await leiste.locator('.binf-uebung-zeilen li').nth(1).getByRole('button', { name: 'Nach oben' }).click();
    await leiste.getByRole('button', { name: 'Abgeben' }).click();
    await leiste.getByText('Abgegeben').waitFor();
    await handy.getByText('braucht mehr Platz').waitFor();
    await bild(studi, 'bench-ordnen'); await lesbar(studi, 'Zeilen ordnen');
    await zu.click(); await beamer.locator('.binf-live-anzahl', { hasText: 'von 1' }).waitFor();
    for (let i = 0; i < 8 && !(await leiste.getByText('So gehört es').count()); i++) { await regie.getByRole('button', { name: 'Nächstes zeigen' }).click(); await studi.waitForTimeout(700); }
    wahr(await leiste.getByText('So gehört es').count(), 'Lösung beim Ordnen fehlt');
    for (const [knopf, tun, name] of UEBUNGEN) {
      await regie.getByRole('button', { name: knopf }).click();
      await regie.getByRole('button', { name: /mitmachen lassen|wer fertig ist/ }).click();
      await tun(leiste);
      await beamer.locator('.binf-live-anzahl', { hasText: '1 von 2' }).waitFor();
      await bild(studi, `bench-${name}`); await lesbar(studi, name);
      await regie.getByRole('button', { name: /^Schließen/ }).click();
    }
    await regie.getByRole('button', { name: 'Live-Ansicht' }).click();
    await regie.getByText('haben geantwortet').first().waitFor();
    await regie.locator('.binf-live-schritt', { hasText: 'Ich komme nicht mit' }).waitFor();
    await bild(lehre, 'live-ansicht'); await lesbar(lehre, 'Live-Ansicht');
    await regie.getByRole('button', { name: 'Live-Ansicht' }).click();
  });
  await schritt('Notebook beim Beitritt: erst fragen, dann laden', async () => {
    const leiste = studi.locator('#binf-live-leiste');
    await regie.getByText('Notebook verteilt').waitFor();
    await leiste.getByText('Möchtest du es laden?').waitFor();
    wahr(!(await studi.evaluate(() => window.jupyterapp.serviceManager.contents.get('Live-Material').then(() => true, () => false))), 'Schon vor dem Klick geladen');
    await bild(studi, 'laden-frage'); await lesbar(studi, 'Frage nach dem Notebook');
    await leiste.getByRole('button', { name: 'Notebook laden' }).click();
    await studi.waitForFunction(() => window.jupyterapp.shell.currentWidget?.context?.path.startsWith('Live-Material/'), null, { timeout: 20_000 });
    await leiste.getByRole('button', { name: 'Auf Stand bringen' }).waitFor();
    const verteilt = JSON.stringify(await lesen(studi, ORT));
    for (const geheim of ['locker = 1.25', 'Viele rechnen mal 0.25', 'Überschlag vorab', 'notiz"']) wahr(!verteilt.includes(geheim), `Im verteilten Notebook steht: ${geheim}`);
    wahr(!(await studi.evaluate(async () => JSON.stringify((await window.jupyterapp.serviceManager.contents.get('Live-Material/Funktionen', { content: true })).content.map(d => d.name)))).includes('.lektion'), 'Lektion verteilt');
  });
  await schritt('Selbst programmieren, je Zelle übernehmen, auf Stand bringen', async () => {
    const leiste = studi.locator('#binf-live-leiste'), vorn = studi.locator('.binf-vorn:visible');
    await regie.getByRole('button', { name: /^13\. / }).click();
    await tippen(lehre, 1, '    locker = volumen * 1.25  # live');
    await leiste.getByText('Vorn ist Schritt 13').waitFor();
    await studi.waitForTimeout(1500);
    wahr(!(await code(studi)).includes('# live'), 'Ohne Folgen kommt Code von selbst');
    await leiste.getByRole('button', { name: 'Auf Stand bringen' }).click();
    await leiste.getByText('Du bist auf dem Stand von vorn (Schritt 13).').waitFor();
    let c = await code(studi);
    wahr(c.includes('volumen * 1.25  # live') && c.split('...').length === 4 && !c.includes('Kopie'), `Lücke 1 gefüllt, drei offen, keine Kopie:\n${c}`);
    await tippen(studi, 2, '    fahrten = mein_versuch');
    await studi.waitForTimeout(800);
    wahr(!(await vorn.count()), 'Hinweis, obwohl vorn nichts Neues steht');
    await tippen(lehre, 2, '    fahrten = locker / ladung  # live');
    await tippen(lehre, 3, '    return fahrten  # live');
    await vorn.getByText('Vorn steht hier anderer Code').click();
    await bild(studi, 'zelle'); await lesbar(studi, 'Wahl an der Zelle'); await lesbar(lehre, 'Referentenansicht mit Material');
    await vorn.getByRole('button', { name: 'Nur Lücke 3' }).click();
    c = await code(studi);
    wahr(c.includes('fahrten = mein_versuch') && c.includes('return fahrten  # live'), `Lücke 3 übernommen, eigener Versuch bleibt:\n${c}`);
    await leiste.getByRole('button', { name: 'Auf Stand bringen' }).click();
    await studi.locator('.jp-Dialog').getByText('als Kopie direkt darunter').waitFor();
    await bild(studi, 'warnung-stand');
    await studi.locator('.jp-Dialog').getByRole('button', { name: 'Auf Stand bringen' }).click();
    await studi.waitForFunction(() => !document.querySelector('.jp-Dialog'));
    c = await code(studi);
    wahr(c.includes('ladung  # live') && /^#     fahrten = mein_versuch$/m.test(c) && !/^    fahrten = mein_versuch$/m.test(c), `Glattgezogen mit Kopie:\n${c}`);
    await bild(studi, 'kopie'); await lesbar(studi, 'Kopie');
    wahr(!empfangen.some(t => t.includes('print(lkw_fahrten(grube))')), 'Offene Lücke 4 schon verraten');
    await vorn.getByRole('button', { name: 'Wieder einsetzen' }).click();
    wahr(/^    fahrten = mein_versuch$/m.test(await code(studi)), 'Kopie lässt sich nicht wieder einsetzen');
  });
  await schritt('Folgen: Code, Schritt und Zeile kommen von selbst, nichts läuft', async () => {
    const leiste = studi.locator('#binf-live-leiste');
    await leiste.getByRole('button', { name: 'Folgen' }).click();
    await studi.locator('.jp-Dialog').getByRole('button', { name: 'Auf Stand bringen' }).click();
    await leiste.getByText('Du bist wie vorn bei Schritt 13.').waitFor();
    await tippen(lehre, 4, 'print("gefolgt", lkw_fahrten(grube))');
    await studi.waitForFunction(() => window.jupyterapp.shell.currentWidget.content.widgets.some(z => z.model.sharedModel.getSource().includes('"gefolgt"')), null, { timeout: 10_000 });
    await lehre.evaluate(i => { const p = [...window.jupyterapp.shell.widgets('main')].find(w => w.content?.widgets), n = p.content.widgets.findIndex(z => z.model.type === 'code' && z.model.getMetadata('binf_lektion')?.schritt === i); p.content.activeCellIndex = n; p.content.widgets[n].editor.setCursorPosition({ line: 2, column: 0 }); }, GEMEINSAM);
    await studi.locator('.binf-vorn-zeile', { hasText: 'locker =' }).waitFor();
    await bild(studi, 'folgen'); await lesbar(studi, 'Folgen');
    // Wer lieber Blöcke sieht, schaltet das nur bei sich um. Code und Stelle von vorn kommen auch dort an.
    const zelle = studi.locator('.jp-NotebookPanel:visible .jp-CodeCell:visible').first();
    await zelle.locator('.cm-content').click();
    await studi.locator('.binf-notebookleiste').getByRole('button', { name: 'Blöcke' }).click();
    await zelle.getByRole('button', { name: 'Nur Blöcke', exact: true }).click();
    await tippen(lehre, 4, 'print("im Block", lkw_fahrten(grube))');
    await zelle.locator('.blocklySvg').getByText('im Block').waitFor({ timeout: 10_000 });
    const cursorVorn = zeile => lehre.evaluate(zeile => [...window.jupyterapp.shell.widgets('main')].find(w => w.content?.widgets).content.activeCell.editor.setCursorPosition({ line: zeile, column: 0 }), zeile);
    await cursorVorn(8);
    await zelle.locator('.setze.blocklyHighlighted').waitFor({ timeout: 5_000 }); // grube = …, Zeile 9
    await bild(studi, 'folgen-bloecke'); await lesbar(studi, 'Folgen in Blöcken');
    wahr(!(await lehre.locator('.binf-bl').count()), 'Blöcke gehen auch vorn auf');
    await zelle.getByRole('button', { name: 'Nur Python', exact: true }).click();
    await regie.getByRole('button', { name: /^14\. / }).click();
    await leiste.getByText('Du bist wie vorn bei Schritt 14.').waitFor();
    wahr(await studi.evaluate(() => window.jupyterapp.shell.currentWidget.context.model.getMetadata('binf_lektion').schritt) === 13, 'Springt nicht mit');
    wahr(!(await studi.evaluate(() => window.jupyterapp.shell.currentWidget.content.widgets.some(z => z.model.executionCount))), 'Beim Folgen lief etwas von selbst');
    await leiste.getByRole('button', { name: 'Früheren Code ausführen' }).click();
    await leiste.getByRole('button', { name: 'Früheren Code ausführen' }).waitFor({ state: 'detached', timeout: 60_000 });
    await leiste.getByRole('button', { name: 'Selbst programmieren' }).click();
    await regie.getByRole('button', { name: /^13\. / }).click();
    await leiste.getByText('du bist bei Schritt 14').waitFor();
  });
  await schritt('Unterschiede: nur abweichende Zeilen, auf Klick übernehmen und ausführen', async () => {
    const leiste = studi.locator('#binf-live-leiste'), vorn = studi.locator('.binf-vorn:visible');
    await tippen(studi, 1, '    locker = volumen * 2');
    await leiste.getByRole('button', { name: 'Unterschiede ansehen' }).click();
    await leiste.getByRole('button', { name: 'Schritt 13' }).click();
    await vorn.locator('del').waitFor();
    const zeilen = async art => (await vorn.locator(art).allInnerTexts()).map(t => t.trim()).join('|');
    wahr(await zeilen('del') === 'locker = volumen * 2' && await zeilen('ins') === 'locker = volumen * 1.25  # live', `Unterschied: ${await zeilen('del')} / ${await zeilen('ins')}`);
    wahr(!(await vorn.first().innerText()).includes('im Block'), 'Zeigt auch gleiche Zeilen');
    wahr(!(await studi.evaluate(() => ['left', 'right'].some(s => window.jupyterapp.shell.isSideTabBarVisible(s)))), 'Randleisten in der einfachen Ansicht');
    await bild(studi, 'unterschied'); await lesbar(studi, 'Unterschied');
    wahr(!(await studi.evaluate(() => window.jupyterapp.shell.currentWidget.content.widgets.some(z => z.model.executionCount))), 'Anzeigen führt etwas aus');
    await vorn.getByRole('button', { name: 'Übernehmen und ausführen' }).click();
    await studi.locator('.jp-OutputArea-output:visible', { hasText: 'im Block 36.0' }).waitFor({ timeout: 60_000 });
    await leiste.getByText('Dein Code ist wie vorn.').waitFor();
    wahr(/^#     locker = volumen \* 2$/m.test(await code(studi)), 'Eigener Code ist weg');
    await bild(studi, 'unterschied-gelaufen');
    // Alle auf einmal: Auch ein geändertes Beispiel aus einem früheren Schritt zählt, und es läuft in der richtigen Reihenfolge.
    await studi.evaluate(i => { const m = window.jupyterapp.shell.currentWidget.content.widgets.map(z => z.model).find(m => m.type === 'code' && m.getMetadata('binf_lektion')?.schritt < i && !['aufgabe', 'eigen'].includes(m.getMetadata('binf_lektion').rolle) && m.sharedModel.getSource().trim()); window.zellenId = m.id; m.sharedModel.setSource(`${m.sharedModel.getSource()}\nmein_zusatz = 1`); }, GEMEINSAM);
    await tippen(studi, 1, '    locker = volumen * 3');
    await leiste.getByText('In 2 Zellen steht').waitFor();
    await leiste.getByRole('button', { name: 'Unterschiede ansehen' }).click();
    await bild(studi, 'unterschiede-alle');
    await leiste.getByRole('button', { name: 'Alle 2 Zellen übernehmen' }).click();
    await studi.locator('.jp-Dialog').getByText('In 2 Zellen hast du selbst etwas geschrieben').waitFor();
    await studi.locator('.jp-Dialog').getByRole('button', { name: 'Übernehmen und ausführen' }).click();
    await leiste.getByText('Dein Code ist wie vorn.').waitFor();
    await studi.waitForFunction(i => { const z = window.jupyterapp.shell.currentWidget.content.widgets.map(z => z.model); const a = z.find(m => m.id === window.zellenId).executionCount, b = z.find(m => m.type === 'code' && m.getMetadata('binf_lektion')?.schritt === i).executionCount; return a && b && a < b; }, GEMEINSAM, { timeout: 20_000 });
    await vorn.getByRole('button', { name: 'Kopie löschen' }).first().click();
  });
  await schritt('Kommentare: gefiltert, nur vorn zu sehen, abschaltbar', async () => {
    const leiste = studi.locator('#binf-live-leiste'), feld = leiste.getByLabel('Frage oder Kommentar');
    await feld.fill('Du Idiot'); await feld.press('Enter');
    await leiste.getByText('Schreib es bitte sachlich').waitFor();
    await feld.fill('Was macht <b>return</b> genau?'); await feld.press('Enter');
    await leiste.getByText('Ist vorn angekommen').waitFor();
    await regie.locator('.binf-live-kommentar', { hasText: 'Was macht <b>return</b> genau?' }).waitFor();
    await regie.locator('.binf-live-kommentar').scrollIntoViewIfNeeded();
    await bild(studi, 'kommentar'); await bild(lehre, 'kommentare'); await lesbar(studi, 'Kommentar'); await lesbar(lehre, 'Kommentare');
    wahr(!(await beamer.getByText('genau?').count()), 'Kommentar auf dem Beamer');
    await bild(handy, 'handy-kommentar');
    await regie.getByRole('button', { name: 'Kommentare ausschalten' }).click();
    await feld.waitFor({ state: 'hidden' }); await handy.locator('#kommentar').waitFor({ state: 'hidden' });
    await regie.getByRole('button', { name: 'Kommentare einschalten' }).click();
    await handy.getByLabel('Frage oder Kommentar').fill('Geht das am Handy?'); await handy.getByRole('button', { name: 'Senden' }).click();
    await regie.locator('.binf-live-kommentar', { hasText: 'Geht das am Handy?' }).waitFor();
    await regie.getByRole('button', { name: 'Erledigt' }).first().click();
    wahr(await regie.locator('.binf-live-kommentar').count() === 1, 'Erledigter Kommentar bleibt');
  });
  await schritt('Material ändern, später dazukommen', async () => {
    await tippen(studi, 2, '    fahrten = mein_versuch');
    await studi.evaluate(() => window.jupyterapp.shell.currentWidget.context.save());
    // Material ändern: Wer schon etwas geändert hat, behält es. Wer später kommt, bekommt das Neue.
    await ablegen(lehre, [['werte.csv', 'a;b\n1;2\n']]);
    await regie.getByRole('button', { name: 'Ändern', exact: true }).click();
    await bild(lehre, 'material-dialog'); await lesbar(lehre, 'Material wählen');
    wahr(!(await lehre.locator('.binf-live-material').innerText()).includes('.lektion') && await lehre.locator('.binf-live-material label').count() === 3, `Zur Auswahl: ${await lehre.locator('.binf-live-material').innerText()}`);
    await lehre.getByLabel('werte.csv').check();
    await lehre.getByRole('button', { name: 'Übernehmen' }).click();
    await regie.getByText('dazu eine Datei').waitFor();
    await studi.waitForFunction(() => window.jupyterapp.serviceManager.contents.get('Live-Material/Funktionen/werte.csv').then(() => true, () => false), null, { timeout: 15_000 });
    wahr(JSON.stringify(await lesen(studi, ORT)).includes('mein_versuch'), 'Bearbeitetes Notebook überschrieben');
    const spaet = await bench(`?live=${id}`);
    await spaet.getByRole('button', { name: 'Notebook laden' }).click();
    await spaet.waitForFunction(() => window.jupyterapp.shell.currentWidget?.context?.path.startsWith('Live-Material/'), null, { timeout: 20_000 });
    await spaet.getByRole('button', { name: 'Auf Stand bringen' }).click();
    await spaet.getByText('Du bist auf dem Stand von vorn').waitFor();
    wahr((await code(spaet)).includes('locker / ladung  # live'), 'Wer später kommt, holt nicht auf');
    await spaet.context().close();
  });
  await schritt('Kopfzeile passt in jeder Breite', async () => {
    const vorher = studi.viewportSize();
    for (const width of [1340, 1330, 1310, 1200, 1100, 1000, 900, 820, 760, 710]) {
      await studi.setViewportSize({ width, height: 850 }); await studi.waitForTimeout(250);
      const zuViel = await studi.evaluate(() => [...document.querySelectorAll('#jp-top-panel button')].filter(k => k.offsetParent).map(k => [k, k.getBoundingClientRect()]).filter(([k, r], i, alle) => r.right > innerWidth + 1 || r.left < 0 || alle.some(([, q], j) => j > i && r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1)).map(([k]) => k.textContent));
      wahr(!zuViel.length, `Bei ${width} px überlappt: ${zuViel}`);
      if (width === 1100) await bild(studi, 'kopfzeile');
    }
    await studi.setViewportSize(vorher); await studi.waitForTimeout(250);
  });
  await schritt('Seitenleiste zu- und wieder aufklappen', async () => {
    const k = studi.getByRole('button', { name: 'Live', exact: true });
    await k.click(); await studi.locator('#binf-live-leiste').waitFor({ state: 'hidden' });
    await k.click(); await studi.locator('#binf-live-leiste').waitFor();
  });
  await schritt('Dienst startet neu: gleiche ID, Frage kommt wieder', async () => {
    await regie.getByRole('button', { name: /^7\. / }).click();
    await regie.getByRole('button', { name: 'Abstimmen lassen' }).click();
    await studi.getByRole('button', { name: '-1 und 1' }).waitFor();
    dienst.kill(); await new Promise(r => dienst.once('exit', r));
    await studi.getByText('Verbindet …').waitFor();
    await regie.getByRole('button', { name: /^8\. / }).click(); // ohne Dienst geht es weiter
    await beamer.getByText('Schritt 8 von 16').waitFor();
    await regie.getByRole('button', { name: /^10\. / }).click();
    await regie.getByRole('button', { name: 'Abstimmen lassen' }).click();
    await starten();
    await studi.getByRole('button', { name: '3.4 und 2' }).click({ timeout: 40_000 });
    await regie.locator('.binf-live-balken strong', { hasText: '1' }).waitFor({ timeout: 20_000 });
  });
  await schritt('Studi lädt neu und bleibt dabei, Link tritt direkt bei', async () => {
    await studi.reload();
    await studi.getByText('Gezählt').waitFor({ timeout: 60_000 });
    const klein = await bench(`?live=${id}`, { viewport: { width: 390, height: 760 } });
    await klein.locator('#binf-live-leiste').getByRole('button', { name: '3 und 2', exact: false }).first().waitFor();
    await bild(klein, 'bench-handy');
    wahr(await klein.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Leiste läuft auf dem Handy über');
    const unten = klein.locator('#binf-live-leiste');
    await unten.getByRole('button', { name: 'Notebook laden' }).click();
    await unten.locator('summary', { hasText: 'du bist bei Schritt 1' }).waitFor();
    await bild(klein, 'bench-handy-notebook'); await lesbar(klein, 'Handy mit Notebook');
    wahr(await klein.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('#binf-live-leiste').offsetHeight < innerHeight / 2), 'Leiste nimmt auf dem Handy zu viel Platz');
    await unten.locator('summary').click();
    await unten.getByRole('button', { name: 'Auf Stand bringen' }).waitFor();
    await bild(klein, 'bench-handy-auswahl');
    await klein.getByRole('button', { name: 'Live-Runde verlassen' }).click();
    await klein.locator('#binf-live-leiste').waitFor({ state: 'detached' });
    await klein.locator('#binf-handy-leiste').getByRole('button', { name: 'Live' }).click();
    await klein.locator('.jp-Dialog input').fill(id);
    await klein.keyboard.press('Enter');
    await klein.locator('#binf-live-leiste').getByText('3 und 2', { exact: false }).first().waitFor();
    await klein.context().close();
  });
  await schritt('Ende der Vorführung beendet die Runde', async () => {
    await regie.getByRole('button', { name: 'Beenden', exact: true }).click();
    await studi.getByText('Die Live-Runde ist beendet.', { exact: true }).waitFor();
    await studi.getByRole('button', { name: 'Stand übernehmen' }).click();
    await studi.locator('.jp-Dialog').getByRole('button', { name: 'Auf Stand bringen' }).click();
    await studi.waitForFunction(() => window.jupyterapp.shell.currentWidget.content.widgets.some(z => z.model.sharedModel.getSource().includes('ladung  # live')));
    await studi.getByLabel('ID vom Beamer').waitFor(); // gleich wieder bereit für die nächste Runde
    await handy.getByText('Die Runde ist beendet').waitFor();
  });
  // LEKTION=ordner/name (ohne Endung): geht eine andere Lektion ganz durch und macht bei jeder Übung mit
  if (process.env.LEKTION) await schritt('Jede Übung der anderen Lektion', async () => {
    const pfad = process.env.LEKTION, n = pfad.split('/').pop(), s = await bench('?modus=dozent');
    await ablegen(s, ['ipynb', 'sql', 'lektion'].filter(e => existsSync(`${pfad}.${e}`)).map(e => [`${n}.${e}`, readFileSync(`${pfad}.${e}`, 'utf8')]));
    const b = await vorfuehren(s, `${n}.lektion`), r = s.locator('#binf-regie');
    await s.evaluate(k => localStorage.setItem('binfbench-live-schluessel', k), KEY);
    await r.getByRole('button', { name: 'Live-Runde starten' }).click();
    const t = await bench(`?live=${(await b.locator('.binf-live-gross strong').innerText()).replace(' ', '')}`, process.env.KLEIN ? { viewport: { width: 390, height: 760 } } : {}), l = t.locator('#binf-live-leiste');
    await l.getByText('Du bist dabei').waitFor();
    const schritte = JSON.parse(readFileSync(`${pfad}.lektion`, 'utf8')).schritte;
    for (const [i, { art, antworten, richtig }] of schritte.entries()) {
      await r.getByRole('button', { name: new RegExp(`^${i + 1}\\. `) }).click();
      await l.getByText('Du bist dabei').waitFor();
      const start = r.getByRole('button', { name: /^(Abstimmen lassen|Alle mitmachen lassen|Fragen, wer fertig ist)$/ });
      if (!(await start.count())) { wahr(!antworten && ['erklaeren', 'nachvollziehen'].includes(art), `Schritt ${i + 1} (${art}) bietet nichts an`); continue; }
      await start.click();
      await l.locator('.binf-live-titel').waitFor();
      const k = l.locator('.binf-live-frage .binf-lektion-auswahl button, .binf-live-code button, .binf-live-fertig, .binf-lektion-haupt:not(:has-text("Notebook"))').last();
      if (antworten) wahr(await l.locator('.binf-lektion-auswahl button').count() === antworten.length, `Schritt ${i + 1}: Antworten fehlen`);
      if (art === 'ordnen' || art === 'werte') await bild(t, `alles-${art}`);
      await k.click();
      await b.locator('.binf-live-anzahl', { hasText: '1 von 1' }).waitFor();
      await r.getByRole('button', { name: /^Schließen/ }).click();
      await l.getByText(/geschlossen|Weiter geht es vorn/).waitFor();
      if (antworten && !richtig) wahr(!(await l.locator('[data-richtig]').count()) && !(await r.locator('.binf-live-balken').getByText('✓').count()), `Schritt ${i + 1}: Umfrage nennt eine richtige Antwort`);
      if (i === 0) await bild(b, 'beamer-umfrage');
    }
    await r.getByRole('button', { name: 'Live-Ansicht' }).click();
    await bild(s, 'live-ansicht-alles');
    await r.getByRole('button', { name: 'Beenden', exact: true }).click();
  });
  const fremd = gesendet.filter(t => !/^(K:.{1,200}|[A-Z]{1,26}|[01]{1,120}|[1-9]\d?|-|[GH][0-9a-f]{16}|D[0-9a-f]{32}|(panik|schnell|beispiel|begriff)(-aus)?)$/.test(t)).map(t => JSON.parse(t)).filter(m => !['lage', 'tuer', 'ende', 'vorn', 'material-weg', 'ort', 'kommentare'].includes(m.art));
  wahr(!fremd.length, `Unerwartet gesendet: ${JSON.stringify(fremd)}`);
  await schritt('Auswertung nach der Runde: nur wenn die Lektion es will, nur Anzahlen', async () => {
    const s = await bench('?modus=dozent');
    await ablegen(s, [[NB, material(NB)], [LE, material(LE)]]);
    await s.evaluate(p => window.jupyterapp.commands.execute('docmanager:open', { path: p }), LE).catch(() => {});
    const form = s.locator('.binf-lektion-seite:visible');
    await form.getByRole('button', { name: 'Bearbeiten', exact: true }).click();
    await form.getByLabel('Nach einer Live-Runde eine Auswertung anbieten').check();
    await bild(s, 'auswertung-formular');
    await s.evaluate(() => window.jupyterapp.commands.execute('docmanager:save'));
    await s.evaluate(() => window.jupyterapp.shell.currentWidget.close());
    await vorfuehren(s, LE);
    await s.evaluate(k => localStorage.setItem('binfbench-live-schluessel', k), KEY);
    const r = s.locator('#binf-regie');
    await r.getByRole('button', { name: 'Live-Runde starten' }).click();
    const id = (await r.locator('.binf-live-id').innerText()).replace(' ', '');
    await r.getByRole('button', { name: /^2\. / }).click();
    const gaeste = await Promise.all(Array.from({ length: 5 }, () => bench(`?live=${id}`)));
    await r.getByRole('button', { name: 'Abstimmen lassen' }).click();
    for (const t of gaeste) await t.locator('#binf-live-leiste .binf-lektion-auswahl button').first().click();
    await r.locator('.binf-live-balken').getByText('100 %').waitFor();
    await gaeste[0].locator('#binf-live-leiste').getByRole('button', { name: 'Zu schnell' }).click();
    await r.locator('.binf-live-zeichen', { hasText: 'Zu schnell' }).first().waitFor();
    await r.getByRole('button', { name: 'Live-Runde beenden' }).click();
    await bild(s, 'auswertung-frage');
    await s.getByRole('button', { name: 'Speichern und ansehen' }).click();
    const text = s.locator('.jp-MarkdownViewer:visible');
    await text.getByText('Das lohnt eine Wiederholung').waitFor();
    await text.getByText('5 von 5 haben geantwortet').waitFor();
    await text.getByText('Zu schnell (1)').waitFor();
    await bild(s, 'auswertung'); await lesbar(s, 'Auswertung');
    await Promise.all([s, ...gaeste].map(x => x.context().close()));
  });
  await schritt('Mit einem veralteten Dienst startet keine Runde, und das steht da', async () => {
    const s = await bench('?modus=dozent');
    await s.route('**/live/gesund', r => r.fulfill({ body: 'bench-live 2', headers: { 'Access-Control-Allow-Origin': '*' } }));
    await ablegen(s, [[NB, material(NB)], [LE, material(LE)]]);
    await vorfuehren(s, LE);
    await s.getByRole('button', { name: 'Live-Runde starten, Dienst veraltet' }).click();
    await s.getByText('ist aber älter als diese BINF Bench').first().waitFor();
    wahr(!(await s.locator('.jp-Dialog, .binf-live-id').count()), 'Runde startet trotzdem');
    await s.context().close();
  });
  await schritt('Beide Seiten zeigen, wenn eine Frage nicht ankommt', async () => {
    const s = await bench('?modus=dozent', {}, s => s.routeWebSocket(/live\/d\//, w => { const d = w.connectToServer(); d.onMessage(m => { const x = JSON.parse(m); w.send(JSON.stringify(x.art === 'stand' ? { ...x, frage: false } : x)); }); }));
    await ablegen(s, [[NB, material(NB)], [LE, material(LE)]]);
    await vorfuehren(s, LE);
    await s.evaluate(k => localStorage.setItem('binfbench-live-schluessel', k), KEY);
    const r = s.locator('#binf-regie');
    await r.getByRole('button', { name: 'Live-Runde starten' }).click();
    await r.getByText('Die nächste Frage kommt in Schritt 2.').waitFor();
    await r.getByRole('button', { name: /^4\. / }).click();
    await r.getByRole('button', { name: 'Abstimmen lassen' }).click();
    await r.getByText('nicht beim Live-Dienst angekommen').waitFor();
    await bild(s, 'warnung'); await lesbar(s, 'Warnung');
    // Der Schlüssel wird gesperrt: Die Runde endet, beim nächsten Start fragt die Bench nach einem gültigen.
    schluessel('ANDERER');
    await s.getByText('Die Live-Runde ist beendet.').first().waitFor();
    await r.getByRole('button', { name: 'Live-Runde starten' }).click();
    await s.locator('.jp-Dialog').getByText('stimmt nicht oder ist gesperrt').waitFor();
    schluessel(KEY);
    await s.locator('.jp-Dialog').getByRole('button', { name: 'Abbrechen' }).click();
    const t = await bench('?live=ABC234', {}, s => s.routeWebSocket(/live\/r\//, w => w.onMessage(() => w.send(JSON.stringify({ art: 'da', lage: { art: 'neu', frage: 'x', offen: true }, wahl: null, signale: [] })))));
    await t.getByText('Lade die Seite neu, du bleibst dabei').waitFor();
  });
  await schritt('Eine IFC-Runde führt in die IFC-Modell-Umgebung', async () => {
    const t = await bench('?live=ABC234', {}, s => s.routeWebSocket(/live\/r\//, w => w.onMessage(() => w.send(JSON.stringify({ art: 'da', lage: null, wahl: null, signale: [], vorn: '{"ifc":1}', material: { nr: 1, karte: '0'.repeat(32), groesse: 9 } })))));
    await t.getByText('In dieser Runde geht es um IFC-Modelle').waitFor();
    wahr(!(await t.getByText('Möchtest du es laden').count()), 'Bietet ein Notebook an');
    await bild(t, 'ifc'); await lesbar(t, 'IFC-Runde');
    const [neu] = await Promise.all([t.context().waitForEvent('page'), t.getByRole('button', { name: 'Dort mitmachen' }).click()]);
    await neu.waitForURL(u => u.pathname.endsWith('/ifc/') && !u.pathname.includes('/lab/') && u.search === '?live=ABC234');
  });
  await schritt('Ohne Adresse ist nichts davon zu sehen', async () => {
    adresse = '';
    const s = await bench('?modus=dozent');
    await s.locator('#binf-mehr').click();
    await s.locator('.lm-Menu.binf-mehr').waitFor();
    wahr(!(await s.getByText('Live-Runde').count()), 'Live-Runde steht im Menü');
    wahr(!(await s.getByRole('button', { name: 'Live', exact: true }).count()), 'Knopf ohne Dienst');
  });
  wahr(!kaputt.length, `Fehler auf der Seite: ${kaputt.join(' | ')}`);
} catch (e) {
  console.log(`FEHLER  ${String(e.message ?? e).split('\n').slice(0, 14).join('\n        ')}`);
  for (const [n, s] of Object.entries({ lehre, beamer, studi, handy })) await s?.screenshot({ path: `test-results/live-${n}.png` }).catch(() => {});
  process.exitCode = 1;
}
dienst.kill(); await browser.close(); server.close();
