"""The focus-sound player (up) built an AudioContext at start-up just to be told 'none'. Now it does nothing until a sound is asked for.
(The game-sound contexts are put to sleep when idle by mod-perf.js.)"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('function up(t,e){const n=Y3();if(!n)return;', 'function up(t,e){if(t==="none"&&!kr)return;const n=Y3();if(!n)return;', 'focus sound: no context for none')
P.save()
