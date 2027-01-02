"""Prüft das Programm auf dem Raspbot ohne Roboter: python tests/roboter.py"""

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path

WURZEL = Path(__file__).resolve().parent.parent
PROGRAMM = WURZEL / "seite/roboter/raspbot_bench.py"
sys.path[:0] = [str(PROGRAMM.parent), str(WURZEL / "pakete/raspbot/src")]
sys.dont_write_bytecode = True

import raspbot_bench as rb  # noqa: E402
from raspbot_sim import RaspbotSim, SimulationTimeout  # noqa: E402


# ---- Auf dem Roboter läuft Python 3.11, dort ist manche neuere Schreibweise ein Fehler -----------
assert shutil.which("python3.11"), "Für diese Prüfung braucht es python3.11"
subprocess.run(["python3.11", "-c", "import sys; compile(open(sys.argv[1], encoding='utf-8').read(), sys.argv[1], 'exec')", str(PROGRAMM)], check=True)


# ---- Derselbe Code fährt über die Platine genau wie im Simulator -------------------------------
class SimBus:
    """Platine, hinter der der Simulator steckt."""

    def __init__(self, sim):
        self.sim, self.mm = sim, 0

    def schreiben(self, register, d):
        if register == 0x01:
            self.sim.Ctrl_Car(*d)
        elif register == 0x06:
            self.sim.Ctrl_BEEP_Switch(d[0])

    def lesen(self, register):
        if register == 0x0A:
            return sum(v << (3 - i) for i, v in enumerate(self.sim.read_ir()))
        if register == 0x1B:
            self.mm = self.sim.read_ultrasonic_mm()
            return self.mm >> 8
        return self.mm & 255


class SimUhr:
    def __init__(self, sim):
        self.monotonic, self.sleep = lambda: sim.time, lambda s: sim.step()


notizbuch = json.loads((WURZEL / "workshops/Robotik-Workshop/Robotik-Workshop.ipynb").read_text("utf-8"))
zellen = ["".join(z["source"]) for z in notizbuch["cells"] if z["cell_type"] == "code"]
start = next(z for z in zellen if "def run(bot)" in z)
raum = {}
exec(start, raum)
echte_zeit = rb.time
for strecke in (1, 42):
    orte = []
    for echt in (False, True):
        sim = RaspbotSim(seed=strecke, max_time=20)
        bot = sim
        if echt:
            rb.time = SimUhr(sim)
            bot = rb.Roboter(SimBus(sim), 0)
        try:
            raum["run"](bot)
        except SimulationTimeout:
            pass
        rb.time = echte_zeit
        orte.append((round(sim._x, 6), round(sim._y, 6), round(sim._th, 6)))
    assert orte[0] == orte[1], f"Strecke {strecke}: {orte}"
umgekehrt = rb.Roboter(type("B", (), {"lesen": lambda s, r: 0b1000})(), 1)
assert umgekehrt.read_ir() == (0, 1, 1, 1)

# ---- Übers Netz ---------------------------------------------------------------------------------
PORT = 18765
BENCH = "https://bauinfo-hm.github.io"
dienst = subprocess.Popen(
    [sys.executable, PROGRAMM, "--probe", "--name", "Probe", "--port", str(PORT), "--zeit", "5", "--code", "123456"],
    stdout=subprocess.PIPE, text=True, env={**os.environ, "HOME": tempfile.mkdtemp()})
code = next(z for z in dienst.stdout if z.startswith("Zugangscode")).split()[-1]


def fragen(pfad, daten=None, zugang=code, methode=None, **kopf):
    kopf = {k.replace("_", "-"): v for k, v in kopf.items()} | ({"X-Zugang": zugang} if zugang else {})
    a = urllib.request.Request(f"http://127.0.0.1:{PORT}{pfad}", json.dumps(daten).encode() if daten is not None else None, kopf, method=methode)
    try:
        with urllib.request.urlopen(a, timeout=5) as antwort:
            text = antwort.read()
            return antwort.status, json.loads(text) if text[:1] == b"{" else text, antwort.headers
    except urllib.error.HTTPError as e:
        return e.code, {}, e.headers


def fahren(programm, sekunden=6, melden=True, name="run"):
    assert fragen("/start", {"code": programm, "name": name, "kunde": "k"})[0] == 200
    bis = time.time() + sekunden
    while time.time() < bis:
        time.sleep(0.1)
        s = fragen("/stand", {"kunde": "k" if melden else ""})[1]
        if not s["laeuft"]:
            return s
    raise AssertionError("Programm läuft noch")


try:
    assert fragen("/stand", zugang=None)[1] == {"fassung": 2, "name": "Probe", "laeuft": False}
    assert fragen("/stand", {}, zugang="abc")[0] == 401
    assert fragen("/start", {"code": "", "name": "run", "kunde": "k"}, zugang=None)[0] == 403
    status, _, kopf = fragen("/start", methode="OPTIONS", zugang=None, Origin=BENCH)
    assert status == 204 and kopf["Access-Control-Allow-Origin"] == BENCH and kopf["Access-Control-Allow-Private-Network"] == "true"
    assert fragen("/stand", {}, Origin="https://example.com")[0] == 403
    assert fragen("/stand", {}, Host="boese.example:18765")[0] == 403
    assert fragen("/stand", {}, Origin=f"http://127.0.0.1:{PORT}")[0] == 200
    assert "Access-Control-Allow-Origin" not in fragen("/stand", Origin="https://example.com")[2]
    assert len(fragen("/stand", {})[1]["werte"]["ir"]) == 4

    s = fahren("def run(bot):\n    print('los', len(bot.read_ir()), bot.read_ultrasonic_mm() > 0)\n    bot.beep(.1)\n    bot.sleep(.5)\n    print('Ende', round(bot.time, 1))")
    assert [t for _, t in s["ausgaben"]] == ["los 4 True", "Ende 0.5"] and not s["ende"], s
    assert fragen("/stand", {"lauf": s["lauf"], "ab": 1})[1]["ausgaben"] == s["ausgaben"][1:]
    assert fahren("def probe(bot):\n    print('ja')", name="probe")["ausgaben"][0][1] == "ja"
    assert fahren("def run(bot):\n    halt_an()")["ende"].startswith("Fehler in Zeile 2"), "Fehler"
    assert "Zeile 1" in fahren("def run(bot)\n  pass")["ende"]
    assert "nur im Simulator" in fahren("def run(bot):\n    bot.pose()")["ende"]
    vorher = sum(fragen("/stand", {})[1]["werte"]["ir"])
    assert fragen("/umkehren", {})[0] == 200
    assert (vorher, sum(fragen("/stand", {})[1]["werte"]["ir"])) == (3, 1)
    assert fahren("def run(bot):\n    print(sum(bot.read_ir()))")["ausgaben"][0][1] == "1"
    fragen("/umkehren", {})
    # Von Hand: Ohne Nachschub stehen die Räder nach 0,6 Sekunden
    assert fragen("/steuern", {"was": "raeder", "wert": [80, 80, 999, 80]})[0] == 200
    assert fragen("/stand", {})[1]["stellung"]["raeder"] == [80, 80, 255, 80]
    time.sleep(0.9)
    s = fragen("/stand", {})[1]
    assert s["stellung"]["raeder"] == [0, 0, 0, 0] and {"taste", "fern", "raeder"} <= s["werte"].keys() and "speicher" in s["rechner"], s
    for was, wert, soll in (("schwenk", 200, 180), ("neigung", 200, 110), ("licht", 2, 2)):
        fragen("/steuern", {"was": was, "wert": wert})
        assert fragen("/stand", {})[1]["stellung"][was] == soll
    assert fragen("/steuern", {"was": "raeder", "wert": "x"})[0] == 400
    assert fragen("/bild", {})[1]["bild"]
    # Es hört in jedem Fall auf, auch ohne bot.step()
    endlos = "def run(bot):\n    bot.set_motors(80, 80, 80, 80)\n    while True: pass"
    assert "abgerissen" in fahren(endlos, 4.5, melden=False)["ende"]
    assert "Nach 5 Sekunden" in fahren(endlos, 7)["ende"]
    assert fragen("/start", {"code": endlos, "name": "run", "kunde": "k"})[0] == 200
    assert fragen("/start", {"code": endlos, "name": "run", "kunde": "anders"})[0] == 409
    assert fragen("/stopp", {}, zugang=None)[0] == 200
    s = fragen("/stand", {})[1]
    assert not s["laeuft"] and s["ende"] == "Angehalten.", s
    for _ in range(10):
        fragen("/stand", {}, zugang="000")
    assert fragen("/stand", {})[0] == 429
finally:
    dienst.terminate()


# ---- Der Roboter heißt wie sein WLAN ----------------------------------------------------------------
IW = "phy#0\n\tInterface wlan1\n\t\tssid eduroam\n\t\ttype managed\n\tInterface wlan0\n\t\tifindex 3\n\t\tssid Raspbot-4\n\t\ttype AP\n\t\tchannel 6\n"
assert rb.wlan_name(IW) == "Raspbot-4" and rb.wlan_name("") == "" and rb.eigener_name()


# ---- Ein unerwarteter Fehler kommt als Antwort an, sonst hielte die Bench den Roboter für abwesend ----
class Kaputt:
    probe, laeuft, nummer, ausgaben = True, False, 0, []
    lebenszeichen = staticmethod(lambda kunde: None)
    messwerte = staticmethod(lambda: 1 / 0)


rb.traceback.print_exc = lambda: None
server = rb.ThreadingHTTPServer(("127.0.0.1", 0), rb.annahme(Kaputt, "Kaputt", "", rb.BENCH))
threading.Thread(target=server.serve_forever, daemon=True).start()
ausgabe = io.StringIO()
with contextlib.redirect_stdout(ausgabe):
    assert not rb.selbsttest(server.server_port, "")
assert "Fehler 500" in ausgabe.getvalue() and "ZeroDivisionError" in ausgabe.getvalue(), ausgabe.getvalue()
server.shutdown()
print("roboter: in Ordnung")
