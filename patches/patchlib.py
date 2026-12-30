"""Shared helper for edits to source/app/app/index.html (a 7.8 MB built file). Every edit must match exactly once.
Usage in a patch script:
    import sys; sys.path.insert(0, '<path to patches>'); from patchlib import Patch
    P = Patch()                       # opens source/app/app/index.html of the project this script sits in
    P.replace(old, new, 'name')       # asserts old occurs exactly once; skipped (idempotent) if new is already present
    P.save()
Run it from anywhere: python3 patches/<area>/NN-name.py
"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
PAGE = os.path.join(HERE, '..', 'source', 'app', 'app', 'index.html')

class Patch:
    def __init__(self, path=PAGE):
        self.path = path
        self.s = open(path, encoding='utf-8').read()
    def replace(self, old, new, name):
        if new in self.s and old not in self.s:
            print('already applied:', name); return
        n = self.s.count(old)
        assert n == 1, ('patch', name, 'matches', n)
        self.s = self.s.replace(old, new)
        print('patched:', name)
    def save(self):
        open(self.path, 'w', encoding='utf-8').write(self.s)
