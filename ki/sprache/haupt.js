import { FELDER, FORMAT, alsZeilen, ausZeilen, lesen } from './satz.js';

const $ = (s, wo = document) => wo.querySelector(s);
const $$ = (s, wo = document) => [...wo.querySelectorAll(s)];
/** Texte kommen vom Modell, aus Dateien und von Hand. Sie dürfen nie als HTML wirken. */
const esc = t => String(t).replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
const sicht = t => t.replace(/\n/g, '↵').replace(/�/g, '·');
const prozent = p => (p >= 0.1 ? `${Math.round(p * 100)} %` : p >= 0.001 ? `${(p * 100).toFixed(1).replace('.', ',')} %` : 'unter 0,1 %');
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const pause = ms => new Promise(r => setTimeout(r, ms));
const melde = t => { const m = $('#meldung'); m.textContent = t; m.hidden = !t; };

/* ---------- Modell ---------- */
let arbeiter = null, da = false, nr = 0;
const offen = new Map();
function frag(tun, mehr = {}) {
  return new Promise((ja, nein) => { offen.set(++nr, { ja, nein }); arbeiter.postMessage({ nr, tun, ...mehr }); });
}
function starten() {
  arbeiter = new Worker(new URL('./arbeiter.js', import.meta.url), { type: 'module' });
  arbeiter.onmessage = ({ data: d }) => {
    if (d.anteil !== undefined) { const p = Math.round(d.anteil * 100); $('#fortschritt').ariaValueNow = p; $('#fortschritt i').style.width = `${p}%`; $('#ladetext').textContent = geholt ? 'Das Modell liegt schon auf deinem Gerät und wird geöffnet …' : `${Math.round(d.anteil * 87)} von 87 MB`; return; }
    const o = offen.get(d.nr);
    offen.delete(d.nr);
    d.fehler ? o?.nein(new Error(d.fehler)) : o?.ja(d.ergebnis);
  };
  arbeiter.onerror = () => { for (const o of offen.values()) o.nein(new Error('Dieser Browser kann das Sprachmodell nicht starten.')); offen.clear(); };
}
/** Liegt das Modell schon im Browser, geht es ohne Nachfrage los. */
const schonDa = async () => { try { const n = (await caches.keys()).filter(x => x.startsWith('binf-ki-sprache-')).at(-1); return !!n && !!await (await caches.open(n)).match(new URL('./modell/woerter.json', import.meta.url).href); } catch { return false; } };
let geholt = false;
$('#holen').onclick = async () => {
  const k = $('#holen');
  k.disabled = true; $('#fortschritt').hidden = false; $('#ladetext').textContent = 'Es geht los …';
  try {
    starten();
    await frag('laden', { ort: new URL('./modell/', import.meta.url).href, kern: new URL('./', import.meta.url).href });
    da = true;
    gehen(schritt);
  } catch (f) { console.warn(f); arbeiter?.terminate(); k.disabled = false; k.textContent = 'Noch einmal versuchen'; $('#fortschritt').hidden = true; $('#ladetext').textContent = f.message; }
};
/** Fehler aus Aufträgen landen sichtbar oben, nicht im Nichts. */
const sicher = tun => async (...a) => { a[0]?.preventDefault?.(); try { melde(''); await tun(...a); } catch (f) { console.warn(f); melde(f.message); } };

/** Balken: die Länge zählt im Verhältnis zum größten, die Zahl daneben ist der echte Wert. */
function balken(liste, { klick, zahl = x => prozent(x.p) } = {}) {
  const h = Math.max(...liste.map(x => x.p), 1e-9);
  const innen = x => `<b title="${esc((x.text + (x.rest ?? '')).trim())}">${esc(sicht(x.text.trim() || x.text))}${x.rest ? `<em>${esc(x.rest)}</em>` : ''}</b><i style="width:${(x.p / h) * 100}%"></i><span>${zahl(x)}</span>`;
  return `<ul class="balkenliste">${liste.map((x, i) => `<li class="${x.du ? 'du' : ''}">${klick ? `<button type="button" data-i="${i}">${innen(x)}</button>` : innen(x)}</li>`).join('')}</ul>`;
}

/* ---------- 1 Raten ---------- */
let satz, ratesatz = '', rate = 0;
function ratenSetzen(t) { ratesatz = t; $('#ratesatz').textContent = t; $('#ratewort').value = ''; $('#rateergebnis').innerHTML = ''; }
$('#ratenneu').onclick = () => { ratenSetzen(satz.raten[rate++ % satz.raten.length]); $('#ratewort').focus(); };
$('#rateeigenlos').onclick = () => { const t = $('#rateeigen').value.trim(); if (t) { ratenSetzen(t); $('#ratewort').focus(); } };
$('#rateform').onsubmit = sicher(async () => {
  const wort = $('#ratewort').value.trim().split(/\s+/)[0];
  const davor = ratesatz;
  if (!wort) { $('#ratewort').focus(); return; }
  const l = await frag('naechste', { text: davor, n: 6, ganz: true });
  const du = await frag('wort', { text: davor, wort });
  if (davor !== ratesatz) return;
  const gleich = l.findIndex(x => (x.text + x.rest).trim().toLowerCase() === wort.toLowerCase());
  if (gleich >= 0) l[gleich].du = true; else l.push({ text: ` ${wort}`, p: du.p, du: true });
  const text = gleich === 0 ? '<b>Ihr seid euch einig.</b> Dein Wort steht auch bei ihr ganz oben.'
    : gleich > 0 ? `<b>Dein Wort hat sie auch auf der Liste,</b> auf Platz ${gleich + 1}.`
      : `<b>Dein Wort ist für sie eine Überraschung.</b> ${du.stuecke > 1 ? `Sie setzt es aus ${du.stuecke} Stücken zusammen.` : `Es steht auf Platz ${du.platz.toLocaleString('de')} von 50.265.`} Falsch ist es deshalb nicht.`;
  $('#rateergebnis').innerHTML = `<h2>Was die KI für wahrscheinlich hält</h2>${balken(l)}<div class="satz"><p>${text}</p><p>Mehr tut ein Sprachmodell nicht: Es gibt jedem möglichen nächsten Stück eine Wahrscheinlichkeit.</p></div>`;
});

/* ---------- 2 Schreiben ---------- */
let stuecke = [], fest = 0, laeuft = false, lauf = 0, auswahl = [];
const MUT = [[0, 'keiner, immer das wahrscheinlichste'], [0.5, 'vorsichtig'], [1, 'ausgewogen'], [1.5, 'mutig'], [9, 'wild']];
const mut = () => +$('#mut').value;
const mutwort = () => ($('#mutwort').textContent = MUT.find(([g]) => mut() <= g)[1]);
$('#mut').oninput = sicher(async () => { mutwort(); halt(); await chancenZeigen(); });
function textZeigen() {
  const t = $('#text');
  t.innerHTML = `<span>${esc(stuecke.slice(0, fest).map(s => s.text).join(''))}</span>${stuecke.slice(fest).map((s, i) => `${/^ \S/.test(s.text) ? ' ' : ''}<button type="button" data-i="${i + fest}" class="${s.p < 0.05 ? 'selten' : ''}" title="${s.p === undefined ? '' : `Wahrscheinlichkeit ${prozent(s.p)}. `}Hierher zurück">${esc(s.text.replace(/^ (?=\S)/, ''))}</button>`).join('')}`;
  t.scrollTop = t.scrollHeight;
}
const nummern = () => stuecke.map(s => s.id);
const bandfarbe = i => `band${i % 2}`;
async function chancenZeigen() {
  const jetzt = nummern().join(), wieviel = mut();
  const l = await frag('band', { text: nummern(), mut: wieviel });
  if (jetzt !== nummern().join() || wieviel !== mut()) return;
  auswahl = l;
  $('#band').innerHTML = `${l.map((x, i) => `<span class="${bandfarbe(i)}" style="flex-grow:${x.breit}" title="${esc(x.text.trim())}, ${prozent(x.breit)}">${x.breit > 0.07 ? esc(sicht(x.text.trim() || x.text)) : ''}</span>`).join('')}<i hidden></i>`;
  $('#band').ariaLabel = `Band mit ${l.length} möglichen Stücken, das breiteste ist ${l[0].text}`;
  $('#chancen').innerHTML = balken(l.slice(0, 8).map(x => ({ ...x, p: x.breit })), { klick: true });
}
/** Der Zeiger fällt irgendwo auf das Band. Breite Felder trifft er öfter, mehr ist am Würfeln nicht dran. */
async function werfen(n, lang) {
  const r = Math.random();
  let s = 0;
  const i = Math.max(0, auswahl.findIndex(x => (s += x.breit) >= r));
  const z = $('#band i');
  z.hidden = false;
  if (!ruhig) await z.animate([{ left: '0%' }, { left: '100%', offset: 0.4 }, { left: '0%', offset: 0.7 }, { left: `${r * 100}%` }], { duration: lang ? 900 : 260, easing: 'ease-out' }).finished;
  if (n !== lauf) return null;
  z.style.left = `${r * 100}%`;
  $$('#band span')[i].classList.add('getroffen');
  await pause(lang ? 450 : 120);
  return n === lauf ? auswahl[i] : null;
}
async function anfangen(t) {
  halt();
  stuecke = await frag('stuecke', { text: t });
  fest = stuecke.length;
  $('#schreibsatz').innerHTML = '';
  textZeigen(); await chancenZeigen();
}
const halt = () => { lauf++; laeuft = false; $('#lauf').textContent = 'Weiterschreiben'; };
async function einStueck(n, lang) {
  if (stuecke.length >= 200) { halt(); $('#schreibsatz').innerHTML = '<p>Mehr merkt sich dieses kleine Modell nicht. Fang neu an.</p>'; return false; }
  const s = await werfen(n, lang);
  if (!s) return false;
  stuecke.push(s); textZeigen(); await chancenZeigen();
  return n === lauf;
}
$('#eins').onclick = sicher(() => { halt(); return einStueck(lauf, true); });
$('#lauf').onclick = sicher(async () => {
  if (laeuft) { halt(); return; }
  halt(); laeuft = true; $('#lauf').textContent = 'Anhalten';
  const n = lauf;
  for (let i = 0; i < 40; i++) { if (!await einStueck(n)) return; if (n !== lauf) return; }
  halt();
  $('#schreibsatz').innerHTML = mut() ? '<p>Drück „Noch einmal“. Derselbe Anfang, ein anderer Text: Dazwischen lag nur der Würfel.</p>' : '<p>Ohne Mut nimmt sie immer das wahrscheinlichste Stück. Oft dreht sie sich dann im Kreis.</p>';
});
$('#nochmal').onclick = sicher(async () => { halt(); stuecke.length = fest; textZeigen(); await chancenZeigen(); });
$('#text').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (!b) return; halt(); stuecke.length = +b.dataset.i; textZeigen(); await chancenZeigen(); });
$('#chancen').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (!b) return; halt(); stuecke.push(auswahl[+b.dataset.i]); textZeigen(); await chancenZeigen(); $('#chancen button')?.focus({ preventScroll: true }); });
$('#anfaenge').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (b) await anfangen(satz.schreiben[+b.dataset.i]); });

/* ---------- 4 Selbst beibringen ---------- */
let klein = [], kleinlauf = 0;
const teile = t => t.match(/[\p{L}\p{N}-]+|[.,!?:;]/gu) ?? [];
const tiefe = () => +$('input[name=tiefe]:checked').value;
/** Zählt, was im Text auf die letzten Wörter folgt. Kam die lange Folge nie vor, schaut sie weniger weit zurück. */
function folgen(davor) {
  const t = teile($('#lerntext').value);
  for (let n = Math.min(tiefe(), davor.length); n > 0; n--) {
    const ende = davor.slice(-n), z = new Map();
    for (let i = n; i < t.length; i++) if (ende.every((w, k) => t[i - n + k] === w)) z.set(t[i], (z.get(t[i]) ?? 0) + 1);
    if (z.size) return { ende, liste: [...z].map(([text, p]) => ({ text, p })).sort((a, b) => b.p - a.p) };
  }
  return { ende: davor.slice(-1), liste: [] };
}
const fuegen = w => w.reduce((s, x) => s + (/^[.,!?:;]$/.test(x) || !s ? '' : ' ') + x, '');
function kleinZeigen() {
  const t = teile($('#lerntext').value);
  $('#lernzahl').textContent = `${t.length.toLocaleString('de')} Wörter und Zeichen, ${new Set(t).size.toLocaleString('de')} verschiedene`;
  $('#kleintext').textContent = fuegen(klein);
  const f = folgen(klein);
  $('#kleintitel').textContent = f.liste.length ? `Nach „${fuegen(f.ende)}“ kam bisher` : 'Danach kam im Text nie etwas';
  $('#kleinchancen').innerHTML = f.liste.length ? balken(f.liste.slice(0, 6), { zahl: x => `${x.p}-mal` }) : '';
  const q = $('#lerntext').value;
  const o = [...q.matchAll(/[\p{L}\p{N}-]+|[.,!?:;]/gu)], n = f.ende.length;
  const art = new Map();
  if (n) for (let i = n; i < o.length; i++) if (f.ende.every((w, k) => o[i - n + k][0] === w)) { for (let k = 0; k < n; k++) if (!art.has(i - n + k)) art.set(i - n + k, 'vor'); art.set(i, 'nach'); }
  let bis = 0, h = '';
  o.forEach((x, i) => { h += esc(q.slice(bis, x.index)) + (art.has(i) ? `<mark class="${art.get(i)}">${esc(x[0])}</mark>` : esc(x[0])); bis = x.index + x[0].length; });
  $('#fundstellen').innerHTML = h + esc(q.slice(bis));
  return f.liste;
}
/** Beim Schreiben sieht man im Lerntext, wo sie nachschaut. Zum Ändern kommt das Textfeld zurück. */
function suchen(an) { $('#fundstellen').hidden = $('#lernaendern').hidden = !an; $('#lerntext').hidden = an; }
$('#lernaendern').onclick = () => { suchen(false); $('#lerntext').focus(); };
function kleinNeu() { kleinlauf++; const t = teile($('#lerntext').value); klein = t.length ? [t[0]] : []; $('#kleinsatz').innerHTML = ''; kleinZeigen(); }
function kleinWort() {
  const l = kleinZeigen();
  if (!l.length || klein.length > 120) return false;
  let r = Math.random() * l.reduce((s, x) => s + x.p, 0);
  klein.push((l.find(x => (r -= x.p) < 0) ?? l[0]).text); kleinZeigen();
  return true;
}
$('#kleineins').onclick = () => { kleinlauf++; suchen(true); kleinWort(); };
$('#kleinneu').onclick = kleinNeu;
$('#kleinlauf').onclick = async () => {
  const n = ++kleinlauf;
  suchen(true);
  for (let i = 0; i < 24 || !/[.!?]/.test(klein.at(-1)); i++) { if (i > 45 || !kleinWort()) break; await pause(ruhig ? 30 : 320); if (n !== kleinlauf) return; }
  // Wie viele ganze Sätze stehen so schon im Lerntext?
  const s = fuegen(klein).match(/[^.!?]+[.!?]/g)?.map(x => x.trim()) ?? [];
  const quelle = fuegen(teile($('#lerntext').value));
  const alt = s.filter(x => quelle.includes(x)).length;
  $('#kleinsatz').innerHTML = s.length ? `<p><b>${alt} von ${s.length} Sätzen stehen wörtlich im Kasten.</b> ${alt === s.length ? 'Sie schreibt nur ab. Je weiter sie zurückschaut, desto weniger Neues bleibt.' : alt ? 'Die anderen hat sie neu zusammengesetzt. Stimmen sie auch?' : 'Alle sind neu. Aber stimmen sie auch?'}</p>` : '';
};
$('#tiefe').onchange = kleinNeu;
$('#lerntext').oninput = kleinNeu;

/* ---------- 3 Lenken ---------- */
const ZIEL = 0.3;
let ziel = '', messung = 0, rekord = 0, warten = 0;
function zielSetzen(w) {
  ziel = w.trim().split(/\s+/)[0];
  if (!ziel) return Promise.resolve();
  $('#zielwort').textContent = ziel; rekord = 0;
  $$('#ziele button').forEach(b => b.setAttribute('aria-pressed', b.textContent === ziel));
  return messen();
}
async function messen() {
  const n = ++messung, text = $('#lenktext').value.trim();
  const zeige = p => { $('.messband i').style.width = `${p * 100}%`; $('#messwert').textContent = prozent(p); $('.messer').classList.toggle('geschafft', p >= ZIEL); };
  if (!text) { zeige(0); $('#messwert').textContent = '0 %'; $('#lenkliste').innerHTML = ''; $('#lenksatz').innerHTML = '<p>Beschreib eine Lage, in der fast nur noch dieses Wort passt. Das letzte Wort lässt du weg.</p>'; return; }
  const w = await frag('wort', { text, wort: ziel });
  const l = await frag('naechste', { text, n: 4, ganz: true });
  if (n !== messung) return;
  zeige(w.p);
  const k = l.findIndex(x => (x.text + x.rest).trim() === ziel);
  if (k >= 0) l[k].du = true;
  $('#lenkliste').innerHTML = `<h2>Das würde sie gerade sagen</h2>${balken(l)}`;
  const neu = w.p > rekord;
  rekord = Math.max(rekord, w.p);
  $('#lenksatz').innerHTML = w.p >= ZIEL ? '<p><b>Geschafft.</b> Du hast kein einziges Zeichen an der KI geändert, nur ihren Text davor. Genau das tut man beim Formulieren von Anfragen an ChatGPT und Co.</p>'
    : `<p>${neu && w.p > 0.005 ? 'Besser. ' : ''}Dein bester Wert bisher: ${prozent(rekord)}. Ziel sind 30 %.</p>`;
}
$('#lenktext').oninput = () => { clearTimeout(warten); warten = setTimeout(sicher(messen), 200); };
$('#ziele').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (b) await zielSetzen(b.textContent); });
$('#zielform').onsubmit = sicher(() => zielSetzen($('#zieleigen').value));
$('#satzmein').onclick = sicher(async () => { const t = $('#lenktext').value.trim(); if (t) await satzSetzen(t); else $('#lenktext').focus(); });

let worte = [], weg = new Set(), wo = 0, ganz = null, gewicht = null, dran = 0;
async function satzSetzen(t) { worte = t.split(/\s+/); weg = new Set(); gewicht = null; ganz = null; $('#suchsatz').innerHTML = ''; worteZeigen(); await wirkungZeigen(); }
function worteZeigen() {
  const h = gewicht && Math.max(...gewicht, 0.01);
  $('#woerter').innerHTML = worte.map((w, i) => `<button type="button" data-i="${i}" aria-pressed="${!weg.has(i)}" class="${gewicht && gewicht[i] === h ? 'stark' : ''}" style="--w:${gewicht ? Math.max(0, gewicht[i] / h) * 100 : 0}%">${esc(w)}${gewicht ? `<small>${gewicht[i] > 0.005 ? `−${Math.round(gewicht[i] * 100)}` : gewicht[i] < -0.005 ? `+${Math.round(-gewicht[i] * 100)}` : '±0'}</small>` : ''}</button>`).join('');
}
async function wirkungZeigen() {
  const n = ++dran;
  const t = worte.filter((_, i) => !weg.has(i)).join(' ');
  if (!t) { $('#wirkung').innerHTML = '<p>Ganz ohne Wörter kann sie nicht raten.</p>'; return; }
  const l = await frag('naechste', { text: t, n: 5, ganz: true });
  if (n !== dran) return;
  if (!weg.size) ganz = l[0];
  $('#wirkung').innerHTML = `${balken(l)}${weg.size && ganz ? `<p class="leise">Mit allen Wörtern: „${esc(sicht(ganz.text.trim()))}“ mit ${prozent(ganz.p)}.</p>` : ''}`;
}
$('#woerter').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (!b) return; const i = +b.dataset.i; weg.has(i) ? weg.delete(i) : weg.add(i); worteZeigen(); $(`#woerter [data-i="${i}"]`).focus(); await wirkungZeigen(); });
$('#satzneu').onclick = sicher(() => satzSetzen(satz.saetze[++wo % satz.saetze.length]));
$('#suche').onclick = sicher(async () => {
  const alle = worte;
  weg = new Set(); await wirkungZeigen();
  const o = await frag('ohne', { worte: alle });
  if (alle !== worte) return;
  gewicht = o.verlust; worteZeigen();
  const i = gewicht.indexOf(Math.max(...gewicht));
  $('#suchsatz').innerHTML = `<p>Ohne „${esc(alle[i])}“ fällt „${esc(sicht(o.wort.trim()))}“ von ${prozent(o.p)} auf ${prozent(Math.max(0, o.p - gewicht[i]))}. Unter jedem Wort steht, wie viele Prozentpunkte es ausmacht.</p>`;
});
/* ---------- 5 Hineinschauen ---------- */
let innen = null, lage = 12, blick = 0, turmlauf = 0, innenNr = 0, anSchicht = Array(12).fill(true), vorherTipp = '';
const alleAn = () => anSchicht.every(Boolean);
async function durchlaufen(t, zeigen = true) {
  const n = ++turmlauf;
  const x = await frag('innen', { text: t, an: anSchicht });
  if (n !== turmlauf) return;
  innen = x; blick = x.stuecke.length - 1;
  if (alleAn()) vorherTipp = x.schichten[12].liste[0].text.trim();
  $('#turmsatz').innerHTML = '';
  if (zeigen) for (let l = 0; l <= 12; l++) { turmZeigen(l); lageZeigen(l); await pause(ruhig ? 0 : l ? 420 : 900); if (n !== turmlauf) return; }
  else { turmZeigen(12); lageZeigen(lage); }
  const wort = x.schichten[12].liste[0].text.trim();
  // Ab welcher Schicht liegt das endgültige Wort bis zum Schluss vorn?
  let ab = 12;
  while (ab > 0 && x.schichten[ab - 1].liste[0].text.trim() === wort) ab--;
  const aus = anSchicht.flatMap((a, i) => (a ? [] : [i + 1]));
  $('#turmsatz').innerHTML = aus.length
    ? `<p>Ohne ${aus.length === 1 ? `Schicht ${aus[0]}` : `die Schichten ${aus.join(', ')}`} sagt sie „${esc(sicht(wort))}“${wort === vorherTipp ? ', wie vorher. Hier gleichen die anderen Schichten das aus. Schalte noch eine ab.' : `, vorher war es „${esc(sicht(vorherTipp))}“. Die Antwort steckt nicht an einer Stelle, alle Schichten arbeiten nacheinander am selben Zettel aus 768 Zahlen.`}</p>`
    : `<p><b>${ab > 1 ? `Erst ab Schicht ${ab} liegt „${esc(sicht(wort))}“ vorn.` : `„${esc(sicht(wort))}“ liegt von Anfang an vorn.`}</b> Davor sind es Zwischenstände. Schalte eine Schicht aus: Was bleibt von der Antwort?</p>`;
}
function turmZeigen(bis) {
  $('#turm').innerHTML = innen.schichten.map((s, l) => {
    const [x] = s.liste, aus = l > 0 && !anSchicht[l - 1];
    return `<li class="${l === lage && l <= bis ? 'an' : ''} ${l > bis ? 'leer' : ''} ${aus ? 'aus' : ''}">${l ? `<input type="checkbox" data-l="${l}" ${aus ? '' : 'checked'} aria-label="Schicht ${l} eingeschaltet" title="Schicht ${l} aus- und einschalten">` : '<span></span>'}<button type="button" data-l="${l}"><span>${l ? `Schicht ${l}` : 'Anfang'}</span>${l > bis ? '<b></b><i></i>' : aus ? '<b>fehlt</b><i></i>' : `<b>${esc(sicht(x.text.trim() || x.text))}</b><i style="--p:${x.p * 100}%"></i>`}<em>${l > bis || aus ? '' : prozent(x.p)}</em></button></li>`;
  }).join('');
}
const LAGE = l => (l === 0 ? ['Anfang: nur das letzte Stück', 'Der Satz ist in Stücke zerlegt, jedes ist eine Nummer und eine Reihe aus 768 Zahlen. Die KI kennt hier nur das letzte Stück selbst, also „rät“ sie es einfach noch einmal.']
  : [`Nach Schicht ${l}`, !alleAn() ? 'Weil etwas fehlt, kommt hier anderes an als sonst.' : l < 4 ? 'Die Stücke holen sich erste Angaben von den anderen. Der Tipp ist oft noch Unsinn.' : l < 9 ? 'Der Zettel füllt sich. Langsam passt, welche Art von Wort kommen muss.' : 'Jetzt zeigt sich, welches Wort gemeint ist.']);
function lageZeigen(l) {
  lage = l;
  $$('#turm li').forEach((e, i) => e.classList.toggle('an', i === l));
  const s = innen.schichten[l], [t, x] = LAGE(l);
  $('#lagetitel').textContent = t; $('#lagetext').textContent = x;
  blickeZeigen();
  // Blau unter null, orange darüber. Je kräftiger, desto weiter weg von null.
  const c = $('#zahlen').getContext('2d'), stil = getComputedStyle(document.documentElement);
  c.clearRect(0, 0, 768, 96);
  s.zahlen.forEach((v, i) => { c.globalAlpha = Math.min(1, Math.abs(v) / 2); c.fillStyle = stil.getPropertyValue(v < 0 ? '--nein' : '--ja'); c.fillRect((i % 96) * 8, Math.floor(i / 96) * 12, 7, 11); });
  c.globalAlpha = 1;
  $('#zahlentext').textContent = `Der Zettel des letzten Stücks: 768 Zahlen, blau unter null, orange darüber. ${l ? 'Jede Schicht schreibt etwas dazu.' : ''}`;
  $('#lageliste').innerHTML = `<h2>${l === 12 ? 'Ihre Antwort' : 'Wenn hier Schluss wäre, würde sie sagen'}</h2>${balken(s.liste)}`;
}
function blickeZeigen() {
  const d = $('#blicke div'), g = $('#blicke svg');
  d.innerHTML = innen.stuecke.map((x, i) => `<button type="button" data-i="${i}" aria-pressed="${i === blick}">${esc(sicht(x.text.trim() || x.text))}<small>${x.id}</small></button>`).join('');
  g.innerHTML = '';
  $('#blicktext').textContent = '';
  if (!lage) { $('#blicktext').textContent = 'Unter jedem Stück steht seine Nummer in der Wortliste.'; return; }
  if (!anSchicht[lage - 1]) { $('#blicktext').textContent = 'Diese Schicht ist ausgeschaltet.'; return; }
  const w = innen.wohin[lage - 1][blick], b = $$('button', d), o = g.getBoundingClientRect();
  const mitte = e => { const r = e.getBoundingClientRect(); return [r.left - o.left + r.width / 2, r.top - o.top]; };
  const [x2, y2] = mitte(b[blick]);
  g.innerHTML = w.map((v, i) => { if (i === blick || v < 0.02) return ''; const [x1, y1] = mitte(b[i]); const h = Math.min(y1, y2) - Math.min(44, 14 + Math.abs(x2 - x1) * 0.25); return `<path d="M${x1} ${y1}C${x1} ${h} ${x2} ${h} ${x2} ${y2}" style="stroke-width:${1 + v * 14};opacity:${0.35 + v * 0.65}"/>`; }).join('');
  w.forEach((v, i) => b[i].style.setProperty('--w', `${Math.min(70, v * 100)}%`));
  const ohne = w.map((v, i) => (i && i !== blick ? v : 0)), k = ohne.indexOf(Math.max(...ohne));
  const name = i => `„${sicht(innen.stuecke[i].text.trim())}“`;
  $('#blicktext').textContent = blick < 2 ? 'Jedes Stück schaut nur zurück. Ganz vorn gibt es kaum etwas zu sehen.' : `${name(blick)} holt sich hier Angaben vor allem von ${name(k)} (${prozent(w[k])}). Das erste Stück bekommt fast immer viel, das ist eine Eigenheit solcher Modelle. Tipp ein anderes Stück an.`;
}
$('#turm').onclick = e => { // ohne „sicher“, sonst nähme es dem Häkchen den Klick
  const b = e.target.closest?.('button');
  if (b && innen) { turmlauf++; turmZeigen(12); lageZeigen(+b.dataset.l); $(`#turm button[data-l="${b.dataset.l}"]`).focus({ preventScroll: true }); if (innerWidth <= 1000) $('.lage').scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth' }); }
};
$('#turm').onchange = sicher(async e => {
  const c = e.target, l = +c.dataset.l;
  anSchicht[l - 1] = c.checked; lage = 12; await durchlaufen($('#innentext').value.trim(), false); $(`#turm input[data-l="${l}"]`)?.focus();
});
$('#blicke').onclick = e => { const b = e.target.closest('button'); if (b) { blick = +b.dataset.i; blickeZeigen(); $(`#blicke [data-i="${blick}"]`).focus(); } };
$('#innenform').onsubmit = sicher(async () => { anSchicht = Array(12).fill(true); await durchlaufen($('#innentext').value.trim()); });
$('#innenneu').onclick = sicher(async () => { $('#innentext').value = satz.saetze[++innenNr % satz.saetze.length]; anSchicht = Array(12).fill(true); await durchlaufen($('#innentext').value); });
addEventListener('resize', () => { if (schritt === 5 && innen) blickeZeigen(); });
async function nachbarn(w) {
  const wort = w.trim().split(/\s+/)[0];
  if (!wort) return;
  $('#nahwort').value = wort;
  const n = await frag('nachbarn', { wort });
  if (n.stuecke) { $('#nachbarn').innerHTML = `<div class="satz"><p>„${esc(wort)}“ kennt sie nicht als Ganzes, sondern nur in Stücken: ${n.stuecke.map(s => `„${esc(s.trim())}“`).join(', ')}. Nimm ein häufigeres Wort.</p></div>`; return; }
  const [h, t] = [n.aus[0]?.naehe ?? 1, n.aus.at(-1)?.naehe ?? 0];
  $('#nachbarn').innerHTML = `<p class="zahlenreihe">„${esc(wort)}“ = ${n.zahlen.join('; ')} … und 760 weitere</p><ul class="nah">${n.aus.map(x => `<li style="--n:${(x.naehe - t) / (h - t || 1)}"><button type="button">${esc(x.wort)}</button></li>`).join('')}</ul><p class="leise">Je größer, desto ähnlicher. Das hat ihr niemand gesagt, es ergab sich beim Raten. Tipp ein Wort an und wandere weiter.</p>`;
}
$('#nahform').onsubmit = sicher(() => nachbarn($('#nahwort').value));
$('#nachbarn').onclick = $('#nahknoepfe').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (b) await nachbarn(b.textContent); });

/* ---------- 6 Erfinden ---------- */
let gefragt = 0;
async function fuenfmal(anfang, wahr) {
  const n = ++gefragt;
  const davor = await frag('stuecke', { text: anfang });
  $('#antworten').innerHTML = '<li></li>'.repeat(5);
  $('#wahrheit').innerHTML = '';
  const erste = new Set();
  for (let k = 0; k < 5; k++) {
    const s = [];
    while (s.length < 14) {
      const x = await frag('wuerfeln', { text: [...davor, ...s].map(y => y.id), mut: 0.8 });
      if (n !== gefragt) return;
      if (/\n/.test(x.text)) break;
      s.push(x);
      $('#antworten').children[k].innerHTML = `${esc(anfang)}<b>${esc(sicht(s.map(y => y.text).join('')))}</b>`;
      if (/[.!?]$/.test(x.text) && s.length > 2 && !/\d\.$/.test(s.slice(-2).map(y => y.text).join(''))) break;
    }
    erste.add(s[0]?.text);
  }
  $('#wahrheit').innerHTML = `${wahr ? `<p><b>Was stimmt:</b> ${esc(wahr)}</p>` : ''}<p>${erste.size > 2 ? 'Fünf Fragen, verschiedene Antworten, immer im selben sicheren Ton. Sie schlägt nichts nach, sie schreibt etwas, das nach einer Antwort klingt.' : 'Hier ist sie sich ziemlich einig. Das heißt: So stand es oft in ihren Texten. Ob es stimmt, prüft sie trotzdem nicht.'}</p>`;
}
$('#fragen').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (b) { const f = satz.fragen[+b.dataset.i]; await fuenfmal(f.anfang, f.wahr); } });
$('#frageform').onsubmit = sicher(async () => { const t = $('#frage').value.trim(); if (t) await fuenfmal(t); });
let verglichen = 0;
async function vergleichen(v) {
  const n = ++verglichen;
  const [a, b] = [await frag('naechste', { text: v.a, n: 7, ganz: true }), await frag('naechste', { text: v.b, n: 7, ganz: true })];
  if (n !== verglichen) return;
  $('#vergleich').innerHTML = `<h3>${esc(v.a)} …</h3>${balken(a)}<h3>${esc(v.b)} …</h3>${balken(b)}<div class="satz"><p>Niemand hat ihr das so beigebracht. Es steckt in den Texten, aus denen sie gelernt hat. Was passiert, wenn so eine KI Bewerbungen vorsortiert?</p></div>`;
}
$('#vergleichwahl').onclick = sicher(async e => { const b = e.target.closest?.('button'); if (b) await vergleichen(satz.vergleiche[+b.dataset.i]); });

/* ---------- Schritte ---------- */
const SCHRITT = [
  ['Raten', '<path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 17v1"/><circle cx="12" cy="12" r="9"/>'],
  ['Würfeln', '<path d="M4 4h16v16H4zM8.500 8.500h.01M15.500 15.500h.01M15.500 8.500h.01M8.500 15.500h.01"/>'],
  ['Lenken', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>'],
  ['Beibringen', '<path d="M4 5h7v15H4zM13 5h7v15h-7z"/>'],
  ['Hineinschauen', '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>'],
  ['Ertappen', '<path d="M12 3l9.500 17h-19zM12 10v5M12 17v1"/>'],
  ['Mitnehmen', '<path d="M5 12l5 5L20 6"/>']
];
let schritt = 1, weiteste = 1;
const fertig = new Set(); // Stationen, die schon etwas zeigen
$('#schritte').innerHTML = SCHRITT.map(([n, p], i) => `<li><button type="button" data-n="${i + 1}" title="${n}" aria-label="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg><span>${n}</span></button></li>`).join('');
$('#schritte').onclick = e => { const b = e.target.closest('button'); if (b) gehen(+b.dataset.n, true); };
const ANFANG = {
  2: () => anfangen(satz.schreiben[0]),
  3: async () => { $('#lenktext').value = ''; await zielSetzen(satz.ziele[0]); await satzSetzen(satz.saetze[wo = 0]); },
  5: async () => { anSchicht = Array(12).fill(true); $('#innentext').value = satz.saetze[innenNr = 0]; await nachbarn(satz.woerter[0]); await durchlaufen($('#innentext').value); },
  6: () => vergleichen(satz.vergleiche[0])
};
async function gehen(n, selbst) {
  halt(); kleinlauf++;
  if (innen && schritt === 5) { turmlauf++; turmZeigen(12); }
  schritt = n; weiteste = Math.max(weiteste, n);
  const braucht = !da && n !== 4 && n !== 7;
  $('#laden').hidden = !braucht;
  // Der erste Schritt zeigt seinen Satz auch ohne Modell, damit man gleich miträt.
  $$('main > section').forEach(s => { s.hidden = s.id !== `s${n}` || (braucht && n !== 1); });
  $('#rateform .knopf').disabled = !da;
  if (braucht && n === 1) $('#s1').after($('#laden')); else $('#s1').before($('#laden'));
  $$('#schritte button').forEach(b => { const k = +b.dataset.n; k === n ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.classList.toggle('fertig', k < weiteste); });
  $('#zurueck').style.visibility = n > 1 ? '' : 'hidden';
  $('#weiter').style.visibility = n < 7 ? '' : 'hidden';
  $('#weiter').textContent = n < 7 ? `Weiter: ${SCHRITT[n][0]}` : '';
  if (selbst) { scrollTo(0, 0); $(`#s${n} h1`).focus({ preventScroll: true }); }
  if (da && ANFANG[n] && !fertig.has(n)) { fertig.add(n); await sicher(ANFANG[n])(); }
}
$('#weiter').onclick = () => gehen(schritt + 1, true);
$('#zurueck').onclick = () => gehen(schritt - 1, true);

/* ---------- Textsatz ---------- */
const MERKER = 'binfbench-dozent'; // derselbe Schalter wie in der Programmierumgebung
let dozent = '';
const merken = w => { if (w !== undefined) dozent = w; try { if (w !== undefined) { w ? localStorage.setItem(MERKER, w) : localStorage.removeItem(MERKER); } return localStorage.getItem(MERKER); } catch { return dozent; } };
function einsetzen(s) {
  satz = s;
  $('#satzname').textContent = $('#satzjetzt').textContent = s.titel;
  rate = 0; ratenSetzen(s.raten[rate++]);
  $('#anfaenge').innerHTML = s.schreiben.map((t, i) => `<button type="button" class="knopf zweit" data-i="${i}">${esc(t)}</button>`).join('');
  $('#lerntext').value = s.lerntext; suchen(false); kleinNeu();
  $('#ziele').innerHTML = s.ziele.map(w => `<button type="button" class="knopf zweit">${esc(w)}</button>`).join('');
  $('#nahknoepfe').innerHTML = s.woerter.map(w => `<button type="button" class="still">${esc(w)}</button>`).join('');
  $('#fragen').innerHTML = s.fragen.map((f, i) => `<button type="button" class="knopf zweit fragen-knopf" data-i="${i}">${esc(f.anfang)} …</button>`).join('');
  $('#vergleichwahl').innerHTML = s.vergleiche.map((v, i) => `<button type="button" class="knopf zweit fragen-knopf" data-i="${i}">${esc(v.a)} … / ${esc(v.b)} …</button>`).join('');
  $('#antworten').innerHTML = $('#wahrheit').innerHTML = '';
  gefragt++; verglichen++; fertig.clear();
  gehen(schritt);
}
const beispiel = async () => { const a = await fetch(new URL('./beispiele/bau.json', import.meta.url)); if (!a.ok) throw new Error('Das Beispiel ließ sich nicht laden. Lade die Seite neu.'); einsetzen(lesen(await a.text())); };
const fenster = $('#satzfenster');
const lehrende = () => ($('#satzlehrende').innerHTML = merken() === 'an'
  ? '<h3>Für Lehrende</h3><div class="reihe"><button type="button" class="knopf zweit" data-aendern>Eigene Texte festlegen</button></div><button type="button" class="still" data-modus>Dozentenmodus ausschalten</button>'
  : '<button type="button" class="still" data-modus>Dozentenmodus einschalten</button>');
$('#satzknopf').onclick = () => { lehrende(); fenster.showModal(); };
$('[data-zu]', fenster).onclick = () => fenster.close();
$('#satzbeispiel').onclick = sicher(async () => { fenster.close(); await beispiel(); });
$('#satzdatei').onchange = sicher(async e => { const d = e.target.files[0]; e.target.value = ''; fenster.close(); if (d?.size > 1e6) throw new Error('Diese Datei ist zu groß für einen Textsatz.'); if (d) einsetzen(lesen(await d.text())); });
$('#satzlehrende').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('modus' in b.dataset) { merken(merken() === 'an' ? '' : 'an'); lehrende(); $('#satzlehrende button').focus(); } else { fenster.close(); bearbeiten(); }
};
function bearbeiten() {
  const f = $('#erstellen');
  f.innerHTML = `<h2 id="erstelltitel">Eigene Texte</h2><p>Alles hier erscheint in den Stationen. Gespeichert wird eine Datei, die du in Moodle stellst. Studierende öffnen sie über den Knopf oben rechts.</p>
    <label class="feld"><span>Titel</span><input type="text" data-k="titel" maxlength="80" value="${esc(satz.titel)}"></label>
    ${Object.entries(FELDER).map(([k, x]) => `<label class="feld"><span><b>${x.name}</b> <small>${x.hilfe}</small></span><textarea data-k="${k}">${esc(alsZeilen(k, satz[k]))}</textarea></label>`).join('')}
    <p class="leise">Probier jede Frage vorher aus. Das Modell ist klein und antwortet auch einmal unpassend.</p><p class="satz" role="alert"></p>
    <div class="reihe ende"><button type="button" class="knopf zweit" data-t="zu">Schließen</button><button type="button" class="knopf zweit" data-t="probe">Ausprobieren</button><button type="button" class="knopf" data-t="speichern">Speichern</button></div>`;
  let neu = false;
  f.oninput = () => { neu = true; };
  const sage = t => ($('[role=alert]', f).textContent = t);
  const zu = () => { if (neu) { neu = false; sage('Noch nicht gespeichert. Klick noch einmal auf „Schließen“, wenn die Änderungen weg dürfen.'); } else f.close(); };
  f.oncancel = e => { e.preventDefault(); zu(); };
  f.onclick = e => {
    const t = e.target.closest('button')?.dataset.t;
    if (t === 'zu') zu();
    if (t !== 'probe' && t !== 'speichern') return;
    const s = { format: FORMAT, version: 1, titel: $('[data-k=titel]', f).value.trim() };
    for (const k of Object.keys(FELDER)) s[k] = ausZeilen(k, $(`textarea[data-k=${k}]`, f).value);
    const text = `${JSON.stringify(s, null, 1)}\n`;
    try { lesen(text); } catch (x) { sage(x.message); return; }
    einsetzen(s);
    if (t === 'probe') { f.close(); return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `${s.titel.replace(/[^\p{L}\p{N}]+/gu, '_')}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); neu = false; sage('Gespeichert.');
  };
  f.showModal(); f.scrollTop = 0;
}
mutwort();
const angaben = new URLSearchParams(location.search), adresse = angaben.get('satz');
if (angaben.get('modus') === 'dozent') merken('an');
await sicher(beispiel)();
// Ein Link mit ?satz=ADRESSE lädt einen Textsatz, aber erst nach einer Rückfrage.
if (adresse) {
  let ziel;
  try { ziel = new URL(adresse, location.href); } catch { /* unten gemeldet */ }
  if (!ziel || !(ziel.protocol === 'https:' || ziel.origin === location.origin)) melde('Der Link zu den Texten stimmt nicht.');
  else {
    melde(`Dieser Link lädt Texte von ${ziel.host}. `);
    const ja = Object.assign(document.createElement('button'), { type: 'button', className: 'knopf', textContent: 'Texte laden' });
    ja.onclick = sicher(async () => {
      const a = await fetch(ziel, { credentials: 'omit', referrerPolicy: 'no-referrer' }).catch(() => { throw new Error('Die Texte ließen sich nicht laden. Prüf deine Internetverbindung.'); });
      if (!a.ok) throw new Error(`Unter dieser Adresse liegen keine Texte (${a.status}).`);
      einsetzen(lesen(await a.text()));
    });
    $('#meldung').append(ja);
  }
}
if (await schonDa()) { geholt = true; $('#holen').click(); }
