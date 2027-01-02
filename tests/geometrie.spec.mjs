// Prüft das Geometrie-Labor im Browser: node tests/geometrie.spec.mjs [chromium|firefox|webkit] [dist]
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist'] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const satz = JSON.parse(readFileSync(join(wurzel, 'geometrie/beispiele/grundlagen.json'), 'utf8')), blaetter = satz.kapitel.flatMap(k => k.blaetter);
const nummer = t => blaetter.findIndex(b => b.station === t) + 1;
const eigener = { format: 'binf-geometrie', version: 1, titel: '<b>Fremd</b>', kapitel: [{ titel: 'Eins', blaetter: [{ station: 'ziehen', titel: '<img src=x onerror=alert(1)>', zustand: { laenge: 'viel', art: 'gibtsnicht' } }, { station: 'ziehen', zustand: { profil: [[0, 0], ['x', 1]] } }] }] };
const server = createServer((a, o) => {
  const pfad = decodeURIComponent(new URL(a.url, 'http://x').pathname);
  if (pfad === '/eigener.json') return o.setHeader('Content-Type', 'application/json').end(JSON.stringify(eigener));
  const datei = normalize(join(wurzel, pfad.endsWith('/') ? `${pfad}index.html` : pfad));
  if (!datei.startsWith(wurzel) || !statSync(datei, { throwIfNoEntry: false })?.isFile()) return o.writeHead(404).end();
  o.setHeader('Content-Type', arten[extname(datei)] ?? 'application/octet-stream');
  createReadStream(datei).pipe(o);
}).listen(0);
await new Promise(r => server.once('listening', r));
const basis = `http://localhost:${server.address().port}/geometrie/`;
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
  catch (e) { schlecht++; console.log(`FEHLER  ${was}\n        ${e.message}`); await s.screenshot({ path: `/tmp/geometrie-${was.replace(/\W+/g, '_')}.png` }).catch(() => undefined); }
  await k.close();
}
const oeffnen = async (s, zusatz = '') => { await s.goto(basis + zusatz); await s.locator('main h1').waitFor(); };
/** Gerechnet wird erst mit dem nächsten Bild, deshalb etwas Geduld. */
const bald = async (lesen, soll, was) => { let ist; for (let i = 0; i < 50; i++) { ist = await lesen(); if (JSON.stringify(ist) === JSON.stringify(soll)) return; await new Promise(r => setTimeout(r, 100)); } gleich(ist, soll, was); };
const wert = (s, n) => s.locator('.zahlen > div').filter({ has: s.locator('dt', { hasText: new RegExp(`^${n}$`) }) }).locator('dd').innerText();
const regler = (s, n) => s.locator('.regler:visible').filter({ hasText: n }).locator('input');

const teil = (form, b, t, h, x = 0, y = 0, z = 0, w = 0) => ({ form, b, t, h, x, y, z, w });
/** Zu jeder Station die Einstellungen, mit denen ihre Aufgaben der Reihe nach gelöst sind. null: von Hand, siehe unten */
const LOESUNG = {
  netz: [{ text: blaetter[0].varianten[0].zustand.text }, { text: blaetter[0].varianten[1].zustand.text }],
  rundung: [{ segmente: 26 }],
  kurven: [{ art: 'bspline', punkte: [[4, 6], [24, 2], [40, 12], [46, 34]], hindernisse: [[17, 14, 4], [32, 25, 4]] }],
  freiform: [{ teilung: 26 }, { hoehen: [2, 8, 8, 2, 2, 8, 8, 2, 2, 8, 8, 2, 2, 8, 8, 2] }],
  ziehen: [{ laenge: 5 }, { profil: [[0, 0], [1, 1], [1, 0], [0, 1]] }],
  verbinden: [{ b: teil('quader', 1, 1, 1.2, 0.6, 0, 0.9) }, { b: teil('quader', 1, 1, 4, 0.6, 0, -0.5) }],
  werkstatt: [{ schritte: blaetter.find(b => b.station === 'werkstatt').zustand.vorlage }],
  schnitt: [{ lage: 33 }, { koerper: 'hohlkasten', richtung: 'x', lage: 50 }],
  bewegen: [{ mitZiel: true, schritte: [{ art: 'drehen', x: 0, y: 0, w: 90, f: 1 }, { art: 'verschieben', x: 3, y: 3, w: 0, f: 1 }] }],
  kette: [{ gebaeude: { x: 2, y: 1, z: 0, w: 30 } }, null],
  exemplare: [{ art: 'verweis', breite: 90 }],
  wand: [{ dicke: 30 }, null],
  treppe: [{ hoehe: 3.3, anzahl: 18 }, { hoehe: 3.5, regeln: false, festS: 17.2, festA: 28.6 }],
  darstellungen: [{ art: 'voxel', feinheit: 24 }]
};
blaetter.forEach((b, nr) => {
  const geprueft = (b.aufgaben ?? []).map((a, i) => ({ a, i })).filter(x => x.a.ziele?.length);
  if (!geprueft.length) return;
  pruefe(`Aufgaben lösbar: ${b.titel ?? b.station}`, async s => {
    await s.route('**/grundlagen.json', r => { const neu = structuredClone(satz); neu.kapitel.flatMap(k => k.blaetter)[nr].varianten = geprueft.map(({ i }) => ({ name: `Lösung ${i}`, zustand: LOESUNG[b.station][i] ?? {} })); return r.fulfill({ json: neu }); });
    await oeffnen(s, `#${nr + 1}`);
    const gang = s.locator('.gang');
    if (b.vermuten) {
      await gang.getByRole('button', { name: b.vermuten.antworten[b.vermuten.richtig], exact: true }).click();
      await gang.getByRole('button', { name: 'Auflösen' }).click();
      await gang.getByText('Richtig vermutet').waitFor();
      await gang.getByRole('button', { name: 'Weiter' }).click();
    }
    for (const { a, i } of b.aufgaben.map((a, i) => ({ a, i }))) {
      await gang.getByText(a.text).waitFor();
      if (a.ziele?.length) {
        gleich(await gang.locator('.geschafft').count(), 0, `Aufgabe ${i + 1} ist schon vorher gelöst`);
        if (LOESUNG[b.station][i]) await s.getByRole('button', { name: `Lösung ${i}`, exact: true }).click();
        else if (b.station === 'kette') { await s.getByRole('button', { name: 'Von vorn', exact: true }).click(); await s.getByLabel('Lagen hängen aneinander').uncheck(); await regler(s, 'nach x').focus(); for (let n = 0; n < 12; n++) await s.keyboard.press('ArrowRight'); }
        else { await s.getByRole('button', { name: 'Als Netz exportieren' }).click(); await bald(() => s.locator('.griff').count(), 16, 'Ecken zum Ziehen'); for (const n of [0, 5]) { await s.locator('.griff').nth(n).focus(); await s.keyboard.press('ArrowRight'); } }
        await gang.locator('.geschafft').waitFor();
      }
      await gang.getByRole('button', { name: 'Weiter' }).click();
    }
    await gang.getByText('Das nimmst du mit').waitFor();
    await oeffnen(s);
    gleich(await s.locator('.erledigt').count(), 1, 'Haken auf der Karte');
  });
});

pruefe('Mengen stimmen mit der Rechnung von Hand überein', async s => {
  await oeffnen(s, `#${nummer('rundung')}`);
  await bald(() => wert(s, 'Volumen exakt'), '0,3770 m³', 'Stütze'); // π · 0,2² · 3
  await oeffnen(s, `#${nummer('wand')}`);
  await bald(() => wert(s, 'Volumen'), '2,747 m³', 'Wand'); // 5,25 · 2,5 · 0,24 ohne 1,4 · 1,2 · 0,24
  await oeffnen(s, `#${nummer('ziehen')}`);
  await regler(s, 'Schräg ziehen').fill('60');
  await bald(() => wert(s, 'Volumen'), '0,99 m³', 'um 60° geneigt halbes Volumen');
});
pruefe('Netz: an der Ecke ziehen ändert eine Zeile, kaputte Netze fallen auf', async s => {
  await oeffnen(s, `#${nummer('netz')}`);
  const text = s.locator('textarea'), vorher = (await text.inputValue()).split('\n');
  const g = await s.locator('.griff', { hasText: /^7$/ }).boundingBox();
  await s.mouse.move(g.x + 12, g.y + 12); await s.mouse.down(); await s.mouse.move(g.x + 12, g.y - 60, { steps: 4 }); await s.mouse.up();
  const nachher = (await text.inputValue()).split('\n');
  gleich(nachher.filter((z, i) => z !== vorher[i]).length, 1, 'geänderte Zeilen');
  await s.keyboard.press('Control+z');
  await s.waitForFunction(v => document.querySelector('textarea').value === v, vorher.join('\n'));
  for (const n of ['Fehler 1', 'Fehler 2', 'Fehler 3']) { await s.getByRole('button', { name: n }).click(); await s.locator('.pruefungen .schlecht, .pruefungen .rot, .pruefungen li:not(.gut)').first().waitFor(); }
});
pruefe('Werkstatt: bauen, neu laden, speichern', async s => {
  const nr = blaetter.length;
  await oeffnen(s, `#${nr}`);
  const vorher = await s.locator('.bauplan li').count();
  await s.locator('.formen').first().locator('button').nth(3).click();
  await bald(() => s.locator('.bauplan li').count(), vorher + 1, 'Schritte');
  await s.waitForTimeout(600);
  await s.reload();
  await s.locator('.bauplan li').first().waitFor();
  await bald(() => s.locator('.bauplan li').count(), vorher + 1, 'Schritte nach dem Neuladen');
  for (const [n, anfang] of [['STL', null], ['OBJ', 'v '], ['IFC', 'ISO-10303-21;']]) {
    const [d] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: n, exact: true }).click()]);
    const inhalt = readFileSync(await d.path());
    if (anfang) stimmt(inhalt.toString('latin1').includes(anfang), `${n} sieht falsch aus`); else gleich(inhalt.length, 84 + 50 * inhalt.readUInt32LE(80), 'Größe der STL');
  }
});
pruefe('Lehrende ändern Inhalte, speichern und öffnen sie wieder', async s => {
  await oeffnen(s);
  await s.locator('#satzknopf').click();
  await s.getByRole('button', { name: 'Dozentenmodus einschalten' }).click();
  await s.getByRole('button', { name: 'Diese Inhalte ändern' }).click();
  await s.getByLabel('Name', { exact: true }).fill('Mein Kurs');
  const [d] = await Promise.all([s.waitForEvent('download'), s.getByRole('button', { name: 'Datei speichern' }).click()]);
  const datei = readFileSync(await d.path(), 'utf8');
  gleich(JSON.parse(datei).titel, 'Mein Kurs', 'Name in der Datei');
  gleich(JSON.parse(datei).kapitel.flatMap(k => k.blaetter).length, blaetter.length, 'Themen in der Datei');
  await s.evaluate(() => localStorage.clear()); await s.reload();
  await s.locator('#satzknopf').click();
  await s.locator('dialog input[type=file]').setInputFiles({ name: 'kurs.json', mimeType: 'application/json', buffer: Buffer.from(datei) });
  await s.locator('#satzknopf', { hasText: 'Mein Kurs' }).waitFor();
});
pruefe('Fremde Inhalte: erst nach Klick, als Text, Unpassendes schadet nicht', async s => {
  let geholt = 0;
  s.on('request', r => { if (new URL(r.url()).pathname === '/eigener.json') geholt++; });
  await oeffnen(s, '?satz=../eigener.json');
  await s.getByRole('button', { name: 'Inhalte laden' }).waitFor();
  gleich(geholt, 0, 'Abruf ohne Klick');
  await s.getByRole('button', { name: 'Inhalte laden' }).click();
  await s.getByRole('link', { name: '<img src=x onerror=alert(1)>' }).click();
  await bald(() => wert(s, 'Weg'), '3,00 m', 'Startwert statt Unfug');
  await s.evaluate(() => { location.hash = '#2'; });
  await s.waitForFunction(() => document.querySelector('.zahlen')?.innerText.includes('gibt es nicht'));
  await oeffnen(s, '?satz=http://fremd.example/x.json');
  await s.getByText('Der Link zu den Inhalten stimmt nicht.').waitFor();
});
for (const [w, h, d] of [[360, 740, 'dunkel'], [1280, 720, 'hell'], [1280, 720, 'dunkel']]) for (const halb of [0, 1]) pruefe(`Alle Themen bei ${w}, ${d}, Hälfte ${halb + 1}: nichts läuft heraus, Kontrast reicht`, async s => {
  await oeffnen(s);
  await s.evaluate(kontrast);
  await s.evaluate(x => (document.documentElement.dataset.design = x), d);
  for (let i = halb * 8; i <= (halb ? blaetter.length : 7); i++) {
    await s.evaluate(n => { location.hash = n ? `#${n}` : ''; }, i);
    await s.waitForTimeout(350);
    gleich(await s.evaluate(() => document.documentElement.scrollWidth - innerWidth > 0), false, `Thema ${i} läuft seitlich heraus`);
    if (i && w > 820) gleich(await s.evaluate(() => document.documentElement.scrollHeight - innerHeight > 0), false, `Thema ${i} passt nicht ins Fenster`);
    gleich(await s.evaluate(() => window.kontrast().aus), {}, `Kontrast Thema ${i}`);
  }
}, { viewport: { width: w, height: h }, colorScheme: d === 'dunkel' ? 'dark' : 'light' });

// 3D ohne Grafikkarte rechnet der Prozessor: höchstens vier Fälle zugleich
await Promise.all([0, 1, 2, 3].map(async () => { for (let f; (f = faelle.shift());) await laufen(f); }));
await browser.close(); server.close();
process.exit(schlecht ? 1 : 0);
