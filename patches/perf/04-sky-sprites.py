"""Rewards sky: the glows and sparkles are drawn from small pre-rendered sprites (drawImage) instead of a new radial gradient and
a path per star on every frame. The frame was about 6 ms of software rasterising; this is a few hundred blits."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from patchlib import Patch
P = Patch()
P.replace('''    const star = (x, y, r) => { context.moveTo(x, y - r); context.quadraticCurveTo(x, y, x + r, y); context.quadraticCurveTo(x, y, x, y + r); context.quadraticCurveTo(x, y, x - r, y); context.quadraticCurveTo(x, y, x, y - r); };''',
'''    const star = (x, y, r) => { context.moveTo(x, y - r); context.quadraticCurveTo(x, y, x + r, y); context.quadraticCurveTo(x, y, x, y + r); context.quadraticCurveTo(x, y, x - r, y); context.quadraticCurveTo(x, y, x, y - r); };
    // Sprites, drawn once: the four glow colours, a gold and a violet dot, a gold and a violet four pointed star, a white dot.
    const sprite = (size, paint) => { const sc = document.createElement("canvas"); sc.width = sc.height = size; paint(sc.getContext("2d"), size); return sc; };
    const palette2 = ["255, 196, 92", "176, 146, 255", "255, 150, 190", "120, 205, 235"];
    const orbSprites = palette2.map((col) => sprite(96, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, "rgba(" + col + ", 1)"); gr.addColorStop(1, "rgba(" + col + ", 0)"); g.fillStyle = gr; g.fillRect(0, 0, s, s); }));
    const dotSprite = (col) => sprite(16, (g, s) => { g.fillStyle = col; g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, Math.PI * 2); g.fill(); });
    const starSprite = (col) => sprite(48, (g, s) => { g.fillStyle = col; g.beginPath(); const c = s / 2, r = s / 2; g.moveTo(c, c - r); g.quadraticCurveTo(c, c, c + r, c); g.quadraticCurveTo(c, c, c, c + r); g.quadraticCurveTo(c, c, c - r, c); g.quadraticCurveTo(c, c, c, c - r); g.fill(); });
    const goldDot = dotSprite("rgb(236, 168, 20)"), violetDot = dotSprite("rgb(132, 98, 236)"), goldStar = starSprite("rgb(236, 168, 20)"), violetStar = starSprite("rgb(132, 98, 236)"), whiteDot = dotSprite("rgb(255, 255, 255)");''', 'sky sprites')
P.replace('''        const a = 0.22 + 0.16 * Math.sin(o.t);
        const g = context.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
        g.addColorStop(0, "rgba(" + o.c + ", " + a.toFixed(3) + ")"); g.addColorStop(1, "rgba(" + o.c + ", 0)");
        context.fillStyle = g; context.beginPath(); context.arc(o.x, o.y, o.r, 0, Math.PI * 2); context.fill();
      }''', '''        const a = 0.22 + 0.16 * Math.sin(o.t);
        context.globalAlpha = a; context.drawImage(orbSprites[Math.max(0, palette2.indexOf(o.c))], o.x - o.r, o.y - o.r, o.r * 2, o.r * 2);
      }
      context.globalAlpha = 1;''', 'sky orbs')
P.replace('''        const a = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(s.t));
        context.beginPath();
        context.fillStyle = (s.gold ? "rgba(236, 168, 20, " : "rgba(132, 98, 236, ") + Math.min(1, a * 0.95).toFixed(3) + ")";
        if (s.r > 1.5) star(s.x, s.y, s.r * 3 * (0.65 + 0.35 * a)); else context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        context.fill();
        if (s.r > 1.5 && a > 0.85) { context.beginPath(); context.fillStyle = "rgba(255, 255, 255, 0.9)"; context.arc(s.x, s.y, 1.1, 0, Math.PI * 2); context.fill(); }
      }''', '''        const a = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(s.t));
        context.globalAlpha = Math.min(1, a * 0.95);
        if (s.r > 1.5) { const R = s.r * 3 * (0.65 + 0.35 * a); context.drawImage(s.gold ? goldStar : violetStar, s.x - R, s.y - R, R * 2, R * 2); }
        else context.drawImage(s.gold ? goldDot : violetDot, s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
        if (s.r > 1.5 && a > 0.85) { context.globalAlpha = 0.9; context.drawImage(whiteDot, s.x - 1.1, s.y - 1.1, 2.2, 2.2); }
      }
      context.globalAlpha = 1;''', 'sky stars')
P.replace("if (!still) next(shots.length ? 50 : 110);", "if (!still) next(shots.length ? 50 : 125);", 'sky 8 fps')
P.save()
