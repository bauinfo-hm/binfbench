"""Hält Datenbankdateien zwischen Python und der Datenbankansicht auf demselben Stand.

JupyterLite liest eine Datei beim Öffnen ganz ein und schreibt sie erst beim Schließen zurück. Eine offene
Verbindung sähe deshalb nie, was die Datenbankansicht ändert, und würde es am Ende sogar überschreiben.

- Speichern: Am Ende jeder Transaktion schließt SQLite sein Journal (<datei>-journal). Dann geht die Datei hinaus.
- Nachsehen: Vor jeder Transaktion liest SQLite die Bytes 24 bis 39. Dann wird geprüft, ob die Datei noch dieselbe ist.
- TinyDB lässt seine Datei offen und ruft nach jeder Änderung fsync und truncate auf. JupyterLite kennt fsync nicht und
  kürzt beim truncate nur die gespeicherte Fassung, nicht die offene.
"""

SKRIPT = r"""
(FS) => {
  const ops = FS.lookupPath('/drive').node.stream_ops;
  if (!ops?.fs?.API || ops.binf) return;
  ops.binf = true;
  const { fs, open, close, read, write } = ops;
  const { node_ops } = fs;
  const kuerzen = node_ops.setattr;
  const JOURNAL = '-journal';
  const offen = new Set();
  const istDb = s => /\.(db3?|sqlite3?|gpkg)$/i.test(s.node.name);
  const ort = s => fs.realPath(s.node);
  const stand = s => {
    const a = fs.API.getattr(ort(s));
    return `${a.mtime.getTime()} ${a.size}`;
  };
  const speichern = s => {
    if (s.binf?.neu && s.file) {
      fs.API.put(ort(s), s.file);
      s.binf = { stand: istDb(s) && stand(s), neu: false };
    }
  };
  ops.open = s => {
    if (!FS.isFile(s.node.mode)) return open.call(ops, s);
    const vorher = istDb(s) && stand(s);
    open.call(ops, s);
    s.binf = { stand: vorher, neu: false };
    offen.add(s);
  };
  ops.write = (s, ...rest) => {
    if (s.binf) s.binf.neu = true;
    return write.call(ops, s, ...rest);
  };
  ops.fsync = s => {
    speichern(s);
    return 0;
  };
  node_ops.setattr = (wert, attribute) => {
    if (attribute.size !== undefined) {
      const datei = fs.realPath(wert.node ?? wert);
      for (const s of offen) {
        if (s.file && ort(s) === datei && s.file.data.length !== attribute.size) {
          const daten = new Uint8Array(attribute.size);
          daten.set(s.file.data.subarray(0, attribute.size));
          s.file.data = daten;
          if (s.binf.neu) speichern(s);
        }
      }
    }
    return kuerzen(wert, attribute);
  };
  ops.read = (s, puffer, ab, laenge, stelle) => {
    if (s.binf && istDb(s) && stelle === 24 && laenge === 16) {
      speichern(s); // ohne Journal, zum Beispiel nach PRAGMA journal_mode = MEMORY
      const jetzt = stand(s);
      if (jetzt !== s.binf.stand) {
        s.file = fs.API.get(ort(s));
        s.binf.stand = jetzt;
      }
    }
    return read.call(ops, s, puffer, ab, laenge, stelle);
  };
  ops.close = s => {
    offen.delete(s);
    if (s.binf && istDb(s)) {
      speichern(s);
      s.file = undefined; // Ohne eigene Änderung bleibt stehen, was die Datenbankansicht geschrieben hat.
      return;
    }
    if (s.binf && s.node.name.endsWith(JOURNAL)) {
      const datei = ort(s).slice(0, -JOURNAL.length);
      for (const db of offen) {
        if (ort(db) === datei) speichern(db);
      }
    }
    close.call(ops, s);
  };
}
"""


def einrichten():
    import pyodide_js
    from pyodide.code import run_js

    try:
        run_js(SKRIPT)(pyodide_js.FS)
    except Exception as fehler:  # ohne eingebundenes Laufwerk gibt es nichts abzugleichen
        print("Datenbankdateien werden nicht abgeglichen:", fehler)
