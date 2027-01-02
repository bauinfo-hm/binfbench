/** Der eigene Schlüssel zur KI. Er liegt an derselben Stelle wie in der Programmierumgebung: einmal verbinden reicht für beide. */
import { ANBIETER, merken, modellFinden, type IZugang } from '../../../extensions/ki-fragen/src/anbieter.ts';
import { el, fragen, knopf } from '../oberflaeche.ts';

export { empfaenger, lesen as zugang, trennen } from '../../../extensions/ki-fragen/src/anbieter.ts';

/** Liefert 'kopieren', wenn jemand lieber ohne Schlüssel fragt. */
export async function verbinden(): Promise<'verbunden' | 'kopieren' | 'abgebrochen'> {
  const wahl = el('select'), url = el('input'), schluessel = el('input'), modell = el('input'), fehler = el('p', 'warnung'), hilfe = el('span'), link = el('a', '', 'Schlüssel holen');
  Object.entries(ANBIETER).forEach(([id, a]) => wahl.add(new Option(a.name, id)));
  Object.assign(url, { type: 'url', placeholder: 'https://…/v1' });
  Object.assign(schluessel, { type: 'password', autocomplete: 'off', spellcheck: false });
  Object.assign(link, { target: '_blank', rel: 'noopener' });
  fehler.setAttribute('role', 'alert');
  const nurAndere = [el('label', '', 'Adresse', url), el('label', '', 'Modell (leer lassen für automatische Auswahl)', modell)];
  const zeigen = () => {
    const a = ANBIETER[wahl.value];
    hilfe.textContent = `${a.hinweis} `;
    link.href = a.schluessel;
    link.hidden = !a.schluessel;
    nurAndere.forEach(x => (x.hidden = wahl.value !== 'andere'));
  };
  wahl.addEventListener('change', zeigen);
  zeigen();
  for (;;) {
    let ohne = false;
    const ja = await fragen('KI verbinden', [
      'Damit die KI hier antworten kann, braucht sie einmal deinen persönlichen Schlüssel (API-Key). Er gilt auch in der Programmierumgebung.', fehler, el('label', '', 'Anbieter', wahl), el('p', '', hilfe, link), nurAndere[0],
      el('label', '', 'Schlüssel', schluessel), nurAndere[1],
      'Der Schlüssel bleibt in diesem Browser, bis du auf „Trennen“ klickst. Verbinde dich deshalb nicht an fremden Rechnern.',
      el('p', '', knopf('Ohne Schlüssel fragen', function () {
        ohne = true;
        schluessel.closest('dialog')!.close();
      }))
    ], 'Verbinden', schluessel);
    if (ohne || ja === null) {
      return ohne ? 'kopieren' : 'abgebrochen';
    }
    const eigen = wahl.value === 'andere', neu: IZugang = { anbieter: wahl.value, url: (eigen ? url.value.trim() : ANBIETER[wahl.value].url).replace(/\/+$/, ''), schluessel: schluessel.value.trim(), modell: eigen ? modell.value.trim() : '' };
    try {
      if (!neu.schluessel || !neu.url) {
        throw new Error('Bitte fülle alle Felder aus.');
      }
      neu.modell = await modellFinden(neu);
      merken(neu);
      return 'verbunden';
    } catch (e) {
      fehler.textContent = (e as Error).message;
    }
  }
}
