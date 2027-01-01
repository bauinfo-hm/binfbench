-- Datenbank: baustelle.db

/*
## Was liegt auf der Baustelle?

Die Bauleitung will jeden Morgen dasselbe wissen:

- Welche Lieferungen sind noch offen?
- Wie viel kommt noch?
- Wer liefert es?

Diese Fragen bestimmen, welche Daten wir brauchen. Jede Zeile einer Tabelle ist **eine Sache**, jede Spalte **eine Eigenschaft** davon.
*/

/*
## Die erste Tabelle

Wer liefert uns etwas? Jede Zeile ist ein Lieferant.
*/

CREATE TABLE lieferanten (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    ort TEXT
);

INSERT INTO lieferanten (id, name, ort) VALUES
    (1, 'Betonwerk Nord', 'Garching'),
    (2, 'Stahl Huber', 'Dachau'),
    (3, 'Holzbau Weiß', 'Freising'),
    (4, 'Glas Maier', 'Augsburg');

/*
## Die zweite Tabelle

Jede Zeile ist eine Lieferung. Vom Lieferanten steht hier nur die Nummer.
*/

CREATE TABLE lieferungen (
    id INTEGER PRIMARY KEY,
    material TEXT NOT NULL,
    menge REAL NOT NULL,
    einheit TEXT NOT NULL,
    status TEXT NOT NULL,
    lieferant_id INTEGER REFERENCES lieferanten(id)
);

INSERT INTO lieferungen (id, material, menge, einheit, status, lieferant_id) VALUES
    (1, 'Beton', 42, 'm³', 'geliefert', 1),
    (2, 'Bewehrung', 3.5, 't', 'geliefert', 2),
    (3, 'Brettschichtholz', 12, 'm³', 'bestellt', 3),
    (4, 'Beton', 18.5, 'm³', 'bestellt', 1),
    (5, 'Stahlträger', 6.2, 't', 'bestellt', 2),
    (6, 'Kies', 25, 't', 'bestellt', NULL);

/*
## Daten abfragen

Mit `SELECT` stellst du der Datenbank eine Frage.
*/

SELECT material, menge
FROM lieferungen
WHERE status = 'bestellt';

SELECT material, menge
FROM lieferungen
WHERE status = 'bestellt'
AND einheit = 'm³'
ORDER BY menge DESC;

SELECT material
FROM lieferungen
WHERE status = 'geliefert';

SELECT material, menge
FROM lieferungen
WHERE status = 'bestellt'
AND einheit = 't'
AND menge > 10;

/*
## Wie viel kommt noch?

Die Datenbank kann auch zusammenzählen, getrennt nach m³ und t.
*/

SELECT einheit, SUM(menge) AS summe
FROM lieferungen
WHERE status = 'bestellt'
GROUP BY einheit;

UPDATE lieferungen
SET status = 'geliefert'
WHERE id = 3;

SELECT lieferungen.material, lieferanten.name
FROM lieferungen
JOIN lieferanten
ON lieferungen.lieferant_id = lieferanten.id;

SELECT COUNT(*) AS anzahl
FROM lieferungen
JOIN lieferanten
ON lieferungen.lieferant_id = lieferanten.id;

SELECT lieferanten.name, lieferungen.material
FROM lieferanten
LEFT JOIN lieferungen
ON lieferanten.id = lieferungen.lieferant_id;
