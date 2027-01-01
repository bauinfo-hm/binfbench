"""Macht aus dbmdz/german-gpt2 (MIT) die kleine Modelldatei: python umwandeln.py ORDNER_MIT_MODELL ZIELORDNER

Schichten mit 4 Bit in Gruppen zu 32, Wortliste und Stellen mit 8 Bit je Zeile, Maße der Gruppen mit 16 Bit.
"""
import json
import sys
from pathlib import Path

import numpy as np
from safetensors.numpy import load_file

LANG, TEIL = 256, 30_000_000


def vier(m):
    g = m.reshape(-1, 32)
    spitze = g[np.arange(len(g)), np.abs(g).argmax(1)]
    bester = np.full(len(g), np.inf)
    zahl, mass = np.zeros_like(g), np.zeros(len(g), g.dtype)
    for f in (1, .92, .85, .78, .7):
        for v in (1, -1):
            s = np.where(spitze == 0, 1e-9, spitze * v / -8 * f)[:, None]
            q = np.clip(np.round(g / s), -8, 7)
            z = (g * q).sum(1) / np.maximum((q * q).sum(1), 1)
            e = ((g - q * z[:, None]) ** 2).sum(1)
            b = e < bester
            zahl[b], mass[b], bester[b] = q[b], z[b], e[b]
    u = (zahl + 8).astype(np.uint8)
    return (u[:, :16] | u[:, 16:] << 4).tobytes(), mass.astype(np.float16)


def acht(m):
    s = np.maximum(np.abs(m).max(1), 1e-9) / 127
    return np.round(m / s[:, None]).astype(np.int8).tobytes(), s.astype(np.float32)


quelle, ziel = map(Path, sys.argv[1:])
w = {k.removeprefix("transformer."): v.astype(np.float32) for k, v in load_file(quelle / "model.safetensors").items()}
klein, genau, halb = [], [], []
for name in ("wte.weight", "wpe.weight"):
    a, s = acht(w[name] if name[1] == "t" else w[name][:LANG])
    klein.append(a), genau.append(s)
for i in range(12):
    for n in ("ln_1", "ln_2"):
        genau += [w[f"h.{i}.{n}.weight"], w[f"h.{i}.{n}.bias"]]
    for n in ("attn.c_attn", "attn.c_proj", "mlp.c_fc", "mlp.c_proj"):
        a, s = vier(w[f"h.{i}.{n}.weight"].T.copy())
        klein.append(a), halb.append(s), genau.append(w[f"h.{i}.{n}.bias"])
genau += [w["ln_f.weight"], w["ln_f.bias"]]
alles = b"".join([*klein, *(s.tobytes() for s in halb), *(g.tobytes() for g in genau)])

# Wortliste: Die Reihenfolge der Verbindungen reicht, um Texte genauso zu zerlegen wie das Original.
t = json.loads((quelle / "tokenizer.json").read_text("utf-8"))["model"]
worte = sorted(t["vocab"], key=t["vocab"].get)
assert [t["vocab"][x] for x in worte] == list(range(len(worte)))
verbindungen = [m if isinstance(m, str) else " ".join(m) for m in t["merges"]]
ziel.mkdir(parents=True, exist_ok=True)
(ziel / "woerter.json").write_text(json.dumps({"worte": worte, "verbindungen": verbindungen}, ensure_ascii=False, separators=(",", ":")), "utf-8")
teile = [alles[i:i + TEIL] for i in range(0, len(alles), TEIL)]
for i, x in enumerate(teile):
    (ziel / f"modell-{i + 1}.bin").write_bytes(x)
(ziel / "modell.json").write_text(json.dumps({"name": "german-gpt2", "zeilen": len(w["wte.weight"]), "klein": sum(map(len, klein)), "halb": sum(s.nbytes for s in halb), "genau": sum(map(np.size, genau)), "teile": len(teile), "bytes": len(alles)}), "utf-8")
print(f"{len(alles) / 1e6:.0f} MB in {len(teile)} Teilen")
