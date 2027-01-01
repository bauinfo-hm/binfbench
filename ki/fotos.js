/** Welcher Fotosatz gilt: das Beispiel, eine Datei oder ein Link mit ?satz=ADRESSE */
import { lesen } from './satz.js';

const $ = s => document.querySelector(s);
const MERKER = 'binfbench-dozent'; // derselbe Schalter wie in der Programmierumgebung, siehe extensions/lektion/src/dozent.ts
const GRENZE = 20e6;

export async function starten({ einsetzen, melde, aktuell }) {
  const fenster = $('#satzfenster');
  const angaben = new URLSearchParams(location.search);
  let dozent = ''; // gilt auch dort, wo der Browser nichts speichern darf
  const merken = w => {
    if (w !== undefined) dozent = w;
    try { if (w !== undefined) { w ? localStorage.setItem(MERKER, w) : localStorage.removeItem(MERKER); } return localStorage.getItem(MERKER); } catch { return dozent; }
  };
  if (angaben.get('modus') === 'dozent') merken('an');

  const beispiel = async () => {
    const a = await fetch('beispiele/risse.json');
    if (!a.ok) throw new Error('Das Beispiel ließ sich nicht laden. Prüf deine Internetverbindung und lade die Seite neu.');
    await einsetzen(lesen(await a.text()));
  };
  const versuch = async tun => {
    melde('');
    try { await tun(); fenster.close(); } catch (f) { console.warn(f); fenster.close(); melde(f instanceof TypeError ? 'Die Fotos ließen sich nicht laden. Prüf deine Internetverbindung.' : f.message); }
  };
  const lehrende = () => {
    const an = merken() === 'an';
    $('#satzlehrende').innerHTML = an
      ? '<h3>Für Lehrende</h3><div class="reihe"><button type="button" class="knopf zweit" data-neu>Eigenen Fotosatz anlegen</button><button type="button" class="knopf zweit" data-aendern>Diesen Fotosatz ändern</button></div><button type="button" class="still" data-modus>Dozentenmodus ausschalten</button>'
      : '<button type="button" class="still" data-modus>Dozentenmodus einschalten</button>';
  };
  $('#satzlehrende').onclick = async e => {
    const b = e.target.closest('button');
    if (!b) return;
    if ('modus' in b.dataset) { merken(merken() === 'an' ? '' : 'an'); lehrende(); $('#satzlehrende button').focus(); return; }
    fenster.close();
    (await import('./erstellen.js')).oeffnen('aendern' in b.dataset ? aktuell() : null, einsetzen);
  };
  $('#satzknopf').onclick = () => { lehrende(); fenster.showModal(); };
  fenster.querySelector('[data-zu]').onclick = () => fenster.close();
  $('#satzbeispiel').onclick = () => versuch(beispiel);
  const datei = d => versuch(async () => {
    if (d.size > GRENZE) throw new Error('Diese Datei ist zu groß für einen Fotosatz.');
    await einsetzen(lesen(await d.text()));
  });
  $('#satzdatei').onchange = e => { const d = e.target.files[0]; e.target.value = ''; if (d) datei(d); };
  // Eine Datei darf man auch einfach ins Fenster ziehen.
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); const d = e.dataTransfer.files[0]; if (d?.name.endsWith('.json') && !document.querySelector('dialog[open]')) datei(d); });

  const adresse = angaben.get('satz');
  try {
    await beispiel();
  } catch (f) { melde(f instanceof TypeError ? 'Das Beispiel ließ sich nicht laden. Prüf deine Internetverbindung und lade die Seite neu.' : f.message); }
  if (adresse) {
    let ziel;
    try { ziel = new URL(adresse, location.href); } catch { /* unten gemeldet */ }
    if (!ziel || !(ziel.protocol === 'https:' || ziel.origin === location.origin)) { melde('Der Link zum Fotosatz stimmt nicht.'); return; }
    const m = $('#meldung');
    m.hidden = false;
    m.textContent = `Dieser Link lädt Fotos von ${ziel.host}. `;
    const ja = Object.assign(document.createElement('button'), { type: 'button', className: 'knopf', textContent: 'Fotos laden' });
    ja.onclick = () => versuch(async () => {
      const a = await fetch(ziel, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!a.ok) throw new Error(`Unter dieser Adresse liegt kein Fotosatz (${a.status}).`);
      await einsetzen(lesen(await a.text()));
    });
    m.append(ja);
  }
}
