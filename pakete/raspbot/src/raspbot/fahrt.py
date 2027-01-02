"""fahren(), testen() und strecke_zeigen(): eine Fahrt rechnen, auswerten und ans Fenster „Parcours“ geben."""

from __future__ import annotations

import csv
import datetime
import io
import sys
from pathlib import Path

from raspbot_sim import SimulationTimeout

from . import wohin
from .rover import Rover, Stillstand

MIME = "application/vnd.binfbench.fahrt+json"
ZIEL = "binfbench-parcours"
NUMMER = "meine_strecke.txt"  # schreibt das Fenster „Parcours“
FAHRTENBUCH = "fahrtenbuch.csv"
FREMDE = (1, 2, 3, 42, 2026)
ZEILEN = 40  # mehr Ausgaben stehen nur im Fenster


# ---- Strecke -----------------------------------------------------------------------------
def eigene_nummer() -> int | None:
    try:
        return int("".join(z for z in Path(NUMMER).read_text("utf-8") if z.isdigit()))
    except (OSError, ValueError):
        return None


def strecke_waehlen(strecke) -> tuple[int, str]:
    """Nummer und Name. Die Matrikelnummer taucht im Namen nie auf, denn Ausgaben werden geteilt und gezeigt."""
    eigene = eigene_nummer()
    if strecke is None:
        return (eigene, "Deine Strecke") if eigene is not None else (42, "Strecke 42")
    try:
        nummer = int(strecke)
    except (TypeError, ValueError):
        raise ValueError("strecke muss eine ganze Zahl sein, zum Beispiel strecke=42.") from None
    if nummer < 0:
        raise ValueError("strecke darf nicht negativ sein.")
    return nummer, "Deine Strecke" if nummer == eigene or nummer > 99_999 else f"Strecke {nummer}"


# ---- Verbindung zum Fenster --------------------------------------------------------------
class Leitung:
    """Schickt Bilder während der Rechnung ans Fenster. Ohne Fenster passiert nichts."""

    def __init__(self):
        self._comm = None
        self._gesendet = 0
        try:
            import comm

            self._comm = comm.create_comm(target_name=ZIEL)
        except Exception:
            pass

    def _senden(self, **daten):
        if self._comm:
            try:
                self._comm.send(daten)
            except Exception:
                self._comm = None

    def start(self, name, rover, nr, von):
        self._gesendet = 0
        self._senden(art="start", name=name, welt=rover.welt(), nr=nr, von=von)

    def bilder(self, rover):
        ab, self._gesendet = self._gesendet, len(rover.bilder["x"])
        self._senden(art="bilder", bilder={s: w[ab:] for s, w in rover.bilder.items()})

    def roboter(self, name, code):
        self._senden(art="roboter", name=name, code=code)

    def ende(self, gefahren=True):
        if self._comm:
            if gefahren:
                self._senden(art="ende")
            try:
                self._comm.close()
            except Exception:
                pass


class Mitschrift(io.TextIOBase):
    """Merkt sich zu jeder Ausgabe die Stelle der Fahrt. In der Zelle stehen nur die ersten Zeilen."""

    def __init__(self, rover, ziel):
        self.zeilen: list[list] = []
        self._rover, self._ziel, self._rest = rover, ziel, ""
        self._anzahl = 0

    def writable(self):
        return True

    def write(self, text):
        self._rest += text
        *fertig, self._rest = self._rest.split("\n")
        for zeile in fertig:
            self._zeile(zeile)
        return len(text)

    def _zeile(self, zeile):
        self._anzahl += 1
        if self._ziel and self._anzahl <= ZEILEN:
            self._ziel.write(zeile + "\n")
        elif self._ziel and self._anzahl == ZEILEN + 1:
            self._ziel.write("… Die weiteren Ausgaben stehen im Fenster „Parcours“.\n")
        if len(self.zeilen) < 3000:
            self.zeilen.append([len(self._rover.bilder["x"]) - 1, zeile[:200]])

    def schliessen(self):
        if self._rest:
            self._zeile(self._rest)
            self._rest = ""


# ---- Fahren und auswerten ----------------------------------------------------------------
def bestanden(r: dict) -> bool:
    """Dieselbe Regel wie evaluate() im Simulator."""
    return bool(
        r["runde_komplett"] and r["kontrolliert_gestoppt"] and r["kollisionen"] == 0 and not r["parcours_verlassen"]
        and all(h["angehalten"] and h["signalton"] for h in r["hindernisse"])
    )


def pruefpunkte(r: dict) -> list[list]:
    """Die vier Anforderungen der Aufgabe: [Text, erfüllt]. None heißt: So weit kam der Rover nicht."""
    hindernisse = r["hindernisse"]
    erreicht = [h for h in hindernisse if h["min_abstand_mm"] is not None and h["min_abstand_mm"] < 400]
    gehalten = [h for h in erreicht if h["angehalten"] and h["signalton"]]
    nur_halt = sum(h["angehalten"] for h in erreicht)
    nur_ton = sum(h["signalton"] for h in erreicht)
    weit = min(100, max(0, round(r["fortschritt_prozent"])))
    if not erreicht:
        halt = ["Noch kein Hindernis erreicht", None]
    elif len(gehalten) == len(erreicht):
        halt = [f"Angehalten und gewarnt: {len(gehalten)} von {len(hindernisse)} Hindernissen", len(gehalten) == len(hindernisse) or None]
    else:
        halt = [f"Von {len(erreicht)} Hindernissen: {nur_halt}-mal rechtzeitig angehalten, {nur_ton}-mal gewarnt", False]
    return [
        ["Die ganze Runde geschafft" if r["runde_komplett"] else f"{weit} % der Runde geschafft", r["runde_komplett"] and not r["parcours_verlassen"]],
        halt,
        [f"{r['kollisionen']}-mal ein Hindernis berührt", False] if r["kollisionen"]
        else ["Kein Hindernis berührt", True if erreicht else None],
        ["Im Ziel stehen geblieben", True] if r["kontrolliert_gestoppt"]
        else ["Nicht im Ziel stehen geblieben", False] if r["runde_komplett"] else ["Ziel noch nicht erreicht", None],
    ]


def eine_fahrt(run, strecke, *, zeit, wettkampf, leitung, ausgabe, nr=1, von=1) -> tuple[dict, BaseException | None]:
    """Rechnet eine Fahrt. Fehler im Programm kommen zurück statt hoch, damit die Fahrt bis dahin zu sehen ist."""
    nummer, name = strecke_waehlen(strecke)
    rover = Rover(nummer, wettkampf=wettkampf, max_time=zeit, bilder=leitung.bilder)
    leitung.start(name, rover, nr, von)
    schrift = Mitschrift(rover, ausgabe)
    vorher, fehler, ende = sys.stdout, None, ""
    sys.stdout = schrift
    try:
        run(rover)
    except SimulationTimeout:
        ende = f"Nach {zeit:g} Sekunden Fahrzeit war Schluss."
    except Stillstand as e:
        ende = f"{e} Die Fahrt endet hier."
    except Exception as e:
        fehler, ende = e, f"Dein Programm ist mit einem Fehler abgebrochen ({type(e).__name__})."
    finally:
        sys.stdout = vorher
        schrift.schliessen()
    if rover._takte % 5:
        rover._bild()
    leitung.bilder(rover)
    if not rover._takte and not fehler:
        ende = "Der Rover hat sich nicht bewegt. Es ist keine Zeit vergangen: Dafür brauchst du bot.step() oder bot.sleep()."
    bericht = rover.report()
    if bericht["runde_komplett"] and bericht["kontrolliert_gestoppt"] and ende.startswith("Der Rover steht"):
        ende = "Dein Rover steht im Ziel, aber dein Programm läuft weiter. Beende run(bot) dort mit return."
    fahrt = {
        "name": name, "welt": rover.welt(), "bilder": rover.bilder, "ausgaben": schrift.zeilen, "ende": ende,
        "punkte": pruefpunkte(bericht), "bestanden": bestanden(bericht) and not fehler, "sekunden": bericht["simzeit_s"],
        "weit": min(100, max(0, round(bericht["fortschritt_prozent"]))), "stoesse": bericht["kollisionen"],
    }
    if getattr(run, "__name__", "run") == "run":
        eintragen(fahrt)
    else:
        fahrt["punkte"] = []  # etwas ausprobiert, da gibt es nichts zu bestehen
    return fahrt, fehler


def eintragen(fahrt):
    """Eine Zeile je Fahrt. Hilft später beim Beschreiben, was man ausprobiert hat."""
    try:
        neu = not Path(FAHRTENBUCH).exists()
        with open(FAHRTENBUCH, "a", newline="", encoding="utf-8") as f:
            blatt = csv.writer(f, delimiter=";")
            if neu:
                blatt.writerow(["Wann", "Strecke", "Bestanden", "Runde in %", "Berührungen", "Fahrzeit in s", "Ende"])
            blatt.writerow([
                datetime.datetime.now().strftime("%d.%m.%Y %H:%M"), fahrt["name"], "ja" if fahrt["bestanden"] else "nein",
                fahrt["weit"], fahrt["stoesse"], f"{fahrt['sekunden']:.1f}".replace(".", ","), fahrt["ende"],
            ])
    except OSError:
        pass


def als_text(fahrt) -> str:
    zeichen = {True: "ja  ", False: "nein", None: "–   "}
    urteil = "" if not fahrt["punkte"] else "bestanden, " if fahrt["bestanden"] else "noch nicht bestanden, "
    zeilen = [f"{fahrt['name']}: {urteil}{fahrt['sekunden']:.0f} s Fahrzeit"]
    zeilen += [f"  {zeichen[ok]}  {text}" for text, ok in fahrt["punkte"]]
    return "\n".join(zeilen + ([f"  {fahrt['ende']}"] if fahrt["ende"] else []))


def zeigen(art: str, klartext: str, **daten):
    from IPython.display import display

    display({MIME: {"art": art, **daten}, "text/plain": klartext}, raw=True)


def _pruefen(run):
    if not callable(run):
        raise TypeError("Gib die Funktion ohne Klammern an: fahren(run), nicht fahren(run()).")


def fahren(run, strecke=None, *, zeit: float = 120, wettkampf: bool = True):
    """Lässt dein Programm eine Runde fahren. Ohne strecke auf deiner eigenen, sonst zum Beispiel fahren(run, strecke=42).

    zeit: nach so vielen Sekunden Fahrzeit ist Schluss
    wettkampf: False erlaubt zum Ausprobieren auch bot.pose()
    """
    _pruefen(run)
    if wohin.jetzt != wohin.PARCOURS:
        return _auf_dem_roboter(run)
    leitung = Leitung()
    try:
        fahrt, fehler = eine_fahrt(run, strecke, zeit=zeit, wettkampf=wettkampf, leitung=leitung, ausgabe=sys.stdout)
    finally:
        leitung.ende()
    zeigen("fahrt", als_text(fahrt), fahrten=[fahrt])
    if fehler:
        raise fehler


def _auf_dem_roboter(run):
    from .abgabe import zelle_von

    if wohin.jetzt != wohin.ROBOTER:
        raise RuntimeError("Auf dem Roboter fährt je Zelle nur ein Programm. Starte das zweite fahren() aus einer eigenen Zelle.")
    wohin.jetzt = "unterwegs"
    name = getattr(run, "__name__", "run")
    leitung = Leitung()
    leitung.roboter(name, zelle_von(run))
    leitung.ende(gefahren=False)
    print(f"„{name}“ geht an den echten Roboter. Was er misst und ausgibt, steht im Fenster „Roboter“.")


def testen(run, strecken=FREMDE, *, zeit: float = 120):
    """Fährt mehrere Strecken nacheinander. Ohne Angabe sind es 1, 2, 3, 42 und 2026."""
    _pruefen(run)
    leitung, fahrten, erster = Leitung(), [], None
    strecken = list(strecken)
    try:
        for nr, strecke in enumerate(strecken, 1):
            fahrt, fehler = eine_fahrt(run, strecke, zeit=zeit, wettkampf=True, leitung=leitung, ausgabe=None, nr=nr, von=len(strecken))
            fahrten.append(fahrt)
            erster = erster or fehler
    finally:
        leitung.ende()
    gut = sum(f["bestanden"] for f in fahrten)
    zeigen("test", "\n\n".join([f"Geschafft: {gut} von {len(fahrten)} Strecken", *map(als_text, fahrten)]), fahrten=fahrten)
    if erster:
        raise erster


def strecke_zeigen(strecke=None):
    """Zeigt eine Strecke im Fenster „Parcours“, ohne zu fahren."""
    nummer, name = strecke_waehlen(strecke)
    rover = Rover(nummer)
    leitung = Leitung()
    leitung.start(name, rover, 1, 1)
    leitung.ende()
    n = len(rover.obstacles)
    text = f"{name}: {rover.track_length:.1f} m lang, {n} {'Hindernis' if n == 1 else 'Hindernisse'}".replace(".", ",")
    zeigen("strecke", text, text=text, fahrten=[{"name": name, "welt": rover.welt(), "bilder": rover.bilder, "ausgaben": [], "ende": ""}])
