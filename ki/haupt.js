import { MOTIVE } from './motive.js';
import { KARTE, KERN, Netz, SEITE, drehen, zufall } from './netz.js';
import { STATIONEN, lesen, zumPruefen } from './satz.js';

const $ = (s, wo = document) => wo.querySelector(s);
const $$ = (s, wo = document) => [...wo.querySelectorAll(s)];
const wurzel = document.documentElement;
const komma = (x, n = 1) => x.toFixed(n).replace('.', ',').replace(/^-/, '−');
const ruhig = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bild = quelle => new Promise((ja, nein) => { const b = new Image(); b.onload = () => ja(b); b.onerror = nein; b.src = quelle; });
const takt = () => new Promise(requestAnimationFrame);

/** Namen und Texte kommen aus Fotosätzen, auch aus fremden. Sie dürfen nie als HTML wirken. */
const esc = t => String(t).replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
const EINGEBETTET = new URLSearchParams(location.search).has('eingebettet');

/* ---------- Fotosatz ---------- */
const flaeche = () => Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
const stift = flaeche().getContext('2d', { willReadFrequently: true });
const blobAus = adresse => { const [kopf, daten] = adresse.split(','); return new Blob([Uint8Array.from(atob(daten), z => z.charCodeAt(0))], { type: kopf.slice(5, -7) }); };
let satz, KLASSEN, X, marken, adressen = [], bilder, LERNEN, pruef, grundbilder, fallen, mitte, SAMMLUNG = '';
const marke = i => marken[i];

/** 256 × 256 Bildpunkte → 32 × 32 Helligkeiten von 0 bis 1 */
function helligkeit(c) {
  const d = c.getImageData(0, 0, 256, 256).data;
  const g = new Float32Array(SEITE * SEITE);
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    g[((p >> 11) << 5) + ((p & 255) >> 3)] += (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 16320;
  }
  return g;
}
const eingabe = g => g.map(v => (v - mitte) * 3);
const grau = b => { stift.drawImage(b, 0, 0, 256, 256); return helligkeit(stift); };
const heil = (g, von) => marken.map((_, i) => i).filter(i => marken[i] === g && (i < LERNEN) === (von === 'lernen'));
/** Bilder einer Falle als Eingabe. Gezeichnete entstehen auf Bildern der richtigen Gruppe, zum Lernen und Prüfen auf verschiedenen. */
function fallenbilder(f, von, keim) {
  if (!f.motiv) return f[von].map(b => eingabe(grau(b)));
  const z = zufall(keim);
  const orte = heil(f.richtig, von);
  return Array.from({ length: von === 'lernen' ? 24 : 40 }, (_, i) => { stift.drawImage(bilder[orte[i % orte.length]], 0, 0, 256, 256); MOTIVE[f.motiv].malen(stift, z); return eingabe(helligkeit(stift)); });
}
const kachelstil = (e, i) => { e.style.backgroundImage = `url("${adressen[i]}")`; return e; };
const kachelbild = i => kachelstil(Object.assign(document.createElement('span'), { className: 'kachel' }), i);

/* ---------- Zustand ---------- */
const KEIM = 4; // ein Anfang, bei dem sie wirklich nur rät
let netz = new Netz(4, KEIM);
const ZAHLEN = netz.teile.reduce((n, t) => n + t.length, 0);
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
let untergrund = flaeche();
let motiv = ''; // leer, „selbst“ gemalt, „foto“ oder ein gezeichnetes Motiv
let falle = null;
const zz = zufall(11);
function leeren() { foto.drawImage(untergrund, 0, 0, 256, 256); motiv = ''; falle = null; buehne.classList.remove('bemalt'); ansehen(); }
function auflegen(m) { foto.drawImage(untergrund, 0, 0, 256, 256); MOTIVE[m].malen(foto, zz); motiv = m; falle = fallen.find(f => f.motiv === m) ?? null; buehne.classList.add('bemalt'); ansehen(); }
/** Ein ganzes Bild auf die Bühne legen */
function hinlegen(b, art = 'foto') { const c = flaeche(); c.getContext('2d').drawImage(b, 0, 0, 256, 256); untergrund = c; leeren(); motiv = art; buehne.classList.add('bemalt'); }
const prueffoto = i => { hinlegen(bilder[i]); ansehen(); };
/** Das nächste Bild: ein leerer Untergrund zum Bemalen oder, wenn der Fotosatz keinen hat, ein Prüffoto */
function naechstes() {
  const b = grundbilder[grund++ % grundbilder.length];
  if (satz.untergrund.length) { untergrund = b; leeren(); } else hinlegen(b);
}
function muster() {
  const g = satz.gruppen[1];
  if (g.motiv && satz.untergrund.length) auflegen(g.motiv);
  else { const p = pruef.filter(i => marke(i)); prueffoto(p[grund++ % p.length]); }
}
{
  const f = foto.canvas;
  let zuletzt = null;
  const ort = e => { const r = f.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * 256, ((e.clientY - r.top) / r.height) * 256]; };
  const zug = e => {
    const p = ort(e);
    foto.strokeStyle = '#26221f'; foto.lineCap = 'round'; foto.lineWidth = 7 + Math.random() * 4;
    foto.beginPath(); foto.moveTo(...zuletzt); foto.lineTo(p[0] + 0.1, p[1]); foto.stroke();
    zuletzt = p; motiv = 'selbst'; falle = null; buehne.classList.add('bemalt'); ansehen();
  };
  f.onpointerdown = e => { f.setPointerCapture(e.pointerId); zuletzt = ort(e); zug(e); };
  f.onpointermove = e => { if (zuletzt) zug(e); };
  f.onpointerup = f.onpointercancel = () => { zuletzt = null; if (schritt === 5) warum(); };
  buehne.onclick = e => {
    const t = e.target.closest('[data-tun]')?.dataset.tun;
    if (t === 'leeren') leeren();
    if (t === 'muster') muster();
    if (t === 'beton') naechstes();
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
      const c = flaeche();
      c.getContext('2d').drawImage(b, (b.width - k) / 2, (b.height - k) / 2, k, k, 0, 0, 256, 256);
      hinlegen(c); if (schritt === 5) warum();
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
  geaendert();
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
    : `<p><b>Das ist nur geraten.</b> Von ${pruef.length} Fotos hat sie eben ${richtige()} richtig zugeordnet. Mit einer Münze wären es etwa ${Math.round(pruef.length / 2)}.</p>`;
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
    karte.className = 'kachel'; kachelstil(karte, n); karte.setAttribute('role', 'img');
    karte.setAttribute('aria-label', `Foto ${n + 1} von 8`);
    $('#sortstand').textContent = `Foto ${n + 1} von 8. Mit den Pfeiltasten geht es auch.`;
  } else {
    karte.className = '';
    karte.removeAttribute('role');
    const viele = $('.stapel').classList.contains('voll');
    const anders = meine.filter((m, i) => m !== marke(i)).length;
    karte.innerHTML = viele ? `<p class="gross">${LERNEN} Beispiele liegen bereit.</p>` : `<div><p class="gross">Deine acht Beispiele sind fertig.</p><button type="button" class="knopf" id="mehr">${LERNEN - 8} sortierte dazulegen</button></div>`;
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
function wandBauen() {
  wand.replaceChildren(...pruef.map(i => {
    const b = kachelstil(document.createElement('button'), i);
    b.type = 'button';
    b.onclick = () => { if (!laeuft) { prueffoto(i); if (stationen.includes(4)) gehen(4); } };
    return b;
  }));
}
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
  $('#kurve').setAttribute('aria-label', `Zurzeit ${n} von ${pruef.length} richtig, nach ${netz.takt} Schritten`);
  const s = $('#kurve');
  const b = s.clientWidth - 92;
  const alle = pruef.length;
  const y = v => 100 - (v / alle) * 92;
  const p = lauf.map((v, t) => [t, v]).filter(v => v);
  const weit = Math.max(SCHRITTE, netz.takt);
  s.innerHTML = `<g stroke="var(--linie)" stroke-width="1"><path d="M0 ${y(0)}H${b}M0 ${y(alle / 2)}H${b}M0 ${y(alle)}H${b}"/></g><text x="${b + 8}" y="${y(alle) + 4}">${alle} alle</text><text x="${b + 8}" y="${y(alle / 2) + 4}">${Math.round(alle / 2)} wie Raten</text><text x="${b + 8}" y="${y(0) + 4}">0</text>
    <polyline points="${p.map(([t, v]) => `${(t / weit) * b},${y(v)}`).join(' ')}" stroke="var(--blau)" stroke-width="3"/><circle cx="${(netz.takt / weit) * b}" cy="${y(n)}" r="5" fill="var(--blau)" stroke="none"/>`;
  geaendert();
  return n;
}
const SCHRITTE = 180;
let wuerfel = zufall(5);
const vorratAlle = () => ({ art: 'alle', x: X.slice(0, LERNEN), y: marken.slice(0, LERNEN) });
function vorrat() {
  const art = $('input[name=vorrat]:checked').value;
  if (art === 'meine') return { art, x: X.slice(0, 8), y: meine.length >= 8 ? meine.slice(0, 8) : Array.from({ length: 8 }, (_, i) => marke(i)) };
  const v = vorratAlle();
  return { ...v, art, y: art === 'vertauscht' ? v.y.map(m => 1 - m) : v.y };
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
  zeig(2); $('#a-stellen').textContent = `${ZAHLEN} Zahlen verrückt, mit ${s.menge} Beispielen auf einmal. Zum selben Foto sagt sie jetzt „${pz(s.nachher)}“.`;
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
    alle: `<p><b>${n} von ${pruef.length}.</b> ${n >= pruef.length * 0.75 ? 'Diese Fotos waren nicht unter den Beispielen. Sie hat also etwas Allgemeines gelernt und nicht auswendig.' : 'Das ist wenig. Für ihre vier kleinen Suchmuster sehen sich die beiden Gruppen zu ähnlich.'}</p>${n < pruef.length && stationen.includes(4) ? '<p>Tipp ein Foto mit ✕ an. Hättest du es erkannt?</p>' : ''}`,
    meine: `<p><b>${n} von ${pruef.length} mit nur acht Beispielen.</b> ${new Set(v.y).size < 2 ? `Du hast alle acht als „${esc(KLASSEN[v.y[0]])}“ einsortiert. Also sagt sie das jetzt zu jedem Foto.` : n >= pruef.length * 0.8 ? esc(satz.texte.leicht) : 'Das reicht ihr nicht. Hast du alle richtig einsortiert? Probier zum Vergleich alle Fotos.'}</p>`,
    vertauscht: `<p><b>${n < pruef.length / 2 ? 'Nur ' : ''}${n} von ${pruef.length}.</b> Sie hat trotzdem fleißig gelernt, nur eben das Gegenteil. Was „${esc(KLASSEN[1])}“ <i>bedeutet</i>, weiß sie nicht. Sie glaubt deinen Beispielen.</p>`
  }[v.art];
  ergebnis(true);
  ansehen(); laeuft = false; knoepfe(); leiste();
}
$('#los').onclick = async () => { wunsch = 0; await lernenLassen(); if (wunsch) gehen(wunsch); };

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
    $('.wort', d).textContent = aus.has(k) ? 'abgeschaltet' : Math.abs(b) < 0.25 ? 'sagt fast nichts' : b > 0 ? 'spricht dafür' : 'spricht dagegen';
  });
  $('#rechnung').innerHTML = `<p>Für jedes Suchmuster zählt, wie stark es im Schnitt anschlägt, mal seinem Gewicht. Dazu kommt ein fester Grundwert. Ist die Summe positiv, heißt es „${esc(KLASSEN[1])}“.</p>
    <p>${jetzt.beitrag.map((b, k) => `${NAMEN[k]}: ${komma(b, 2)}`).join(' &nbsp; ')} &nbsp; Grundwert: ${komma(netz.grund[0], 2)} &nbsp; <b>Summe: ${komma(jetzt.summe, 2)}</b></p>
    <p>Eine feste Kurve macht daraus eine Zahl zwischen 0 und 100 %. Die Summe 0 ergibt 50 %, hier sind es ${komma(jetzt.wert * 100)} % für „${esc(KLASSEN[1])}“.</p>
    <p>Im Ausschnitt steht 0 für Schwarz und 99 für Weiß. Im Suchmuster heißt minus: Hier wird Dunkles gesucht. Echte Netze zur Bilderkennung stapeln viele solcher Schichten übereinander.</p>`;
}
{
  const s = $('#sicht');
  const grenze = v => Math.max(0, Math.min(KARTE - 1, v));
  const hin = e => { const r = s.getBoundingClientRect(); bis = Infinity; geaendert(); fenster = { x: grenze(Math.round(((e.clientX - r.left) / r.width) * 32 - 3.5)), y: grenze(Math.round(((e.clientY - r.top) / r.height) * 32 - 3.5)) }; innen(); };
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
$('#fallen').onclick = e => {
  const b = e.target.closest('button');
  if (!b) return;
  const f = fallen[+b.dataset.falle];
  if (f.motiv) auflegen(f.motiv);
  else { hinlegen(f.pruefen[f.naechstes++ % f.pruefen.length]); falle = f; ansehen(); }
  warum();
};
let geantwortet = false;
let befund = null; // was das Weiterlernen gebracht hat: { falle, vor, nach }
function warum() {
  const w = $('#warum');
  befund = null;
  // Ein unverändertes Foto aus dem Satz ist keine Falle.
  if (!motiv || (!falle && motiv !== 'selbst')) { w.innerHTML = ''; return; }
  const richtig = falle ? falle.richtig : 0;
  const sagt = +(jetzt.wert > 0.5);
  const name = f => esc(f.name);
  if (!falle && !sagt) { w.innerHTML = '<div class="satz"><p>Darauf fällt sie nicht herein. Was müsstest du malen?</p></div>'; return; }
  if (falle && sagt === richtig) {
    w.innerHTML = `<div class="satz"><p>${falle.nurZeigen ? `„${esc(KLASSEN[sagt])}“ passt. Was es wirklich ist, kann sie aber nicht sagen. Sie kennt nur zwei Antworten.` : `Richtig. Diesmal fällt sie nicht herein. Klick noch einmal auf „${name(falle)}“, jedes Bild ist etwas anders.`}</p></div>`;
    return;
  }
  if (!geantwortet) {
    w.innerHTML = `<h2>Warum sagt sie „${esc(KLASSEN[sagt])}“?</h2><div class="antworten">${['Sie hat zu kurz gelernt.', 'So etwas kam in ihren Beispielen nie vor.', 'Sie ist sich ja gar nicht sicher.'].map((t, i) => `<label><input type="radio" name="warum" value="${i}"><span>${t}</span></label>`).join('')}</div><div aria-live="polite" id="antwort" class="satz"></div>`;
    $$('input', w).forEach(i => (i.onchange = () => {
      if (i.value === '1') { geantwortet = true; warum(); return; }
      $('#antwort').innerHTML = i.value === '0' ? `<p>Mehr vom Gleichen hilft nicht. Überleg, was auf ihren ${LERNEN} Fotos zu sehen war und was nicht.</p>` : '<p>Schau auf die Anzeige oben. Wie sicher gibt sie sich?</p>';
    }));
    return;
  }
  const hilfe = !falle ? '' : falle.nurZeigen ? '<p>Mehr als ihre zwei Antworten hat sie nicht.</p>' : geheilt.includes(falle) ? `<p>„${name(falle)}“ hast du ihr schon gezeigt. Alle erkennt sie trotzdem nicht.</p>`
    : `<p>Du kannst ihr helfen: Zeig ihr ${falle.anzahl} Bilder davon und sag dazu „${esc(KLASSEN[richtig])}“.</p><button type="button" class="knopf" id="helfen">${falle.anzahl} Beispiele zeigen und weiterlernen</button>`;
  w.innerHTML = `<div class="satz"><p><b>Genau.</b> Sie kennt nur „${esc(KLASSEN[0])}“ und „${esc(KLASSEN[1])}“. ${esc(satz.texte.warum)} „Das kenne ich nicht“ kann sie nicht sagen.</p></div>${hilfe}`;
  $('#helfen')?.addEventListener('click', helfen);
}
const genau = g => pruef.filter(i => marke(i) === g && +ja(X[i]) === g).length;
const menge = g => pruef.filter(i => marke(i) === g).length;
function messen(f) {
  const t = fallenbilder(f, 'pruefen', 77);
  return { falle: t.filter(x => +ja(x) === f.richtig).length, falleVon: t.length, 0: genau(0), 1: genau(1) };
}
async function helfen() {
  if (laeuft) return;
  laeuft = true;
  const f = falle;
  const vor = messen(f);
  geheilt.push(f);
  const v = vorratAlle();
  geheilt.forEach((g, n) => { const b = fallenbilder(g, 'lernen', 30 + n); for (let i = 0; i < 100; i++) { v.x.push(b[i % b.length]); v.y.push(g.richtig); } });
  const k = $('#helfen');
  k.disabled = true;
  for (let i = 0; i < 300; i++) { lernschritt(v); if (i % 5 === 0) { k.textContent = `Sie lernt … ${Math.round(i / 3)} %`; await takt(); } }
  laeuft = false;
  lauf = [];
  ansehen();
  befund = { falle: fallen.indexOf(f), vor, nach: messen(f) };
  berichten();
  geaendert();
}
function berichten() {
  const { vor, nach } = befund;
  const f = fallen[befund.falle];
  // Leiden kann vor allem die andere Gruppe: Wer lernt, öfter „Kein Riss“ zu sagen, übersieht leichter einen.
  const a = 1 - f.richtig;
  const gewinn = (nach.falle - vor.falle) / vor.falleVon;
  const g = satz.gruppen[a];
  const schlechter = nach[a] < vor[a];
  const name = esc(f.mehrzahl ?? f.name);
  const fazit = `${gewinn >= 0.3 ? `${name}: Darauf fällt sie jetzt viel seltener herein.` : gewinn > 0.1 ? `${name}: Da ist sie etwas besser geworden, mehr nicht.` : `${name}: Das hat kaum geholfen. Für ihre vier kleinen Suchmuster sieht beides fast gleich aus. Sie bräuchte ein größeres Netz und mehr Beispiele.`} ${schlechter ? `<b>Dafür ${g.mehrzahl ? `übersieht sie jetzt mehr ${esc(g.mehrzahl)}: ${menge(a) - nach[a]} statt ${menge(a) - vor[a]}` : `erkennt sie „${esc(g.name)}“ jetzt seltener: ${nach[a]} statt ${vor[a]} von ${menge(a)}`}.</b> ${esc(satz.texte.abwaegen)}` : `„${esc(g.name)}“ erkennt sie weiterhin genauso gut.`}`;
  const zeile = (t, x, y, n) => `<tr><th scope="row">${t}</th><td>${x} von ${n}</td><td><b>${y}</b> von ${n}</td></tr>`;
  $('#warum').innerHTML = `<div class="satz" role="status"><p>${fazit}</p></div><table><thead><tr><td>Richtig erkannt</td><th scope="col">vorher</th><th scope="col">jetzt</th></tr></thead><tbody>${zeile(name, vor.falle, nach.falle, vor.falleVon)}${zeile(`„${esc(KLASSEN[1])}“`, vor[1], nach[1], menge(1))}${zeile(`„${esc(KLASSEN[0])}“`, vor[0], nach[0], menge(0))}</tbody></table>`;
  if (schlechter) $('#merk-pruefen').textContent = `Nachdem sie „${f.name}“ kannte, hat sie „${g.name}“ seltener erkannt: ${nach[a]} statt ${vor[a]} von ${menge(a)}. Welcher Fehler schlimmer ist, entscheidet ein Mensch.`;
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
let stationen = [1, 2, 3, 4, 5, 6];
function leisteBauen() {
  $('#schritte').innerHTML = stationen.map(n => `<li><button type="button" data-n="${n}" title="${SCHRITT[n - 1][0]}" aria-label="${SCHRITT[n - 1][0]}"><svg viewBox="0 0 24 24" aria-hidden="true">${SCHRITT[n - 1][1]}</svg><span>${SCHRITT[n - 1][0]}</span></button></li>`).join('');
  $('nav').hidden = stationen.length < 2;
}
$('#schritte').onclick = e => { const b = e.target.closest('button'); if (b) gehen(+b.dataset.n); };
const nachbar = d => stationen[stationen.indexOf(schritt) + d];
function leiste() {
  $$('#schritte button').forEach(b => { const n = +b.dataset.n; n === schritt ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); b.classList.toggle('fertig', n < weiteste); });
  const [vor, nach] = [nachbar(-1), nachbar(1)];
  $('#zurueck').style.visibility = vor ? '' : 'hidden';
  $('#weiter').style.visibility = nach ? '' : 'hidden';
  $('#weiter').textContent = nach ? `Weiter: ${SCHRITT[nach - 1][0]}` : '';
  $('footer').hidden = stationen.length < 2;
}
let wunsch = 0; // wer während des Lernens weiterklickt, landet danach dort
async function gehen(n, still) {
  if (laeuft) { wunsch = n; return; }
  tastet = false;
  // Ohne Lernen gibt es nichts zu sehen und nichts auszutricksen. Wer vorspringt, bekommt eine KI, die richtig gelernt hat.
  if (n > 3 && (netz.takt < SCHRITTE || gelernt !== 'alle')) { $('input[value=alle]').checked = true; vonVorn(); wunsch = 0; await lernenLassen(true); n = wunsch || n; }
  wunsch = 0;
  schritt = n; weiteste = Math.max(weiteste, n);
  $$('main section').forEach(s => (s.hidden = s.id !== `s${n}`));
  const s = $(`#s${n}`);
  $('[data-buehne]', s)?.append(buehne);
  $('[data-urteil]', s)?.append(urteil);
  $('.schalter', buehne).hidden = n < 4;
  leiste();
  if (n === 2) sortierbild();
  if (n === 3) { $('#nurmeine').textContent = meine.length >= 8 ? 'Nur deine 8' : 'Nur 8 davon'; lernbild(); knoepfe(); }
  if (n === 4) { if (!buehne.classList.contains('bemalt')) muster(); const i = [...netz.gewicht].map((g, k) => g * jetzt.mittel[k]); wahl = i.indexOf(Math.max(...i)); staerkste(); }
  if (n === 5) { if (!falle) { grund = 0; naechstes(); } befund ? berichten() : warum(); }
  ansehen();
  if (!still) { scrollTo(0, 0); $('h1', s).focus({ preventScroll: true }); }
}
$('#weiter').onclick = () => { const n = nachbar(1); if (n) gehen(n); };
$('#zurueck').onclick = () => { const n = nachbar(-1); if (n) gehen(n); };
/** Alles auf Anfang, mit demselben Fotosatz */
function neu() {
  vonVorn(); meine.length = 0; geantwortet = false; befund = null; weiteste = stationen[0]; grund = 0;
  $('#spuren', buehne).checked = false;
  $$('.stapel').forEach(s => { s.classList.remove('voll'); $('div', s).innerHTML = ''; });
  $('input[value=alle]').checked = true;
  $('#merk-pruefen').textContent = 'Weniger Fehler der einen Art bedeuten oft mehr der anderen. Was schlimmer ist, entscheidet ein Mensch.';
  naechstes();
}
$('#neu').onclick = () => { neu(); gehen(stationen[0]); };
addEventListener('keydown', e => { if (schritt === 2 && !document.querySelector('dialog[open]') && !e.target.closest('input') && { ArrowLeft: 1, ArrowRight: 1 }[e.key]) sortieren(+(e.key === 'ArrowRight')); });
addEventListener('resize', () => { if (schritt === 3 && satz) lernbild(); });

/* ---------- Einen Fotosatz einsetzen ---------- */
const mischen = (l, z) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const k = Math.floor(z() * (i + 1)); [a[i], a[k]] = [a[k], a[i]]; } return a; };
export async function einsetzen(neuer, still) {
  // Erst alles laden, dann tauschen. Schlägt etwas fehl, bleibt der alte Fotosatz.
  const frisch = [];
  const holen = liste => Promise.all(liste.map(d => { const a = URL.createObjectURL(blobAus(d)); frisch.push(a); return bild(a).then(b => Object.assign(b, { adresse: a })); }));
  let g, unten, fotos;
  try {
    [g, unten, fotos] = await Promise.all([Promise.all(neuer.gruppen.map(x => holen(x.bilder))), holen(neuer.untergrund), Promise.all(neuer.fallen.map(f => (f.bilder ? holen(f.bilder) : [])))]);
  } catch { frisch.forEach(a => URL.revokeObjectURL(a)); throw new Error('Ein Bild im Fotosatz ist beschädigt.'); }
  while (laeuft) await takt();
  const alt = SAMMLUNG || [];
  SAMMLUNG = frisch;
  satz = neuer;
  KLASSEN = satz.gruppen.map(x => x.name);
  const z = zufall(3);
  const mit = (m, teil) => g[m].filter((_, i, a) => (i < a.length - zumPruefen(a.length)) === teil).map(b => [b, m]);
  // Die ersten acht sortiert man selbst, deshalb vier von jeder Gruppe.
  const [a, b] = [mit(0, true), mit(1, true)];
  const lern = [...mischen([...a.slice(0, 4), ...b.slice(0, 4)], z), ...mischen([...a.slice(4), ...b.slice(4)], z)];
  const alle = [...lern, ...mischen([...mit(0, false), ...mit(1, false)], z)];
  LERNEN = lern.length;
  bilder = alle.map(x => x[0]); marken = alle.map(x => x[1]); adressen = bilder.map(x => x.adresse);
  pruef = bilder.map((_, i) => i).slice(LERNEN);
  const roh = bilder.map(grau);
  mitte = roh.slice(0, LERNEN).reduce((s, r) => s + r.reduce((x, y) => x + y, 0) / r.length, 0) / LERNEN;
  X = roh.map(eingabe);
  grundbilder = unten.length ? unten : pruef.map(i => bilder[i]);
  fallen = satz.fallen.map((f, i) => {
    const m = f.motiv ? MOTIVE[f.motiv] : {};
    const n = Math.ceil(fotos[i].length * 0.6);
    return { name: f.name ?? m.name, mehrzahl: f.mehrzahl ?? m.mehrzahl, richtig: f.richtig ?? 0, motiv: f.motiv, nurZeigen: m.nurZeigen, lernen: fotos[i].slice(0, n), pruefen: fotos[i].slice(n), anzahl: f.motiv ? 24 : n, naechstes: 0 };
  });
  stationen = STATIONEN.map((s, i) => [s, i + 1]).filter(([s, n]) => satz.stationen.includes(s) && (n !== 5 || fallen.length)).map(x => x[1]);
  // Beschriften
  for (const e of [...$$('[data-g]'), ...$$('[data-g]', buehne), ...$$('[data-g]', urteil)]) e.textContent = KLASSEN[+e.dataset.g];
  $('#malen').textContent = satz.texte.malen;
  $('#anderes', document.contains(buehne) ? document : buehne).textContent = satz.texte.untergrund;
  $('.malhinweis', buehne).hidden = !satz.untergrund.length;
  $('#nuralle').textContent = `${LERNEN} sortierte Fotos`;
  $('#nurvertauscht').textContent = `${LERNEN}, absichtlich vertauscht`;
  $('#vonneuen').textContent = `von ${pruef.length} neuen Fotos richtig`;
  $('#merk-verantworten').textContent = satz.texte.verantworten;
  $('#satzname').textContent = satz.titel;
  $('#satzjetzt').textContent = satz.titel;
  $('#fallen').innerHTML = fallen.map((f, i) => `<button type="button" class="knopf zweit" data-falle="${i}">${esc(f.name)}</button>`).join('');
  const q = $('#quelle');
  q.textContent = satz.quelle ?? '';
  if (satz.quelleLink) q.append(' ', Object.assign(document.createElement('a'), { href: satz.quelleLink, textContent: 'Zur Quelle', rel: 'noopener' }));
  leisteBauen(); wandBauen(); neu();
  alt.forEach(x => URL.revokeObjectURL(x));
  if (!still) await gehen(stationen[0], true);
}

/* ---------- Zustand: genug, um auf einem anderen Bildschirm dasselbe zu zeigen ---------- */
let melden = null;
let uhr = 0;
let stumm = false;
export const beiAenderung = ruf => (melden = ruf);
function geaendert() { if (melden && !stumm && !uhr) uhr = setTimeout(() => { uhr = 0; melden(); }, 150); }
export const beschaeftigt = () => laeuft;
export function zustand() {
  return {
    version: 1, station: STATIONEN[schritt - 1], vorrat: $('input[name=vorrat]:checked').value, sortiert: meine.slice(), gelernt, schritte: netz.takt,
    netz: netz.teile.map(t => Array.from(t, v => +v.toFixed(5))), lauf: Array.from(lauf, v => v ?? 0),
    bild: buehne.classList.contains('bemalt') ? foto.canvas.toDataURL('image/png') : '', grund, motiv, falle: fallen.indexOf(falle), spuren: $('#spuren', buehne).checked,
    fenster: { ...fenster }, muster: wahl, aus: [...aus], geheilt: geheilt.map(f => fallen.indexOf(f)), beantwortet: geantwortet, befund
  };
}
/** Setzt einen Zustand. Alles darf fehlen: { station: 'austricksen' } genügt, dann lernt die KI vorher schnell. */
export async function zustandSetzen(w) {
  if (!w || typeof w !== 'object' || (w.version ?? 1) !== 1) throw new Error('Diesen Zustand kann „KI erleben“ nicht lesen.');
  const n = w.station === undefined ? schritt : STATIONEN.indexOf(w.station) + 1;
  if (!stationen.includes(n)) throw new Error(`Die Station „${w.station}“ gibt es in diesem Fotosatz nicht.`);
  if (w.netz && (!Array.isArray(w.netz) || w.netz.length !== 4 || w.netz.some((t, i) => !Array.isArray(t) || t.length !== netz.teile[i].length || !t.every(Number.isFinite)))) throw new Error('Die Zahlen der KI sind unvollständig.');
  while (laeuft) await takt();
  stumm = true;
  try {
    if (['alle', 'meine', 'vertauscht'].includes(w.vorrat)) $(`input[value=${w.vorrat}]`).checked = true;
    if (Array.isArray(w.sortiert) && w.sortiert.join() !== meine.join()) {
      meine.length = 0;
      $$('.stapel').forEach(s => { s.classList.remove('voll'); $('div', s).innerHTML = ''; });
      w.sortiert.slice(0, 8).forEach(m => sortieren(+!!m));
    }
    if (w.netz) {
      if (w.schritte < netz.takt) vonVorn();
      w.netz.forEach((t, i) => netz.teile[i].set(t));
      netz.takt = +w.schritte || 0;
      gelernt = String(w.gelernt ?? '');
      lauf = [];
      (w.lauf ?? []).forEach((v, i) => { if (v) lauf[i] = +v; });
      geheilt = (w.geheilt ?? []).map(i => fallen[i]).filter(Boolean);
    }
    if (w.beantwortet !== undefined) geantwortet = !!w.beantwortet;
    if (w.aus) aus = new Set(w.aus);
    if (w.spuren !== undefined) $('#spuren', buehne).checked = !!w.spuren;
    await gehen(n, true);
    if (w.bild) {
      if (!/^data:image\/png;base64,/.test(w.bild)) throw new Error('Das Bild im Zustand ist nicht lesbar.');
      const b = await bild(w.bild);
      foto.drawImage(b, 0, 0, 256, 256);
      buehne.classList.add('bemalt');
    } else if (w.bild === '' && buehne.classList.contains('bemalt') && satz.untergrund.length) { grund = Math.max(0, (w.grund || 1) - 1); naechstes(); }
    if (w.motiv !== undefined) motiv = String(w.motiv);
    if (w.falle !== undefined) falle = fallen[w.falle] ?? null;
    if (Number.isInteger(w.muster) && w.muster >= 0 && w.muster < 4) wahl = w.muster;
    if (Number.isInteger(w.fenster?.x) && Number.isInteger(w.fenster.y)) fenster = { x: Math.max(0, Math.min(KARTE - 1, w.fenster.x)), y: Math.max(0, Math.min(KARTE - 1, w.fenster.y)) };
    ansehen();
    if (n === 5) {
      warum();
      const b = w.befund;
      if (b && fallen[b.falle] && [b.vor, b.nach].every(x => ['falle', 'falleVon', 0, 1].every(k => Number.isFinite(x?.[k])))) { befund = { falle: b.falle, vor: b.vor, nach: b.nach }; berichten(); }
    }
  } finally { stumm = false; }
}

/* ---------- Start ---------- */
export const melde = text => { const m = $('#meldung'); m.textContent = text; m.hidden = !text; };
if (EINGEBETTET) {
  document.body.classList.add('eingebettet');
  $('header').hidden = true;
  (await import('./eingebettet.js')).starten({ einsetzen, zustand, zustandSetzen, beiAenderung });
} else {
  (await import('./fotos.js')).starten({ einsetzen, melde, aktuell: () => satz });
}
