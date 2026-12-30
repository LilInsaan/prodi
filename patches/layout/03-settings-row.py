"""Settings > Preferences > Text: one new row, Interface size (Automatic, Smaller, Default, Larger), and its search entry."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
row_old = ('onChange: set("textSize") }) }),\n      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* one Arabic font, Calvino */,')
row_new = ('onChange: set("textSize") }) }),\n'
           '      p.jsx(prodiSxRow, { id: "interface-size", title: x("Interface size"), hint: x("Automatic grows the interface on large screens. Laptops stay as they are."), control: p.jsx(prodiSxSeg, { label: x("Interface size"), value: n.interfaceSize || "auto", options: [{ value: "auto", label: x("Automatic") }, { value: "smaller", label: x("Smaller") }, { value: "default", label: x("Default") }, { value: "larger", label: x("Larger") }], onChange: set("interfaceSize") }) }),\n'
           '      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* house style: fixed */,\n      null /* one Arabic font, Calvino */,')
P.replace(row_old, row_new, 'interface size row')
P.replace('["text-size", "Appearance", "Text", "Text size", "font zoom small large bigger tamaño de texto yazı boyutu حجم النص"],',
          '["text-size", "Appearance", "Text", "Text size", "font zoom small large bigger tamaño de texto yazı boyutu حجم النص"],\n  ["interface-size", "Appearance", "Text", "Interface size", "scale zoom bigger larger monitor display screen automatic tamaño de la interfaz pantalla arayüz boyutu ekran حجم الواجهة شاشة"],', 'search entry')
P.save()
