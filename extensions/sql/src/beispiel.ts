/** Kleine Datenbank zum Ausprobieren. Projekt 5 hat keinen Auftrag und Firma 5 auch nicht, damit LEFT JOIN etwas zeigt. */
export const BEISPIEL = `
CREATE TABLE projekte (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    ort TEXT NOT NULL,
    baubeginn DATE,
    budget REAL
);
CREATE TABLE firmen (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    gewerk TEXT NOT NULL,
    ort TEXT
);
CREATE TABLE auftraege (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    projekt_id INTEGER NOT NULL,
    firma_id INTEGER NOT NULL,
    leistung TEXT NOT NULL,
    summe REAL NOT NULL,
    datum DATE,
    FOREIGN KEY (projekt_id) REFERENCES projekte(id),
    FOREIGN KEY (firma_id) REFERENCES firmen(id)
);
INSERT INTO projekte (name, ort, baubeginn, budget) VALUES
    ('Isarbrücke', 'München', '2025-03-10', 4200000),
    ('Grundschule Nord', 'Freising', '2025-05-05', 9800000),
    ('Wohnhaus Lindenweg', 'Dachau', '2025-09-01', 1350000),
    ('Parkhaus Messe', 'München', '2026-02-16', 6100000),
    ('Radweg Amperufer', 'Dachau', NULL, 480000);
INSERT INTO firmen (name, gewerk, ort) VALUES
    ('Huber Bau', 'Rohbau', 'München'),
    ('Stahl Weiß', 'Stahlbau', 'Augsburg'),
    ('Elektro Yilmaz', 'Elektro', 'Freising'),
    ('Erdbau Moser', 'Tiefbau', 'Dachau'),
    ('Dach Novak', 'Dachdecker', NULL);
INSERT INTO auftraege (projekt_id, firma_id, leistung, summe, datum) VALUES
    (1, 4, 'Baugrube', 310000, '2025-03-12'),
    (1, 1, 'Widerlager', 890000, '2025-04-22'),
    (1, 2, 'Überbau', 1650000, '2025-08-04'),
    (2, 4, 'Baugrube', 270000, '2025-05-07'),
    (2, 1, 'Rohbau', 3100000, '2025-06-16'),
    (2, 3, 'Elektroinstallation', 640000, '2025-11-03'),
    (3, 1, 'Rohbau', 520000, '2025-09-08'),
    (3, 3, 'Elektroinstallation', 78000, '2026-01-19'),
    (4, 2, 'Tragwerk', 2400000, '2026-03-02');
`;

export const BEISPIEL_ABFRAGEN = `-- Klicke in eine Anweisung und drücke Umschalt+Enter.

-- Welche Projekte gibt es?
SELECT * FROM projekte;

-- Welche Projekte in München kosten mehr als 5 Millionen?
SELECT name, budget
FROM projekte
WHERE ort = 'München' AND budget > 5000000;

-- Welche Firma arbeitet in welchem Projekt?
SELECT projekte.name AS projekt, firmen.name AS firma, auftraege.leistung
FROM auftraege
JOIN projekte ON auftraege.projekt_id = projekte.id
JOIN firmen ON auftraege.firma_id = firmen.id;

-- Wie hoch ist die Auftragssumme je Projekt?
SELECT projekte.name, SUM(auftraege.summe) AS summe
FROM projekte
LEFT JOIN auftraege ON auftraege.projekt_id = projekte.id
GROUP BY projekte.id
ORDER BY summe DESC;
`;
