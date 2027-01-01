"""
raspbot_sim.py – 2D-Simulator für den Yahboom Raspbot V2
Bauinformatik 2, Hochschule München (Fakultät 02)

Der Simulator bildet die für die Modularbeit relevanten Teile des Roboters nach:
  * Mecanum-Fahrwerk (4 Motoren, Geschwindigkeit -255 … 255, Totzone, Trägheit, Schlupf)
  * 4-Kanal-IR-Linensensor (digital, 0 = schwarzes Band erkannt – wie am echten Roboter)
  * Ultraschallsensor (Entfernung in mm, mit Rauschen und gelegentlichen Fehlmessungen)
  * Summer (Buzzer)

Jede Matrikelnummer (seed) erzeugt einen eigenen Parcours, eigene Hindernisse und
eigene, nicht angezeigte Fahrwerksparameter (Motorverstärkung, Drehschlupf …).
Werte, die auf einem Seed funktionieren, funktionieren deshalb nicht automatisch
auf einem anderen – genau wie auf einem echten Bodenbelag.

Benötigt: Python ≥ 3.9, numpy, matplotlib

Minimalbeispiel:
    from raspbot_sim import RaspbotSim
    bot = RaspbotSim(seed=12345678)          # Ihre Matrikelnummer
    bot.set_motors(80, 80, 80, 80)           # geradeaus
    bot.sleep(1.0)                           # 1 s simulierte Zeit
    bot.stop()
    print(bot.read_ir(), bot.read_ultrasonic_mm())
    bot.plot()
"""

from __future__ import annotations

import csv
import math
import threading
import time as _walltime

import numpy as np

__version__ = "1.0"

# ---------------------------------------------------------------------------
# Feste Geometrie (orientiert am Raspbot V2, Angaben in Metern)
# ---------------------------------------------------------------------------
TAPE_W = 0.019                     # Isolierband 19 mm
ROBOT_L, ROBOT_W = 0.22, 0.16      # Grundriss Fahrzeug
LX, LY = 0.075, 0.070              # halber Rad- bzw. Spurabstand
IR_X = 0.10                        # IR-Leiste vor dem Fahrzeugmittelpunkt
IR_Y = (0.036, 0.012, -0.012, -0.036)   # links -> rechts (y positiv = links)
US_X = 0.11                        # Ultraschall vor dem Mittelpunkt
US_ANGLES = np.radians([-15, -7.5, 0, 7.5, 15])
US_MAX_MM = 4000
DT = 0.02                          # Simulationstakt 50 Hz
VMAX = 0.55                        # m/s bei Motorwert 255 (nominal)
MAX_SIM_TIME = 300.0               # s


class SimulationTimeout(RuntimeError):
    """Die maximale Simulationszeit wurde überschritten."""


class SensorOnlyError(RuntimeError):
    """Im Wettkampfmodus sind nur Sensoren erlaubt (keine Pose)."""


# ---------------------------------------------------------------------------
# Hilfsfunktionen Geometrie
# ---------------------------------------------------------------------------
def _rect_corners(cx, cy, th, length, width):
    c, s = math.cos(th), math.sin(th)
    hl, hw = length / 2, width / 2
    pts = [(hl, hw), (-hl, hw), (-hl, -hw), (hl, -hw)]
    return np.array([(cx + c * x - s * y, cy + s * x + c * y) for x, y in pts])


def _polys_intersect(P, Q):
    """Separating-Axis-Test für zwei konvexe Polygone."""
    for poly in (P, Q):
        for i in range(len(poly)):
            e = poly[(i + 1) % len(poly)] - poly[i]
            n = np.array([-e[1], e[0]])
            a, b = P @ n, Q @ n
            if a.max() < b.min() or b.max() < a.min():
                return False
    return True


def _seg_point_dist(P, A, B):
    d = B - A
    t = np.clip(((P - A) @ d) / (d @ d), 0, 1)
    return np.linalg.norm(P - (A + t * d))


def _poly_dist(P, Q):
    if _polys_intersect(P, Q):
        return 0.0
    best = np.inf
    for X, Y in ((P, Q), (Q, P)):
        for p in X:
            for i in range(len(Y)):
                best = min(best, _seg_point_dist(p, Y[i], Y[(i + 1) % len(Y)]))
    return best


def _ray_poly(o, d, poly):
    """Abstand entlang Strahl o + t*d bis Polygon (inf, falls kein Treffer)."""
    best = np.inf
    for i in range(len(poly)):
        a, b = poly[i], poly[(i + 1) % len(poly)]
        e = b - a
        den = d[0] * e[1] - d[1] * e[0]
        if abs(den) < 1e-12:
            continue
        w = a - o
        t = (w[0] * e[1] - w[1] * e[0]) / den
        u = (w[0] * d[1] - w[1] * d[0]) / den
        if t >= 0 and 0 <= u <= 1:
            best = min(best, t)
    return best


# ---------------------------------------------------------------------------
# Simulator
# ---------------------------------------------------------------------------
class RaspbotSim:
    """Simulierter Raspbot V2.

    Parameter
    ---------
    seed      : int   – Ihre Matrikelnummer (bestimmt Parcours und Fahrwerk)
    parcours  : bool  – True: Klebeband-Parcours mit Hindernissen (Challenge 1)
                        False: freie Bodenfläche (Challenge 2)
    realtime  : bool  – True: Simulation läuft in Echtzeit (für Kamera-Kopplung)
    wettkampf : bool  – True: pose() ist gesperrt (so wird bewertet)
    max_time  : float – Abbruch nach dieser Simulationszeit in s
    """

    # Motor-IDs wie am echten Roboter: 0 = L1 (vorne links), 1 = L2 (hinten links),
    #                                   2 = R1 (vorne rechts), 3 = R2 (hinten rechts)

    def __init__(self, seed: int, parcours: bool = True, realtime: bool = False,
                 wettkampf: bool = False, max_time: float = MAX_SIM_TIME):
        self.seed = int(seed)
        self.parcours = parcours
        self.realtime = realtime
        self.wettkampf = wettkampf
        self.max_time = max_time
        self._lock = threading.RLock()
        self._rng = np.random.default_rng(self.seed)
        self._noise = np.random.default_rng(self.seed + 7919)

        # --- verdeckte Fahrwerksparameter (je Seed verschieden) -------------
        r = self._rng
        g = r.uniform(0.85, 1.15)
        self._gain = g * (1 + r.normal(0, 0.03, 4))      # je Rad
        self._deadband = r.uniform(18, 32)                # Motorwerte
        self._tau = r.uniform(0.06, 0.12)                 # Trägheit in s
        self._rot_eff = r.uniform(0.70, 0.92)             # Drehschlupf
        self._strafe_eff = r.uniform(0.65, 0.85)          # Seitwärts-Wirkungsgrad
        self._vel_noise = 0.03
        self._us_glitch = 0.01
        self._ir_flip = 0.002

        # --- Welt ------------------------------------------------------------
        self.obstacles: list[np.ndarray] = []
        if parcours:
            self._make_track()
            self._make_obstacles()
            s0 = 0.15
            i0 = int(np.searchsorted(self._cum, s0))
            x0, y0 = self._pts[i0]
            th0 = self._heading[i0]
            nrm = np.array([-math.sin(th0), math.cos(th0)])
            off = self._rng.uniform(-0.01, 0.01)
            self._x, self._y = x0 + off * nrm[0], y0 + off * nrm[1]
            self._th = th0 + self._rng.uniform(-0.05, 0.05)
        else:
            self._x, self._y, self._th = 0.0, 0.0, 0.0

        # --- Zustand ---------------------------------------------------------
        self._t = 0.0
        self._u = np.zeros(4)          # Motorbefehle
        self._v = np.zeros(4)          # tatsächliche Radgeschwindigkeiten m/s
        self._buzz_until = -1.0
        self._buzz_on = False
        self._last_s = self._s_of(np.array([[self._x, self._y]]))[0] if parcours else 0.0
        self._progress = self._last_s
        self._lap_time = None
        self._left_track = False
        self._collisions: list[tuple[float, int]] = []
        self._in_collision = set()
        self._beeps: list[float] = []
        self._log: list[dict] = []
        self._wall0 = _walltime.perf_counter()
        self._record()

    # =====================================================================
    # Weltgenerierung
    # =====================================================================
    def _make_track(self):
        r = self._rng
        for _ in range(200):
            A, B = r.uniform(1.3, 1.7), r.uniform(0.8, 1.05)
            a3, p3 = r.uniform(0.0, 0.12), r.uniform(0, 2 * np.pi)
            a2, p2 = r.uniform(0.0, 0.08), r.uniform(0, 2 * np.pi)
            t = np.linspace(0, 2 * np.pi, 2400, endpoint=False)
            f = 1 + a3 * np.cos(3 * t + p3) + a2 * np.cos(2 * t + p2)
            x, y = A * np.cos(t) * f, B * np.sin(t) * f
            dx, dy = np.gradient(x), np.gradient(y)
            ddx, ddy = np.gradient(dx), np.gradient(dy)
            k = (dx * ddy - dy * ddx) / (dx ** 2 + dy ** 2) ** 1.5
            if np.min(1 / np.abs(k)) >= 0.32:
                break
        # Start an einer ruhigen Stelle
        cand = np.where(np.abs(k) < 1 / 1.2)[0]
        start = int(r.choice(cand)) if len(cand) else 0
        pts = np.stack([x, y], 1)
        self._pts = np.roll(pts, -start, axis=0)
        self._kappa = np.roll(k, -start)
        self._A = self._pts
        self._D = np.roll(self._pts, -1, axis=0) - self._pts
        self._seglen = np.linalg.norm(self._D, axis=1)
        self._cum = np.concatenate([[0], np.cumsum(self._seglen)[:-1]])
        self.track_length = float(self._seglen.sum())
        self._heading = np.arctan2(self._D[:, 1], self._D[:, 0])
        # Start-/Ziel-Querbalken
        th = self._heading[0]
        self._finish = _rect_corners(*self._pts[0], th, 0.04, 0.20)

    def _make_obstacles(self):
        r = self._rng
        L = self.track_length
        n = int(r.integers(1, 4))
        ok = []
        for i in range(len(self._pts)):
            s = self._cum[i]
            if not (0.20 * L < s < 0.85 * L):
                continue
            win = np.abs(((self._cum - s + L / 2) % L) - L / 2) < 0.6
            if np.max(np.abs(self._kappa[win])) < 1 / 1.0:
                ok.append(i)
        placed = []
        for _ in range(500):
            if len(placed) == n or not ok:
                break
            i = int(r.choice(ok))
            s = self._cum[i]
            if all(abs(((s - p + L / 2) % L) - L / 2) > 1.5 for p in placed):
                placed.append(s)
                th = self._heading[i]
                nrm = np.array([-math.sin(th), math.cos(th)])
                c = self._pts[i] + r.uniform(-0.02, 0.02) * nrm
                self.obstacles.append(
                    _rect_corners(c[0], c[1], th, r.uniform(0.10, 0.18), r.uniform(0.10, 0.20)))
        self._obstacle_s = placed

    # =====================================================================
    # Geometrische Abfragen
    # =====================================================================
    def _nearest(self, P):
        AP = P[:, None, :] - self._A[None]
        t = np.clip(np.einsum("nmk,mk->nm", AP, self._D) / (self._seglen ** 2), 0, 1)
        C = self._A[None] + t[..., None] * self._D[None]
        d2 = np.sum((P[:, None, :] - C) ** 2, -1)
        idx = np.argmin(d2, 1)
        rows = np.arange(len(P))
        return np.sqrt(d2[rows, idx]), idx, t[rows, idx]

    def _s_of(self, P):
        _, idx, t = self._nearest(P)
        return self._cum[idx] + t * self._seglen[idx]

    def _ir_points(self):
        c, s = math.cos(self._th), math.sin(self._th)
        return np.array([(self._x + c * IR_X - s * y, self._y + s * IR_X + c * y) for y in IR_Y])

    def _footprint(self, x=None, y=None, th=None):
        return _rect_corners(self._x if x is None else x, self._y if y is None else y,
                             self._th if th is None else th, ROBOT_L, ROBOT_W)

    def _true_us(self):
        c, s = math.cos(self._th), math.sin(self._th)
        o = np.array([self._x + c * US_X, self._y + s * US_X])
        best = np.inf
        for a in US_ANGLES:
            d = np.array([math.cos(self._th + a), math.sin(self._th + a)])
            for ob in self.obstacles:
                best = min(best, _ray_poly(o, d, ob))
        return best

    # =====================================================================
    # Aktoren – API wie am Roboter
    # =====================================================================
    def Ctrl_Muto(self, motor_id: int, speed: int):
        """Einzelnen Motor setzen. motor_id 0..3 (L1, L2, R1, R2), speed -255..255."""
        with self._lock:
            self._u[int(motor_id)] = float(np.clip(speed, -255, 255))

    def Ctrl_Car(self, motor_id: int, motor_dir: int, motor_speed: int):
        """Wie Raspbot-Bibliothek: motor_dir 0 = vorwärts, 1 = rückwärts, speed 0..255."""
        self.Ctrl_Muto(motor_id, motor_speed if motor_dir == 0 else -motor_speed)

    def set_motors(self, l1, l2, r1, r2):
        """Alle vier Motoren auf einmal (L1 vorne links, L2 hinten links, R1 vorne rechts, R2 hinten rechts)."""
        with self._lock:
            self._u[:] = np.clip([l1, l2, r1, r2], -255, 255)

    def stop(self):
        self.set_motors(0, 0, 0, 0)

    def Ctrl_BEEP_Switch(self, state: int):
        """Summer an (1) / aus (0)."""
        with self._lock:
            on = bool(state)
            if on and not self._buzz_on:
                self._beeps.append(self._t)
            self._buzz_on = on
            self._buzz_until = -1.0

    def beep(self, dauer: float = 0.2):
        """Kurzer Signalton, nicht blockierend."""
        with self._lock:
            self._beeps.append(self._t)
            self._buzz_on = True
            self._buzz_until = self._t + dauer

    # =====================================================================
    # Sensoren
    # =====================================================================
    def read_ir(self) -> tuple[int, int, int, int]:
        """IR-Leiste links -> rechts. 0 = schwarzes Band unter dem Sensor, 1 = heller Boden."""
        with self._lock:
            if not self.parcours:
                return (1, 1, 1, 1)
            P = self._ir_points()
            d, _, _ = self._nearest(P)
            on = d < TAPE_W / 2
            # Start-/Zielbalken
            th0 = self._heading[0]
            rel = P - self._pts[0]
            along = rel @ np.array([math.cos(th0), math.sin(th0)])
            cross = rel @ np.array([-math.sin(th0), math.cos(th0)])
            on |= (np.abs(along) < 0.02) & (np.abs(cross) < 0.10)
            flip = self._noise.random(4) < self._ir_flip
            on = np.logical_xor(on, flip)
            return tuple(int(not v) for v in on)

    def read_ultrasonic_mm(self) -> int:
        """Entfernung in mm (20 … 4000). Verrauscht, gelegentlich Fehlmessungen."""
        with self._lock:
            if self._noise.random() < self._us_glitch:
                return int(self._noise.uniform(20, US_MAX_MM))
            d = self._true_us() * 1000
            if not np.isfinite(d) or d > US_MAX_MM:
                return US_MAX_MM
            d = d + self._noise.normal(0, 4 + 0.01 * d)
            return int(np.clip(d, 20, US_MAX_MM))

    # =====================================================================
    # Zeit
    # =====================================================================
    @property
    def time(self) -> float:
        """Simulationszeit in s."""
        return self._t

    def step(self):
        """Einen Takt (20 ms) weiterrechnen."""
        with self._lock:
            if self._t >= self.max_time:
                raise SimulationTimeout(f"max_time = {self.max_time} s überschritten")
            u = self._u.copy()
            eff = np.where(np.abs(u) < self._deadband, 0.0, u)
            target = self._gain * eff / 255 * VMAX
            self._v += (target - self._v) * min(1.0, DT / self._tau)
            v = self._v * (1 + self._noise.normal(0, self._vel_noise, 4))
            fl, rl, fr, rr = v
            vx = (fl + rl + fr + rr) / 4
            vy = (-fl + rl + fr - rr) / 4 * self._strafe_eff
            w = (-fl - rl + fr + rr) / (4 * (LX + LY)) * self._rot_eff
            c, s = math.cos(self._th), math.sin(self._th)
            nx = self._x + (vx * c - vy * s) * DT
            ny = self._y + (vx * s + vy * c) * DT
            nth = self._th + w * DT
            fp = self._footprint(nx, ny, nth)
            blocked = False
            for k, ob in enumerate(self.obstacles):
                if _polys_intersect(fp, ob):
                    blocked = True
                    if k not in self._in_collision:
                        self._collisions.append((self._t, k))
                        self._in_collision.add(k)
                else:
                    self._in_collision.discard(k)
            if blocked:
                self._v[:] = 0
            else:
                self._x, self._y, self._th = nx, ny, nth
            self._t += DT
            if self._buzz_until >= 0 and self._t >= self._buzz_until:
                self._buzz_on, self._buzz_until = False, -1.0
            if self.parcours:
                self._update_progress()
            self._record()
        if self.realtime:
            lag = self._t - (_walltime.perf_counter() - self._wall0)
            if lag > 0:
                _walltime.sleep(lag)

    def sleep(self, sekunden: float):
        """Simulationszeit vergehen lassen (Motoren laufen mit den aktuellen Werten weiter)."""
        n = max(1, int(round(sekunden / DT)))
        for _ in range(n):
            self.step()

    # =====================================================================
    # Pose (nur zum Kalibrieren / Auswerten, im Wettkampf gesperrt)
    # =====================================================================
    def pose(self):
        """(x [m], y [m], theta [rad]) – entspricht Nachmessen mit Maßband und Winkelmesser."""
        if self.wettkampf:
            raise SensorOnlyError("Im Wettkampfmodus ist pose() nicht verfügbar.")
        return self._x, self._y, self._th

    def trajectory(self):
        """Arrays t, x, y, theta der gesamten Fahrt."""
        if self.wettkampf:
            raise SensorOnlyError("Im Wettkampfmodus ist trajectory() nicht verfügbar.")
        a = np.array([[r["t"], r["x"], r["y"], r["theta"]] for r in self._log])
        return a[:, 0], a[:, 1], a[:, 2], a[:, 3]

    # =====================================================================
    # Protokoll & Auswertung
    # =====================================================================
    def _update_progress(self):
        P = np.array([[self._x, self._y]])
        d, _, _ = self._nearest(P)
        if d[0] > 0.6:
            self._left_track = True
        s = self._s_of(P)[0]
        L = self.track_length
        ds = ((s - self._last_s + L / 2) % L) - L / 2
        self._progress += ds
        self._last_s = s
        if self._lap_time is None and self._progress >= L - 0.25:
            self._lap_time = self._t

    def _record(self):
        self._log.append(dict(
            t=round(self._t, 3), x=self._x, y=self._y, theta=self._th,
            u_l1=self._u[0], u_l2=self._u[1], u_r1=self._u[2], u_r2=self._u[3],
            buzzer=int(self._buzz_on), progress=self._progress))

    def save_log(self, pfad: str):
        """Fahrprotokoll als CSV speichern."""
        with open(pfad, "w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=list(self._log[0].keys()))
            w.writeheader()
            w.writerows(self._log)

    def info(self) -> dict:
        """Sichtbare Eckdaten des Szenarios (Fahrwerksparameter bleiben verborgen)."""
        d = dict(seed=self.seed, version=__version__)
        if self.parcours:
            d.update(track_length_m=round(self.track_length, 2), n_obstacles=len(self.obstacles))
        return d

    def report(self) -> dict:
        """Bewertungskennzahlen der Fahrt (Challenge 1)."""
        if not self.parcours:
            raise RuntimeError("report() ist nur im Parcours-Modus verfügbar.")
        L = self.track_length
        log = self._log
        t = np.array([r["t"] for r in log])
        X = np.array([[r["x"], r["y"]] for r in log])
        prog = np.array([r["progress"] for r in log])
        d, _, _ = self._nearest(X[::5])
        # Abweichung nur außerhalb der Hindernis-Zonen
        mask = np.ones(len(d), bool)
        sv = (prog[::5] % L)
        for so in self._obstacle_s:
            mask &= np.abs(((sv - so + L / 2) % L) - L / 2) > 0.8
        dev = d[mask] if mask.any() else d
        spd = np.r_[0, np.linalg.norm(np.diff(X, axis=0), axis=1) / DT]

        obst = []
        for k, (ob, so) in enumerate(zip(self.obstacles, self._obstacle_s)):
            # erster Zeitpunkt mit wahrem Frontabstand < 400 mm
            t_near, clearance = None, np.inf
            c_ob = ob.mean(0)
            for i in range(0, len(log), 2):
                if math.hypot(log[i]["x"] - c_ob[0], log[i]["y"] - c_ob[1]) > 0.7:
                    continue
                fp = _rect_corners(log[i]["x"], log[i]["y"], log[i]["theta"], ROBOT_L, ROBOT_W)
                cl = _poly_dist(fp, ob)
                clearance = min(clearance, cl)
                if t_near is None and cl < 0.40 - (US_X - ROBOT_L / 2):
                    t_near = log[i]["t"]
            stopped = beeped = False
            if t_near is not None:
                w = (t >= t_near - 0.3) & (t <= t_near + 1.0)
                stopped = bool(np.any(spd[w] < 0.02))
                beeped = any(t_near - 1.0 <= b <= t_near + 2.0 for b in self._beeps)
            obst.append(dict(hindernis=k, angehalten=stopped, signalton=beeped,
                             min_abstand_mm=None if not np.isfinite(clearance) else round(clearance * 1000),
                             kollision=any(c[1] == k for c in self._collisions)))

        final_stop = bool(self._lap_time is not None and spd[-1] < 0.01
                          and L - 0.25 <= prog[-1] <= L + 0.5)
        return dict(
            seed=self.seed,
            runde_komplett=self._lap_time is not None,
            rundenzeit_s=None if self._lap_time is None else round(self._lap_time, 2),
            kontrolliert_gestoppt=final_stop,
            fortschritt_prozent=round(float(100 * prog[-1] / L), 1),
            kollisionen=len(self._collisions),
            parcours_verlassen=self._left_track,
            mittl_abweichung_mm=round(float(np.mean(dev)) * 1000, 1),
            max_abweichung_mm=round(float(np.max(dev)) * 1000, 1),
            signaltoene=len(self._beeps),
            hindernisse=obst,
            simzeit_s=round(self._t, 2),
        )

    def plot(self, ax=None, titel=None):
        """Parcours, Hindernisse und gefahrene Bahn darstellen."""
        import matplotlib.pyplot as plt
        from matplotlib.patches import Polygon
        if ax is None:
            _, ax = plt.subplots(figsize=(9, 6))
        X = np.array([[r["x"], r["y"]] for r in self._log])
        if self.parcours:
            P = np.vstack([self._pts, self._pts[:1]])
            ax.plot(P[:, 0], P[:, 1], color="0.15", lw=3, label="Klebeband")
            ax.add_patch(Polygon(self._finish, color="0.15"))
            for ob in self.obstacles:
                ax.add_patch(Polygon(ob, color="tab:red", alpha=0.7))
        ax.plot(X[:, 0], X[:, 1], color="tab:blue", lw=1.2, label="Bahn (Mittelpunkt)")
        ax.plot(*X[0], "o", color="tab:green", label="Start")
        for b in self._beeps:
            i = min(int(round(b / DT)), len(X) - 1)
            ax.plot(*X[i], "*", color="gold", ms=12, mec="k")
        for c, _ in self._collisions:
            i = min(int(round(c / DT)), len(X) - 1)
            ax.plot(*X[i], "x", color="red", ms=12, mew=3)
        fp = self._footprint()
        ax.add_patch(Polygon(fp, fill=False, ec="tab:blue", lw=1.5))
        ax.set_aspect("equal")
        ax.grid(alpha=0.3)
        ax.set_xlabel("x [m]")
        ax.set_ylabel("y [m]")
        ax.set_title(titel or f"Raspbot-Sim · Seed {self.seed} · t = {self._t:.1f} s")
        ax.legend(loc="upper right", fontsize=8)
        return ax


# ---------------------------------------------------------------------------
# Bewertungslauf
# ---------------------------------------------------------------------------
def evaluate(run, seeds, max_time: float = 180.0, verbose: bool = True):
    """Führt run(bot) auf mehreren Seeds im Wettkampfmodus aus.

    run   : Funktion, die einen RaspbotSim erhält und die Runde fährt
    seeds : Liste von Seeds (z. B. range(100, 110))
    """
    results = []
    for sd in seeds:
        bot = RaspbotSim(seed=sd, wettkampf=True, max_time=max_time)
        fehler = None
        try:
            run(bot)
        except SimulationTimeout:
            fehler = "Timeout"
        except Exception as e:                      # noqa: BLE001
            fehler = f"{type(e).__name__}: {e}"
        rep = bot.report()
        rep["fehler"] = fehler
        rep["bestanden"] = bool(
            rep["runde_komplett"] and rep["kontrolliert_gestoppt"] and rep["kollisionen"] == 0
            and not rep["parcours_verlassen"]
            and all(h["angehalten"] and h["signalton"] for h in rep["hindernisse"]))
        results.append(rep)
        if verbose:
            print(f"Seed {sd:>10}: {'OK  ' if rep['bestanden'] else 'FAIL'} | "
                  f"Runde {rep['fortschritt_prozent']:5.1f} % | "
                  f"Zeit {rep['rundenzeit_s']} s | Koll. {rep['kollisionen']} | "
                  f"Abw. Ø {rep['mittl_abweichung_mm']} mm | "
                  f"Hind. {sum(h['angehalten'] and h['signalton'] for h in rep['hindernisse'])}"
                  f"/{len(rep['hindernisse'])}" + (f" | {fehler}" if fehler else ""))
    if verbose:
        n = sum(r["bestanden"] for r in results)
        print(f"\nBestanden: {n}/{len(results)}")
    return results


if __name__ == "__main__":
    bot = RaspbotSim(seed=12345678)
    print(bot.info())
    print("IR:", bot.read_ir(), "US:", bot.read_ultrasonic_mm(), "mm")
