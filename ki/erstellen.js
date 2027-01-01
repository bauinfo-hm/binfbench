/** Lehrende stellen einen eigenen Fotosatz zusammen: Bilder, Namen, Fallen und Texte. Alles bleibt auf dem Gerät. */
import { MOTIVE } from './motive.js';
import { HOECHSTENS, MINDESTENS, STATIONEN, TEXTE, lesen, schreiben } from './satz.js';

const esc = t => String(t ?? '').replace(/[&<>"']/g, z => `&#${z.charCodeAt(0)};`);
const NAMEN = { malen: 'Malen', zeigen: 'Zeigen', lernen: 'Lernen', hineinschauen: 'Hineinschauen', austricksen: 'Austricksen', mitnehmen: 'Mitnehmen' };
const fenster = document.querySelector('#erstellen');
let s = null;
let geaendert = false;
addEventListener('beforeunload', e => { if (geaendert) e.preventDefault(); });

/** Schneidet die Mitte quadratisch aus und verkleinert, damit die Datei klein bleibt. */
async function verkleinern(datei, seite) {
  const url = URL.createObjectURL(datei);
  try {
    const b = await new Promise((ja, nein) => { const i = new Image(); i.onload = () => ja(i); i.onerror = nein; i.src = url; });
    const k = Math.min(b.width, b.height);
    const c = Object.assign(document.createElement('canvas'), { width: seite, height: seite });
    const t = c.getContext('2d');
    t.imageSmoothingQuality = 'high';
    t.fillStyle = '#fff';
    t.fillRect(0, 0, seite, seite);
    t.drawImage(b, (b.width - k) / 2, (b.height - k) / 2, k, k, 0, 0, seite, seite);
    return c.toDataURL('image/jpeg', 0.75);
  } finally { URL.revokeObjectURL(url); }
}

const ablage = (ort, liste, hinweis) => `<div class="ablage" data-ort="${ort}">
  <label class="knopf zweit">Bilder hinzufügen …<input type="file" accept="image/*" multiple></label> <span class="leise">oder hierher ziehen. ${hinweis}</span>
  <div class="vorschau">${liste.map((b, i) => `<button type="button" data-weg="${i}" title="Dieses Bild entfernen" aria-label="Bild ${i + 1} entfernen" style="background-image:url(&quot;${esc(b)}&quot;)"></button>`).join('')}</div></div>`;
const feld = (pfad, name, wert, mehr = '') => `<label class="feld"><span>${name}</span><input type="text" data-feld="${pfad}" value="${esc(wert)}" ${mehr}></label>`;

function zaehlung(g) {
  const n = g.bilder.length;
  return n < MINDESTENS ? `${n} Bilder, es fehlen noch ${MINDESTENS - n}` : `${n} Bilder${n < 40 ? ', mit 40 oder mehr lernt sie verlässlicher' : ''}`;
}
function zeichnen() {
  const offen = new Set([...fenster.querySelectorAll('details[open]')].map(d => d.dataset.d));
  const oben = fenster.scrollTop;
  fenster.innerHTML = `<h2 id="erstelltitel">Fotosatz</h2>
  <p>Zwei Gruppen von Bildern, die man am Muster unterscheiden kann: Linien, Flecken, Kanten, Textur. Farben sieht diese KI nicht.</p>
  ${feld('titel', 'Titel', s.titel, 'maxlength="80" placeholder="z. B. Abplatzungen am Beton"')}
  <div class="gruppen">${s.gruppen.map((g, i) => `<section class="${i ? 'ja' : 'nein'}"><h3>${i ? 'Gruppe, die gesucht wird' : 'Gruppe ohne das Gesuchte'}</h3>
    ${feld(`gruppen.${i}.name`, 'Name', g.name, `maxlength="30" placeholder="${i ? 'z. B. Abplatzung' : 'z. B. In Ordnung'}"`)}${feld(`gruppen.${i}.mehrzahl`, 'Mehrzahl', g.mehrzahl, `maxlength="40" placeholder="${i ? 'z. B. Abplatzungen' : 'z. B. heile Stellen'}"`)}
    ${ablage(`gruppen.${i}`, g.bilder, zaehlung(g))}</section>`).join('')}</div>
  <h3>Fallen zum Austricksen</h3>
  <p class="leise">Dinge, die man leicht verwechselt und die in beiden Gruppen fehlen.</p>
  ${s.fallen.map((f, i) => `<section class="falle">${f.motiv
    ? `<p><b>${esc(MOTIVE[f.motiv].name)}</b>, wird auf die Bilder gezeichnet</p>`
    : `<div class="gruppen">${feld(`fallen.${i}.name`, 'Name', f.name, 'maxlength="30" placeholder="z. B. Moos"')}${feld(`fallen.${i}.mehrzahl`, 'Mehrzahl', f.mehrzahl, 'maxlength="40"')}</div>${ablage(`fallen.${i}`, f.bilder, `${f.bilder.length} Bilder, nötig sind 5`)}`}
    <label class="feld"><span>Gehört eigentlich zu</span><select data-feld="fallen.${i}.richtig">${s.gruppen.map((g, k) => `<option value="${k}" ${(f.richtig ?? 0) === k ? 'selected' : ''}>${esc(g.name || `Gruppe ${k + 1}`)}</option>`).join('')}</select></label>
    <button type="button" class="still" data-falleweg="${i}">Falle entfernen</button></section>`).join('')}
  <div class="reihe"><button type="button" class="knopf zweit" data-falleneu="">Falle mit eigenen Bildern</button>${Object.entries(MOTIVE).filter(([k]) => !s.fallen.some(f => f.motiv === k) && k !== 'riss').map(([k, m]) => `<button type="button" class="knopf zweit" data-falleneu="${k}">${m.name} zeichnen</button>`).join('')}</div>
  <details data-d="stationen"><summary>Welche Stationen sollen vorkommen?</summary><div class="reihe">${STATIONEN.map(n => `<label class="schalter"><input type="checkbox" data-station="${n}" ${s.stationen.includes(n) ? 'checked' : ''}><span>${NAMEN[n]}</span></label>`).join('')}</div></details>
  <details data-d="texte"><summary>Texte und Bilder zum Bemalen</summary>
    ${Object.entries(TEXTE).map(([k, t]) => feld(`texte.${k}`, t.name, s.texte[k] === t.vorgabe ? '' : s.texte[k], `maxlength="400" placeholder="${esc(t.vorgabe)}"`)).join('')}
    <h3>Leere Flächen zum Bemalen</h3>${ablage('untergrund', s.untergrund, 'Ohne sie erscheinen im ersten Schritt Fotos aus beiden Gruppen.')}</details>
  ${feld('quelle', 'Woher stammen die Bilder?', s.quelle, 'placeholder="z. B. eigene Fotos, oder Name und Lizenz"')}
  <p class="leise">Nimm nur Bilder, die du weitergeben darfst, und keine, auf denen Menschen zu erkennen sind. Die Bilder stecken in der Datei und werden nirgends hochgeladen.</p>
  <p class="satz" id="erstellmeldung" role="alert"></p>
  <div class="reihe ende"><button type="button" class="knopf zweit" data-tun="zu">Schließen</button><button type="button" class="knopf zweit" data-tun="probe">Ausprobieren</button><button type="button" class="knopf" data-tun="speichern">Speichern</button></div>`;
  fenster.querySelectorAll('details').forEach(d => (d.open = offen.has(d.dataset.d)));
  fenster.scrollTop = oben;
}
const ziel = pfad => pfad.split('.').reduce((o, k) => o[k], s);
const sage = text => (fenster.querySelector('#erstellmeldung').textContent = text);

async function dazu(ort, dateien) {
  const liste = ort === 'untergrund' ? s.untergrund : ziel(ort).bilder;
  const bilder = [...dateien].filter(d => d.type.startsWith('image/'));
  let kaputt = 0;
  sage(`${bilder.length} Bilder werden verkleinert …`);
  for (const d of bilder.slice(0, HOECHSTENS - liste.length)) {
    try { liste.push(await verkleinern(d, ort === 'untergrund' ? 256 : 128)); } catch { kaputt++; }
  }
  geaendert = true;
  zeichnen();
  const zuviel = bilder.length > HOECHSTENS ? `Mehr als ${HOECHSTENS} Bilder gehen nicht, der Rest fehlt. ` : '';
  sage(zuviel + (kaputt ? `${kaputt} Bilder kann dieser Browser nicht öffnen. HEIC-Fotos vom iPhone vorher als JPEG speichern.` : ''));
}
function geprueft() {
  const text = schreiben(s);
  lesen(text); // meldet verständlich, was fehlt
  return text;
}

export function oeffnen(vorlage, einsetzen) {
  s = vorlage ? structuredClone(vorlage) : lesenLeer();
  geaendert &&= Boolean(vorlage); // Ausprobiert ist noch nicht gespeichert
  zeichnen();
  fenster.showModal();
  fenster.scrollTop = 0;
  fenster.oninput = e => {
    const { feld: f, station } = e.target.dataset;
    if (!f && !station) return;
    geaendert = true;
    if (station) { s.stationen = STATIONEN.filter(n => fenster.querySelector(`[data-station=${n}]`).checked); return; }
    const teile = f.split('.');
    const letztes = teile.pop();
    (teile.length ? ziel(teile.join('.')) : s)[letztes] = letztes === 'richtig' ? +e.target.value : e.target.value;
  };
  fenster.onchange = e => {
    if (e.target.type === 'file') dazu(e.target.closest('[data-ort]').dataset.ort, e.target.files);
    else if (e.target.dataset.feld?.startsWith('gruppen')) fenster.querySelectorAll('select').forEach(x => [...x.options].forEach((o, i) => (o.textContent = s.gruppen[i].name || `Gruppe ${i + 1}`)));
  };
  fenster.ondrop = e => { e.preventDefault(); e.stopPropagation(); const o = e.target.closest('[data-ort]'); if (o) dazu(o.dataset.ort, e.dataTransfer.files); };
  const zu = () => {
    if (geaendert && !fenster.dataset.sicher) { fenster.dataset.sicher = 1; sage('Du hast noch nicht gespeichert. Klick noch einmal auf „Schließen“, wenn die Änderungen weg dürfen.'); return; }
    delete fenster.dataset.sicher; geaendert = false; fenster.close();
  };
  fenster.oncancel = e => { e.preventDefault(); zu(); };
  fenster.onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.tun !== 'zu') delete fenster.dataset.sicher;
    if (d.weg !== undefined) { const ort = b.closest('[data-ort]').dataset.ort; (ort === 'untergrund' ? s.untergrund : ziel(ort).bilder).splice(+d.weg, 1); geaendert = true; zeichnen(); }
    if (d.falleweg !== undefined) { s.fallen.splice(+d.falleweg, 1); geaendert = true; zeichnen(); }
    if (d.falleneu !== undefined) { s.fallen.push(d.falleneu ? { motiv: d.falleneu } : { name: '', bilder: [] }); geaendert = true; zeichnen(); }
    if (d.tun === 'zu') zu();
    if (d.tun === 'probe' || d.tun === 'speichern') {
      let text;
      try { text = geprueft(); } catch (f) { sage(f.message); return; }
      if (d.tun === 'speichern') {
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `${s.titel.trim().replace(/[^\p{L}\p{N}]+/gu, '_')}.json` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        geaendert = false;
        sage('Gespeichert. Stell die Datei in Moodle, Studierende öffnen sie hier unter „Fotos“.');
      } else {
        try { await einsetzen(lesen(text)); } catch (f) { sage(f.message); return; }
        fenster.close();
      }
    }
  };
  // Nach dem Ausprobieren geht es mit demselben Entwurf weiter: „Diesen Fotosatz ändern“.
}
const lesenLeer = () => ({
  titel: '', gruppen: [{ name: '', bilder: [] }, { name: '', bilder: [] }], untergrund: [], fallen: [], stationen: STATIONEN.slice(), texte: Object.fromEntries(Object.entries(TEXTE).map(([k, t]) => [k, t.vorgabe])), quelle: ''
});
