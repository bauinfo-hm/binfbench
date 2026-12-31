import { kursdaten } from './kursdaten';
import type { ISchritt, PruefungsId } from './pruefungen';

export interface IThema {
  /** So steht es in der Auswahl, in den Worten der Studierenden */
  frage: string;
  pruefungen: PruefungsId[];
  /** Kommen nach den Schritten, die sich aus den Prüfungen ergeben */
  schritte: ISchritt[];
  /** Nur zeigen, wenn es diesen Befehl gibt */
  braucht?: string;
}

const SICHERN = { text: 'Dateien sichern', befehl: 'binfbench:sichern' };
const NEU_LADEN: ISchritt = {
  text: 'Speichere und lade die Seite neu. Deine Dateien bleiben, nur die Variablen in Python sind danach leer.',
  knopf: { text: 'Speichern und neu laden', befehl: 'binfbench-hilfe:neu-laden' }
};

/** Die Schritte auf der Anmeldeseite stehen in kurse.json und sind erst nach dem Start da. */
const ANMELDEN: ISchritt = {
  text: 'Melde dich beim Laden des Kurses so an:',
  get liste() {
    return Object.values(kursdaten().hinweise).find(h => h.anmelden)?.anmelden ?? [];
  }
};

export const THEMEN: Record<string, IThema> = {
  kurs: {
    frage: 'Ein Kurs oder Git-Repo lädt nicht',
    pruefungen: ['netz', 'kurs', 'anmeldung'],
    schritte: [
      { text: 'Lade den Kurs noch einmal. Auf der Startseite („Start“) steht er ganz oben.', knopf: { text: 'Start öffnen', befehl: 'launcher:create' } },
      ANMELDEN,
      { text: 'Frag im Kurs, ob es das Material auch als ZIP-Datei gibt. Die kannst du hier öffnen.', knopf: { text: 'Kursmaterial aus ZIP öffnen', befehl: 'binfbench:kurs-zip' } },
      { text: 'Bei einem eigenen Git-Repo: Öffne seine Adresse in einem privaten Fenster. Siehst du es dort nicht, ist es nicht öffentlich oder die Adresse stimmt nicht.' }
    ]
  },
  anmeldung: {
    frage: 'Die Anmeldung am LRZ-GitLab klappt nicht',
    pruefungen: ['netz', 'kurs', 'browser'],
    schritte: [
      ANMELDEN,
      { text: 'Kommt kein Anmeldefenster? Dann blockiert der Browser es. Erlaube in der Adresszeile Pop-ups für diese Seite und lade den Kurs noch einmal.' },
      { text: 'Melde dich ab und dann neu an. Das hilft, wenn eine alte Anmeldung hängt.', knopf: { text: 'Vom LRZ-GitLab abmelden', befehl: 'binfbench:gitlab-abmelden' } },
      { text: 'Funktioniert dein Passwort bei anderen Diensten der Hochschule auch nicht, hilft der Support der HM-IT.' }
    ]
  },
  python: {
    frage: 'Python startet nicht oder ist abgestürzt',
    pruefungen: ['python', 'netz', 'browser'],
    schritte: [
      { text: 'Schließ andere Tabs und Programme, die viel Speicher brauchen. Python läuft auf deinem Gerät und braucht dort Arbeitsspeicher.' },
      NEU_LADEN,
      { text: 'Stürzt Python immer an derselben Stelle ab, liegt es an dieser Zelle. Probier sie mit weniger Daten.' }
    ]
  },
  haengt: {
    frage: 'Eine Zelle rechnet und rechnet',
    pruefungen: ['python'],
    schritte: [
      { text: 'Steht unter der Zelle ein Eingabefeld? Dann wartet dein Programm auf dich.' },
      { text: 'Sieh dir die Schleifen in der Zelle an. Bei while: Welche Bedingung beendet sie, und ändert sich in der Schleife etwas an dieser Bedingung?' },
      {
        text: 'Halte Python an, indem du es neu startest. Dein Code bleibt, die Variablen sind danach leer. Führ die Zellen dann von oben aus.',
        knopf: { text: 'Python neu starten', befehl: 'notebook:restart-kernel' }
      },
      { text: 'Setz in die Schleife eine Zeile mit print(…), die den Zähler zeigt, und lass sie zuerst nur wenige Male laufen. So siehst du, was wirklich passiert.' }
    ]
  },
  pakete: {
    frage: 'Ein Paket lässt sich nicht laden',
    pruefungen: ['netz', 'pakete'],
    schritte: [
      { text: 'Installiere das Paket in einer eigenen Zelle vor dem import: pip install name. Lies die Meldung darunter, sie nennt oft eine Alternative.' },
      { text: 'Manche Pakete heißen beim Installieren anders als beim import, zum Beispiel scikit-learn und sklearn. Such den Namen auf der Seite des Pakets.', links: [{ text: 'Pakete suchen auf pypi.org', url: 'https://pypi.org/' }] },
      { text: 'Einige Pakete laufen nicht im Browser, zum Beispiel torch, streamlit und pygame. Frag im Kurs nach einer Alternative.' }
    ]
  },
  dateien: {
    frage: 'Dateien fehlen oder werden nicht gespeichert',
    pruefungen: ['speicher', 'browser'],
    schritte: [
      { text: 'Bist du am selben Gerät und im selben Browser wie beim letzten Mal? Deine Dateien liegen nur dort. Schau links in der Dateiliste auch in die Ordner darüber.' },
      { text: 'Hast du eine Sicherung? Dann hol deine Dateien daraus zurück.', knopf: { text: 'Sicherung laden', befehl: 'binfbench:laden' } },
      { text: 'Hattest du einen Ordner auf deinem Rechner verbunden, liegen die Dateien auch dort. Verbinde ihn wieder.', knopf: { text: 'Ordner verbinden', befehl: 'binfbench:ordner' } },
      { text: 'Damit das nicht noch einmal passiert, sichere deine Dateien am Ende jeder Übung.', knopf: SICHERN }
    ]
  },
  speicher: {
    frage: 'Der Speicher ist voll',
    pruefungen: ['speicher'],
    schritte: [
      { text: 'Sichere deine Dateien und lösch danach links in der Dateiliste, was du nicht mehr brauchst.', knopf: SICHERN },
      { text: 'Meldet Python zu wenig Arbeitsspeicher, starte es neu und arbeite mit einem kleineren Teil der Daten.', knopf: { text: 'Python neu starten', befehl: 'notebook:restart-kernel' } }
    ]
  },
  sql: {
    frage: 'SQL oder eine Datenbank macht Probleme',
    pruefungen: ['speicher'],
    schritte: [
      { text: 'Prüf oben rechts in der SQL-Datei, ob die richtige Datenbank ausgewählt ist. Links siehst du, welche Tabellen sie enthält.' },
      { text: 'Führ die Anweisungen einzeln aus, von oben nach unten: Cursor in die Anweisung, dann Umschalt+Enter. So siehst du, welche nicht stimmt.' },
      { text: 'Ist die Datenbank gesperrt oder zeigt alte Werte? In Python musst du Änderungen mit commit() abschließen und die Verbindung mit close() schließen.' },
      { text: 'Lässt sich die Datei gar nicht öffnen, ist sie vielleicht beschädigt oder keine SQLite-Datenbank. Nimm eine frühere Fassung oder leg sie neu an.' }
    ]
  },
  ki: {
    frage: '„KI fragen“ antwortet nicht',
    pruefungen: ['netz', 'ki'],
    schritte: [
      { text: 'Fang ein neues Gespräch an und frag kürzer. Sehr lange Gespräche lehnen manche Anbieter ab.', knopf: { text: '„KI fragen“ öffnen', befehl: 'binfbench-ki:fragen' } },
      { text: 'Beim Verbinden gibt es den Weg „Ohne Schlüssel fragen“. Damit stellst du deine Frage in einem anderen Tab.' }
    ]
  },
  onedrive: {
    frage: 'Die Sicherung im OneDrive klappt nicht',
    braucht: 'binfbench:onedrive',
    pruefungen: ['netz', 'onedrive', 'speicher'],
    schritte: [
      { text: 'Nimm dein HM-Konto und kein privates Microsoft-Konto. Verbinde dann neu.', knopf: { text: 'OneDrive öffnen', befehl: 'binfbench:onedrive' } },
      { text: 'Kommt kein Anmeldefenster, erlaube in der Adresszeile Pop-ups für diese Seite.' },
      { text: 'Lade zur Sicherheit eine ZIP-Datei herunter, bis es wieder geht.', knopf: SICHERN }
    ]
  },
  internet: {
    frage: 'Etwas lädt nicht oder ist langsam',
    pruefungen: ['netz', 'browser', 'python', 'pakete'],
    schritte: [
      NEU_LADEN,
      { text: 'Schalte Werbeblocker oder andere Erweiterungen für diese Seite probeweise aus.' },
      { text: 'Probier einen anderen aktuellen Browser. Nimm deine Dateien vorher mit „Sichern“ mit, denn jeder Browser hat seinen eigenen Speicher.', knopf: SICHERN }
    ]
  }
};
