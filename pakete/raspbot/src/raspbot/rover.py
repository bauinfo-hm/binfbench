"""Der Simulator mit Aufzeichnung. Fahrt und Messwerte sind dieselben wie in raspbot_sim.RaspbotSim."""

from __future__ import annotations

import math

import numpy as np
from raspbot_sim import DT, ROBOT_L, ROBOT_W, US_ANGLES, US_X, RaspbotSim

JE_BILD = 5  # jeder fünfte Takt, also zehn Bilder je Sekunde
STILLSTAND = 10.0  # s
ABFRAGEN = 3000  # so oft darf ein Programm messen, ohne dass Zeit vergeht
BLOCK = 12
KEGEL = float(max(US_ANGLES)) + 1e-6
SPALTEN = ["x", "y", "w", "ir", "us", "ton", "weit", "stoss"]


class Stillstand(RuntimeError):
    """Der Rover kommt nicht mehr vom Fleck, der Rest der Fahrt brächte nichts Neues."""


class ZeitStehtStill(RuntimeError):
    """Eine Schleife misst immer weiter, ohne bot.step() aufzurufen."""


class Rover(RaspbotSim):
    def __init__(self, seed: int, *, bilder=None, still_beenden: bool = True, **mehr):
        self.bilder = {s: [] for s in SPALTEN}
        self._melden = bilder
        self._still_beenden = still_beenden
        self._abfragen = self._takte = 0
        self._ir, self._us = 15, None
        self._bloecke, self._zuletzt = None, (None, None)
        super().__init__(seed, **mehr)
        self._teile = np.array([*self._A.T, *self._D.T, self._seglen ** 2])
        self._kreise = [(*map(float, h.mean(0)), float(np.linalg.norm(h - h.mean(0), axis=1).max())) for h in self.obstacles]
        self._bloecke = self._einteilen()
        self._ruhe = (self._x, self._y, self._th, 0.0)
        self._bild()

    # ---- Schneller suchen -----------------------------------------------------------------
    def _einteilen(self):
        """Teilt die Strecke in Stücke: Mittelpunkt und Abstand zum fernsten Punkt darin."""
        n = len(self._pts) // BLOCK
        ecken = np.concatenate([self._pts, self._pts[:1]])
        stuecke = [ecken[i * BLOCK:(i + 1) * BLOCK + 1] for i in range(n)]
        mitte = np.array([s[BLOCK // 2] for s in stuecke])
        weite = np.array([np.linalg.norm(s - m, axis=1).max() for s, m in zip(stuecke, mitte)])
        return mitte[:, 0], mitte[:, 1], weite, np.arange(n * BLOCK).reshape(n, BLOCK)

    def _nearest(self, P):
        """Dasselbe Ergebnis wie im Simulator, sieht aber nur dort nach, wo der nächste Punkt liegen kann."""
        if self._bloecke is None or len(P) > 8:
            return super()._nearest(P)
        orte = P.tolist()
        if orte == self._zuletzt[0]:
            return self._zuletzt[1]  # Der Simulator fragt je Takt zweimal nach demselben Ort.
        px, py = sum(o[0] for o in orte) / len(orte), sum(o[1] for o in orte) / len(orte)
        umkreis = max(math.hypot(x - px, y - py) for x, y in orte)
        mx, my, weite, nummern = self._bloecke
        fern = np.sqrt((mx - px) ** 2 + (my - py) ** 2)
        i = nummern[fern - weite <= fern.min() + 2 * umkreis + 1e-9].ravel()
        ax, ay, dx, dy, laenge2 = self._teile[:, i]
        qx, qy = P[:, :1] - ax, P[:, 1:] - ay
        t = np.minimum(np.maximum((qx * dx + qy * dy) / laenge2, 0), 1)
        d2 = (qx - t * dx) ** 2 + (qy - t * dy) ** 2
        k = d2.argmin(1)
        r = np.arange(len(P))
        self._zuletzt = orte, (np.sqrt(d2[r, k]), i[k], t[r, k])
        return self._zuletzt[1]

    def _true_us(self):
        """Hindernisse, die sicher neben dem Messkegel liegen, braucht niemand durchzurechnen."""
        alle = self.obstacles
        ox, oy = self._x + math.cos(self._th) * US_X, self._y + math.sin(self._th) * US_X
        vorn = []
        for hindernis, (x, y, radius) in zip(alle, self._kreise):
            fern = math.hypot(x - ox, y - oy)
            neben = abs(math.remainder(math.atan2(y - oy, x - ox) - self._th, 2 * math.pi))
            if fern <= radius or neben <= KEGEL + math.asin(radius / fern):
                vorn.append(hindernis)
        if not vorn:
            return np.inf
        self.obstacles = vorn
        try:
            return super()._true_us()
        finally:
            self.obstacles = alle

    # ---- Messen ---------------------------------------------------------------------------
    def _gemessen(self):
        self._abfragen += 1
        if self._abfragen > ABFRAGEN:
            raise ZeitStehtStill(
                "Die Zeit steht still: Deine Schleife fragt den Rover immer wieder ab, ruft aber nie bot.step() auf. "
                "Schreib bot.step() als letzte Zeile in die Schleife."
            )

    def read_ir(self):
        self._gemessen()
        ir = super().read_ir()
        self._ir = sum(wert << i for i, wert in enumerate(ir))
        return ir

    def read_ultrasonic_mm(self):
        self._gemessen()
        self._us = super().read_ultrasonic_mm()
        return self._us

    @property
    def time(self) -> float:
        """Simulationszeit in s."""
        self._gemessen()
        return self._t

    # ---- Fahren ---------------------------------------------------------------------------
    def step(self):
        super().step()
        self._abfragen = 0
        self._takte += 1
        if self._takte % JE_BILD == 0:
            self._bild()
        if self._still_beenden and self._takte % 25 == 0:
            x, y, th, seit = self._ruhe
            if math.hypot(self._x - x, self._y - y) > 0.005 or abs(self._th - th) > 0.05:
                self._ruhe = (self._x, self._y, self._th, self._t)
            elif self._t - seit >= STILLSTAND:
                raise Stillstand(f"Der Rover steht seit {STILLSTAND:.0f} Sekunden.")

    def _bild(self):
        b = self.bilder
        b["x"].append(round(self._x * 1000))
        b["y"].append(round(self._y * 1000))
        b["w"].append(round(self._th * 1000))
        b["ir"].append(self._ir)
        b["us"].append(self._us)
        b["ton"].append(int(self._buzz_on))
        b["weit"].append(round(1000 * self._progress / self.track_length))
        b["stoss"].append(len(self._collisions))
        if self._melden and len(b["x"]) % 20 == 0:
            self._melden(self)

    def welt(self) -> dict:
        """Was das Fenster zum Zeichnen braucht, in Millimetern."""

        def punkte(feld):
            return [[round(x * 1000), round(y * 1000)] for x, y in feld]

        return {
            "band": punkte(self._pts[::12]), "ziel": punkte(self._finish), "hindernisse": [punkte(h) for h in self.obstacles],
            "rover": [round(ROBOT_L * 1000), round(ROBOT_W * 1000)], "laenge": round(self.track_length, 2), "takt": JE_BILD * DT,
        }
