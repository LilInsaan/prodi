"""Trim: one table of fixed house values. Every Settings row that was removed as cosmetic noise gets its value here;
prodiHouseStyleApply writes it once at start and Gt ignores later writes, so old stored choices are ignored and harmless.
Also: the end-of-session sound is on or off (Chime or None) and the Rewards mood has no "Your own" any more."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('listIndent:6,listWidth:880,coloredIcons:!1,appIconColor:null};',
          'listIndent:6,listWidth:880,coloredIcons:!1,appIconColor:null,'
          # trim, 2 Dec 2026: removed Settings rows, fixed to the house value
          'textSize:"default",editorToolbar:"minimal",bdayMode32:!0,greeting:!0,showSummary:!0,showWrapUp:!0,'
          'showPinned:!0,showLists:!0,showTags:!0,sidebarDensity:null,studioDarkSidebar:!1,sidebarDate:!0,sidebarCounts:!0,showGoal:!0,'
          'railBadges:!0,railDropTasks:!0,railLabels:!0,railWidth:72,railIconSize:20,railMarker:"bar",railTips:!0,railColor:null,'
          'density:"comfortable",strikeDone:!1,timerFace:"ring",timerScale:null,timerOffsetX:null,timerOffsetY:null,focusScale:null,'
          'focusLook:null,volume:.6,notchLook:null,celebration:null};', 'house values table')
P.replace('n.settings[k]=prodiHouseStyle[k]})}catch{}}function Gt(',
          'n.settings[k]=prodiHouseStyle[k];const st=n.settings;if(st.sound&&st.sound!=="none"&&st.sound!=="chime")st.sound="chime";if(st.playfulness==="custom")st.playfulness="playful"})}catch{}}function Gt(',
          'house values: session sound on or off, no custom mood')
P.replace('const mood = prodiMoods[settings.playfulness] ? settings.playfulness : settings.playfulness === "custom" ? "custom" : "playful";\n  const base = prodiMoods[mood === "custom" ? "playful" : mood];\n  const own = mood === "custom" && settings.celebration && typeof settings.celebration === "object" ? settings.celebration : {};',
          'const mood = prodiMoods[settings.playfulness] ? settings.playfulness : "playful";\n  const base = prodiMoods[mood];\n  const own = {};',
          'celebration config: moods only')
P.replace('  { id: "party", label: "Party", hint: "Fireworks and fanfare" },\n  { id: "custom", label: "Your own", hint: "Everything below, your way" },\n];',
          '  { id: "party", label: "Party", hint: "Fireworks and fanfare" },\n];', 'mood list: no Your own')
P.save()
