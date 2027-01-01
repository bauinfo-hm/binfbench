import { Dialog, showDialog } from '@jupyterlab/apputils';
import { PageConfig, URLExt } from '@jupyterlab/coreutils';
import { Widget } from '@lumino/widgets';
import { unzipSync } from 'fflate';

import type { Bytes } from './dateien';
import { AnmeldungNoetig } from './gitlab';
import { anfragen, bauen, inhalt } from './netz';

/**
 * Kurse, die verschlüsselt auf der Seite liegen (kurse/<id>.binf). Den Schlüssel bringt der Link in Moodle hinter
 * dem „#“ mit, diesen Teil schickt der Browser an keinen Server. Verschlüsselt wird auf kurspaket.html.
 * Aufbau der Datei: „BINF1“, 12 Byte Zufall, dann das ZIP mit AES-256-GCM.
 */
const KENNUNG = 'BINF1';
const KOPF = KENNUNG.length + 12;
export const SCHLUESSEL = 'binfbench-schluessel';
const MUSTER = /[#&]schluessel=([\w-]{43})(?![\w-])/;

const alle = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SCHLUESSEL) ?? '{}');
  } catch {
    return {};
  }
};
function merken(id: string, schluessel: string | null): void {
  const { [id]: _, ...rest } = alle();
  localStorage.setItem(SCHLUESSEL, JSON.stringify(schluessel ? { ...rest, [id]: schluessel } : rest));
}

/** Übernimmt den Schlüssel aus der Adresse und nimmt ihn dort heraus, damit er in keinem Bildschirmfoto landet. */
export function ausAdresse(): void {
  const schluessel = location.hash.match(MUSTER)?.[1];
  const id = new URLSearchParams(location.search).get('kurs');
  if (schluessel && id) {
    merken(id, schluessel);
    history.replaceState(history.state, '', location.pathname + location.search);
  }
}
/** Dieselbe Adresse mit Schlüssel, für einen Tab außerhalb von Moodle. Eingebettet ist der Speicher ein anderer. */
export function adresseMitSchluessel(): string {
  const id = new URLSearchParams(location.search).get('kurs');
  const schluessel = id ? alle()[id] : null;
  return schluessel ? `${location.href.split('#')[0]}#schluessel=${schluessel}` : location.href;
}

/** Der Kurs braucht den Link aus Moodle, weil dieser Browser den Schlüssel nicht oder nicht mehr kennt. */
export class LinkNoetig extends AnmeldungNoetig {
  constructor(readonly id: string, readonly name: string, readonly veraltet = false) {
    super(location.host, `Dafür brauchst du den Link zu „${name}“ aus Moodle.`);
  }
  override async loesen(): Promise<boolean> {
    let fehler = this.veraltet ? 'Der bisherige Link gilt nicht mehr. ' : '';
    for (;;) {
      const node = bauen([
        `${fehler}Diesen Kurs öffnest du über den Link in Moodle. Klick dort einmal darauf, danach kennt dieser Browser den Kurs.`,
        'Oder kopiere den Link in Moodle und füge ihn hier ein:'
      ]);
      const feld = document.createElement('input');
      feld.type = 'url';
      feld.className = 'jp-mod-styled';
      feld.setAttribute('aria-label', 'Link aus Moodle');
      node.append(feld);
      const antwort = await showDialog({
        title: `${this.name} öffnen`,
        body: new Widget({ node }),
        focusNodeSelector: 'input',
        buttons: [Dialog.cancelButton({ label: 'Schließen' }), Dialog.okButton({ label: 'Öffnen' })]
      });
      if (!antwort.button.accept) {
        return false;
      }
      const schluessel = feld.value.match(MUSTER)?.[1];
      if (schluessel) {
        merken(this.id, schluessel);
        return true;
      }
      fehler = 'Das war nicht der ganze Link. ';
    }
  }
}

export interface IPaket {
  kennung: string;
  liste: { pfad: string; groesse: number }[];
  daten(pfad: string): Bytes;
}

async function holen(id: string, name: string): Promise<IPaket> {
  const schluessel = alle()[id];
  if (!schluessel) {
    throw new LinkNoetig(id, name);
  }
  const antwort = await anfragen(new URL(URLExt.join(PageConfig.getBaseUrl(), 'kurse', `${id}.binf`), location.href).href, { cache: 'no-cache' });
  if (!antwort.ok) {
    throw new Error(`Das Material zu „${name}“ lässt sich gerade nicht laden (Fehler ${antwort.status}).`);
  }
  const datei = await inhalt(antwort);
  if (new TextDecoder().decode(datei.slice(0, KENNUNG.length)) !== KENNUNG) {
    throw new Error(`Das Material zu „${name}“ ist beschädigt. Sag bitte im Kurs Bescheid.`);
  }
  const zufall = datei.slice(KENNUNG.length, KOPF);
  let zip: Bytes;
  try {
    const roh = Uint8Array.from(atob(schluessel.replace(/-/g, '+').replace(/_/g, '/')), z => z.charCodeAt(0));
    const key = await crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['decrypt']);
    zip = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: zufall }, key, datei.slice(KOPF)));
  } catch {
    merken(id, null);
    throw new LinkNoetig(id, name, true);
  }
  const liste: { pfad: string; groesse: number }[] = [];
  unzipSync(zip, { filter: f => (liste.push({ pfad: f.name, groesse: f.originalSize }), false) });
  const huelle = liste[0]?.pfad.split('/')[0] + '/';
  const schnitt = liste.every(e => e.pfad.startsWith(huelle)) ? huelle.length : 0;
  let entpackt: Record<string, Bytes> | null = null;
  return {
    // Jedes Verschlüsseln nimmt neuen Zufall. Gleiche Kennung heißt deshalb: nichts Neues.
    kennung: `paket-${[...zufall].map(b => b.toString(16).padStart(2, '0')).join('')}`,
    liste: liste
      .filter(({ pfad }) => !pfad.endsWith('/') && !pfad.startsWith('__MACOSX/') && !pfad.split('/').includes('..'))
      .map(e => ({ ...e, pfad: e.pfad.slice(schnitt) })),
    daten: pfad => {
      entpackt ??= unzipSync(zip) as Record<string, Bytes>;
      const daten = entpackt[huelle.slice(0, schnitt) + pfad];
      if (!daten) {
        throw new Error(`Die Datei „${pfad}“ gibt es in „${name}“ nicht.`);
      }
      return daten;
    }
  };
}

let zuletzt: { id: string; zeit: number; paket: Promise<IPaket> } | null = null;
/** Holt das Material. Mehrere Dateien hintereinander teilen sich einen Abruf. */
export function paketHolen(id: string, name: string, frisch = false): Promise<IPaket> {
  if (frisch || zuletzt?.id !== id || Date.now() - zuletzt.zeit > 60_000) {
    const neu = { id, zeit: Date.now(), paket: holen(id, name) };
    zuletzt = neu;
    const weg = () => {
      zuletzt = zuletzt === neu ? null : zuletzt;
    };
    neu.paket.catch(weg);
    setTimeout(weg, 60_000); // entpackt sind das schnell 100 MB Arbeitsspeicher
  }
  return zuletzt!.paket;
}

let kurse: Record<string, { id: string; name: string }> = {};
/** Repos, deren Material verschlüsselt auf der Seite liegt */
export function paketeSetzen(neu: Record<string, { id: string; name: string }>): void {
  kurse = neu;
}
export const paketZu = (url: string): { id: string; name: string } | undefined => kurse[url.toLowerCase()];
