#!/usr/bin/env python3
"""Verbindet einen Raspbot V2 mit der BINF Bench.

Läuft auf dem Roboter und braucht nur Python und smbus (auf dem Abbild von Yahboom schon dabei). Die Roboter-Umgebung
richtet es über „Roboter zum ersten Mal einrichten“ ein. Von Hand:

    python3 raspbot_bench.py --name "Roboter 3" --einrichten     startet es jetzt und nach jedem Einschalten
    python3 raspbot_bench.py --name "Roboter 3"                  nur dieses Mal

Ausprobieren ohne Roboter, auf jedem Rechner:

    python3 raspbot_bench.py --probe

Die Bench schickt das Programm mit run(bot) hierher. Es läuft in einem eigenen Prozess mit denselben Befehlen wie im
Simulator. Die Motoren stehen still, sobald das Programm endet, jemand „Stopp“ drückt, die Zeit um ist oder die
Verbindung zur Bench abreißt. Was ankommt, wird ausgeführt: Fremde Webseiten kommen nicht heran, aber wer im selben
WLAN ist, kann den Roboter steuern, genau wie über sein Jupyter. In einem WLAN mit Fremden hilft --code 123456.
"""

from __future__ import annotations

import argparse
import base64
import hmac
import json
import os
import re
import shlex
import signal
import subprocess
import sys
import threading
import time
import traceback
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

FASSUNG = 2  # mit extensions/workshop/src/leitung.ts gemeinsam hochzählen
PORT = 8765
BENCH = ["https://bauinfo-hm.github.io"]
ABLAGE = Path.home() / ".raspbot-bench.json"  # merkt sich, ob die Linie umgekehrt ist
PROTOKOLL = Path.home() / "raspbot-bench.log"
TAKT = 0.02
STILLE = 3.0  # so viele Sekunden ohne Lebenszeichen der Bench, dann Stopp
ZEILEN = 3000
GROESSE = 200_000


# ---- Platine -----------------------------------------------------------------------------
class Direkt:
    """Ersatz, falls weder smbus noch smbus2 da ist: spricht /dev/i2c-1 selbst an."""

    def __init__(self, nummer: int):
        import fcntl

        self._datei = open(f"/dev/i2c-{nummer}", "r+b", buffering=0)
        fcntl.ioctl(self._datei, 0x0703, 0x2B)  # I2C_SLAVE

    def write_i2c_block_data(self, _, register, daten):
        self._datei.write(bytes([register, *daten]))

    def read_i2c_block_data(self, _, register, anzahl):
        self._datei.write(bytes([register]))
        return list(self._datei.read(anzahl))


class Bus:
    """I2C zur Platine des Raspbot V2. Belegung wie im Paket raspbot-v2."""

    def __init__(self):
        try:
            from smbus import SMBus
        except ImportError:
            try:
                from smbus2 import SMBus
            except ImportError:
                SMBus = Direkt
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
        if register in (0x0C, 0x0D):
            return int(t % 20 > 18)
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
        self._messen(raeder=[int(max(-255, min(255, w))) for w in (l1, l2, r1, r2)])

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

    def taste(self):
        return self._lesen(0x0D) == 1

    def fernbedienung(self):
        return self._lesen(0x0C)

    def servo(self, nummer, winkel):
        """1 schwenkt die Kamera (0 bis 180 Grad), 2 neigt sie (0 bis 110 Grad)."""
        self._schreiben(0x02, [nummer, max(0, min(110 if nummer == 2 else 180, int(winkel)))])

    def licht(self, farbe):
        """0 rot, 1 grün, 2 blau, 3 gelb, 4 lila, 5 türkis, 6 weiß, -1 aus."""
        self._schreiben(0x03, [int(farbe >= 0), max(0, min(6, int(farbe)))])

    def ruhe(self):
        self.stop()
        self.Ctrl_BEEP_Switch(0)

    def bereit(self):
        self.ruhe()
        self._schreiben(0x07, [1])  # Ultraschall an
        self._schreiben(0x05, [1])  # Empfänger der Fernbedienung an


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


# ---- Kamera und Zustand des Rechners ---------------------------------------------------------
class Kamera:
    """Liest nur, solange jemand zusieht, damit auch andere Programme an die Kamera kommen."""

    def __init__(self, probe: bool):
        self._probe, self._sperre = probe, threading.Lock()
        self._gefragt, self._laeuft, self._bild, self._grund = 0.0, False, b"", ""

    def holen(self) -> dict:
        if self._probe:
            x = int(160 + 120 * (time.time() % 4 - 2) / 2)
            bild = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240"><rect width="320" height="240" fill="#345"/><path d="M{x} 0L160 240" stroke="#111" stroke-width="18"/><text x="12" y="28" fill="#fff" font-family="Arial" font-size="16">Probebild ohne Kamera</text></svg>'
            return {"art": "image/svg+xml", "bild": base64.b64encode(bild.encode()).decode()}
        self._gefragt = time.monotonic()
        with self._sperre:
            if not self._laeuft:
                self._laeuft = True
                threading.Thread(target=self._lesen, daemon=True).start()
        return {"art": "image/jpeg", "bild": base64.b64encode(self._bild).decode(), "grund": self._grund}

    def _lesen(self) -> None:
        kamera = None
        try:
            import cv2

            kamera = cv2.VideoCapture(0)
            kamera.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            kamera.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            while time.monotonic() - self._gefragt < 3:
                da, bild = kamera.read()
                if not da:
                    raise OSError
                _, roh = cv2.imencode(".jpg", bild, [cv2.IMWRITE_JPEG_QUALITY, 70])
                self._bild, self._grund = roh.tobytes(), ""
                time.sleep(0.05)
        except ImportError:
            self._grund = "Auf dem Roboter fehlt OpenCV, deshalb gibt es kein Kamerabild."
        except Exception:
            self._grund = "Die Kamera liefert kein Bild. Vielleicht benutzt sie gerade ein anderes Programm, etwa ein Notebook im Jupyter des Roboters."
        finally:
            if kamera is not None:
                kamera.release()
            self._bild = b""
            if self._grund:
                time.sleep(2)  # nicht ununterbrochen neu versuchen
            self._laeuft = False


class Rechner:
    """Temperatur, Auslastung und WLAN des Raspberry Pi. Was sich nicht lesen lässt, fehlt."""

    def __init__(self):
        self._wann, self._stand, self._vorher = 0.0, {}, (0, 0)

    def stand(self) -> dict:
        if time.monotonic() - self._wann > 2:
            self._wann, self._stand = time.monotonic(), {}
            for name in ("temperatur", "cpu", "speicher", "wlan", "laufzeit"):
                try:
                    self._stand[name] = getattr(self, f"_{name}")()
                except (OSError, ValueError, IndexError, KeyError, ZeroDivisionError, StopIteration):
                    pass
        return self._stand

    def _temperatur(self):
        return round(int(Path("/sys/class/thermal/thermal_zone0/temp").read_text()) / 1000)

    def _cpu(self):
        zeiten = [int(z) for z in Path("/proc/stat").read_text().splitlines()[0].split()[1:]]
        gesamt, still = sum(zeiten), zeiten[3] + zeiten[4]
        davor, self._vorher = self._vorher, (gesamt, still)
        return round(100 * (1 - (still - davor[1]) / (gesamt - davor[0])))

    def _speicher(self):
        werte = dict(z.split(":") for z in Path("/proc/meminfo").read_text().splitlines())
        gesamt, frei = (int(werte[k].split()[0]) for k in ("MemTotal", "MemAvailable"))
        return round(100 * (1 - frei / gesamt))

    def _wlan(self):
        """Signalstärke in dBm. Als eigener Hotspot misst der Roboter keine."""
        return round(float(next(z for z in Path("/proc/net/wireless").read_text().splitlines()[2:]).split()[3]))

    def _laufzeit(self):
        return int(float(Path("/proc/uptime").read_text().split()[0]))


# ---- Aufsicht ------------------------------------------------------------------------------
class Aufsicht:
    """Startet höchstens ein Programm und sorgt dafür, dass danach alles stillsteht."""

    def __init__(self, probe: bool, schwarz: int, zeit: float):
        self.probe = self._probe = probe
        self._schwarz, self._zeit = schwarz, zeit
        self._sperre = threading.RLock()
        self._prozess = None
        self._kunde, self._gehoert, self._start = "", 0.0, 0.0
        self.nummer, self.ausgaben, self.werte, self.ende, self.name = 0, [], {}, "", ""
        self._gemessen = 0.0
        self._ton_bis = 0.0
        self._hand_bis = 0.0  # bis dahin darf die Steuerung von Hand fahren
        self.stellung = {"raeder": [0, 0, 0, 0], "schwenk": 90, "neigung": 25, "licht": -1}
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
            self._hand(0, 0, 0, 0)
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
            self._gemessen = 0.0  # gleich wieder selbst messen
            self._prozess = None

    def _hand(self, *raeder) -> None:
        self._bot.set_motors(*raeder)
        self.stellung["raeder"] = list(raeder)
        self._hand_bis = time.monotonic() + 0.6 if any(raeder) else 0.0

    def steuern(self, was: str, wert) -> bool:
        """Von Hand, nur solange kein Programm fährt. Räder drehen 0,6 Sekunden, wenn nichts nachkommt."""
        with self._sperre:
            if self._prozess:
                return False
            if was == "raeder":
                self._hand(*(max(-255, min(255, int(w))) for w in wert[:4]))
            elif was in ("schwenk", "neigung"):
                winkel = max(0, min(180 if was == "schwenk" else 110, int(wert)))
                self._bot.servo(1 if was == "schwenk" else 2, winkel)
                self.stellung[was] = winkel
            elif was == "licht":
                self.stellung["licht"] = max(-1, min(6, int(wert)))
                self._bot.licht(self.stellung["licht"])
            elif was == "ton":
                self._bot.Ctrl_BEEP_Switch(1 if wert else 0)
                self._ton_bis = time.monotonic() + 1 if wert else 0.0
            return True

    def umkehren(self) -> bool:
        """Vertauscht 0 und 1 der Liniensensoren und merkt es sich."""
        with self._sperre:
            if self._prozess:
                return False
            self._schwarz = 1 - self._schwarz
            self._bot = Roboter(platine(self._probe), self._schwarz)
            self._gemessen = 0.0
            try:
                ABLAGE.write_text(json.dumps({"schwarz": self._schwarz}), "utf-8")
            except OSError:
                pass
            return True

    def stopp(self, grund: str = "Angehalten.") -> None:
        with self._sperre:
            if self._prozess:
                self._beenden(self._prozess, grund)
            else:
                self._hand(0, 0, 0, 0)
                self._bot.ruhe()

    def lebenszeichen(self, kunde: str) -> None:
        if kunde and kunde == self._kunde:
            self._gehoert = time.monotonic()

    def _wachen(self) -> None:
        while True:
            time.sleep(0.1)
            prozess, jetzt = self._prozess, time.monotonic()
            with self._sperre:
                try:
                    if self._hand_bis and jetzt > self._hand_bis:
                        self._hand(0, 0, 0, 0)
                    if self._ton_bis and jetzt > self._ton_bis and not self._prozess:
                        self._ton_bis = 0.0
                        self._bot.Ctrl_BEEP_Switch(0)
                except OSError:
                    pass  # gleich noch einmal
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
                    self.werte = {"ir": self._bot.read_ir(), "us": self._bot.read_ultrasonic_mm(), "ton": self._ton_bis > 0,
                                  "raeder": self.stellung["raeder"], "taste": self._bot.taste(), "fern": self._bot.fernbedienung()}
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
<p id="bench">Programme kommen aus der BINF Bench. Dort im Fenster „Roboter“ auf „Verbinden“ klicken.</p>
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
    if (e.source !== chef || !BENCH.includes(e.origin) || !['/stand', '/start', '/stopp', '/umkehren', '/steuern', '/bild'].includes(e.data?.pfad)) return;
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


EIGENE_ADRESSE = re.compile(r"(\d{1,3}(\.\d{1,3}){3}|[\w-]+(\.local)?)(:\d+)?", re.ASCII)


def annahme(aufsicht: Aufsicht, name: str, code: str, bench: list[str]):
    sicher = name.replace("&", "&amp;").replace("<", "&lt;")
    seite = SEITE.replace("@NAME@", sicher).replace("@BENCH@", json.dumps(bench).replace("<", "\\u003c")).encode()
    daneben: dict[str, list[float]] = {}
    kamera, rechner = Kamera(aufsicht.probe), Rechner()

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
            """200, 401 bei falschem Code, 403 für fremde Seiten, 429 nach zehn Fehlversuchen in einer Minute."""
            # Der Kopf X-Zugang zwingt jeden Browser, vorher um Erlaubnis zu fragen. Die bekommt nur die Bench. Der Name im
            # Kopf Host hält Seiten ab, die ihre eigene Adresse auf den Roboter umbiegen.
            wo = self.headers.get("Host", "")
            herkunft = self.headers.get("Origin")
            if "X-Zugang" not in self.headers or not EIGENE_ADRESSE.fullmatch(wo) or herkunft not in (None, f"http://{wo}", *bench):
                return 403
            if not code:
                return 200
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
                    "ab": ab, "ausgaben": aufsicht.ausgaben[ab:], "stellung": aufsicht.stellung, "rechner": rechner.stand(), "ende": "" if laeuft else aufsicht.ende}

        def do_POST(self):
            try:
                self._annehmen()
            except (ConnectionError, TimeoutError):  # die Bench ist weg
                self.close_connection = True
            except Exception as fehler:  # ohne Antwort sähe es in der Bench so aus, als gäbe es den Roboter nicht
                traceback.print_exc()
                self._antwort(500, {"fehler": f"{type(fehler).__name__}: {fehler}"})

        def _annehmen(self):
            laenge = self.headers.get("Content-Length", "0")
            laenge = int(laenge) if laenge.isdigit() else 0
            if laenge > GROESSE:
                self.close_connection = True
                return self._antwort(413, {})
            roh = self.rfile.read(laenge)
            if self.path == "/stopp":  # darf jeder, ohne Code
                aufsicht.stopp()
                return self._antwort(200, {})
            if self.path not in ("/start", "/stand", "/umkehren", "/steuern", "/bild"):
                return self._antwort(404, {})
            if (darf := self._darf()) != 200:
                return self._antwort(darf, {})
            if self.path == "/bild":
                return self._antwort(200, kamera.holen())
            if self.path == "/umkehren":
                return self._antwort(200 if aufsicht.umkehren() else 409, {})
            try:
                auftrag = json.loads(roh)
                if self.path == "/stand":
                    return self._antwort(200, self._stand(dict(auftrag)))
                if self.path == "/steuern":
                    return self._antwort(200 if aufsicht.steuern(auftrag["was"], auftrag["wert"]) else 409, {})
                programm, funktion, kunde = (str(auftrag[k]) for k in ("code", "name", "kunde"))
            except (ValueError, KeyError, TypeError):
                return self._antwort(400, {})
            except OSError:  # die Platine antwortet nicht
                return self._antwort(503, {})
            if not aufsicht.starten(programm, funktion, kunde):
                return self._antwort(409, {})
            self._antwort(200, {"lauf": aufsicht.nummer})

    return Annahme


def wlan_name(iw: str) -> str:
    """Aus der Ausgabe von „iw dev“: das WLAN, das dieser Rechner selbst aufspannt."""
    for teil in iw.split("Interface ")[1:]:
        ssid = re.search(r"^\s*ssid (.+)$", teil, re.M)
        if ssid and re.search(r"^\s*type AP$", teil, re.M):
            return ssid[1].strip()
    return ""


def eigener_name() -> str:
    """So heißt der Roboter in der Bench wie sein WLAN, und niemand muss etwas eintippen."""
    try:
        weg = {**os.environ, "PATH": os.environ.get("PATH", "") + ":/usr/sbin:/sbin"}
        name = wlan_name(subprocess.run("iw dev", shell=True, env=weg, capture_output=True, text=True, timeout=5).stdout)
    except (OSError, subprocess.SubprocessError):
        name = ""
    return name or os.uname().nodename


def selbsttest(port: int, code: str) -> bool:
    """Fragt das laufende Programm so, wie es die Bench tut, auf jeder Adresse dieses Rechners."""
    try:
        adressen = [a for a in subprocess.run(["hostname", "-I"], capture_output=True, text=True).stdout.split() if ":" not in a]
    except OSError:
        adressen = []
    netz = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    gut = False
    for adresse in ["127.0.0.1", *adressen]:
        frage = urllib.request.Request(f"http://{adresse}:{port}/stand", b"{}", {"X-Zugang": code or "-", "Origin": BENCH[0], "Content-Type": "application/json"})
        try:
            with netz.open(frage, timeout=8) as antwort:
                werte = json.loads(antwort.read())["werte"]
                gut = True
                text = f"antwortet, Messwerte: {werte or 'keine, die Platine schweigt'}"
        except urllib.error.HTTPError as fehler:
            text = f"Fehler {fehler.code}: {fehler.read().decode('utf-8', 'replace')[:300]}"
        except (OSError, ValueError, KeyError) as fehler:
            text = f"keine Antwort ({fehler})"
        print(f"  http://{adresse}:{port}  {text}")
    return gut


def laeuft_cron() -> bool:
    for eintrag in Path("/proc").glob("[0-9]*/comm"):
        try:
            if eintrag.read_text().strip() in ("cron", "crond"):
                return True
        except OSError:
            pass
    return False


def einrichten(name: str, rest: list[str], port: int, code: str) -> None:
    """Startet das Programm jetzt und nach jedem Einschalten. Ein früher eingerichtetes wird ersetzt."""
    datei = str(Path(__file__).resolve())
    befehl = shlex.join([sys.executable, datei, "--name", name, *rest])
    try:
        alt = subprocess.run(["crontab", "-l"], capture_output=True, text=True).stdout.splitlines()
        zeilen = [z for z in alt if "raspbot_bench.py" not in z] + [f"@reboot {befehl} > {shlex.quote(str(PROTOKOLL))} 2>&1".replace("%", "\\%")]
        subprocess.run(["crontab", "-"], input="\n".join(zeilen) + "\n", text=True, check=True)
        immer = laeuft_cron()
    except (OSError, subprocess.CalledProcessError):
        immer = False
    for eintrag in Path("/proc").glob("[0-9]*/cmdline"):
        try:
            teile = eintrag.read_bytes().split(b"\0")
            if int(eintrag.parent.name) != os.getpid() and len(teile) > 1 and teile[1].endswith(b"raspbot_bench.py"):
                os.kill(int(eintrag.parent.name), signal.SIGTERM)
        except OSError:
            pass
    time.sleep(1)
    with open(PROTOKOLL, "w") as protokoll:
        prozess = subprocess.Popen(shlex.split(befehl), stdout=protokoll, stderr=protokoll, stdin=subprocess.DEVNULL, start_new_session=True)
    for _ in range(40):  # höchstens 10 s
        time.sleep(0.25)
        text = PROTOKOLL.read_text("utf-8")
        if "ist bereit" in text or prozess.poll() is not None:
            break
    print(text)
    print(f"Python {sys.version.split()[0]}, Benutzer {os.environ.get('USER', '?')}, {datei}{', im Container' if Path('/.dockerenv').exists() else ''}, {'mit' if immer else 'ohne'} Autostart")
    if "ist bereit" not in text or not selbsttest(port, code):
        sys.exit("Noch nicht fertig: Das Programm läuft nicht oder erreicht die Platine nicht. Schalte den Roboter aus und wieder ein und führe das hier noch einmal aus. Bleibt es dabei, schick diesen Text an die Person, die den Workshop betreut.")
    print("Fertig. " + ("Ab jetzt ist der Roboter nach jedem Einschalten bereit." if immer else "Nach dem nächsten Einschalten musst du das hier noch einmal ausführen.") + " Geh zurück zur Bench, sie verbindet sich gleich.")


def main() -> None:
    p = argparse.ArgumentParser(description="Verbindet einen Raspbot V2 mit der BINF Bench.")
    p.add_argument("--name", default="", help="steht in der Bench, sonst der Name seines WLANs, etwa „Raspbot-4“")
    p.add_argument("--probe", action="store_true", help="ohne Roboter ausprobieren")
    p.add_argument("--schwarz", type=int, choices=(0, 1), help="was der Sensor über schwarzem Band liefert (Standard: 0, oder was in der Bench umgekehrt wurde)")
    p.add_argument("--zeit", type=float, default=180, help="längste Fahrt in Sekunden")
    p.add_argument("--port", type=int, default=PORT)
    p.add_argument("--code", default="", help="sechsstelliger Zugangscode, ohne Angabe ist keiner nötig")
    p.add_argument("--einrichten", action="store_true", help="jetzt und nach jedem Einschalten starten")
    p.add_argument("--bench", action="append", default=[], help="weitere Adresse der Bench, etwa http://localhost:8000")
    p.add_argument("--fahrt", action="store_true", help=argparse.SUPPRESS)
    if sys.platform == "emscripten":
        sys.exit("Das hier ist die BINF Bench in deinem Browser. Das Programm muss im Jupyter des Roboters laufen: http://192.168.1.11:8889")
    a = p.parse_args()
    a.name = a.name or eigener_name()
    if a.fahrt:
        return fahrt(a.probe, a.schwarz)
    schwarz = a.schwarz
    if schwarz is None:
        try:
            schwarz = int(json.loads(ABLAGE.read_text("utf-8"))["schwarz"] == 1)
        except (OSError, ValueError, KeyError, TypeError):
            schwarz = 0
    if a.code and not re.fullmatch(r"\d{6}", a.code):
        sys.exit("Der Zugangscode muss aus 6 Ziffern bestehen.")
    if a.einrichten:
        rest = [*(["--schwarz", str(a.schwarz)] if a.schwarz is not None else []), "--zeit", f"{a.zeit:g}", "--port", str(a.port), *(["--code", a.code] if a.code else []), *(["--probe"] if a.probe else [])]
        return einrichten(a.name, rest + [x for b in a.bench for x in ("--bench", b)], a.port, a.code)
    for versuch in range(30):  # kurz nach dem Einschalten ist die Platine vielleicht noch nicht da
        try:
            aufsicht = Aufsicht(a.probe, schwarz, a.zeit)
            break
        except ImportError as fehler:
            sys.exit(f"Für die Platine fehlt ein Paket: {fehler}")
        except OSError as fehler:
            print(f"Die Platine des Raspbot antwortet nicht: {fehler}", flush=True)
            time.sleep(1)
    else:
        sys.exit("Ich gebe auf. Ohne Roboter ausprobieren geht mit --probe.")
    dienst = ThreadingHTTPServer(("127.0.0.1" if a.probe else "", a.port), annahme(aufsicht, a.name, a.code, BENCH + a.bench))
    dienst.daemon_threads = True

    def schluss(*_):
        aufsicht.stopp()
        os._exit(0)

    signal.signal(signal.SIGTERM, schluss)
    signal.signal(signal.SIGINT, schluss)
    wo = "localhost" if a.probe else "die Adresse des Roboters"
    port = "" if a.port == PORT else f":{a.port}"
    code = f"\nZugangscode: {a.code}" if a.code else ""
    print(f"{a.name} ist bereit.\nIn der Bench eintragen: {wo}{port}{code}", flush=True)
    dienst.serve_forever()


if __name__ == "__main__":
    main()
