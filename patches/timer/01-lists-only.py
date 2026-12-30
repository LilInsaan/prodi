# The timer picker offers lists only, in Focus mode and everywhere else (no recommended or recent tasks).
# A task still becomes the focus when you open that task and start focusing from it.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''function prodiFocusPicker() {
  const documentState = et();
  const timer = documentState.timer;
  const [open, setOpen] = L.useState(false);''', '''function prodiFocusPicker() {
  return p.jsx(prodiFocusFor, { large: !0 });
}
function prodiFocusPickerWithTasksOld() {
  const documentState = et();
  const timer = documentState.timer;
  const [open, setOpen] = L.useState(false);''', 'focus mode picker: lists only')
P.save()
