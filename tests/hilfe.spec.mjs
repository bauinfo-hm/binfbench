// Prüft die geführte Fehlersuche im Browser: node tests/hilfe.spec.mjs [chromium|firefox|webkit] [dist] [Titel]
import { createServer } from 'node:http';
import { createReadStream, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import * as playwright from 'playwright';

const [name = 'chromium', dist = 'dist', nur = ''] = process.argv.slice(2);
const wurzel = resolve(dist);
const arten = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml'
};
const server = createServer((anfrage, antwort) => {
  const datei = normalize(join(wurzel, decodeURIComponent(new URL(anfrage.url, 'http://x').pathname)));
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

const browser = await playwright[name].launch();
let fehler = 0;
const wahr = (bedingung, was) => {
  if (!bedingung) throw new Error(was);
};
/** Fremde Server sind nachgestellt: Was in „weg“ steht, antwortet nicht. */
const pruefe = async (titel, tun, { weg = [], vorher, adresse = '/lab/index.html?path=Willkommen.ipynb', bereit = '.jp-Notebook .jp-CodeCell', dienst = 'allow' } = {}) => {
  if (!titel.includes(nur)) return;
  const kontext = await browser.newContext({ locale: 'de-DE', viewport: { width: 1360, height: 850 }, serviceWorkers: dienst });
  await kontext.route(url => url.host !== new URL(basis).host, r =>
    weg.some(h => r.request().url().includes(h)) ? r.abort() : r.fulfill({ status: 200, body: '', headers: { 'Access-Control-Allow-Origin': '*' } }));
  const seite = await kontext.newPage();
  const start = Date.now();
  try {
    await vorher?.(kontext, seite);
    await seite.goto(basis + adresse);
    if (bereit) await seite.locator(bereit).first().waitFor({ timeout: 60_000 });
    await tun(seite, kontext);
    console.log(`ok      ${titel} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    fehler++;
    console.log(`FEHLER  ${titel}\n        ${String(e.message ?? e).split('\n').slice(0, 25).join('\n        ')}`);
    await seite.screenshot({ path: `test-results/hilfe-${name}-${fehler}.png` }).catch(() => {});
  }
  await kontext.close();
};
const hilfe = seite => seite.locator('#binf-hilfe');
const oeffnen = async (seite, thema) => {
  await seite.locator('#binf-seiten button', { hasText: 'Hilfe' }).click();
  if (thema) await hilfe(seite).getByRole('button', { name: thema }).click();
};
const rechnen = async (seite, code) => {
  const zelle = seite.locator('.jp-Notebook .jp-CodeCell').first();
  await zelle.locator('.cm-content').click();
  await seite.keyboard.press('ControlOrMeta+A');
  await seite.keyboard.insertText(code);
  await seite.keyboard.press('Shift+Enter');
  return zelle;
};

await Promise.all([
  pruefe('Kurs nicht erreichbar: Ursache, Schritte und Angaben', async seite => {
    await oeffnen(seite, 'Ein Kurs oder Git-Repo lädt nicht');
    const h = hilfe(seite);
    await h.getByText('Das LRZ-GitLab ist von hier aus nicht erreichbar').waitFor();
    await h.getByText('Die Internetverbindung steht').waitFor();
    await h.getByText('eduVPN öffnen').waitFor();
    wahr((await h.getByRole('link', { name: 'eduVPN einrichten' }).getAttribute('href')).startsWith('https://collab.dvb.bayern'), 'Link zum VPN');
    if (process.env.BILDER) await seite.screenshot({ path: `${process.env.BILDER}/kurs.png` });
    const schritte = Number((await h.locator('.binf-hilfe-schritt strong').innerText()).match(/von (\d+)/)[1]);
    let texte = '';
    for (let i = 0; i < schritte; i++) {
      texte += await h.locator('.binf-hilfe-schritt').innerText();
      await h.getByRole('button', { name: /^Hilft/ }).click();
    }
    wahr(/LDAP/.test(texte) && /ZIP/.test(texte), 'Anmeldung oder ZIP fehlt');
    const bericht = await h.locator('textarea').inputValue();
    wahr(/nicht erreichbar/.test(bericht) && /Gerät: /.test(bericht), bericht);
  }, { weg: ['gitlab.lrz.de'] }),

  pruefe('Fehler im Code: Erklärung, Tipps einzeln, Sprung zur Zeile', async seite => {
    const zelle = await rechnen(seite, 'breite = 4\nflaeche = breite * hoehe\nprint(flaeche)');
    const k = zelle.locator('.binf-erklaerung');
    await k.waitFor({ timeout: 90_000 });
    wahr(/kennt den Namen „hoehe“ nicht/.test(await k.innerText()), await k.innerText());
    wahr(/Zeile 2/.test(await k.innerText()), 'Zeile fehlt');
    wahr((await k.locator('li').count()) === 0, 'Tipps stehen schon da');
    await k.getByRole('button', { name: 'Tipp zeigen' }).click();
    wahr((await k.locator('li').count()) === 1, 'Ein Tipp nach dem anderen');
    if (process.env.BILDER) await seite.screenshot({ path: `${process.env.BILDER}/code.png` });
    await k.getByRole('button', { name: 'Zu Zeile 2' }).click();
    await seite.keyboard.press('End');
    await seite.keyboard.type(' * 1');
    wahr(/hoehe \* 1/.test(await zelle.locator('.cm-content').innerText()), 'Sprung zur Zeile');
    await rechnen(seite, 'print(2 + 3)');
    await k.waitFor({ state: 'detached' });
    await rechnen(seite, 'print("a"');
    await zelle.getByText('Der Code hört mittendrin auf').waitFor();
    // Die Erklärung gehört nicht in die Datei.
    const datei = await seite.evaluate(() => window.jupyterapp?.shell.currentWidget.context.model.toString() ?? '');
    wahr(!datei.includes('mittendrin'), 'Erklärung steht im Notebook');
  }),

  pruefe('Offline: Hinweis und Fehlersuche ohne Netz', async (seite, kontext) => {
    await seite.getByText('Python bereit').waitFor({ timeout: 90_000 });
    await kontext.setOffline(true);
    const hinweis = seite.locator('.Toastify__toast', { hasText: 'Keine Internetverbindung' });
    await hinweis.getByRole('button', { name: 'Fehlersuche' }).click();
    await hilfe(seite).getByText('Dein Gerät hat gerade keine Internetverbindung').waitFor();
    await kontext.setOffline(false);
    await seite.getByText('Internetverbindung ist wieder da').first().waitFor();
    await hilfe(seite).getByRole('button', { name: 'Noch einmal prüfen' }).click();
    await hilfe(seite).getByText('Die Internetverbindung steht').waitFor();
  }),

  pruefe('KI: abgelehnter Schlüssel, Schlüssel nicht in den Angaben', async seite => {
    await oeffnen(seite, '„KI fragen“ antwortet nicht');
    const h = hilfe(seite);
    await h.getByText('nimmt den Schlüssel nicht an').waitFor();
    await h.getByRole('button', { name: /^Hilft/ }).waitFor(); // Die Schritte kommen erst, wenn alle Prüfungen fertig sind.
    while (await h.getByRole('button', { name: /^Hilft/ }).count()) await h.getByRole('button', { name: /^Hilft/ }).click();
    wahr(!(await h.locator('textarea').inputValue()).includes('geheim'), 'Schlüssel im Bericht');
  }, {
    dienst: 'block', // In Firefox und WebKit umgeht der Service Worker nachgestellte Antworten.
    vorher: async kontext => {
      await kontext.addInitScript(() => localStorage.setItem('binfbench-ki-zugang', JSON.stringify({ anbieter: 'andere', url: 'https://ki.example/v1', schluessel: 'geheim', modell: 'x' })));
      await kontext.route('https://ki.example/**', r => r.fulfill({ status: 401, body: '{}', headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } }));
    }
  })
]);

await Promise.all([
  pruefe('Meldungen und Fehlerfenster führen zur Fehlersuche', async seite => {
    // Eine beliebige Meldung eines anderen Teils: ein Kurs, den es nicht gibt
    const meldung = seite.locator('.Toastify__toast', { hasText: 'gibt es hier nicht' });
    await meldung.getByRole('button', { name: 'Fehlersuche' }).click();
    await hilfe(seite).getByRole('heading', { name: 'Ein Kurs oder Git-Repo lädt nicht' }).waitFor();
    wahr((await hilfe(seite).locator('blockquote').innerText()).includes('gibtsnicht'), 'Meldung fehlt');
  }, { adresse: '/lab/index.html?kurs=gibtsnicht', bereit: '#binf-seiten button' }),

  pruefe('Python hängt: Fehlersuche erkennt die rechnende Zelle und die Eingabe', async seite => {
    await rechnen(seite, 'x = input("Zahl? ")\nwhile True: pass');
    await seite.locator('.jp-Stdin-input').waitFor({ timeout: 90_000 });
    await oeffnen(seite, 'Eine Zelle rechnet und rechnet');
    await hilfe(seite).getByText('Python wartet auf eine Eingabe').waitFor();
    await seite.locator('.jp-Stdin-input').fill('1');
    await seite.locator('.jp-Stdin-input').press('Enter');
    await seite.waitForTimeout(1000);
    await hilfe(seite).getByRole('button', { name: 'Noch einmal prüfen' }).click();
    await hilfe(seite).getByText('Python rechnet gerade').waitFor();
  }),

  pruefe('Ausschalten: nichts mehr zu sehen, bleibt so, wieder einschaltbar', async seite => {
    const knopf = seite.locator('#binf-seiten button', { hasText: 'Hilfe' });
    const box = seite.locator('.binf-erklaerung');
    const mehr = async text => {
      await seite.locator('#binf-mehr').click();
      await seite.locator('.binf-mehr .lm-Menu-item', { hasText: text }).click();
    };
    await rechnen(seite, 'print(hoehe)');
    await box.waitFor({ timeout: 90_000 });
    await oeffnen(seite);
    await hilfe(seite).getByRole('button', { name: 'Fehlersuche ausschalten' }).click();
    await box.waitFor({ state: 'detached' });
    await knopf.waitFor({ state: 'hidden' });
    wahr(!(await hilfe(seite).count()), 'Leiste noch da');
    if (process.env.BILDER) await seite.screenshot({ path: `${process.env.BILDER}/aus.png` });
    await seite.goto(`${basis}/lab/index.html?kurs=gibtsnicht`);
    const meldung = seite.locator('.Toastify__toast', { hasText: 'gibt es hier nicht' });
    await meldung.waitFor({ timeout: 60_000 });
    wahr(!(await meldung.getByRole('button', { name: 'Fehlersuche' }).count()), 'Knopf an der Meldung');
    wahr(await knopf.isHidden(), 'Knopf nach dem Neuladen');
    await seite.locator('#binf-mehr').click();
    wahr(!(await seite.locator('.binf-mehr .lm-Menu-item', { hasText: 'Hilfe bei Problemen' }).count()), 'Eintrag im Menü');
    await seite.keyboard.press('Escape');
    await mehr('Fehlersuche einschalten');
    await knopf.waitFor();
    await oeffnen(seite, 'Ein Kurs oder Git-Repo lädt nicht');
    await hilfe(seite).getByRole('button', { name: /^Hilft/ }).waitFor();
    await mehr('Fehlersuche ausschalten');
    await knopf.waitFor({ state: 'hidden' });
    // Volles Jupyter: Schalter im Menü „Hilfe“
    await seite.locator('#binf-umschalter').click();
    await seite.locator('.lm-MenuBar-item', { hasText: 'Hilfe' }).click();
    await seite.locator('.lm-Menu-item', { hasText: 'Fehlersuche einschalten' }).click();
    await seite.locator('.jp-SideBar.jp-mod-right [data-id="binf-hilfe"]').waitFor();
  }),

  pruefe('Alter Browser: Hinweis statt endlosem Laden', async seite => {
    await seite.getByText('Dein Browser ist zu alt').waitFor({ timeout: 15_000 });
  }, { vorher: kontext => kontext.addInitScript(() => delete Array.prototype.findLast), bereit: '' }),

  pruefe('Programmteil fehlt: Hinweis beim Start', async seite => {
    await seite.getByText('Ein Teil der BINF Bench ließ sich nicht laden').waitFor({ timeout: 15_000 });
    await seite.getByRole('button', { name: 'Seite neu laden' }).waitFor();
  }, { vorher: kontext => kontext.route('**/build/lab/bundle.js*', r => r.abort()), bereit: '' })
]);

await browser.close();
server.close();
console.log(fehler ? `${fehler} Prüfung(en) fehlgeschlagen` : 'Alles in Ordnung');
process.exit(fehler ? 1 : 0);
