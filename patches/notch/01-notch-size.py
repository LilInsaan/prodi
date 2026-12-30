# Owner: the notch must be narrow and resizable. The trim removed the notch look editor (house look is fixed), so the size
# lives in its own setting, notchSize: "slim" | "compact" | "wide", one row in Settings > Mac under Notch band.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''  return { ...prodiNotchDefaults, ...saved };
}
function prodiSetNotchLook(key, value) {''', '''  const size = settings && ["slim", "compact", "wide"].includes(settings.notchSize) ? settings.notchSize : "slim";
  return { ...prodiNotchDefaults, ...saved, ears: size };
}
function prodiSetNotchLook(key, value) {''', 'notch look reads notchSize')
P.replace('''children: sw("notch", x("Notch band"), x("A black band around the camera notch while a session runs"), settings.notchBand !== !1, "notchBand") }),''',
'''children: [sw("notch", x("Notch band"), x("A black band around the camera notch while a session runs"), settings.notchBand !== !1, "notchBand"),
      settings.notchBand !== !1 ? p.jsx(prodiSxRow, { id: "notch-size", title: x("Notch size"), hint: x("How far the band reaches past the camera"), control: p.jsx(prodiSxSeg, { label: x("Notch size"), value: ["slim", "compact", "wide"].includes(settings.notchSize) ? settings.notchSize : "slim", options: [{ value: "slim", label: x("Slim") }, { value: "compact", label: x("Compact") }, { value: "wide", label: x("Wide") }], onChange: (value) => Gt("notchSize", value) }) }) : null] }),''', 'notch size row')
if '"notch-size", "Mac"' not in P.s: P.replace('''  ["notch", "Mac", "Notch band", "Notch band", "camera island black band timer macbook", "mac"],''',
'''  ["notch", "Mac", "Notch band", "Notch band", "camera island black band timer macbook", "mac"],
  ["notch-size", "Mac", "Notch band", "Notch size", "notch width slim compact wide narrow resize", "mac"],''', 'notch size search entry')
P.save()
