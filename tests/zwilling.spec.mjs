// Prüft die Zwillings-Werkstatt im Browser: node tests/zwilling.spec.mjs [chromium|firefox|webkit] [dist]
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';
import { LOESUNG } from './zwilling-loesungen.mjs';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const satz = JSON.parse(readFileSync(join(wurzel, 'zwilling/beispiele/grundlagen.json'), 'utf8')), blaetter = satz.kapitel.flatMap(k => k.blaetter);
const nummer = t => blaetter.findIndex(b => b.titel === t) + 1;
const eigener = { format: 'binf-zwilling', version: 1, titel: '<b>Fremd</b>', kapitel: [{ titel: 'Eins', blaetter: [{ titel: '<img src=x onerror=alert(1)>', stand: { bauwerk: 'schloss', tage: 1e9, sensoren: [{ id: 1, platz: 'constructor', groesse: '__proto__' }, { id: 'x' }, null, { id: 2, platz: 'feld2', groesse: 'temperatur' }], ereignisse: [{ art: 'toString', tag: 'x' }, 7], netz: { funk: 'post', sf: 99 }, deutung: null, abo: '<b>#' } }] }] };
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname);
  if (pfad === '/eigener.json') return o.setHeader('Content-Type', 'application/json').end(JSON.stringify(eigener));
  const datei = normalize(join(wurzel, pfad.endsWith('/') ? `${pfad}index.html` : pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}/zwilling/`;
const browser = await playwright[name].launch(name === 'chromium' ? { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] } : {});
const kontrast = readFileSync(new URL('kontrast.js', import.meta.url), 'utf8');
const gleich = (ist, soll, was) => { if (JSON.stringify(ist) !== JSON.stringify(soll)) throw new Error(`${was}: ${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`); };
const stimmt = (b, was) => { if (!b) throw new Error(was); };
let schlecht = 0;
const faelle = [];
const pruefe = (was, tun, optionen = {}) => { if (!process.env.NUR || was.includes(process.env.NUR)) faelle.push({ was, tun, optionen }); };
async function laufen({ was, tun, optionen }) {
  const k = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce', ...optionen });
  const s = await k.newPage(), fehler = [];
  s.setDefaultTimeout(20000);
  s.on('pageerror', e => fehler.push(e.message));
  s.on('console', m => m.type() === 'error' && fehler.push(m.text()));
  s.on('request', r => { if (!r.url().startsWith(new URL(basis).origin) && !/^(data|blob):/.test(r.url())) fehler.push(`Verbindung nach außen: ${r.url()}`); });
  try { await tun(s); gleich(fehler, [], 'Fehler in der Seite'); console.log(`ok      ${was}`); }
  catch (e) { schlecht++; console.log(`FEHLER  ${was}\n        ${e.message}`); await s.screenshot({ path: `/tmp/zwilling-${was.replace(/\W+/g, '_')}.png` }).catch(() => undefined); }
  await k.close();
}
const oeffnen = async (s, zusatz = '') => { await s.goto(basis + zusatz); await s.locator('main h1').waitFor(); };
const bald = async (lesen, soll, was) => { let ist; for (let i = 0; i < 60; i++) { ist = await lesen(); if (JSON.stringify(ist) === JSON.stringify(soll)) return; await new Promise(r => setTimeout(r, 100)); } gleich(ist, soll, was); };
/** Hat ein Fall nur einen Bereich, gibt es keine Reiter. */
const reiter = async (s, n) => { if (await s.getByRole('tab').count()) await s.getByRole('tab', { name: n, exact: true }).click(); };
const k = (s, n) => s.locator(`[data-k="${n}"]`);
const ORTE = { feld1: 'Feld 1', feld2: 'Feld 2', feld3: 'Feld 3', ost: 'Lager Ost', west: 'Widerlager West', pfeiler1: 'Pfeiler 1', pfeiler2: 'Pfeiler 2' };
/** Stellt eine Lösung so ein, wie Studierende es tun: über das Bedienfeld */
async function einstellen(s, l) {
  if (l.sensoren) { await reiter(s, 'Messen'); for (const x of l.sensoren) { const bau = k(s, `bau-${x.groesse}`); if (await bau.getAttribute('aria-pressed') !== 'true') await bau.click(); await s.locator(`.plus[title$=": ${ORTE[x.platz]}"]`).click(); } await bald(() => s.locator('.sensor').count(), l.sensoren.length, 'Sensoren am Bauwerk'); }
  const wahl = { sf: 'Wie langsam sprechen?', format: 'Schreibweise', intervall: 'Wie oft messen?' }, haken = { puffer: 'Puffer im Sensor', sicher: 'Anmeldung und Verschlüsselung' };
  if (l.netz || l.abo) await reiter(s, 'Übertragen');
  for (const [n, v] of Object.entries(l.netz ?? {})) if (wahl[n]) await k(s, `${wahl[n]}-${v}`).locator('xpath=..').click(); else await k(s, haken[n]).setChecked(v);
  if (l.abo) await k(s, 'abo').fill(l.abo);
  if (l.deutung) { await reiter(s, 'Verstehen'); if (l.deutung.art) await k(s, `Was gilt als normal?-${l.deutung.art}`).locator('xpath=..').click(); if (l.deutung.folge) await k(s, 'So oft hintereinander').fill(String(l.deutung.folge)); }
}
blaetter.forEach((b, nr) => {
  if (!b.vermuten && !b.aufgaben?.length && !b.diagnose) return;
  pruefe(`Fall lösbar: ${b.titel}`, async s => {
    await oeffnen(s, `#${nr + 1}`);
    const gang = s.locator('.gang');
    if (b.vermuten) {
      await gang.getByRole('button', { name: b.vermuten.antworten[b.vermuten.richtig], exact: true }).click();
      await gang.getByRole('button', { name: 'Auflösen' }).click();
      await gang.getByText('Richtig:').waitFor();
      await gang.getByRole('button', { name: 'Weiter' }).click();
    }
    for (const [i, a] of (b.aufgaben ?? []).entries()) {
      await gang.getByText(a.text).waitFor();
      if (a.ziele?.length) {
        gleich(await gang.locator('.geschafft').count(), 0, `Aufgabe ${i + 1} ist schon vorher gelöst`);
        await einstellen(s, LOESUNG[b.titel][i]);
        if (a.ziele.some(z => z.wert.startsWith('pruef'))) { await reiter(s, 'Erproben'); await k(s, 'pruefen').click(); }
        await gang.locator('.geschafft').waitFor();
      }
      await gang.getByRole('button', { name: 'Weiter' }).click();
    }
    if (b.diagnose) {
      gleich(await s.getByLabel('wirklich').isDisabled(), !!b.verdeckt, 'Wahrheit ist vorher gesperrt');
      await gang.getByRole('button', { name: b.diagnose.antworten[b.diagnose.richtig], exact: true }).click();
      await gang.getByRole('button', { name: 'Festlegen und auflösen' }).click();
      await gang.getByText('Richtig:').waitFor();
      gleich(await s.getByLabel('wirklich').isDisabled(), false, 'Wahrheit ist danach sichtbar');
      await gang.getByRole('button', { name: 'Weiter' }).click();
    }
    await gang.getByText('Das nimmst du mit').waitFor();
    await s.goto(`${basis}#`);
    await bald(() => s.locator('.erledigt').count(), 1, 'als geschafft vermerkt');
  });
});
pruefe('Unbekannter Fall: auflösen und der nächste', async s => {
  await oeffnen(s, `#${nummer('Unbekannter Fall')}`);
  for (let i = 1; i < 4; i++) {
    await s.locator('.gang').getByRole('button', { name: 'Am Bauwerk ist wirklich etwas' }).click();
    await s.getByRole('button', { name: 'Festlegen und auflösen' }).click();
    await s.getByText(new RegExp(`von ${i} richtig`)).waitFor();
    await s.getByRole('button', { name: 'Nächster Fall', exact: true }).first().click();
  }
});
pruefe('Freie Werkstatt: ändern, rückgängig, abspielen, nachsehen, Messwerte, neu laden', async s => {
  await oeffnen(s, `#${nummer('Freie Werkstatt: Haus')}`);
  const da = await s.locator('.sensor').count();
  await reiter(s, 'Erproben');
  await k(s, 'dazu').selectOption('leck');
  await s.locator('.ereignis', { hasText: 'Ein Rohr leckt' }).waitFor();
  await k(s, 'ort-technik').click();
  stimmt(!(await s.getByRole('status').filter({ hasText: 'Technikraum' }).innerText()).includes('Nichts Auffälliges'), 'Leck vor Ort gesehen');
  const [d] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'Messwerte als CSV' }).click()]);
  const zeilen = readFileSync(await d.path(), 'utf8').trim().split('\n');
  gleich(zeilen[0], 'zeit,sensor,ort,groesse,einheit,wert', 'Kopf der CSV'); stimmt(zeilen.length > 1000 && zeilen.slice(1).every(z => Number.isFinite(+z.split(',')[5])), 'Zahlen in der CSV');
  await s.getByRole('button', { name: 'Rückgängig' }).click();
  await bald(() => s.locator('.ereignis').count(), 0, 'Ereignis zurückgenommen');
  await reiter(s, 'Messen'); await s.locator('.sensor').first().click(); await s.getByRole('button', { name: 'Sensor ausbauen' }).click();
  await bald(() => s.locator('.sensor').count(), da - 1, 'Sensoren');
  const zeit = s.getByLabel('Zeitpunkt'); await zeit.fill('600');
  await s.getByRole('button', { name: 'Abspielen' }).click(); await s.waitForFunction(() => +document.querySelector('[aria-label=Zeitpunkt]').value > 650); await s.getByRole('button', { name: 'Anhalten' }).click();
  await s.waitForTimeout(600); await s.reload();
  await bald(() => s.locator('.sensor').count(), da - 1, 'Sensoren nach dem Neuladen');
});
pruefe('Lehrende bauen einen Fall, speichern und öffnen ihn', async s => {
  await oeffnen(s, `#${nummer('Freie Werkstatt: Brücke')}`);
  await reiter(s, 'Erproben'); await k(s, 'dazu').selectOption('risswaechst');
  await s.locator('.ereignis').waitFor();
  await s.locator('#satzknopf').click();
  gleich(await s.getByRole('button', { name: 'Diese Inhalte ändern' }).count(), 0, 'Bearbeiten ohne Dozentenmodus');
  await s.getByRole('button', { name: 'Dozentenmodus einschalten' }).click();
  await s.getByRole('button', { name: 'Diese Inhalte ändern' }).click();
  await s.getByLabel('Name', { exact: true }).fill('Mein Kurs');
  await s.getByRole('button', { name: 'Fall dazu' }).first().click();
  await s.getByLabel('Titel', { exact: true }).fill('Mein Fall');
  await s.getByText('Es passiert: Ein Riss wächst').waitFor();
  const [d] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'Datei speichern' }).click()]);
  const datei = readFileSync(await d.path(), 'utf8');
  gleich(JSON.parse(datei).kapitel.flatMap(x => x.blaetter).length, blaetter.length + 1, 'Fälle in der Datei');
  await s.evaluate(() => localStorage.clear()); await s.goto(basis); await s.reload();
  await s.locator('#satzknopf').click();
  await s.locator('dialog input[type=file]').setInputFiles({ name: 'kurs.json', mimeType: 'application/json', buffer: Buffer.from(datei) });
  await s.locator('#satzknopf', { hasText: 'Mein Kurs' }).waitFor();
  await s.getByRole('link', { name: 'Mein Fall' }).click();
  await bald(() => s.locator('.sensor').count(), blaetter[nummer('Freie Werkstatt: Brücke') - 1].stand.sensoren.length, 'Sensoren aus der Datei');
});
pruefe('Fremde Inhalte: erst nach Klick, als Text, Unpassendes schadet nicht', async s => {
  let geholt = 0;
  s.on('request', r => { if (new URL(r.url()).pathname === '/eigener.json') geholt++; });
  await oeffnen(s, '?satz=../eigener.json');
  await s.getByRole('button', { name: 'Inhalte laden' }).waitFor();
  gleich(geholt, 0, 'Abruf ohne Klick');
  await s.getByRole('button', { name: 'Inhalte laden' }).click();
  await s.getByRole('link', { name: '<img src=x onerror=alert(1)>' }).click();
  await bald(() => s.locator('.sensor').count(), 1, 'nur der gültige Sensor');
  await reiter(s, 'Übertragen'); gleich(await k(s, 'abo').inputValue(), '<b>#', 'Abonnement bleibt Text');
  await oeffnen(s, '?satz=http://fremd.example/x.json');
  await s.getByText('Der Link zu den Inhalten stimmt nicht.').waitFor();
});
for (const [w, h, d] of [[360, 740, 'dunkel'], [1280, 720, 'hell'], [1280, 720, 'dunkel']]) pruefe(`Alle Fälle bei ${w}, ${d}: nichts läuft heraus, Kontrast reicht`, async s => {
  await oeffnen(s);
  await s.evaluate(kontrast);
  await s.evaluate(x => (document.documentElement.dataset.design = x), d);
  for (let i = 0; i <= blaetter.length; i++) {
    await s.evaluate(n => { location.hash = n ? `#${n}` : ''; }, i);
    await s.waitForTimeout(250);
    for (let r = 0, n = i ? Math.max(1, await s.getByRole('tab').count()) : 1; r < n; r++) {
      if (n > 1) { await s.getByRole('tab').nth(r).click(); await s.waitForTimeout(100); }
      const wo = `Fall ${i}, Reiter ${r + 1}`;
      gleich(await s.evaluate(() => document.documentElement.scrollWidth - innerWidth > 0), false, `${wo} läuft seitlich heraus`);
      if (i && w > 820) gleich(await s.evaluate(() => document.documentElement.scrollHeight - innerHeight > 0), false, `${wo} passt nicht ins Fenster`);
      gleich(await s.evaluate(() => window.kontrast().aus), {}, `Kontrast ${wo}`);
    }
  }
}, { viewport: { width: w, height: h }, colorScheme: d === 'dunkel' ? 'dark' : 'light' });

// 3D ohne Grafikkarte rechnet der Prozessor: höchstens vier Fälle zugleich
await Promise.all([0, 1, 2, 3].map(async () => { for (let f; (f = faelle.shift());) await laufen(f); }));
await browser.close(); server.close();
process.exit(schlecht ? 1 : 0);
