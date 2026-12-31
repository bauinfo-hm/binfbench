-- Datenbank: kurs.db
CREATE TABLE benutzer (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    age INTEGER NOT NULL,
    geburtsdatum DATE
);
CREATE TABLE bestellungen (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    benutzer_id INTEGER,
    produkt TEXT,
    datum DATE,
    FOREIGN KEY (benutzer_id) REFERENCES benutzer(id)
);
ALTER TABLE benutzer ADD email VARCHAR(255);
INSERT INTO benutzer (name, age, geburtsdatum) VALUES ('Max Mustermann', 28, '1995-05-01');
INSERT INTO benutzer (id, name, age, geburtsdatum) VALUES (3, 'Franz Kafka', 40, '1983-02-03');
INSERT INTO benutzer (name, age) VALUES ('Julia Schmitt', 35);
INSERT INTO bestellungen (benutzer_id, produkt, datum) VALUES (1, 'Buch "SQL für Anfänger"', '2023-03-15'), (999, 'Tisch', '2022-02-11');
SELECT * FROM benutzer WHERE age > 25 AND name = "Julia Schmitt";
SELECT benutzer.name, bestellungen.produkt
FROM benutzer
LEFT JOIN bestellungen ON benutzer.id = bestellungen.benutzer_id
ORDER BY benutzer.id;
