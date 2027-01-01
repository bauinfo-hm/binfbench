// Prüft die Live-Runde mit dem echten Dienst: node tests/live.spec.mjs PFAD/hosting/bench-live [chromium|firefox|webkit] [dist]
// Der Dienst liegt in corneliuspreidel/iabi_server. Dort vorher „npm ci“.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [ordner, name = 'chromium', dist = 'dist'] = process.argv.slice(2);
if (!ordner) throw new Error('Pfad zum Dienst fehlt, siehe erste Zeile dieser Datei.');
const wurzel = resolve(dist), KEY = 'TESTTESTTESTTESTTESTTEST', PORT = 18090, DIENST = `http://localhost:${PORT}`;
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
  dienst = spawn(process.execPath, ['dienst.js'], { cwd: ordner, env: { ...process.env, PORT, SEITE: DIENST, ERLAUBT: basis, DOZENT_HASH: createHash('sha256').update(KEY).digest('hex') }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => dienst.stdout.once('data', r));
};
await starten();
mkdirSync('test-results', { recursive: true });
const wahr = (b, was) => { if (!b) throw new Error(was); };
const browser = await playwright[name].launch();
const material = n => readFileSync(new URL(`material/lektion/${n}`, import.meta.url), 'utf8');
const NB = '04_python_funktionen.ipynb', LE = '04_python_funktionen.lektion', gesendet = [], kaputt = [];
const bench = async (anhang = '', optionen = {}) => {
  const k = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, serviceWorkers: 'block', colorScheme: process.env.DUNKEL ? 'dark' : 'light', ...optionen }), s = await k.newPage();
  s.on('websocket', w => w.on('framesent', f => gesendet.push(String(f.payload))));
  s.on('pageerror', e => !/^\[?undefined\]?$/.test(e?.message) && kaputt.push(String(e?.message)));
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
const schritt = async (was, tun) => { const t = Date.now(); await tun(); console.log(`ok      ${was} (${((Date.now() - t) / 1000).toFixed(1)} s)`); };

let lehre, beamer, regie, studi, handy, id;
try {
  await schritt('Lehrperson startet die Runde aus der Referentenansicht', async () => {
    lehre = await bench('?modus=dozent');
    await lehre.evaluate(async d => { for (const [path, content] of d) await window.jupyterapp.serviceManager.contents.save(path, path.endsWith('.ipynb') ? { type: 'notebook', format: 'json', content: JSON.parse(content), path, name: path } : { type: 'file', format: 'text', content, path, name: path }); }, [[NB, material(NB)], [LE, material(LE)]]);
    await lehre.evaluate(p => window.jupyterapp.commands.execute('docmanager:open', { path: p }), LE).catch(() => {});
    const fenster = lehre.context().waitForEvent('page', { timeout: 40_000 });
    await lehre.getByRole('button', { name: 'Vorführen', exact: true }).click();
    if (name === 'chromium') await lehre.locator('.binf-bildschirme-dialog').getByRole('button', { name: 'Vorführung starten' }).click();
    beamer = await fenster;
    regie = lehre.locator('#binf-regie');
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
  await schritt('Studierende: Bench über „Mehr“, Handy über den Link', async () => {
    studi = await bench();
    await studi.locator('#binf-mehr').click();
    await studi.getByRole('menuitem', { name: 'An einer Live-Runde teilnehmen' }).click();
    await studi.locator('.jp-Dialog input').fill('O0');
    await studi.keyboard.press('Enter');
    await studi.getByText('sechs Zeichen').waitFor();
    await studi.locator('.jp-Dialog input').fill(`${id.slice(0, 3)} ${id.slice(3).toLowerCase()}`);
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
    wahr(await studi.evaluate(() => { const l = document.getElementById('binf-live-leiste'); return l.scrollHeight <= l.clientHeight + 1; }), `Leiste ist zu niedrig: ${await studi.evaluate(() => { const l = document.getElementById('binf-live-leiste'); return [l.scrollHeight, l.clientHeight, l.style.cssText]; })}`);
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
    await klein.getByRole('button', { name: 'Live-Runde verlassen' }).click();
    await klein.locator('#binf-live-leiste').waitFor({ state: 'detached' });
    await klein.context().close();
  });
  await schritt('Ende der Vorführung beendet die Runde', async () => {
    await regie.getByRole('button', { name: 'Beenden', exact: true }).click();
    await studi.getByText('Die Live-Runde ist beendet').waitFor();
    await studi.locator('#binf-live-leiste').waitFor({ state: 'detached' });
    await handy.getByText('Die Runde ist beendet').waitFor();
  });
  const fremd = gesendet.filter(t => !/^([A-F]|G[0-9a-f]{16}|D[0-9a-f]{32}|(panik|schnell|beispiel|begriff)(-aus)?)$/.test(t)).map(t => JSON.parse(t)).filter(m => !['lage', 'tuer', 'ende'].includes(m.art));
  wahr(!fremd.length, `Unerwartet gesendet: ${JSON.stringify(fremd)}`);
  await schritt('Ohne Adresse ist nichts davon zu sehen', async () => {
    adresse = '';
    const s = await bench('?modus=dozent');
    await s.locator('#binf-mehr').click();
    await s.locator('.lm-Menu.binf-mehr').waitFor();
    wahr(!(await s.getByText('Live-Runde').count()), 'Live-Runde steht im Menü');
  });
  wahr(!kaputt.length, `Fehler auf der Seite: ${kaputt.join(' | ')}`);
} catch (e) {
  console.log(`FEHLER  ${String(e.message ?? e).split('\n').slice(0, 14).join('\n        ')}`);
  for (const [n, s] of Object.entries({ lehre, beamer, studi, handy })) await s?.screenshot({ path: `test-results/live-${n}.png` }).catch(() => {});
  process.exitCode = 1;
}
dienst.kill(); await browser.close(); server.close();
