/**
 * Erklärt Fehlermeldungen von Python. Die Texte sagen, was die Meldung bedeutet und wo man nachsehen kann.
 * Was genau im Code zu ändern ist, sagen sie bewusst nicht: Das sollen Studierende selbst herausfinden.
 */
export interface IErklaerung {
  /** Was die Meldung bedeutet */
  heisst: string;
  /** Hinweise zum Selbstfinden, vom allgemeinen zum genaueren. Sie erscheinen einzeln. */
  tipps: string[];
  /** Thema der Fehlersuche, wenn die Ursache nicht im Code liegt */
  thema?: string;
}

type Regel = [arten: RegExp, meldung: RegExp, erklaerung: (t: RegExpMatchArray) => IErklaerung];

const TYPEN: Record<string, string> = {
  int: 'eine ganze Zahl', float: 'eine Kommazahl', str: 'ein Text', list: 'eine Liste', dict: 'ein Dictionary', tuple: 'ein Tupel',
  NoneType: 'None, also „kein Wert“', bool: 'ein Wahrheitswert', function: 'eine Funktion', method: 'eine Methode',
  builtin_function_or_method: 'eine eingebaute Funktion', set: 'eine Menge', range: 'ein Zahlenbereich', module: 'ein Modul'
};
const typ = (name: string) => TYPEN[name] ?? `ein Objekt vom Typ ${name}`;

const REGELN: Regel[] = [
  // ---- Schreibfehler: Python hat noch gar nicht angefangen -------------------------------
  [/^_IncompleteInputError$/, /./, () => ({
    heisst: 'Der Code hört mittendrin auf. Meistens fehlt eine schließende Klammer.',
    tipps: ['Zähl in der letzten Zeile die Klammern: Gibt es zu jeder öffnenden eine schließende?', 'Endet die Zelle mit einem Doppelpunkt? Dann fehlt die eingerückte Zeile darunter.']
  })],
  [/^SyntaxError$/, /'(.)' was never closed/, t => ({
    heisst: `Eine Klammer „${t[1]}“ wird geöffnet, aber nie geschlossen.`,
    tipps: ['Klick direkt hinter die Klammer. Der Editor hebt das passende Gegenstück hervor, wenn es eins gibt.', 'Zähl bei verschachtelten Klammern von innen nach außen: Gibt es zu jeder öffnenden eine schließende?']
  })],
  [/^SyntaxError$/, /unmatched '(.)'|closing parenthesis '(.)' does not match/, t => ({
    heisst: `Die schließende Klammer „${t[1] ?? t[2]}“ passt zu keiner geöffneten.`,
    tipps: ['Entweder steht sie zu viel da, oder weiter vorn fehlt die öffnende.', 'Achte auf die Art der Klammer: ( ), [ ] und { } gehören jeweils zusammen.']
  })],
  [/^SyntaxError$/, /unterminated (triple-quoted )?(f-)?string/, () => ({
    heisst: 'Ein Text beginnt mit einem Anführungszeichen, hört aber nicht mit einem auf.',
    tipps: ['Sieh dir die Farben im Editor an: Ab wo ist alles wie Text eingefärbt?', 'Am Anfang und am Ende eines Textes muss dasselbe Zeichen stehen, also zweimal " oder zweimal \'.']
  })],
  [/^SyntaxError$/, /expected ':'/, () => ({
    heisst: 'Hier fehlt ein Doppelpunkt.',
    tipps: ['Welche Zeilen enden in Python immer mit einem Doppelpunkt? Denk an if, else, for, while und def.']
  })],
  [/^SyntaxError$/, /invalid syntax\. Maybe you meant '=='/, () => ({
    heisst: 'Hier steht ein einfaches Gleichheitszeichen, wo Python einen Vergleich erwartet.',
    tipps: ['Überleg, was du willst: einen Wert speichern oder zwei Werte vergleichen? Dafür gibt es in Python verschiedene Zeichen.']
  })],
  [/^SyntaxError$/, /forgot a comma/, () => ({
    heisst: 'Zwei Dinge stehen nebeneinander, und Python weiß nicht, wie sie zusammengehören. Oft fehlt ein Komma.',
    tipps: ['Lies die markierte Stelle Wort für Wort. Was müsste zwischen den Werten stehen?', 'Bei Zahlen: Python schreibt Kommazahlen mit Punkt, also 2.5.']
  })],
  [/^SyntaxError$/, /cannot assign to/, () => ({
    heisst: 'Links vom Gleichheitszeichen steht etwas, das keinen Wert speichern kann.',
    tipps: ['Links steht immer der Name der Variablen, rechts der Wert.', 'Steht links vielleicht eine Rechnung, eine Zahl oder ein Text?']
  })],
  [/^SyntaxError$/, /leading zeros/, () => ({ heisst: 'Eine Zahl beginnt mit einer Null davor.', tipps: ['Schreib Zahlen ohne führende Nullen. Soll es eine Kennung wie eine Postleitzahl sein, ist es ein Text.'] })],
  [/^SyntaxError$/, /invalid decimal literal/, () => ({
    heisst: 'Hier gehen eine Zahl und Buchstaben ineinander über.',
    tipps: ['Namen von Variablen dürfen nicht mit einer Ziffer beginnen.', 'Einheiten wie m oder kN gehören nicht direkt an die Zahl.']
  })],
  [/^SyntaxError$/, /invalid (non-printable )?character/, () => ({
    heisst: 'Hier steht ein Zeichen, das Python im Code nicht kennt.',
    tipps: ['Hast du die Stelle aus einem PDF oder einer Webseite kopiert? Dann sehen Anführungszeichen oder Striche oft nur richtig aus. Tipp sie neu ein.']
  })],
  [/^SyntaxError$/, /'(return|await|break|continue)'.*outside|outside (function|loop)/, () => ({
    heisst: 'Dieser Befehl steht an einer Stelle, an der er nichts bewirken kann.',
    tipps: ['return gehört in eine Funktion, break und continue gehören in eine Schleife.', 'Prüf die Einrückung: Steht die Zeile wirklich innerhalb der Funktion oder Schleife?']
  })],
  [/^IndentationError$/, /expected an indented block/, () => ({
    heisst: 'Nach der Zeile mit dem Doppelpunkt muss mindestens eine eingerückte Zeile folgen.',
    tipps: ['Welche Zeilen sollen zu dieser Bedingung, Schleife oder Funktion gehören?', 'Eingerückt wird mit der Tabulatortaste oder vier Leerzeichen.']
  })],
  [/^IndentationError$/, /unexpected indent/, () => ({
    heisst: 'Diese Zeile ist weiter eingerückt, als Python es hier erwartet.',
    tipps: ['Vergleiche den linken Rand mit der Zeile darüber. Zeilen, die zusammengehören, beginnen an derselben Stelle.']
  })],
  [/^(IndentationError|TabError)$/, /./, () => ({
    heisst: 'Die Einrückungen passen nicht zusammen.',
    tipps: ['Vergleiche den linken Rand der Zeilen. Was zusammengehört, muss genau gleich weit eingerückt sein.', 'Markiere die Zeilen und rück sie mit Umschalt+Tab ganz nach links, dann mit Tab neu ein.']
  })],
  [/^SyntaxError$/, /./, () => ({
    heisst: 'Python versteht diese Zeile nicht. Bis das behoben ist, läuft die ganze Zelle nicht.',
    tipps: ['Sieh dir auch die Zeile darüber an. Oft fehlt dort eine Klammer, ein Komma oder ein Doppelpunkt.', 'Nimm Teile der Zeile mit # am Anfang heraus und führ die Zelle wieder aus. So findest du den Teil, der stört.']
  })],

  // ---- Namen ----------------------------------------------------------------------------
  [/^NameError$/, /name '(.+?)' is not defined/, t => ({
    heisst: `Python kennt den Namen „${t[1]}“ nicht.`,
    tipps: [
      `Wo im Notebook bekommt „${t[1]}“ einen Wert? Ist diese Zelle seit dem letzten Start von Python schon gelaufen?`,
      'Vergleiche die Schreibweise Buchstabe für Buchstabe. Groß- und Kleinschreibung zählt.',
      'Unter „Variablen“ siehst du alle Namen, die Python gerade kennt. Soll es ein Text sein, fehlen die Anführungszeichen.'
    ]
  })],
  [/^UnboundLocalError$/, /variable '(.+?)'/, t => ({
    heisst: `Die Funktion benutzt „${t[1]}“, bevor die Variable in der Funktion einen Wert hat.`,
    tipps: ['Variablen, die in einer Funktion einen Wert bekommen, gelten nur dort.', 'Woher soll die Funktion den Wert kennen? Werte von außen kommen als Parameter hinein.']
  })],

  // ---- Falsche Art von Wert --------------------------------------------------------------
  [/^TypeError$/, /can only concatenate (\w+) \(not "(.+?)"\) to/, t => ({
    heisst: `Mit + lassen sich ${typ(t[1])} und ${typ(t[2])} nicht verbinden.`,
    tipps: ['Welche der Variablen in der Zeile ist ein Text und welche eine Zahl? type(…) sagt es dir.', 'Die Funktion input() liefert immer einen Text, auch wenn jemand eine Zahl eintippt.', 'Zum Umwandeln gibt es int(…), float(…) und str(…). Für Sätze mit Zahlen ist ein f-String bequem.']
  })],
  [/^TypeError$/, /can't multiply sequence by non-int/, () => ({
    heisst: 'Hier wird ein Text oder eine Liste mit einer Zahl malgenommen. Rechnen kann Python nur mit Zahlen.',
    tipps: ['Welcher der Werte ist keine Zahl? type(…) sagt es dir.', 'Die Funktion input() liefert immer einen Text, auch wenn jemand eine Zahl eintippt.', 'Zum Umwandeln gibt es int(…) und float(…). Was passt zu deinem Wert?']
  })],
  [/^TypeError$/, /unsupported operand type\(s\) for (.+?): '(.+?)' and '(.+?)'/, t => ({
    heisst: `${t[1]} geht nicht mit diesen beiden Werten: Links steht ${typ(t[2])}, rechts ${typ(t[3])}.`,
    tipps: [
      'Lass dir beide Werte vor dieser Zeile mit print(…) und type(…) anzeigen. Welcher ist anders als erwartet?',
      [t[2], t[3]].includes('NoneType') ? 'None entsteht oft, wenn eine Funktion kein return hat. Woher kommt der Wert?' : 'Die Funktion input() liefert immer einen Text, auch wenn jemand eine Zahl eintippt.'
    ]
  })],
  [/^TypeError$/, /'(.+?)' not supported between instances of '(.+?)' and '(.+?)'/, t => ({
    heisst: `Python kann diese beiden Werte nicht vergleichen: Links steht ${typ(t[2])}, rechts ${typ(t[3])}.`,
    tipps: ['Lass dir beide Werte mit type(…) anzeigen. Welcher hat eine andere Art als erwartet?', 'Die Funktion input() liefert immer einen Text.']
  })],
  [/^TypeError$/, /missing (\d+) required (?:positional|keyword-only) arguments?: (.+)/, t => ({
    heisst: `Beim Aufruf der Funktion ${t[1] === '1' ? 'fehlt eine Angabe' : `fehlen ${t[1]} Angaben`}: ${t[2].replaceAll("'", '').replaceAll(' and ', ' und ')}.`,
    tipps: ['Vergleiche den Aufruf mit der Zeile, die mit def beginnt. Welche Angaben erwartet die Funktion, und in welcher Reihenfolge?']
  })],
  [/^TypeError$/, /takes (.+?) positional arguments? but (\d+) (?:was|were) given/, t => ({
    heisst: `Die Funktion bekommt ${t[2] === '1' ? 'eine Angabe' : `${t[2]} Angaben`}, erwartet aber ${t[1].replace(/^from (\d+) to (\d+)$/, '$1 bis $2')}.`,
    tipps: ['Vergleiche den Aufruf mit der Zeile, die mit def beginnt, oder zeig mit der Maus auf den Namen der Funktion.', 'Bei Methoden in Klassen zählt self mit.']
  })],
  [/^TypeError$/, /unexpected keyword argument '(.+?)'/, t => ({
    heisst: `Die Funktion kennt keine Angabe mit dem Namen „${t[1]}“.`,
    tipps: ['Zeig mit der Maus auf den Namen der Funktion. Dort stehen alle Angaben, die sie kennt.', 'Vergleiche die Schreibweise.']
  })],
  [/^TypeError$/, /'(.+?)' object is not callable/, t => ({
    heisst: `Hinter einem Namen stehen runde Klammern, als wäre er eine Funktion. Er ist aber ${typ(t[1])}.`,
    tipps: ['Hast du einer Variablen denselben Namen gegeben wie einer Funktion, zum Beispiel sum, list oder print?', 'Auf Einträge einer Liste greifst du mit eckigen Klammern zu.', 'Beim Malnehmen muss * stehen, auch vor einer Klammer.', 'Hast du den Namen geändert? Dann starte Python neu und führ die Zellen von oben aus.']
  })],
  [/^TypeError$/, /'(.+?)' object is not subscriptable/, t => ({
    heisst: `Eckige Klammern greifen auf einen Eintrag zu. Hier steht davor aber ${typ(t[1])}, und das hat keine Einträge.`,
    tipps: ['Lass dir den Namen vor der eckigen Klammer mit print(…) anzeigen. Ist es das, was du erwartest?', 'Funktionen rufst du mit runden Klammern auf.']
  })],
  [/^TypeError$/, /'(.+?)' object is not iterable/, t => ({
    heisst: `Python soll etwas Eintrag für Eintrag durchgehen, bekommt aber ${typ(t[1])}.`,
    tipps: ['Was soll die Schleife durchgehen: eine Liste oder eine Anzahl von Wiederholungen?', 'Für eine Anzahl von Wiederholungen gibt es range(…).']
  })],
  [/^TypeError$/, /indices must be integers/, () => ({
    heisst: 'In den eckigen Klammern muss hier eine ganze Zahl stehen.',
    tipps: ['Lass dir den Wert in den Klammern mit type(…) anzeigen.', 'Mit einem Namen in den Klammern greifst du auf ein Dictionary zu, mit einer Zahl auf eine Liste. Womit arbeitest du hier?']
  })],
  [/^TypeError$/, /object does not support item assignment/, () => ({
    heisst: 'Dieser Wert lässt sich nicht stückweise ändern. Das gilt zum Beispiel für Texte und Tupel.',
    tipps: ['Brauchst du hier eine Liste? Oder kannst du einen neuen Wert bilden, statt den alten zu ändern?']
  })],
  [/^TypeError$/, /./, () => ({
    heisst: 'Ein Wert hat nicht die Art, die hier gebraucht wird, zum Beispiel Text statt Zahl.',
    tipps: ['Lass dir die Werte aus der Zeile mit print(…) und type(…) anzeigen. Welcher überrascht dich?']
  })],

  // ---- Unpassender Wert ------------------------------------------------------------------
  [/^ValueError$/, /invalid literal for int\(\) with base 10: (.+)/, t => ({
    heisst: `int(…) soll ${t[1]} in eine ganze Zahl umwandeln, das ist aber keine.`,
    tipps: [/^'\s*'$/.test(t[1]) ? 'Der Text ist leer. Woher kommt er?' : 'Was steht alles in dem Text? Ein Komma, ein Punkt, ein Leerzeichen oder eine Einheit stört schon.', 'Für Kommazahlen gibt es float(…).']
  })],
  [/^ValueError$/, /could not convert string to float: (.+)/, t => ({
    heisst: `float(…) soll ${t[1]} in eine Zahl umwandeln, das geht nicht.`,
    tipps: ['Python schreibt Kommazahlen mit Punkt, also 2.5 und nicht 2,5.', 'Einheiten, Leerzeichen dazwischen oder ein leerer Text gehen auch nicht. Lass dir den Text mit print(repr(…)) anzeigen.']
  })],
  [/^ValueError$/, /not enough values to unpack|too many values to unpack/, () => ({
    heisst: 'Links vom Gleichheitszeichen stehen nicht so viele Namen, wie rechts Werte kommen.',
    tipps: ['Lass dir den Wert auf der rechten Seite mit print(…) anzeigen und zähl nach.']
  })],
  [/^ValueError$/, /math domain error|expected a (nonnegative|positive) input/, () => ({
    heisst: 'Diese Rechnung ist für den Wert nicht möglich, zum Beispiel die Wurzel aus einer negativen Zahl.',
    tipps: ['Lass dir den Wert vor der Rechnung anzeigen. Ist er so, wie du ihn von Hand erwarten würdest?', 'Rechne den Schritt davor einmal von Hand nach.']
  })],
  [/^ValueError$/, /could not be broadcast|shapes .* not aligned|mismatch in its core dimension|All arrays must be of the same length|must have same first dimension/, () => ({
    heisst: 'Die Listen oder Arrays haben unterschiedliche Größen und passen deshalb nicht zusammen.',
    tipps: ['Lass dir von beiden die Größe anzeigen, mit len(…) oder .shape.', 'Wo entsteht der Unterschied? Zähl die Werte an der Stelle, an der du sie anlegst.']
  })],
  [/^ValueError$/, /truth value of an? (.+?) (?:with more than one element )?is ambiguous/, () => ({
    heisst: 'Eine Bedingung braucht ein einziges Ja oder Nein, hier entstehen aber viele auf einmal.',
    tipps: ['Soll die Bedingung für alle Werte gelten oder für mindestens einen? Dafür gibt es .all() und .any().', 'Zum Filtern von Tabellen verbindest du Bedingungen mit & und |, jede in runden Klammern.']
  })],
  [/^ValueError$/, /./, () => ({
    heisst: 'Die Art des Wertes stimmt, aber mit diesem Inhalt geht es nicht.',
    tipps: ['Lass dir die Werte aus der Zeile mit print(…) anzeigen. Welcher ist anders als gedacht?']
  })],

  // ---- Zugriff ----------------------------------------------------------------------------
  [/^IndexError$/, /./, () => ({
    heisst: 'Du greifst auf einen Eintrag zu, den es nicht gibt. So viele Einträge hat die Liste nicht.',
    tipps: ['Lass dir mit len(…) anzeigen, wie viele Einträge es gibt.', 'Python zählt ab 0. Welche Nummer hat dann der letzte Eintrag?', 'In einer Schleife: Mit welchem Wert startet sie, und mit welchem endet sie?']
  })],
  [/^KeyError$/, /(.*)/, t => ({
    heisst: `Den Eintrag ${t[1] || 'mit diesem Namen'} gibt es hier nicht.`,
    tipps: ['Lass dir die vorhandenen Namen anzeigen: bei einem Dictionary mit .keys(), bei einer Tabelle mit .columns.', 'Vergleiche die Schreibweise, auch Leerzeichen sowie Groß- und Kleinbuchstaben.']
  })],
  [/^AttributeError$/, /'NoneType' object has no attribute '(.+?)'/, t => ({
    heisst: `Vor dem Punkt steht None, also „kein Wert“. Deshalb gibt es dort kein „${t[1]}“.`,
    tipps: ['Woher kommt der Wert vor dem Punkt? Lass ihn dir in der Zeile davor mit print(…) anzeigen.', 'Manche Methoden ändern eine Liste direkt und geben nichts zurück, zum Beispiel sort() und append(). Auch eine Funktion ohne return liefert None.']
  })],
  [/^AttributeError$/, /module '(.+?)' has no attribute '(.+?)'/, t => ({
    heisst: `Das Modul „${t[1]}“ enthält nichts mit dem Namen „${t[2]}“.`,
    tipps: ['Tipp den Namen des Moduls und einen Punkt. Der Editor zeigt, was es gibt.', `Liegt links in der Dateiliste eine eigene Datei namens ${t[1]}.py? Dann lädt Python diese statt des Moduls.`]
  })],
  [/^AttributeError$/, /'(.+?)' object has no attribute '(.+?)'/, t => ({
    heisst: `Vor dem Punkt steht ${typ(t[1])}, und dort gibt es kein „${t[2]}“.`,
    tipps: ['Ist der Wert vor dem Punkt wirklich das, was du erwartest? type(…) sagt es dir.', 'Tipp den Namen und einen Punkt. Der Editor zeigt, was möglich ist.']
  })],

  // ---- Rechnen, Dateien, Pakete -------------------------------------------------------------
  [/^ZeroDivisionError$/, /./, () => ({
    heisst: 'Hier wird durch null geteilt.',
    tipps: ['Welcher Wert steht unter dem Bruchstrich, und woher kommt er? Lass ihn dir vorher anzeigen.', 'Darf der Wert in deiner Aufgabe überhaupt null sein? Falls ja: Was soll das Programm dann tun?']
  })],
  [/^OverflowError$/, /./, () => ({ heisst: 'Das Ergebnis ist zu groß für eine Kommazahl.', tipps: ['Lass dir die Werte vor der Rechnung anzeigen. Stimmen die Einheiten und die Exponenten?'] })],
  [/^FileNotFoundError$/, /(?:No such file or directory: )(.+)/, t => ({
    heisst: `Die Datei ${t[1]} ist an dieser Stelle nicht zu finden.`,
    tipps: ['Python sucht von dem Ordner aus, in dem dein Notebook liegt. Liegt die Datei links in der Dateiliste im selben Ordner?', 'Vergleiche den Namen samt Endung, zum Beispiel .csv. Groß- und Kleinschreibung zählt.', 'Dateien auf deinem Rechner sieht Python hier erst, wenn du sie links hochgeladen hast.']
  })],
  [/^(IsADirectoryError|NotADirectoryError|PermissionError|FileExistsError)$/, /./, () => ({
    heisst: 'Mit dieser Datei oder diesem Ordner geht das nicht.', tipps: ['Prüf den Pfad: Zeigt er auf eine Datei, wo ein Ordner gemeint ist, oder umgekehrt? Gibt es den Namen schon?']
  })],
  [/^UnicodeDecodeError$/, /./, () => ({
    heisst: 'Die Datei ist kein Text in der erwarteten Zeichenkodierung.',
    tipps: ['Ist es überhaupt eine Textdatei? Excel-Dateien liest du mit pd.read_excel(…).', "CSV-Dateien aus Excel brauchen oft die Angabe encoding='cp1252'."]
  })],
  [/^ModuleNotFoundError$/, /No module named '(.+?)'/, t => ({
    heisst: `Python findet das Paket oder die Datei „${t[1]}“ nicht.`,
    tipps: ['Ist der Name richtig geschrieben?', `Ein Paket lädst du mit pip install ${t[1].split('.')[0]} in einer eigenen Zelle darüber. Manche Pakete heißen beim Installieren anders als beim Import.`, 'Meinst du eine eigene Datei? Dann muss sie als .py im selben Ordner wie das Notebook liegen.'],
    thema: 'pakete'
  })],
  [/^ImportError$/, /cannot import name '(.+?)' from '(.+?)'/, t => ({
    heisst: `In „${t[2]}“ gibt es nichts mit dem Namen „${t[1]}“.`,
    tipps: ['Vergleiche die Schreibweise mit der Anleitung des Pakets.', 'Heißt vielleicht eine eigene Datei genauso wie das Paket?']
  })],
  [/^ImportError$/, /./, () => ({ heisst: 'Ein Paket lässt sich nicht laden.', tipps: ['Lies die letzte Zeile der Meldung. Oft nennt sie ein weiteres Paket, das fehlt.'], thema: 'pakete' })],
  [/^(URLError|HTTPError|ConnectionError|JsException|OSError|RuntimeError)$/, /nicht laden|Failed to fetch|NetworkError|Load failed|HTTP Error|urlopen/, () => ({
    heisst: 'Eine Adresse im Internet ließ sich nicht laden.',
    tipps: ['Öffne die Adresse in einem neuen Tab. Kommt dort etwas an?', 'Manche Seiten erlauben keinen Zugriff aus dem Browser. Lade die Datei dann selbst herunter und zieh sie links in die Dateiliste.'],
    thema: 'internet'
  })],

  // ---- Abläufe ------------------------------------------------------------------------------
  [/^RecursionError$/, /./, () => ({
    heisst: 'Eine Funktion ruft sich immer wieder selbst auf und hört nicht auf.',
    tipps: ['Bei welcher Bedingung soll sie aufhören? Wird diese Bedingung jemals erreicht?', 'Verfolge zwei, drei Aufrufe auf Papier: Wie ändert sich der übergebene Wert?']
  })],
  [/^MemoryError$/, /./, () => ({
    heisst: 'Der Arbeitsspeicher reicht dafür nicht aus.',
    tipps: ['Wie groß sind deine Listen oder Arrays? Probier es zuerst mit einem kleinen Teil der Daten.', 'Starte Python neu. Damit wird Speicher aus früheren Versuchen frei.']
  })],
  [/^KeyboardInterrupt$/, /[\s\S]*/, () => ({ heisst: 'Die Ausführung wurde angehalten. Das ist kein Fehler in deinem Code.', tipps: [] })],
  [/^AssertionError$/, /[\s\S]*/, () => ({
    heisst: 'Eine Überprüfung im Code (assert) ist nicht erfüllt.',
    tipps: ['Lies die Bedingung hinter assert. Welcher Wert wird erwartet, und welchen hast du? Lass dir beide anzeigen.', 'Stammt die Zeile aus der Aufgabe, dann stimmt dein Ergebnis noch nicht. Rechne ein kleines Beispiel von Hand nach.']
  })]
];

export function erklaeren(art: string, meldung: string): IErklaerung {
  for (const [arten, muster, erklaerung] of REGELN) {
    const treffer = arten.test(art) && meldung.match(muster);
    if (treffer) {
      return erklaerung(treffer);
    }
  }
  return {
    heisst: 'Python hat hier angehalten. Der wichtigste Satz steht in der letzten Zeile der Meldung.',
    tipps: ['Lies die letzte Zeile der Meldung und sieh dir dann die genannte Zeile in deinem Code an.', 'Lass dir die Werte aus dieser Zeile vorher mit print(…) anzeigen. Welcher ist anders als erwartet?']
  };
}

/** Nummer der Ausführung und Zeile der letzten Stelle, die in einer Zelle des Notebooks liegt */
export function stelle(traceback: string): { lauf: number; zeile: number; tief: boolean } | null {
  const text = traceback.replace(/\x1b\[[0-9;]*m/g, '');
  const zellen = [...text.matchAll(/Cell In\s?\[(\d+)\], line (\d+)/g)];
  const letzte = zellen.at(-1);
  if (!letzte) {
    return null;
  }
  // Danach folgen nur noch Stellen in fremden Dateien: Der Fehler zeigt sich in einer Bibliothek.
  return { lauf: Number(letzte[1]), zeile: Number(letzte[2]), tief: /^File .+/m.test(text.slice(letzte.index)) };
}
