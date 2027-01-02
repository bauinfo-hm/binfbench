#!/usr/bin/env python3
"""Verbindet einen Raspbot V2 mit der BINF Bench.

Läuft auf dem Roboter und braucht nur Python und smbus (auf dem Abbild von Yahboom schon dabei):

    python3 raspbot_bench.py --name "Roboter 3"

Ausprobieren ohne Roboter, auf jedem Rechner:

    python3 raspbot_bench.py --probe

Die Bench schickt das Programm mit run(bot) hierher. Es läuft in einem eigenen Prozess mit denselben Befehlen wie im
Simulator. Die Motoren stehen still, sobald das Programm endet, jemand „Stopp“ drückt, die Zeit um ist oder die
Verbindung zur Bench abreißt. Was ankommt, wird ausgeführt: Deshalb gilt ein Zugangscode, und deshalb gehört der
Roboter in ein eigenes WLAN und dieses Programm nie unter root.
"""

from __future__ import annotations

import argparse
import hmac
import json
import os
import re
import secrets
import signal
import subprocess
import sys
import threading
import time
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FASSUNG = 1  # mit extensions/workshop/src/leitung.ts gemeinsam hochzählen
PORT = 8765
BENCH = ["https://bauinfo-hm.github.io"]
ABLAGE = Path.home() / ".raspbot-bench.json"
TAKT = 0.02
STILLE = 3.0  # so viele Sekunden ohne Lebenszeichen der Bench, dann Stopp
ZEILEN = 3000
GROESSE = 200_000


# ---- Platine -----------------------------------------------------------------------------
class Bus:
    """I2C zur Platine des Raspbot V2. Belegung wie im Paket raspbot-v2."""

    def __init__(self):
        try:
            from smbus import SMBus
        except ImportError:
            from smbus2 import SMBus
        self._bus = SMBus(1)

    def schreiben(self, register: int, daten: list[int]) -> None:
        self._bus.write_i2c_block_data(0x2B, register, daten)

    def lesen(self, register: int) -> int:
        return self._bus.read_i2c_block_data(0x2B, register, 1)[0]


class ProbeBus:
    """Ersatz ohne Roboter: Die Linie wandert hin und her, alle 20 Sekunden kommt ein Hindernis näher."""

    def schreiben(self, register: int, daten: list[int]) -> None:
        pass

    def lesen(self, register: int) -> int:
        t = time.time()
        if register == 0x0A:
            return 0b1111 ^ (0b1000 >> int(t * 2) % 4)
        mm = int(max(150, 2000 - (t % 20) * 100))
        return mm >> 8 if register == 0x1B else mm & 255


class Roboter:
    """Dieselben Befehle wie RaspbotSim, nur mit echten Rädern."""

    def __init__(self, bus, schwarz: int, messen=lambda **werte: None):
        self._bus, self._schwarz, self._messen = bus, schwarz, messen
        self._start = self._naechster = time.monotonic()
        self._ton_bis = None

    def _schreiben(self, register, daten):
        for versuch in range(3):
            try:
                return self._bus.schreiben(register, daten)
            except OSError:
                if versuch == 2:
                    raise
                time.sleep(0.005)

    def _lesen(self, register):
        for versuch in range(3):
            try:
                return self._bus.lesen(register)
            except OSError:
                if versuch == 2:
                    raise
                time.sleep(0.005)

    def Ctrl_Muto(self, motor_id, speed):
        wert = int(max(-255, min(255, speed)))
        self._schreiben(0x01, [int(motor_id), int(wert < 0), abs(wert)])

    def Ctrl_Car(self, motor_id, motor_dir, motor_speed):
        self.Ctrl_Muto(motor_id, motor_speed if motor_dir == 0 else -motor_speed)

    def set_motors(self, l1, l2, r1, r2):
        for motor, wert in enumerate((l1, l2, r1, r2)):
            self.Ctrl_Muto(motor, wert)

    def stop(self):
        self.set_motors(0, 0, 0, 0)

    def Ctrl_BEEP_Switch(self, state):
        self._ton_bis = None
        self._schreiben(0x06, [1 if state else 0])
        self._messen(ton=bool(state))

    def beep(self, dauer=0.2):
        self.Ctrl_BEEP_Switch(1)
        self._ton_bis = time.monotonic() + dauer

    def read_ir(self):
        """Von links nach rechts, 0 = schwarzes Band, 1 = Boden."""
        roh = self._lesen(0x0A)
        ir = tuple((roh >> bit & 1) ^ self._schwarz for bit in (3, 2, 1, 0))
        self._messen(ir=ir)
        return ir

    def read_ultrasonic_mm(self):
        mm = self._lesen(0x1B) << 8 | self._lesen(0x1A)
        mm = 4000 if mm == 0 else max(20, min(4000, mm))  # 0 heißt: kein Echo
        self._messen(us=mm)
        return mm

    @property
    def time(self):
        return time.monotonic() - self._start

    def step(self):
        """Wartet, bis 20 ms um sind. Rechnet das Programm länger, geht es ohne Pause weiter."""
        jetzt = time.monotonic()
        self._naechster = max(self._naechster + TAKT, jetzt)
        if self._ton_bis and jetzt >= self._ton_bis:
            self.Ctrl_BEEP_Switch(0)
        time.sleep(max(0.0, self._naechster - jetzt))

    def sleep(self, sekunden):
        bis = time.monotonic() + sekunden
        while time.monotonic() < bis:
            self.step()

    def pose(self):
        raise RuntimeError("bot.pose() gibt es nur im Simulator. Der echte Roboter weiß nicht, wo er steht.")

    def ruhe(self):
        self.stop()
        self.Ctrl_BEEP_Switch(0)

    def bereit(self):
        self.ruhe()
        self._schreiben(0x07, [1])  # Ultraschall an


def platine(probe: bool):
    return ProbeBus() if probe else Bus()


# ---- Eigener Prozess: genau ein Programm ---------------------------------------------------
def fahrt(probe: bool, schwarz: int) -> None:
    """Liest das Programm von der Standardeingabe und meldet Ausgaben und Messwerte zeilenweise als JSON."""
    auftrag = json.loads(sys.stdin.read())
    kanal = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
    os.dup2(2, 1)
    sperre = threading.Lock()

    def melden(**was):
        with sperre:
            kanal.write(json.dumps(was) + "\n")

    class Ausgabe:
        encoding, rest = "utf-8", ""

        def write(self, text):
            *fertig, self.rest = (self.rest + str(text)).split("\n")
            for zeile in fertig:
                melden(aus=zeile[:200])
            return len(text)

        def flush(self):
            pass

    werte, zuletzt = {}, [0.0]

    def messen(**neu):
        erstmals = not neu.keys() <= werte.keys()
        werte.update(neu)
        if time.monotonic() - zuletzt[0] > 0.1 or erstmals or "ton" in neu:
            zuletzt[0] = time.monotonic()
            melden(werte=werte)

    datei = "controller.py"
    bot = Roboter(platine(probe), schwarz, messen)
    sys.stdout = Ausgabe()
    ende = ""
    try:
        raum = {"__name__": "controller", "__file__": datei}
        exec(compile(auftrag["code"], datei, "exec"), raum)
        raum[auftrag["name"]](bot)
    except BaseException as fehler:  # auch sys.exit() im Programm
        stellen = [s.lineno for s in traceback.extract_tb(fehler.__traceback__) if s.filename == datei]
        zeile = fehler.lineno if isinstance(fehler, SyntaxError) else stellen[-1] if stellen else None
        wort = f"{type(fehler).__name__}: {fehler}"
        ende = f"Fehler in Zeile {zeile} deiner Zelle. {wort}" if zeile else wort
    finally:
        bot.ruhe()
    if sys.stdout.rest:
        melden(aus=sys.stdout.rest[:200])
    melden(ende=ende)


# ---- Aufsicht ------------------------------------------------------------------------------
class Aufsicht:
    """Startet höchstens ein Programm und sorgt dafür, dass danach alles stillsteht."""

    def __init__(self, probe: bool, schwarz: int, zeit: float):
        self._probe, self._schwarz, self._zeit = probe, schwarz, zeit
        self._sperre = threading.RLock()
        self._prozess = None
        self._kunde, self._gehoert, self._start = "", 0.0, 0.0
        self.nummer, self.ausgaben, self.werte, self.ende, self.name = 0, [], {}, "", ""
        self._gemessen = 0.0
        self._bot = Roboter(platine(probe), schwarz)
        self._bot.bereit()
        threading.Thread(target=self._wachen, daemon=True).start()

    @property
    def laeuft(self) -> bool:
        return self._prozess is not None

    def starten(self, code: str, name: str, kunde: str) -> bool:
        with self._sperre:
            if self._prozess:
                return False
            self.nummer += 1
            self.ausgaben, self.werte, self.ende, self.name = [], {}, "", name
            self._kunde, self._start = kunde, time.monotonic()
            self._gehoert = self._start
            befehl = [sys.executable, "-u", os.path.abspath(__file__), "--fahrt", "--schwarz", str(self._schwarz)]
            self._prozess = subprocess.Popen(
                befehl + (["--probe"] if self._probe else []), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                start_new_session=True, text=True, encoding="utf-8")
            threading.Thread(target=self._zuhoeren, args=(self._prozess, json.dumps({"code": code, "name": name})), daemon=True).start()
            return True

    def _zuhoeren(self, prozess, auftrag: str) -> None:
        try:
            prozess.stdin.write(auftrag)
            prozess.stdin.close()
        except OSError:
            pass
        fertig = False
        for zeile in prozess.stdout:
            try:
                was = json.loads(zeile)
            except ValueError:
                continue
            if "aus" in was and len(self.ausgaben) < ZEILEN:
                self.ausgaben.append([round(time.monotonic() - self._start, 1), was["aus"]])
            self.werte = was.get("werte", self.werte)
            if "ende" in was:
                self.ende, fertig = was["ende"], True
        self._beenden(prozess, "" if fertig else "Das Programm wurde unerwartet beendet.")

    def _beenden(self, prozess, grund: str) -> None:
        with self._sperre:
            if not prozess or self._prozess is not prozess:
                return
            try:
                os.killpg(prozess.pid, signal.SIGKILL)  # auch, was das Programm selbst gestartet hat
            except OSError:
                pass
            prozess.wait()
            self.ende = grund or self.ende
            try:
                self._bot.ruhe()
            except OSError as fehler:
                self.ende = f"Achtung, die Motoren ließen sich nicht anhalten. Schalte den Roboter aus. ({fehler})"
            self.werte = {**self.werte, "ton": False}
            self._prozess = None

    def stopp(self, grund: str = "Angehalten.") -> None:
        with self._sperre:
            if self._prozess:
                self._beenden(self._prozess, grund)
            else:
                self._bot.ruhe()

    def lebenszeichen(self, kunde: str) -> None:
        if kunde and kunde == self._kunde:
            self._gehoert = time.monotonic()

    def _wachen(self) -> None:
        while True:
            time.sleep(0.1)
            prozess, jetzt = self._prozess, time.monotonic()
            if prozess and jetzt - self._gehoert > STILLE:
                self._beenden(prozess, "Die Verbindung zur Bench ist abgerissen, deshalb hat der Roboter angehalten.")
            elif prozess and jetzt - self._start > self._zeit:
                self._beenden(prozess, f"Nach {self._zeit:.0f} Sekunden ist Schluss.")

    def messwerte(self) -> dict:
        """Steht der Roboter, misst die Aufsicht selbst. Während der Fahrt gehört die Platine dem Programm."""
        with self._sperre:
            if not self._prozess and time.monotonic() - self._gemessen > 0.2:
                self._gemessen = time.monotonic()
                try:
                    self.werte = {"ir": self._bot.read_ir(), "us": self._bot.read_ultrasonic_mm(), "ton": False}
                except OSError:
                    self.werte = {}
        return self.werte


# ---- Netz ------------------------------------------------------------------------------------
SEITE = """<!DOCTYPE html>
<html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>@NAME@</title>
<style>
  :root { color-scheme: light dark; font: 18px/1.5 Arial, Helvetica, sans-serif; }
  body { max-width: 34em; margin: 0 auto; padding: 24px; }
  h1 { font-weight: 400; }
  button { width: 100%; min-height: 96px; border: 0; background: #c62828; color: #fff; font: 600 28px Arial, sans-serif; cursor: pointer; }
  button:focus-visible { outline: 4px solid #3d5fe0; outline-offset: 3px; }
</style>
<h1>@NAME@</h1>
<p id="stand" role="status">Verbinde …</p>
<button>Stopp</button>
<p id="bench">Programme kommen aus der BINF Bench. Dort im Fenster „Parcours“ auf „Verbinden“ klicken.</p>
<script>
  const BENCH = @BENCH@, stand = document.getElementById('stand');
  document.querySelector('button').onclick = () => fetch('/stopp', { method: 'POST' });
  const sehen = async () => {
    try {
      const s = await (await fetch('/stand')).json();
      stand.textContent = s.laeuft ? 'Fährt gerade.' : 'Steht bereit.';
    } catch { stand.textContent = 'Der Roboter antwortet nicht.'; }
  };
  setInterval(sehen, 1000); sehen();
  // Für Browser, in denen die Bench den Roboter nicht selbst ansprechen darf: Dieses Fenster reicht ihre Anfragen weiter.
  const chef = window.opener;
  addEventListener('message', async e => {
    if (e.source !== chef || !BENCH.includes(e.origin) || !['/stand', '/start', '/stopp'].includes(e.data?.pfad)) return;
    const { nr, pfad, mehr } = e.data;
    let antwort;
    try {
      const a = await fetch(pfad, mehr);
      antwort = { nr, status: a.status, daten: await a.json() };
    } catch { antwort = { nr, status: 0 }; }
    chef.postMessage({ binfRoboter: antwort }, e.origin);
  });
  if (chef) {
    document.getElementById('bench').textContent = 'Lass dieses Fenster offen. Die BINF Bench spricht darüber mit dem Roboter.';
    BENCH.forEach(b => chef.postMessage({ binfRoboter: 'bereit' }, b));
  }
</script>
</html>"""


def annahme(aufsicht: Aufsicht, name: str, code: str, bench: list[str]):
    sicher = name.replace("&", "&amp;").replace("<", "&lt;")
    seite = SEITE.replace("@NAME@", sicher).replace("@BENCH@", json.dumps(bench).replace("<", "\\u003c")).encode()
    daneben: dict[str, list[float]] = {}

    class Annahme(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"
        timeout = 20

        def log_message(self, *_):
            pass

        def _antwort(self, status: int, inhalt, art="application/json"):
            roh = inhalt if isinstance(inhalt, bytes) else json.dumps(inhalt).encode()
            self.send_response(status)
            self.send_header("Content-Type", f"{art}; charset=utf-8")
            self.send_header("Content-Length", str(len(roh)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self._freigabe()
            self.end_headers()
            self.wfile.write(roh)

        def _freigabe(self):
            self.send_header("Vary", "Origin")
            if self.headers.get("Origin") in bench:
                self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
                self.send_header("Access-Control-Allow-Headers", "content-type, x-zugang")
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Access-Control-Max-Age", "600")

        def _darf(self) -> int:
            """200, 401 bei falschem Code, 429 nach zehn Fehlversuchen in einer Minute."""
            wer, jetzt = self.client_address[0], time.monotonic()
            fehl = daneben[wer] = [t for t in daneben.get(wer, []) if jetzt - t < 60]
            if len(fehl) >= 10:
                return 429
            if hmac.compare_digest(self.headers.get("X-Zugang", "").encode(), code.encode()):
                return 200
            fehl.append(jetzt)
            return 401

        def do_OPTIONS(self):
            self.send_response(204)
            self._freigabe()
            self.send_header("Content-Length", "0")
            self.end_headers()

        def do_GET(self):
            if self.path == "/":
                self._antwort(200, seite, "text/html")
            elif self.path == "/stand":  # Name und ob er fährt, mehr nicht. Dafür braucht es keinen Code.
                self._antwort(200, {"fassung": FASSUNG, "name": name, "laeuft": aufsicht.laeuft})
            else:
                self._antwort(404, {})

        def _stand(self, frage: dict) -> dict:
            """Zugleich das Lebenszeichen. ab: So viele Ausgaben des Laufs hat die Bench schon."""
            aufsicht.lebenszeichen(str(frage.get("kunde", "")))
            ab = frage["ab"] if frage.get("lauf") == aufsicht.nummer and isinstance(frage.get("ab"), int) and frage["ab"] >= 0 else 0
            messung = aufsicht.messwerte()
            laeuft = aufsicht.laeuft  # vor den Ausgaben lesen, damit am Ende keine fehlt
            return {"fassung": FASSUNG, "name": name, "laeuft": laeuft, "lauf": aufsicht.nummer, "programm": aufsicht.name, "werte": messung,
                    "ab": ab, "ausgaben": aufsicht.ausgaben[ab:], "ende": "" if laeuft else aufsicht.ende}

        def do_POST(self):
            laenge = self.headers.get("Content-Length", "0")
            laenge = int(laenge) if laenge.isdigit() else 0
            if laenge > GROESSE:
                self.close_connection = True
                return self._antwort(413, {})
            roh = self.rfile.read(laenge)
            if self.path == "/stopp":  # darf jeder, ohne Code
                aufsicht.stopp()
                return self._antwort(200, {})
            if self.path not in ("/start", "/stand"):
                return self._antwort(404, {})
            if (darf := self._darf()) != 200:
                return self._antwort(darf, {})
            try:
                auftrag = json.loads(roh)
                if self.path == "/stand":
                    return self._antwort(200, self._stand(dict(auftrag)))
                programm, funktion, kunde = (str(auftrag[k]) for k in ("code", "name", "kunde"))
            except (ValueError, KeyError, TypeError):
                return self._antwort(400, {})
            if not aufsicht.starten(programm, funktion, kunde):
                return self._antwort(409, {})
            self._antwort(200, {"lauf": aufsicht.nummer})

    return Annahme


def zugangscode(neu: bool) -> str:
    try:
        code = json.loads(ABLAGE.read_text("utf-8"))["code"]
        if not neu and re.fullmatch(r"\d{6}", code):
            return code
    except (OSError, ValueError, KeyError, TypeError):
        pass
    code = f"{secrets.randbelow(10**6):06d}"
    ABLAGE.write_text(json.dumps({"code": code}), "utf-8")
    ABLAGE.chmod(0o600)
    return code


def main() -> None:
    p = argparse.ArgumentParser(description="Verbindet einen Raspbot V2 mit der BINF Bench.")
    p.add_argument("--name", default=os.uname().nodename, help="steht in der Bench, etwa „Roboter 3“")
    p.add_argument("--probe", action="store_true", help="ohne Roboter ausprobieren")
    p.add_argument("--schwarz", type=int, choices=(0, 1), default=0, help="was der Sensor über schwarzem Band liefert (Standard: 0)")
    p.add_argument("--zeit", type=float, default=180, help="längste Fahrt in Sekunden")
    p.add_argument("--port", type=int, default=PORT)
    p.add_argument("--neuer-code", action="store_true", help="neuen Zugangscode vergeben")
    p.add_argument("--bench", action="append", default=[], help="weitere Adresse der Bench, etwa http://localhost:8000")
    p.add_argument("--fahrt", action="store_true", help=argparse.SUPPRESS)
    a = p.parse_args()
    if a.fahrt:
        return fahrt(a.probe, a.schwarz)
    if os.geteuid() == 0 and not a.probe:
        sys.exit("Bitte nicht mit sudo starten: Programme der Studierenden liefen sonst mit allen Rechten.")
    try:
        aufsicht = Aufsicht(a.probe, a.schwarz, a.zeit)
    except (ImportError, OSError) as fehler:
        sys.exit(f"Die Platine des Raspbot antwortet nicht: {fehler}\nOhne Roboter ausprobieren geht mit --probe.")
    code = zugangscode(a.neuer_code)
    dienst = ThreadingHTTPServer(("127.0.0.1" if a.probe else "", a.port), annahme(aufsicht, a.name, code, BENCH + a.bench))
    dienst.daemon_threads = True

    def schluss(*_):
        aufsicht.stopp()
        os._exit(0)

    signal.signal(signal.SIGTERM, schluss)
    signal.signal(signal.SIGINT, schluss)
    wo = "localhost" if a.probe else "die Adresse des Roboters"
    print(f"{a.name} ist bereit.\nIn der Bench eintragen: {wo}{'' if a.port == PORT else f':{a.port}'}\nZugangscode: {code}", flush=True)
    dienst.serve_forever()


if __name__ == "__main__":
    main()
