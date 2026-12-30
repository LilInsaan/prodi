"""Spark asked about a task knows which contact, company or deal the task is for."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace(
    '    "tags: " + ((t.tags || []).join(", ") || "none"),\n    "focus time so far: "',
    '    "tags: " + ((t.tags || []).join(", ") || "none"),\n    ...(t.crm && t.crm.id ? ["for: the CRM " + t.crm.type + " " + t.crm.name + " (CRM id " + t.crm.id + "). Use the prodi_crm tools to read or change it."] : []),\n    "focus time so far: "',
    'task brief: CRM link')
P.save()
