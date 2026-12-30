# The Christmas / birthday hat is part of THE Dock icon, decided in one place (prodiSyncDockIcon), so the plain icon can no
# longer overwrite it at launch, and the main process writes whatever this sends onto Prodi.app so it survives quitting.
import sys, os; sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''function prodiSyncDockIcon(settings) {
  if (!Ce || !Ce.dockIcon || window.location.search.includes("surface=")) return;
  const choice = prodiIconChoice(settings);
  const key = choice.shape === "classic" ? "" : [choice.shape, choice.color, choice.ink, choice.mark, settings.appIconKeep !== !1].join("|");
  if (key === prodiLastIcon) return;
  prodiLastIcon = key;
  try { Ce.dockIcon(key ? prodiAppIconCanvas(choice, 1024).toDataURL("image/png") : ""); } catch {}
}''', '''function prodiSyncDockIcon(settings) {
  if (!Ce || !Ce.dockIcon || window.location.search.includes("surface=")) return;
  const choice = prodiIconChoice(settings);
  let season = "";
  try { season = prodiSeasonNow32(settings) || ""; } catch {}
  const key = choice.shape === "classic" && !season ? "" : [choice.shape, choice.color, choice.ink, choice.mark, settings.appIconKeep !== !1, season].join("|");
  if (key === prodiLastIcon) return;
  prodiLastIcon = key;
  try { Ce.dockIcon(key ? (season ? prodiSeasonIcon32(season) : prodiAppIconCanvas(choice, 1024)).toDataURL("image/png") : ""); } catch {}
}''', 'dock icon: one place, hat included')
P.replace('''    if (kind === prodiSeasonDockKey32) return;
    prodiSeasonDockKey32 = kind;
    if (!kind) { prodiLastIcon = null; prodiSyncDockIcon(It().settings); return; }
    Ce.dockIcon(prodiSeasonIcon32(kind).toDataURL("image/png"));''', '''    if (kind === prodiSeasonDockKey32) return;
    prodiSeasonDockKey32 = kind;
    prodiSyncDockIcon(It().settings);''', 'season dock follows the one path')
P.save()
