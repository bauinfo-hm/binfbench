// Je Fall und Aufgabe die Einstellung, mit der sie gelöst ist. Auch tests/zwilling.spec.mjs benutzt sie.
const s = (...l) => l.map(([platz, groesse], i) => ({ id: i + 1, platz, groesse }));
export const LOESUNG = {
  'Die Brücke, die sich jeden Tag bewegt': [{ deutung: { art: 'zwilling' } }],
  'Drei Sensoren müssen reichen': [{ sensoren: s(['feld2', 'riss'], ['feld2', 'temperatur']) }],
  'Eine Nachricht auspacken': [{ abo: '+/+/temperatur/+' }, { abo: 'bruecke/feld2/#' }, { netz: { format: 'kompakt' } }],
  'Der nächste Empfang ist 4 km weit weg': [{ netz: { sf: 12, format: 'kompakt', intervall: 60 } }],
  'Funkstille und falsche Werte': [{ netz: { puffer: true } }, { netz: { sicher: true } }],
  'Wasser in der Nacht': [{ deutung: { art: 'zwilling', folge: 7 } }],
  'Die Brücke auf dem Prüfstand': [{ sensoren: s(['feld2', 'temperatur'], ['feld2', 'frequenz'], ['feld1', 'dehnung'], ['feld3', 'dehnung'], ['ost', 'weg'], ['pfeiler1', 'neigung'], ['pfeiler2', 'neigung']) }]
};
