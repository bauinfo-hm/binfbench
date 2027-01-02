"""Prüft den virtuellen Rover ohne Browser: python tests/raspbot.py"""

import ast
import os
import sys
import tempfile
import types
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "pakete/raspbot/src"))
os.chdir(tempfile.mkdtemp())
gezeigt = []
anzeige = types.ModuleType("IPython.display")
anzeige.display = lambda daten, raw: gezeigt.append(daten)
sys.modules["IPython"], sys.modules["IPython.display"] = types.ModuleType("IPython"), anzeige
sys.modules["comm"] = None  # ohne Fenster

from raspbot import wohin  # noqa: E402
from raspbot import abgabe, bewerten, fahren, strecke_zeigen, testen  # noqa: E402
from raspbot.abgabe import AbgabeFehlt, quelltext  # noqa: E402
from raspbot.fahrt import MIME  # noqa: E402
from raspbot.rover import Rover  # noqa: E402
from raspbot_sim import RaspbotSim, SensorOnlyError, SimulationTimeout  # noqa: E402

START = '''
from collections import deque
from raspbot import fahren
W = (3, 1, -1, -3)
# Ein Kommentar, der in die Abgabe gehört
def drive(bot, fwd, turn=0):
    bot.set_motors(fwd - turn, fwd - turn, fwd + turn, fwd + turn)

def run(bot):
    us, last = deque([4000] * 5, maxlen=5), 0
    while True:
        black = [v == 0 for v in bot.read_ir()]
        us.append(bot.read_ultrasonic_mm())
        if sorted(us)[2] < 400:
            bot.stop()
            bot.beep(0.4)
        else:
            if any(black):
                last = sum(w for w, b in zip(W, black) if b) / sum(black)
            drive(bot, 80 if any(black) else 35, 18 * (last if any(black) else 4 if last > 0 else -4))
        bot.step()
'''


def fehler(tun, art, text=""):
    try:
        tun()
    except art as e:
        assert text in str(e), e
        return
    raise AssertionError(f"{art.__name__} erwartet")


def zelle(code):
    """Wie im Notebook: Der Quelltext einer Zelle liegt im linecache."""
    import linecache

    name = f"<zelle {len(linecache.cache)}>"
    linecache.cache[name] = (len(code), None, code.splitlines(True), name)
    raum = {}
    exec(compile(code, name, "exec"), raum)
    return raum["run"]


run = zelle(START)

# Der schnellere Rover fährt genau wie der Simulator, mit dem bewertet wird.
def schlingern(bot):
    """Fährt gegen Hindernisse und neben der Strecke, damit auch diese Stellen verglichen werden."""
    while True:
        bot.read_ir()
        weit = bot.read_ultrasonic_mm()
        bot.set_motors(90, 90, 90 + weit % 60, 90 + weit % 60)
        bot.step()


for nummer, programm in ((1, run), (42, run), (3, schlingern), (2026, schlingern)):
    a, b = RaspbotSim(nummer, wettkampf=True, max_time=25), Rover(nummer, wettkampf=True, max_time=25, still_beenden=False)
    for bot in (a, b):
        try:
            programm(bot)
        except SimulationTimeout:
            pass
    assert a._log == b._log and a.report() == b.report(), nummer

# Eine Fahrt endet, wenn der Rover stehen bleibt, und verrät die Matrikelnummer nicht.
Path("meine_strecke.txt").write_text("12345678")
fahren(run)
fahrt = gezeigt[-1][MIME]["fahrten"][0]
assert fahrt["name"] == "Deine Strecke" and "12345678" not in str(gezeigt) and "12345678" not in Path("fahrtenbuch.csv").read_text()
assert not fahrt["bestanden"] and "steht seit" in fahrt["ende"] and fahrt["sekunden"] < 119
assert len({len(w) for w in fahrt["bilder"].values()}) == 1
assert fahrt["punkte"][1][0].startswith("Angehalten und gewarnt: 1")

# Verständliche Meldungen
fehler(lambda: fahren(run(None) if False else None), TypeError, "ohne Klammern")
fehler(lambda: fahren(zelle("def run(bot):\n    while bot.time < 3:\n        pass")), RuntimeError, "bot.step()")
fehler(lambda: fahren(zelle("def run(bot):\n    bot.step()\n    bot.pose()")), SensorOnlyError)
fahren(zelle("def run(bot):\n    bot.step()\n    print(bot.pose())"), wettkampf=False)
fahren(zelle("def run(bot):\n    bot.set_motors(80, 80, 80, 80)"), 42)
assert "keine Zeit vergangen" in gezeigt[-1][MIME]["fahrten"][0]["ende"]
fehler(lambda: fahren(zelle("def run(bot):\n    bot.sleep(1)\n    1 / 0"), 42), ZeroDivisionError)
assert gezeigt[-1][MIME]["fahrten"][0]["sekunden"] == 1.0  # bis zum Fehler ist die Fahrt zu sehen

testen(zelle("def run(bot):\n    bot.sleep(0.2)"))
assert [f["name"] for f in gezeigt[-1][MIME]["fahrten"]] == [f"Strecke {n}" for n in (1, 2, 3, 42, 2026)]
strecke_zeigen(42)
assert gezeigt[-1]["text/plain"].startswith("Strecke 42: ")

# Die Knöpfe an der Zelle: Das bestellte Ziel gilt einmal und nur für genau diese Zelle
shell = types.SimpleNamespace(ast_transformers=[], transform_cell=lambda z: z)
sys.modules["IPython"].get_ipython = lambda: shell


def laufen(code):
    wohin.jetzt = wohin.PARCOURS
    baum = ast.parse(code)
    for t in shell.ast_transformers:
        baum = t.visit(baum)
    return ast.unparse(baum).splitlines()[-1], wohin.jetzt


ruf = "__import__('raspbot').fahren(run)"
nur_run = "def drive(bot, x):\n    pass\ndef run(bot):\n    pass\nx = 1"
mit_ruf = "def probe(bot):\n    pass\nfahren(probe)"
wohin.naechste("roboter", nur_run)
assert laufen(nur_run) == (ruf, "roboter") and laufen(nur_run) == ("x = 1", "parcours")
wohin.naechste("roboter", nur_run)
assert laufen("y = 2") == ("y = 2", "parcours") and laufen(nur_run)[1] == "parcours", "Eine andere Zelle kam dazwischen"
wohin.naechste("roboter", mit_ruf)
wohin.naechste(None)
assert laufen(mit_ruf) == ("fahren(probe)", "parcours")
wohin.naechste("parcours", nur_run)
assert laufen(nur_run) == (ruf, "parcours")
wohin.naechste("roboter", "def run(bot:")
assert laufen(mit_ruf)[1] == "parcours"
wohin.naechste("roboter", mit_ruf)
assert laufen(mit_ruf) == ("fahren(probe)", "roboter")
vorher = len(gezeigt)
fahren(run)
assert len(gezeigt) == vorher, "Auf dem Roboter fährt nicht auch noch der virtuelle"
fehler(lambda: fahren(run), RuntimeError, "nur ein Programm")
laufen("0")

# Abgabe: nur die Zelle mit run, ohne Notebook-Befehle, mit Kommentaren
abgabe(run)
datei = Path("controller.py").read_text()
assert "raspbot" not in datei and "# Ein Kommentar" in datei and "def drive" in datei
assert quelltext("%time\nfahren(\n  run)\nx = 1  # bleibt") == "x = 1  # bleibt\n"
fehler(lambda: abgabe(zelle("drive = print\ndef run(bot):\n    drive(hilfe)")), AbgabeFehlt, "„hilfe“")

# Bewerten aus dem ZIP von Moodle
with zipfile.ZipFile("abgaben.zip", "w") as archiv:
    archiv.writestr("Erika Muster_1_assignsubmission_file_/controller.py", "def run(bot):\n    bot.sleep(1)")
    archiv.writestr("Max Muster_2_assignsubmission_file_/controller.py", "def run(bot:")
bewerten("abgaben.zip", [5, 6])
tabelle = Path("bewertung.csv").read_text("utf-8-sig")
assert tabelle.count("\n") == 5 and "Erika Muster;" in tabelle and "SyntaxError" in tabelle
print("raspbot: in Ordnung")
