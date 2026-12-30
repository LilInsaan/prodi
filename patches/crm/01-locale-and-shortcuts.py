"""CRM bug (a): 'locale is not defined'.
Root cause: prodiReminderWhen31 (the Reminders panel) reads a free variable `locale` that does not exist. The panel opens when
the person presses R with focus outside a text field; in the CRM a Details editor opened without focus, so typing the letters of
a company field ("retail") pressed R, opened Reminders, and the panel crashed the window. Two fixes:
  1. define the locale inside prodiReminderWhen31;
  2. the global T / R shortcuts stay quiet while a CRM popover, editor or sheet is open."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('function prodiReminderWhen31(at) {\n  const d = new Date(at);',
          'function prodiReminderWhen31(at) {\n  let locale = "en";\n  try { locale = prodiLocale(It().settings.language); } catch {}\n  const d = new Date(at);',
          'reminder locale')
P.replace('if (ui.dialog || ui.focusMode || ui.selectedTaskId || ui.openTaskId || document.querySelector(".settings-window, .cr7-overlay")) return;',
          'if (ui.dialog || ui.focusMode || ui.selectedTaskId || ui.openTaskId || document.querySelector(".settings-window, .cr7-overlay, .crm-layer, .crm-prop.editing, .crm-sheet-backdrop")) return;',
          'T and R quiet in CRM editors')
P.save()
