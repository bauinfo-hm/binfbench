class Font:
    def __init__(self, family="TkDefaultFont", size=10, weight="normal", **_):
        self._werte = (family, size, weight)

    def __iter__(self):
        return iter(self._werte)
