import { BETON, BOGEN, FALLEN, KLASSEN, LERNEN, MARKEN, MOTIVE } from './beispiel.js';
import { KARTE, KERN, Netz, SEITE, drehen, zufall } from './netz.js';

const $ = (s, wo = document) => wo.querySelector(s);
const $$ = (s, wo = document) => [...wo.querySelectorAll(s)];
let bereit = false;
const wurzel = document.documentElement;
const komma = (x, n = 1) => x.toFixed(n).replace('.', ',').replace(/^-/, '−');
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bild = quelle => new Promise((ja, nein) => { const b = new Image(); b.onload = () => ja(b); b.onerror = nein; b.src = quelle; });
const takt = () => new Promise(requestAnimationFrame);

/* ---------- Hell und dunkel, dieselbe Ablage wie in der Bench ---------- */
const merken = (k, w) => { try { return w === undefined ? localStorage.getItem(k) : localStorage.setItem(k, w); } catch { return null; } };
function design(wahl) {
  const d = (wurzel.dataset.design = wahl ?? merken('binfbench-design') ?? wurzel.dataset.theme?.replace('light', 'hell').replace('dark', 'dunkel') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dunkel' : 'hell')) === 'dunkel';
  $('#design').innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${d ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>' : '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>'}</svg>${d ? 'Hell' : 'Dunkel'}`;
}
design();
$('#design').onclick = () => { const n = wurzel.dataset.design === 'dunkel' ? 'hell' : 'dunkel'; merken('binfbench-design', n); design(n); if (bereit) { lernbild(); ansehen(); } };


/* ---------- Bilder ---------- */
const bogen = await bild(BOGEN);
const beton = await Promise.all(BETON.map(bild));
const arbeit = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
const stift = arbeit.getContext('2d', { willReadFrequently: true });
const kachel = (c, i) => c.drawImage(bogen, (i % 20) * 128, Math.floor(i / 20) * 128, 128, 128, 0, 0, 256, 256);

/** 256 × 256 Bildpunkte → 32 × 32 Helligkeiten von 0 bis 1 */
function helligkeit(c) {
  const d = c.getImageData(0, 0, 256, 256).data;
  const g = new Float32Array(SEITE * SEITE);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    g[((p >> 11) << 5) + ((p & 255) >> 3)] += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 16320;
  }
  return g;
}
const eingabe = g => g.map(v => (v - 0.62) * 3);
const marke = i => +MARKEN[i];
const X = Array.from(MARKEN, (_, i) => { kachel(stift, i); return eingabe(helligkeit(stift)); });
const pruef = Array.from({ length: X.length - LERNEN }, (_, i) => i + LERNEN);
const heil = von => Array.from(MARKEN, (_, i) => i).filter(i => !marke(i) && (i < LERNEN) === (von === 'lernen'));
/** Gezeichnete Motive auf heilem Beton, für Lernen und Prüfen auf verschiedenen Fotos */
function nachgestellt(motiv, n, von, keim) {
  const z = zufall(keim);
  const orte = heil(von);
  return Array.from({ length: n }, (_, i) => { kachel(stift, orte[i % orte.length]); MOTIVE[motiv].malen(stift, z); return eingabe(helligkeit(stift)); });
}
const kachelstil = (e, i) => { e.style.backgroundImage = `url(${BOGEN})`; e.style.backgroundPosition = `${((i % 20) / 19) * 100}% ${(Math.floor(i / 20) / (Math.ceil(X.length / 20) - 1)) * 100}%`; return e; };
const kachelbild = i => kachelstil(Object.assign(document.createElement('span'), { className: 'kachel' }), i);

/* ---------- Zustand ---------- */
const KEIM = 1;
let netz = new Netz(4, KEIM);
let gelernt = '';
let lauf = [];
let laeuft = false;
let aus = new Set();
let wahl = 0;
let fenster = { x: 12, y: 12 };
let geheilt = [];
const meine = [];
const ja = x => netz.ansehen(x).wert > 0.5;

/* ---------- Bühne: ein Bild für alle Schritte ---------- */
const buehne = $('#buehne').content.firstElementChild.cloneNode(true);
const urteil = $('#urteil').content.firstElementChild.cloneNode(true);
const foto = $('.foto', buehne).getContext('2d', { willReadFrequently: true });
const spur = $('.spur', buehne).getContext('2d');
let grund = 0;
let untergrund = beton[0];
let motiv = '';
const zz = zufall(11);
function leeren() { foto.drawImage(untergrund, 0, 0, 256, 256); motiv = ''; buehne.classList.remove('bemalt'); ansehen(); }
function auflegen(m) { foto.drawImage(untergrund, 0, 0, 256, 256); MOTIVE[m].malen(foto, zz); motiv = m; buehne.classList.add('bemalt'); ansehen(); }
function prueffoto(i) { const c = document.createElement('canvas'); c.width = c.height = 256; kachel(c.getContext('2d'), i); untergrund = c; leeren(); buehne.classList.add('bemalt'); }
{
  const f = foto.canvas;
  let zuletzt = null;
  const ort = e => { const r = f.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 256, ((e.clientY - r.top) / r.height) * 256]; };
  const zug = e => {
    const p = ort(e);
    foto.strokeStyle = '#26221f'; foto.lineCap = 'round'; foto.lineWidth = 7 + Math.random() * 4;
    foto.beginPath(); foto.moveTo(...zuletzt); foto.lineTo(p[0] + 0.1, p[1]); foto.stroke();
    zuletzt = p; motiv = 'selbst'; buehne.classList.add('bemalt'); ansehen();
  };
  f.onpointerdown = e => { f.setPointerCapture(e.pointerId); zuletzt = ort(e); zug(e); };
  f.onpointermove = e => { if (zuletzt) zug(e); };
  f.onpointerup = f.onpointercancel = () => { zuletzt = null; if (schritt === 5) warum(); };
  buehne.onclick = e => {
    const t = e.target.closest('[data-tun]')?.dataset.tun;
    if (t === 'leeren') leeren();
    if (t === 'riss') auflegen('riss');
    if (t === 'beton') { untergrund = beton[++grund % beton.length]; leeren(); }
    if (t && schritt === 5) warum();
  };
  $('#eigenes', buehne).onchange = async e => {
    const d = e.target.files[0];
    e.target.value = '';
    if (!d) return;
    const url = URL.createObjectURL(d);
    try {
      const b = await bild(url);
      const k = Math.min(b.width, b.height);
      const c = Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
      c.getContext('2d').drawImage(b, (b.width - k) / 2, (b.height - k) / 2, k, k, 0, 0, 256, 256);
      untergrund = c; leeren(); buehne.classList.add('bemalt');
    } catch { $('.spruch em', urteil).textContent = '(Dieses Foto kann der Browser nicht öffnen.)'; }
    URL.revokeObjectURL(url);
  };
  $('#spuren', buehne).onchange = () => ansehen();
}

let jetzt = null;
let grauwerte = null;
function ansehen() {
  grauwerte = helligkeit(foto);
  const voll = netz.ansehen(eingabe(grauwerte));
  // Abgeschaltete Suchmuster zählen nicht mit
  let summe = netz.grund[0];
  voll.beitrag = [...voll.mittel].map((m, k) => (aus.has(k) ? 0 : m * netz.gewicht[k]));
  voll.beitrag.forEach(b => (summe += b));
  jetzt = { ...voll, summe, wert: 1 / (1 + Math.exp(-summe)) };
  const r = jetzt.wert > 0.5;
  const sicher = Math.round(Math.max(jetzt.wert, 1 - jetzt.wert) * 100);
  urteil.className = `urteil ist-${r ? 'ja' : 'nein'}`;
  $('strong', urteil).textContent = KLASSEN[+r];
  $('em', urteil).textContent = sicher > 99 ? 'über 99 % sicher' : `${sicher} % sicher`;
  $('.skala i', urteil).style.left = `${jetzt.wert * 100}%`;
  spurenMalen();
  if (schritt === 1) neuling();
  if (schritt === 4) innen();
}
function spurenMalen() {
  spur.clearRect(0, 0, 256, 256);
  if (!$('#spuren', buehne).checked || schritt < 4) return;
  const k = jetzt.karten.slice();
  for (const a of aus) k.fill(0, a * KARTE * KARTE, (a + 1) * KARTE * KARTE);
  const s = netz.spuren(k, eingabe(grauwerte));
  const h = Math.max(...s, 0.01);
  s.forEach((v, p) => {
    if (v > h * 0.25) {
      spur.fillStyle = `rgba(255,110,20,${Math.min(0.85, (v / h) * 0.9)})`;
      spur.fillRect((p % SEITE) * 8, Math.floor(p / SEITE) * 8, 8, 8);
    }
  });
}

/* ---------- 1 Raten ---------- */
const richtige = () => pruef.filter(i => ja(X[i]) === !!marke(i)).length;
function neuling() {
  const f = $('#neuling');
  if (!buehne.classList.contains('bemalt')) { f.innerHTML = ''; return; }
  const text = gelernt ? '<p>Inzwischen hat sie gelernt. Vergleiche mit ihrem Anfang: „Noch einmal von vorn“ steht im letzten Schritt.</p>'
    : `<p><b>Das ist nur geraten.</b> Von 80 echten Fotos hat sie eben ${richtige()} richtig zugeordnet. Mit einer Münze wären es etwa 40.</p>`;
  if (f.innerHTML !== text) f.innerHTML = text;
}

/* ---------- 2 Beispiele ---------- */
const karte = $('#karte');
function sortierbild() {
  const n = meine.length;
  const fertig = n >= 8;
  karte.style.backgroundImage = '';
  karte.innerHTML = '';
  $('#sortknoepfe').hidden = fertig;
  if (!fertig) {
    karte.className = 'kachel'; karte.style.setProperty('--k', '100%');
    kachelstil(karte, n); karte.style.backgroundSize = '2000% auto'; karte.style.width = '100%'; karte.style.height = 'auto';
    karte.setAttribute('aria-label', `Foto ${n + 1} von 8: eine Betonfläche`);
    $('#sortstand').textContent = `Foto ${n + 1} von 8. Mit den Pfeiltasten geht es auch.`;
  } else {
    karte.className = '';
    karte.removeAttribute('role');
    const viele = $('.stapel').classList.contains('voll');
    const anders = meine.filter((m, i) => m !== marke(i)).length;
    karte.innerHTML = viele ? '<p class="gross">200 Beispiele liegen bereit.</p>' : `<div><p class="gross">Deine acht Beispiele sind fertig.</p><button type="button" class="knopf" id="mehr">192 sortierte dazulegen</button></div>`;
    $('#mehr')?.addEventListener('click', () => { alleZeigen(); sortierbild(); });
    $('#sortstand').textContent = anders ? `${anders === 1 ? 'Ein Foto hast' : `${anders} Fotos hast`} du anders einsortiert als die Vorlage. Die KI übernimmt dein Wort, auch wenn es falsch ist.` : 'Keine Regel, keine Erklärung. Nur Bilder mit einem Wort dazu.';
  }
}
function alleZeigen() {
  $$('.stapel').forEach(s => s.classList.add('voll'));
  for (let i = 8; i < LERNEN; i++) $(`#stapel${marke(i)}`).append(kachelbild(i));
}
function sortieren(m) {
  if (meine.length >= 8) return;
  $(`#stapel${m}`).append(kachelbild(meine.length));
  meine.push(m);
  sortierbild();
}
$('#sortknoepfe').onclick = e => { const b = e.target.closest('button'); if (b) sortieren(+b.dataset.marke); };

/* ---------- 3 Lernen ---------- */
const wand = $('#wand');
pruef.forEach(i => {
  const b = kachelstil(document.createElement('button'), i);
  b.type = 'button'; b.style.backgroundSize = '2000% auto';
  b.onclick = () => { if (!laeuft) { prueffoto(i); gehen(4); } };
  wand.append(b);
});
/** Zeichnet ein Suchmuster: dunkel, wo es Dunkles sucht, hell, wo es Helles sucht. */
function musterMalen(c, k, zahlen) {
  const t = c.getContext('2d');
  const w = netz.kern.subarray(k * 49, k * 49 + 49);
  const h = Math.max(0.3, ...w.map(Math.abs));
  const b = c.width / KERN;
  w.forEach((v, i) => {
    const g = Math.round(128 + (v / h) * 120);
    t.fillStyle = `rgb(${g},${g},${g})`;
    t.fillRect((i % 7) * b, Math.floor(i / 7) * b, b + 0.5, b + 0.5);
    if (zahlen) zahl(t, i, b, komma(v * 10, 0), g);
  });
}
function zahl(t, i, b, text, g) {
  t.fillStyle = g > 115 ? '#000' : '#fff'; t.font = '12px Arial'; t.textAlign = 'center'; t.textBaseline = 'middle';
  t.fillText(text === '−0' ? '0' : text, (i % 7) * b + b / 2, Math.floor(i / 7) * b + b / 2 + 1);
}
$('#muster3').innerHTML = '<canvas width="56" height="56" role="img" aria-label="Suchmuster"></canvas>'.repeat(4);

function lernbild() {
  let n = 0;
  pruef.forEach((i, p) => {
    const gut = ja(X[i]) === !!marke(i);
    n += gut;
    wand.children[p].className = gut ? '' : 'falsch';
    wand.children[p].setAttribute('aria-label', `Foto ${p + 1}, ${KLASSEN[marke(i)]}, ${gut ? 'richtig' : 'falsch'} erkannt`);
  });
  $('#treffer').textContent = n;
  $$('#muster3 canvas').forEach((c, k) => musterMalen(c, k));
  lauf[netz.takt] = n;
  const s = $('#kurve');
  const b = s.clientWidth - 92;
  const y = v => 100 - v * 1.15;
  const p = lauf.map((v, t) => [t, v]).filter(v => v);
  const weit = Math.max(SCHRITTE, netz.takt);
  s.innerHTML = `<g stroke="var(--linie)" stroke-width="1"><path d="M0 ${y(0)}H${b}M0 ${y(40)}H${b}M0 ${y(80)}H${b}"/></g><text x="${b + 8}" y="${y(80) + 4}">80 alle</text><text x="${b + 8}" y="${y(40) + 4}">40 wie Raten</text><text x="${b + 8}" y="${y(0) + 4}">0</text>
    <polyline points="${p.map(([t, v]) => `${(t / weit) * b},${y(v)}`).join(' ')}" stroke="var(--blau)" stroke-width="3"/><circle cx="${(netz.takt / weit) * b}" cy="${y(n)}" r="5" fill="var(--blau)" stroke="none"/>`;
  return n;
}
const SCHRITTE = 180;
let wuerfel = zufall(5);
function vorrat() {
  const art = $('input[name=vorrat]:checked').value;
  if (art === 'meine') return { art, x: X.slice(0, 8), y: meine.length >= 8 ? meine.slice(0, 8) : Array.from({ length: 8 }, (_, i) => marke(i)) };
  return { art, x: X.slice(0, LERNEN), y: Array.from({ length: LERNEN }, (_, i) => (art === 'vertauscht' ? 1 - marke(i) : marke(i))) };
}
function lernschritt(v, rate = 0.02) {
  const ids = Array.from({ length: Math.min(20, v.x.length) }, () => Math.floor(wuerfel() * v.x.length));
  const vorher = netz.ansehen(v.x[ids[0]]).wert;
  netz.lernen(ids.map(i => drehen(v.x[i], Math.floor(wuerfel() * 8))), ids.map(i => v.y[i]), rate);
  return { i: ids[0], vorher, y: v.y[ids[0]], nachher: netz.ansehen(v.x[ids[0]]).wert, menge: ids.length };
}
function vonVorn() {
  netz = new Netz(4, KEIM); wuerfel = zufall(5); lauf = []; gelernt = ''; aus.clear(); geheilt = [];
  $('#lernsatz').innerHTML = '';
  ergebnis(false);
}
/** Nach dem Lernen steht dort, wo eben noch der Ablauf war, was herauskam. */
function ergebnis(da) {
  $('#ablaufteil').hidden = da;
  const s = $('#lernsatz');
  matchMedia('(max-width: 1000px)').matches ? $('.zahl').after(s) : $('#ablaufteil').after(s);
}
$('#vorrat').onchange = () => { vonVorn(); lernbild(); ansehen(); };
const pz = v => `${Math.round((v > 0.5 ? v : 1 - v) * 100)} % ${KLASSEN[+(v > 0.5)]}`;
$('#einer').onclick = async () => {
  if (laeuft) return;
  laeuft = true; knoepfe(); ergebnis(false); $('#lernsatz').innerHTML = '';
  const v = vorrat();
  const s = lernschritt(v);
  const li = $$('#ablauf li');
  const pause = ms => (ruhig ? null : new Promise(r => setTimeout(r, ms)));
  const zeig = k => li.forEach((l, i) => l.classList.toggle('an', i === k));
  kachelstil($('#a-bild'), s.i);
  $('#a-vergleich').textContent = $('#a-stellen').textContent = '…';
  zeig(0); $('#a-raten').textContent = `„${pz(s.vorher)}“`; await pause(900);
  zeig(1); $('#a-vergleich').textContent = `Auf dem Beispiel steht „${KLASSEN[s.y]}“. ${(s.vorher > 0.5) === !!s.y ? 'Stimmt, es geht aber noch sicherer.' : 'Daneben.'}`; await pause(1100);
  zeig(2); $('#a-stellen').textContent = `205 Zahlen verrückt, mit ${s.menge} Beispielen auf einmal. Zum selben Foto sagt sie jetzt „${pz(s.nachher)}“.`;
  gelernt = v.art; lernbild(); ansehen();
  laeuft = false; knoepfe();
};
function knoepfe() {
  $('#los').disabled = $('#einer').disabled = laeuft;
  $('#los').textContent = laeuft ? 'Sie lernt …' : netz.takt >= SCHRITTE ? 'Noch einmal lernen' : 'Lernen lassen';
  $$('#vorrat input').forEach(i => (i.disabled = laeuft));
}
async function lernenLassen(sofort) {
  if (laeuft) return;
  if (netz.takt >= SCHRITTE) vonVorn();
  laeuft = true; knoepfe();
  $$('#ablauf li').forEach(l => l.classList.remove('an'));
  ergebnis(false);
  if (!sofort && innerWidth <= 1000) $('.zahl').scrollIntoView({ behavior: ruhig ? 'auto' : 'smooth', block: 'start' });
  const v = vorrat();
  lernbild();
  while (netz.takt < SCHRITTE) {
    // Am Anfang langsam, da ändert sich am meisten
    const s = lernschritt(v);
    if (sofort) { if (netz.takt % 6 === 0) { $('#weiter').textContent = 'Sie lernt …'; await takt(); } continue; }
    if (netz.takt % (netz.takt < 50 ? 1 : 3) === 0) {
      lernbild();
      kachelstil($('#a-bild'), s.i); $('#a-raten').textContent = `„${pz(s.vorher)}“`; $('#a-vergleich').textContent = `Richtig wäre „${KLASSEN[s.y]}“.`; $('#a-stellen').textContent = `Schritt ${netz.takt} von ${SCHRITTE}`;
      for (let w = netz.takt < 50 ? 3 : 1; w > 0; w--) await takt();
    }
  }
  gelernt = v.art;
  const n = lernbild();
  $('#lernsatz').innerHTML = {
    alle: `<p><b>${n} von 80.</b> Diese Fotos waren nicht unter den Beispielen. Sie hat also etwas Allgemeines gelernt und nicht auswendig.</p><p>Tipp ein Foto mit ✕ an. Hättest du es erkannt?</p>`,
    meine: `<p><b>${n} von 80 mit nur acht Beispielen.</b> Die Aufgabe ist leicht, weil fast jeder Riss hier eine dunkle Linie auf hellem Grund ist. Merk dir das für „Austricksen“.</p>`,
    vertauscht: `<p><b>Nur ${n} von 80.</b> Sie hat trotzdem fleißig gelernt, nur eben das Gegenteil. Was ein Riss <i>ist</i>, weiß sie nicht. Sie glaubt deinen Beispielen.</p>`
  }[v.art];
  ergebnis(true);
  ansehen(); laeuft = false; knoepfe(); leiste();
}
$('#los').onclick = () => lernenLassen();

/* ---------- 4 Hineinschauen ---------- */
const NAMEN = 'ABCD';
const detektoren = $('#detektoren');
detektoren.innerHTML = [0, 1, 2, 3].map(k => `<div class="detektor"><button type="button" aria-label="Suchmuster ${NAMEN[k]} auswählen"><canvas width="44" height="44"></canvas><canvas width="78" height="78"></canvas></button>
  <div class="wirkung"><label class="schalter" title="Suchmuster aus- und einschalten"><input type="checkbox" checked><span>Muster ${NAMEN[k]}</span></label><div class="balken"><i></i></div><span class="wort"></span></div></div>`).join('');
$$('.detektor').forEach((d, k) => {
  $('button', d).onclick = () => { wahl = k; staerkste(); innen(); };
  $('input', d).onchange = e => { e.target.checked ? aus.delete(k) : aus.add(k); ansehen(); };
});
/** Das Fenster auf die Stelle mit dem stärksten Treffer setzen */
function staerkste() {
  const k = jetzt.karten.subarray(wahl * KARTE * KARTE, (wahl + 1) * KARTE * KARTE);
  const p = k.indexOf(Math.max(...k));
  fenster = { x: p % KARTE, y: Math.floor(p / KARTE) };
}
let bis = Infinity; // beim Abtasten: bis zu dieser Stelle sind die Treffer schon da
function innen() {
  const c = $('#sicht').getContext('2d');
  grauwerte.forEach((v, p) => { const g = Math.round(v * 255); c.fillStyle = `rgb(${g},${g},${g})`; c.fillRect((p % 32) * 10, (p >> 5) * 10, 10, 10); });
  c.lineWidth = 6; c.strokeStyle = '#fff'; c.strokeRect(fenster.x * 10, fenster.y * 10, 70, 70);
  c.lineWidth = 3; c.strokeStyle = '#0033cc'; c.strokeRect(fenster.x * 10, fenster.y * 10, 70, 70);

  const l = $('#lupe').getContext('2d');
  for (let i = 0; i < 49; i++) {
    const v = grauwerte[(fenster.y + Math.floor(i / 7)) * 32 + fenster.x + (i % 7)];
    const g = Math.round(v * 255);
    l.fillStyle = `rgb(${g},${g},${g})`; l.fillRect((i % 7) * 28, Math.floor(i / 7) * 28, 28, 28); zahl(l, i, 28, String(Math.round(v * 99)), g);
  }
  musterMalen($('#lupenmuster'), wahl, true);
  $('#musterwort').textContent = `Suchmuster ${NAMEN[wahl]}`;
  const platz = KARTE * KARTE;
  const hoch = Math.max(1, ...jetzt.karten);
  const hier = jetzt.karten[wahl * platz + fenster.y * KARTE + fenster.x];
  const teil = hier / hoch;
  $('#passt').innerHTML = `<b>${teil > 0.5 ? 'Passt gut' : teil > 0.12 ? 'Passt ein wenig' : 'Passt nicht'}</b><br>Treffer: ${komma(hier)}<div class="leiste"><i style="width:${Math.min(100, teil * 100)}%"></i></div>`;

  const stark = Math.max(1, ...jetzt.beitrag.map(Math.abs), Math.abs(netz.grund[0]));
  $$('.detektor').forEach((d, k) => {
    d.classList.toggle('an', k === wahl);
    $('button', d).setAttribute('aria-pressed', k === wahl);
    $('input', d).checked = !aus.has(k);
    const [m, t] = $$('canvas', d);
    musterMalen(m, k);
    const c2 = t.getContext('2d');
    for (let p = 0; p < platz; p++) {
      const g = k === wahl && p > bis ? 40 : Math.round(20 + 235 * Math.min(1, jetzt.karten[k * platz + p] / hoch));
      c2.fillStyle = `rgb(${g},${g},${g})`; c2.fillRect((p % KARTE) * 3, Math.floor(p / KARTE) * 3, 3, 3);
    }
    const b = jetzt.beitrag[k];
    const i = $('i', d);
    i.style.cssText = `width:${(Math.abs(b) / stark) * 50}%;${b < 0 ? 'right' : 'left'}:50%;background:var(--${b < 0 ? 'nein' : 'ja'})`;
    $('.wort', d).textContent = aus.has(k) ? 'abgeschaltet' : Math.abs(b) < 0.25 ? 'sagt fast nichts' : b > 0 ? 'spricht für Riss' : 'spricht dagegen';
  });
  $('#rechnung').innerHTML = `<p>Für jedes Suchmuster zählt, wie stark es im Schnitt anschlägt, mal seinem Gewicht. Dazu kommt ein fester Grundwert. Ist die Summe positiv, heißt es „Riss“.</p>
    <p>${jetzt.beitrag.map((b, k) => `${NAMEN[k]}: ${komma(b, 2)}`).join(' &nbsp; ')} &nbsp; Grundwert: ${komma(netz.grund[0], 2)} &nbsp; <b>Summe: ${komma(jetzt.summe, 2)}</b></p>
    <p>Eine feste Kurve macht daraus eine Zahl zwischen 0 und 100 %. Die Summe 0 ergibt 50 %, hier sind es ${komma(jetzt.wert * 100)} % für „Riss“.</p>
    <p>Im Ausschnitt steht 0 für Schwarz und 99 für Weiß. Im Suchmuster heißt minus: Hier wird Dunkles gesucht. Echte Netze zur Bilderkennung stapeln viele solcher Schichten übereinander.</p>`;
}
{
  const s = $('#sicht');
  const grenze = v => Math.max(0, Math.min(KARTE - 1, v));
  const hin = e => { const r = s.getBoundingClientRect(); bis = Infinity; fenster = { x: grenze(Math.round(((e.clientX - r.left) / r.width) * 32 - 3.5)), y: grenze(Math.round(((e.clientY - r.top) / r.height) * 32 - 3.5)) }; innen(); };
  s.onpointerdown = e => { tastet = false; s.setPointerCapture(e.pointerId); hin(e); };
  s.onpointermove = e => { if (!tastet && (e.pointerType === 'mouse' || e.buttons)) hin(e); };
  s.onkeydown = e => {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (d) { e.preventDefault(); tastet = false; bis = Infinity; fenster = { x: grenze(fenster.x + d[0]), y: grenze(fenster.y + d[1]) }; innen(); }
  };
}
let tastet = false;
$('#abtasten').onclick = async () => {
  if (tastet) { tastet = false; return; }
  tastet = true; $('#abtasten').textContent = 'Anhalten';
  for (let p = 0; p < KARTE * KARTE && tastet && schritt === 4; p += ruhig ? 52 : 2) { bis = p; fenster = { x: p % KARTE, y: Math.floor(p / KARTE) }; innen(); await takt(); }
  // Am Ende auf die Stelle mit dem stärksten Treffer
  if (tastet) staerkste();
  tastet = false; bis = Infinity; $('#abtasten').textContent = 'Abtasten lassen'; if (schritt === 4) innen();
};

/* ---------- 5 Austricksen ---------- */
$('#fallen').innerHTML = [...FALLEN, 'gesicht'].map(f => `<button type="button" class="knopf zweit" data-falle="${f}">${MOTIVE[f].name}</button>`).join('');
$('#fallen').onclick = e => { const f = e.target.closest('button')?.dataset.falle; if (f) { auflegen(f); warum(); } };
let geantwortet = false;
function warum(ergebnis) {
  const w = $('#warum');
  if (ergebnis) { w.innerHTML = ergebnis; return; }
  if (!motiv || motiv === 'riss') { w.innerHTML = ''; return; }
  const falle = FALLEN.includes(motiv);
  if (jetzt.wert <= 0.5) {
    w.innerHTML = `<div class="satz"><p>${motiv === 'selbst' ? 'Darauf fällt sie nicht herein. Mal etwas Dunkles, Längliches.' : motiv === 'gesicht' ? 'Kein Riss, stimmt. Aber dass es ein Gesicht ist, kann sie nicht sagen. Sie kennt nur zwei Antworten.' : `Richtig. Diesmal fällt sie nicht herein. Klick noch einmal auf „${MOTIVE[motiv].name}“, jeder sieht etwas anders aus.`}</p></div>`;
    return;
  }
  if (!geantwortet) {
    w.innerHTML = `<h2>Warum sagt sie „Riss“?</h2><div class="antworten">${['Sie hat zu kurz gelernt.', 'So etwas kam in ihren Beispielen nie vor.', 'Sie ist sich ja gar nicht sicher.'].map((t, i) => `<label><input type="radio" name="warum" value="${i}"><span>${t}</span></label>`).join('')}</div><div aria-live="polite" id="antwort" class="satz"></div>`;
    $$('input', w).forEach(i => (i.onchange = () => {
      if (i.value === '1') { geantwortet = true; warum(); return; }
      $('#antwort').innerHTML = i.value === '0' ? '<p>Mehr vom Gleichen hilft nicht. Überleg, was auf ihren 200 Fotos zu sehen war und was nicht.</p>' : '<p>Schau auf die Anzeige oben. Wie sicher gibt sie sich?</p>';
    }));
    return;
  }
  w.innerHTML = `<div class="satz"><p><b>Genau.</b> Sie kennt nur heilen Beton und Risse. Dunkel auf hell war bisher immer ein Riss. „Das kenne ich nicht“ kann sie nicht sagen.</p></div>` +
    (falle && !geheilt.includes(motiv) ? `<p>Du kannst ihr helfen: Zeig ihr 24 Bilder mit ${MOTIVE[motiv].mehrzahl} und sag dazu „Kein Riss“.</p><button type="button" class="knopf" id="helfen">24 Beispiele zeigen und weiterlernen</button>` : falle ? `<p>${MOTIVE[motiv].mehrzahl} hast du ihr schon gezeigt. Alle erkennt sie trotzdem nicht.</p>` : motiv === 'gesicht' ? '<p>Ein Gesicht auf Beton ist für sie ein Riss. Mehr Antworten hat sie nicht.</p>' : '');
  $('#helfen')?.addEventListener('click', helfen);
}
function messen(f) {
  const t = nachgestellt(f, 40, 'pruefen', 77);
  return { falle: t.filter(x => !ja(x)).length, riss: pruef.filter(i => marke(i) && ja(X[i])).length, heil: pruef.filter(i => !marke(i) && !ja(X[i])).length };
}
async function helfen() {
  const f = motiv;
  const vor = messen(f);
  geheilt.push(f);
  const v = { x: X.slice(0, LERNEN), y: Array.from({ length: LERNEN }, (_, i) => marke(i)) };
  geheilt.forEach((g, n) => nachgestellt(g, 24, 'lernen', 30 + n).forEach(x => { v.x.push(x, x); v.y.push(0, 0); }));
  const k = $('#helfen');
  k.disabled = true;
  for (let i = 0; i < 260; i++) { lernschritt(v, 0.015); if (i % 5 === 0) { k.textContent = `Sie lernt … ${Math.round(i / 2.6)} %`; await takt(); } }
  const nach = messen(f);
  lauf = []; ansehen();
  const name = MOTIVE[f].mehrzahl;
  const weniger = vor.riss - nach.riss;
  const gewinn = nach.falle - vor.falle;
  const fazit = `${gewinn >= 12 ? `Auf ${name} fällt sie jetzt viel seltener herein.` : gewinn > 4 ? `Bei ${MOTIVE[f].dativ ?? name} ist sie etwas besser geworden, mehr nicht.` : `Das hat kaum geholfen. ${name} und Risse sehen für ihre vier kleinen Suchmuster fast gleich aus. Dafür bräuchte sie ein größeres Netz und mehr Beispiele.`} ${weniger > 0 ? `<b>Dafür übersieht sie jetzt ${weniger === 1 ? 'einen Riss' : `${weniger} Risse`} mehr.</b> Was wäre an einer Brücke schlimmer: ein Fehlalarm oder ein übersehener Riss?` : 'Risse findet sie weiterhin genauso gut.'}`;
  warum(`<div class="satz" role="status"><p>${fazit}</p></div><table><thead><tr><td></td><th scope="col">vorher</th><th scope="col">jetzt</th></tr></thead><tbody>${[[`${name} richtig als „Kein Riss“ erkannt`, 'falle'], ['Echte Risse gefunden', 'riss'], ['Heilen Beton erkannt', 'heil']].map(([t, a]) => `<tr><th scope="row">${t}</th><td>${vor[a]} von 40</td><td><b>${nach[a]}</b> von 40</td></tr>`).join('')}</tbody></table>`);
  $('#merk-pruefen').textContent = weniger > 0 ? `Nach den ${MOTIVE[f].dativ ?? name} hat sie ${weniger === 1 ? 'einen Riss' : `${weniger} Risse`} mehr übersehen. Welcher Fehler schlimmer ist, entscheidet ein Mensch.` : 'Welche Fehler man in Kauf nimmt, Fehlalarm oder übersehener Riss, entscheidet ein Mensch.';
}

/* ---------- Schritte ---------- */
const SCHRITT = [
  ['Malen', '<path d="M4 20l1-5L16 4l4 4L9 19z"/>'],
  ['Zeigen', '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>'],
  ['Lernen', '<path d="M3 20L9 12l4 3 8-11M15 4h6v6"/>'],
  ['Hineinschauen', '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>'],
  ['Austricksen', '<path d="M12 3l9.500 17h-19zM12 10v5M12 17v1"/>'],
  ['Mitnehmen', '<path d="M5 12l5 5L20 6"/>']
];
let schritt = 1;
let weiteste = 1;
$('#schritte').innerHTML = SCHRITT.map(([n, s]) => `<li><button type="button" title="${n}" aria-label="${n}"><svg viewBox="0 0 24 24" aria-hidden="true">${s}</svg><span>${n}</span></button></li>`).join('');
$$('#schritte button').forEach((b, i) => (b.onclick = () => gehen(i + 1)));
function leiste() {
  $$('#schritte button').forEach((b, i) => { i + 1 === schritt ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.classList.toggle('fertig', i + 1 < weiteste); });
  $('#zurueck').style.visibility = schritt > 1 ? '' : 'hidden';
  $('#weiter').style.visibility = schritt < 6 ? '' : 'hidden';
  $('#weiter').textContent = schritt < 6 ? `Weiter: ${SCHRITT[schritt][0]}` : '';
}
async function gehen(n, still) {
  if (laeuft) return;
  // Ohne Lernen gibt es nichts zu sehen und nichts auszutricksen. Wer vorspringt, bekommt eine KI, die richtig gelernt hat.
  if (n > 3 && (netz.takt < SCHRITTE || gelernt !== 'alle')) { $('input[value=alle]').checked = true; vonVorn(); await lernenLassen(true); }
  schritt = n; weiteste = Math.max(weiteste, n);
  $$('main section').forEach(s => (s.hidden = s.id !== `s${n}`));
  const s = $(`#s${n}`);
  $('[data-buehne]', s)?.append(buehne);
  $('[data-urteil]', s)?.append(urteil);
  $('.schalter', buehne).hidden = n < 4;
  leiste();
  if (n === 2) sortierbild();
  if (n === 3) { $('#nurmeine').textContent = meine.length >= 8 ? 'Nur deine 8' : 'Nur 8 davon'; lernbild(); knoepfe(); }
  if (n === 4) { if (!buehne.classList.contains('bemalt')) auflegen('riss'); const i = [...netz.gewicht].map((g, k) => g * jetzt.mittel[k]); wahl = i.indexOf(Math.max(...i)); staerkste(); }
  if (n === 5) { if (gelernt && !FALLEN.includes(motiv)) { untergrund = beton[0]; leeren(); } warum(); }
  ansehen();
  if (!still) { scrollTo(0, 0); $('h1', s).focus({ preventScroll: true }); }
}
$('#weiter').onclick = () => gehen(schritt + 1);
$('#zurueck').onclick = () => gehen(schritt - 1);
$('#neu').onclick = () => {
  vonVorn(); meine.length = 0; geantwortet = false; weiteste = 1; grund = 0; untergrund = beton[0]; $('#spuren', buehne).checked = false;
  $$('.stapel').forEach(s => { s.classList.remove('voll'); $('div', s).innerHTML = ''; });
  $('input[value=alle]').checked = true; karte.setAttribute('role', 'img'); leeren(); gehen(1);
};
addEventListener('keydown', e => { if (schritt === 2 && !e.target.closest('input') && { ArrowLeft: 1, ArrowRight: 1 }[e.key]) sortieren(+(e.key === 'ArrowRight')); });
addEventListener('resize', () => { if (schritt === 3) lernbild(); });
leeren();
bereit = true;
gehen(1, true);
