"""Kleine Helfer für die Übungen in Bauinformatik.

SQL direkt in einer Zelle:

    import binf
    binf.datenbank("projekte.db")

    %%sql
    SELECT * FROM projekt
"""

from __future__ import annotations

import sqlite3

import pandas as pd
from IPython import get_ipython

__all__ = ["datenbank", "sql"]

_verbindung: sqlite3.Connection | None = None


def datenbank(pfad: str = ":memory:") -> sqlite3.Connection:
    """Öffnet eine SQLite-Datenbank und macht sie für ``%%sql`` verfügbar."""
    global _verbindung
    if _verbindung is not None:
        _verbindung.close()
    _verbindung = sqlite3.connect(pfad)
    _verbindung.execute("PRAGMA foreign_keys = ON")
    return _verbindung


def _anweisungen(text: str):
    """Zerlegt ein Skript in einzelne vollständige SQL-Anweisungen."""
    puffer = ""
    for zeichen in text:
        puffer += zeichen
        if zeichen == ";" and sqlite3.complete_statement(puffer):
            yield puffer
            puffer = ""
    if puffer.strip():
        yield puffer


def sql(zeile: str, zelle: str | None = None):
    """Führt SQL aus. Eine Abfrage kommt als Tabelle zurück."""
    verbindung = _verbindung or datenbank()
    tabelle = None
    try:
        for anweisung in _anweisungen(zelle if zelle is not None else zeile):
            cursor = verbindung.execute(anweisung)
            if cursor.description:
                spalten = [spalte[0] for spalte in cursor.description]
                tabelle = pd.DataFrame(cursor.fetchall(), columns=spalten)
        verbindung.commit()
    except sqlite3.Error as fehler:
        verbindung.rollback()
        print(f"SQL-Fehler: {fehler}")
        return None
    return tabelle


_shell = get_ipython()
if _shell is not None:
    _shell.register_magic_function(sql, magic_kind="line_cell", magic_name="sql")
