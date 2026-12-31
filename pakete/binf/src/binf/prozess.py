"""subprocess, os.system und !befehl ohne Betriebssystem.

Der Browser kann keine Programme starten. Aufrufe von Python selbst laufen
deshalb hier im selben Interpreter: python datei.py, python -m modul und
python -c "...". Dazu kommen ein paar einfache Befehle wie ls und cat. Alles
andere bricht mit einem Hinweis ab, damit kein Aufruf scheinbar gelingt.
"""

import builtins
import contextlib
import importlib.metadata
import io
import os
import re
import runpy
import shlex
import subprocess
import sys
import sysconfig
import traceback


class NichtImBrowser(OSError):
    """Wird ohne Traceback angezeigt."""

    def _render_traceback_(self):
        return [str(self)]


def _nicht_moeglich(befehl):
    return NichtImBrowser(
        f"„{befehl}“ lässt sich nicht starten. Der Browser darf keine anderen Programme ausführen. "
        "Möglich sind „python datei.py“, „python -m modul“, „pip install paket“ sowie ls, cat, pwd und echo. "
        "Für andere Programme brauchst du eine Python-Installation auf deinem Rechner."
    )


def _ist_python(name):
    return name in ("", sys.executable) or bool(re.fullmatch(r"(python|py)[\d.]*(\.exe)?", os.path.basename(name).lower()))


def _pip(worte):
    if worte[:1] in (["list"], ["freeze"]):
        zeilen = {f"{d.metadata['Name']}=={d.version}" for d in importlib.metadata.distributions()}
        print("\n".join(sorted(zeilen, key=str.lower)))
        return 0
    if worte[:1] == ["install"]:
        from pyodide.ffi import can_run_sync, run_sync

        from .paket import installieren

        if can_run_sync():
            return 0 if run_sync(installieren(worte[1:])) else 1
        raise NichtImBrowser(
            "In diesem Browser geht das Installieren nur mit einer eigenen Zeile. Schreib in eine Zelle:\n"
            f"%pip {' '.join(worte)}"
        )
    raise _nicht_moeglich("pip " + " ".join(worte))


def _site(worte):
    # Pythons eigenes site-Modul kennt im Browser keinen Benutzerordner und bricht ab.
    # Pakete liegen hier alle an derselben Stelle, auch die selbst installierten.
    ort = "/" + sysconfig.get_path("purelib").lstrip("/")
    if "--user-site" in worte:
        print(ort)
    elif "--user-base" in worte:
        print(sys.prefix)
    else:
        print("sys.path = [", *(f"    {p!r}," for p in sys.path), "]", f"Pakete: {ort}", sep="\n")
    return 0


def _python(worte):
    while worte and worte[0] in ("-u", "-B", "-I", "-E", "-s", "-O"):
        worte = worte[1:]
    if not worte:
        raise _nicht_moeglich("python")
    erstes, rest = worte[0], worte[1:]
    if erstes in ("-V", "--version"):
        print("Python", sys.version.split()[0])
        return 0
    if erstes == "-m" and rest[:1] == ["pip"]:
        return _pip(rest[1:])
    if erstes == "-m" and rest[:1] == ["site"]:
        return _site(rest[1:])
    alt = sys.argv, sys.path[:]
    try:
        if erstes == "-c" and rest:
            sys.argv = ["-c", *rest[1:]]
            exec(compile(rest[0], "<string>", "exec"), {"__name__": "__main__", "__builtins__": __builtins__})
        elif erstes == "-m" and rest:
            sys.argv = rest[:]
            sys.path.insert(0, os.getcwd())
            runpy.run_module(rest[0], run_name="__main__", alter_sys=True)
        elif erstes.startswith("-"):
            raise _nicht_moeglich("python " + erstes)
        else:
            datei = erstes.replace("\\", "/")
            if not os.path.exists(datei):
                print(f"python: can't open file '{datei}': No such file or directory", file=sys.stderr)
                return 2
            sys.argv = [datei, *rest]
            sys.path.insert(0, os.path.dirname(os.path.abspath(datei)))
            runpy.run_path(datei, run_name="__main__")
    except SystemExit as ende:
        if ende.code is None or isinstance(ende.code, int):
            return ende.code or 0
        print(ende.code, file=sys.stderr)
        return 1
    except NichtImBrowser:
        raise
    except Exception:
        traceback.print_exc()
        return 1
    finally:
        sys.argv, sys.path[:] = alt
    return 0


def _ls(worte):
    pfade = [w.replace("\\", "/") for w in worte if not w.startswith("-")] or ["."]
    for pfad in pfade:
        if not os.path.exists(pfad):
            print(f"{pfad} gibt es nicht.", file=sys.stderr)
            return 2
        print("\n".join(sorted(n for n in os.listdir(pfad) if not n.startswith("."))) if os.path.isdir(pfad) else pfad)
    return 0


def _cat(worte):
    for pfad in (w.replace("\\", "/") for w in worte):
        if not os.path.isfile(pfad):
            print(f"Die Datei {pfad} gibt es nicht.", file=sys.stderr)
            return 1
        with open(pfad, encoding="utf-8", errors="replace") as datei:
            sys.stdout.write(datei.read())
    return 0


def _echo(worte):
    print(*worte)
    return 0


def _pwd(worte):
    print(os.getcwd())
    return 0


_BEFEHLE = {"ls": _ls, "dir": _ls, "cat": _cat, "type": _cat, "echo": _echo, "pwd": _pwd, "pip": _pip, "pip3": _pip}


def _aufteilen(args, shell):
    if isinstance(args, (str, bytes, os.PathLike)):
        text = os.fsdecode(args)
        zerlegt = shlex.shlex(text.replace("\\", "/") if '"' not in text else text, posix=True, punctuation_chars="|&;<>")
        zerlegt.whitespace_split, zerlegt.commenters = True, ""
        worte = list(zerlegt)
        if any(w and not w.strip("|&;<>") for w in worte):
            raise _nicht_moeglich(text)
    else:
        worte = [os.fsdecode(w) for w in args]
        if shell and len(worte) == 1:
            return _aufteilen(worte[0], True)
    if not worte:
        raise _nicht_moeglich("")
    return worte


def _eingabe(prompt=""):
    print(prompt, end="")
    zeile = sys.stdin.readline()
    if not zeile:
        raise EOFError("EOF when reading a line")
    return zeile.rstrip("\n")


class Popen(subprocess.Popen):
    """Führt den Aufruf sofort aus. Mit stdin=PIPE erst, wenn die Eingabe vollständig ist."""

    _child_created = False

    def __init__(self, args, bufsize=-1, executable=None, stdin=None, stdout=None, stderr=None, preexec_fn=None,
                 close_fds=True, shell=False, cwd=None, env=None, universal_newlines=None, startupinfo=None,
                 creationflags=0, restore_signals=True, start_new_session=False, pass_fds=(), *, encoding=None,
                 errors=None, text=None, **_):
        self.args, self.pid, self.returncode = args, os.getpid(), None
        self._worte = _aufteilen(args, shell)
        if not _ist_python(self._worte[0]) and self._worte[0].lower() not in _BEFEHLE:
            raise _nicht_moeglich(args if isinstance(args, str) else " ".join(self._worte))
        self._ziele, self._cwd, self._env = (stdout, stderr), cwd, env
        self.text_mode = bool(universal_newlines or text or encoding or errors)
        self._codierung = {"encoding": encoding or "utf-8", "errors": errors or "strict"}
        self.stdin = self.stdout = self.stderr = None
        if stdin == subprocess.PIPE:
            self.stdin = io.StringIO() if self.text_mode else io.BytesIO()
            self.stdin.close = lambda: self._starten()
        else:
            self._starten(stdin.read() if hasattr(stdin, "read") else None)

    def _starten(self, eingabe=None):
        if self.returncode is not None:
            return
        if self.stdin is not None:
            eingabe = (self.stdin.getvalue() or (b"" if not self.text_mode else "")) + (eingabe or type(self.stdin.getvalue())())
        if isinstance(eingabe, str):
            eingabe = eingabe.encode()
        aus = io.TextIOWrapper(io.BytesIO(), encoding="utf-8", write_through=True)
        fehler = aus if self._ziele[1] == subprocess.STDOUT else io.TextIOWrapper(io.BytesIO(), encoding="utf-8", write_through=True)
        alt = os.getcwd(), sys.stdin, dict(os.environ), builtins.input
        try:
            if self._cwd:
                os.chdir(self._cwd)
            if self._env is not None:
                os.environ.clear()
                os.environ.update(self._env)
            if eingabe is not None:
                sys.stdin = io.TextIOWrapper(io.BytesIO(eingabe), encoding="utf-8")
                builtins.input = _eingabe
            with contextlib.redirect_stdout(aus), contextlib.redirect_stderr(fehler):
                name = self._worte[0]
                self.returncode = (_python if _ist_python(name) else _BEFEHLE[name.lower()])(self._worte[1:])
        finally:
            os.chdir(alt[0])
            sys.stdin, builtins.input = alt[1], alt[3]
            os.environ.clear()
            os.environ.update(alt[2])
        self.stdout = self._ausgeben(aus, self._ziele[0], sys.stdout)
        if fehler is not aus:
            self.stderr = self._ausgeben(fehler, self._ziele[1], sys.stderr)

    def _ausgeben(self, quelle, ziel, sonst):
        daten = quelle.buffer.getvalue()
        if ziel == subprocess.PIPE:
            roh = io.BytesIO(daten)
            return io.TextIOWrapper(roh, **self._codierung) if self.text_mode else roh
        text = daten.decode("utf-8", "replace")
        if ziel is None:
            sonst.write(text)
        elif ziel != subprocess.DEVNULL and hasattr(ziel, "write"):
            try:
                ziel.write(text)
            except TypeError:
                ziel.write(daten)
        return None

    def communicate(self, input=None, timeout=None):
        self._starten(input)
        return tuple(s.read() if s is not None else None for s in (self.stdout, self.stderr))

    def wait(self, timeout=None):
        self._starten()
        return self.returncode

    def poll(self):
        return self.returncode

    def send_signal(self, sig):
        pass

    terminate = kill = lambda self: None

    def __exit__(self, *_):
        self._starten()

    def __del__(self, *_):
        pass


def system(befehl, sofort=False):
    if sofort:
        # Im Terminal erscheint die Ausgabe, während das Programm läuft.
        worte = _aufteilen(befehl, True)
        return _python(worte[1:]) if _ist_python(worte[0]) else _BEFEHLE[worte[0].lower()](worte[1:])
    if befehl.split()[:1] == ["git"]:
        raise NichtImBrowser(
            "Git gibt es im Terminal, nicht in der Zelle. Öffne es über das blaue + und „Terminal“ und gib dort ein:\n"
            f"{befehl}\nOder klick oben rechts auf „Git-Repo“."
        )
    return Popen(befehl, shell=True).wait()


def einrichten(ip):
    subprocess.Popen = Popen
    os.system = system

    def ip_system(befehl):
        ip.user_ns["_exit_code"] = system(ip.var_expand(befehl, depth=1))

    def ip_getoutput(befehl, split=True, depth=0):
        text = subprocess.run(ip.var_expand(befehl, depth=depth + 1), shell=True, stdout=-1, stderr=-2, text=True).stdout
        if not split:
            return text
        from IPython.utils.text import SList

        return SList(text.splitlines())

    ip.system = ip.system_raw = ip.system_piped = ip_system
    ip.getoutput = ip_getoutput
