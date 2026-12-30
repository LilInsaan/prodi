// ====================================================================================================
// Christmas mode v3: gifts. Once a day in the Christmas season (and a bigger one on 25 December), a few minutes after the first work
// of the day, the elf Juniper carries a wrapped gift to the bottom corner of the window and leaves it there. Click the box: the lid pops, a little gold bursts out and the
// reward is paid through the Rewards store (prodiRwSet9), so it shows in the history like any other points.
//
// Santa's presents: when Santa throws a present out of the sleigh it lands as a real one (prodiXmasGiftApi32.santa). Opening it pays a
// smaller amount (a third of an everyday gift, no ticket). Each present pays once; it never replaces an unopened gift of the day.
//
// Catching: a present still in the air (thrown by Santa, dropped by the raccoon, carried in by Juniper, or a box still falling into
// place) can be clicked. The catch pays exactly what the landed present would have paid, through the same code (pay), and the present
// is then gone, so it can never pay twice or be lost. The catch is a short pop of the present, a gold ring and a sparkle (transform and
// opacity only, Web Animations on the compositor).
//
// Persistence and caps: settings.xmasGift32 = { d: "<day of the last everyday gift>", c: <year of the Christmas Day gift> }, written
// at the moment of the click before anything is paid, so a reload cannot pay a second time. Nothing here changes tasks or other data.
// ====================================================================================================

// The amount of a gift, in one place: 14 to 25 units of the Rewards economy (prodiMult33 in mod-rewards.js, 560 to 1,000 points), four
// times that on Christmas Day. It is the same for everyone and never grows with the balance, so a gift keeps its value.
function prodiXmasGiftAmount32(rw, christmas) {
  const unit = typeof prodiMult33 === "function" ? prodiMult33() : 40;
  return (14 + Math.floor(Math.random() * 12)) * (christmas ? 4 : 1) * unit;
}

const prodiXmasGift32 = (() => {
  const E = () => prodiXmasEngine32;
  let box = null, boxTimer = 0, cardEl = null;
  const f1 = (n) => Math.round(n * 10) / 10;
  const day = () => { try { return typeof ve === "function" ? ve() : new Date().toISOString().slice(0, 10); } catch { return new Date().toISOString().slice(0, 10); } };
  const year = () => new Date().getFullYear();
  const state = () => { try { return (It().settings || {}).xmasGift32 || {}; } catch { return {}; } };
  const isXmasDay = () => { const d = new Date(); return d.getMonth() === 11 && d.getDate() === 25; };
  const rewardsOn = () => { try { return (It().settings || {}).rewardsEnabled !== !1; } catch { return true; } };

  // The box: the photoreal present (mod-xmas-art.js). It sways while it waits; opened, it springs up, squashes and fades in a burst of gold.
  function boxInner(s) {
    const w = s * 1.25, h = w * 155 / 160;
    return '<g data-r="gbase"><image href="' + prodiXmasArtUrl("gift") + '" x="' + f1(-w / 2) + '" y="' + f1(-h + 4) + '" width="' + f1(w) + '" height="' + f1(h) + '"/></g><g data-r="glid"></g>';
  }
  const gradDef = () => "";
  const boxSvg = (s) => boxInner(s, false);

  function clearBox() { window.clearTimeout(boxTimer); if (box) { box.remove(); box = null; } if (cardEl) { cardEl.remove(); cardEl = null; } }

  // place(x, ground, { christmas, force, santa, fall }): fall is how far above the ground the box starts (a real drop it can be caught in).
  function place(cx, cy, opts) {
    const o = opts || {}, size = o.christmas ? 66 : 54;
    clearBox();
    const b = document.createElement("button");
    b.className = "xm-gift"; b.type = "button";
    b.style.left = f1(cx - size * 0.8) + "px"; b.style.top = f1(cy - size * 1.3) + "px";
    b.innerHTML = '<span class="xm-sr">' + x("Open the gift") + '</span><svg xmlns="http://www.w3.org/2000/svg" width="' + size * 1.6 + '" height="' + size * 1.5 + '" viewBox="' + (-size * 0.8) + " " + (-size * 1.25) + " " + size * 1.6 + " " + size * 1.5 + '">' + gradDef(!!o.christmas) + '<ellipse cx="0" cy="' + 2 + '" rx="' + size * 0.6 + '" ry="4" fill="#4a6a98" fill-opacity="0.18"/>' + boxInner(size, !!o.christmas) + "</svg>";
    document.body.appendChild(b);
    box = b;
    if (b.animate) {
      const fall = Math.max(0, o.fall || 0);
      // a drop under gravity with one small bounce; while it falls the box is in the air and a click catches it
      b._drop = fall > 40
        ? b.animate([{ transform: "translateY(" + f1(-fall) + "px) rotate(-10deg)", easing: "cubic-bezier(.45,0,.9,.6)" }, { transform: "translateY(0) rotate(4deg) scale(1.06, 0.92)", offset: 0.72, easing: "ease-out" }, { transform: "translateY(-10px) rotate(-2deg)", offset: 0.86, easing: "ease-in" }, { transform: "translateY(0) rotate(0deg)" }], { duration: Math.round(420 + fall * 1.6) })
        : b.animate([{ transform: "translateY(-30px) scale(0.6)", opacity: 0 }, { transform: "translateY(0) scale(1.08)", opacity: 1, offset: 0.55 }, { transform: "translateY(-5px) scale(0.98)", offset: 0.75 }, { transform: "translateY(0) scale(1)", opacity: 1 }], { duration: 700, easing: "ease-out" });
      if (fall > 40) { b.classList.add("xm-falling"); b._drop.onfinish = () => b.classList.remove("xm-falling"); }
      if (!E().calm()) b.querySelector("svg").animate([{ transform: "rotate(-2.5deg)" }, { transform: "rotate(2.5deg)" }], { duration: 900, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    }
    b.addEventListener("click", () => open(!!o.christmas, !!o.force, !!o.santa));
    // a box nobody opens goes away after six minutes (no cap is used)
    boxTimer = window.setTimeout(() => { if (box === b && b.animate) { const a = b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 800 }); a.onfinish = () => { if (box === b) clearBox(); }; } else clearBox(); }, 6 * 60 * 1000);
  }

  // Pays a present once. The cap of the daily gift is written first, so a reload cannot pay twice. Null when the cap says it was paid.
  function pay(christmas, force, santa) {
    const st = state();
    if (!force && !santa) {
      if (christmas ? st.c === year() : st.d === day()) return null;
      try { Gt("xmasGift32", { ...st, ...(christmas ? { c: year() } : { d: day() }) }); } catch {}
    }
    let paid = { amount: 0, tickets: 0 };
    try {
      prodiRwSet9((rw) => {
        const amount = santa ? Math.max(1, Math.round(prodiXmasGiftAmount32(rw, !1) / 3)) : prodiXmasGiftAmount32(rw, christmas), tickets = santa ? 0 : christmas ? 3 : 1;
        paid = { amount, tickets };
        return { ...rw, balance: (Number(rw.balance) || 0) + amount, lifetime: (Number(rw.lifetime) || 0) + amount, tickets: Math.floor(rw.tickets || 0) + tickets, log: [{ at: Date.now(), amount, reason: santa ? "Present from Santa" : "Christmas gift" }, ...(rw.log || [])].slice(0, 80) };
      });
    } catch (e) { paid = { amount: 0, tickets: 0 }; }
    return paid;
  }

  // The little card with what a present paid, above the spot (cx, top).
  function showCard(cx, top, paid) {
    if (cardEl) cardEl.remove();
    const card = document.createElement("div"); card.className = "xm-gift-card";
    const points = typeof prodiCompact === "function" ? prodiCompact(paid.amount) : paid.amount.toLocaleString("en-US");
    card.textContent = paid.tickets === 3 ? x("+{amount} points and 3 tickets", { amount: points }) : paid.tickets === 1 ? x("+{amount} points and 1 ticket", { amount: points }) : x("+{amount} points", { amount: points });
    card.style.left = Math.max(10, Math.min(window.innerWidth - 250, cx - 100)) + "px"; card.style.top = Math.max(10, top - 54) + "px";
    document.body.appendChild(card); cardEl = card;
    if (card.animate) { const a = card.animate([{ transform: "translateY(14px)", opacity: 0 }, { transform: "translateY(0)", opacity: 1, offset: 0.15 }, { transform: "translateY(0)", opacity: 1, offset: 0.85 }, { transform: "translateY(-10px)", opacity: 0 }], { duration: 4200, easing: "ease-out", fill: "forwards" }); a.onfinish = () => { if (cardEl === card) cardEl = null; card.remove(); }; }
    else window.setTimeout(() => { if (cardEl === card) cardEl = null; card.remove(); }, 4200);
  }

  // The catch: the present pops in your hand (a squash and a quick rise as it fades), a gold ring opens around it and a few sparks fly.
  // Transform and opacity only; everything is removed when it ends.
  function catchFx(cx, cy, withPresent) {
    try { prodiXmasSound.play("sparkle", { volume: 0.5 }); } catch {}
    if (E().calm()) return;
    const fx = document.createElement("div"); fx.className = "xm-catch"; fx.setAttribute("aria-hidden", "true");
    fx.style.left = f1(cx) + "px"; fx.style.top = f1(cy) + "px";
    fx.innerHTML = (withPresent ? '<img class="xm-catch-gift" alt="" src="' + prodiXmasArtUrl("gift") + '">' : "") + '<span class="xm-catch-ring"></span>' + Array.from({ length: 8 }, () => '<span class="xm-catch-spark"></span>').join("");
    document.body.appendChild(fx);
    const anims = [];
    const gift = fx.querySelector(".xm-catch-gift"), ring = fx.querySelector(".xm-catch-ring");
    if (gift && gift.animate) anims.push(gift.animate([{ transform: "translate(-50%, -50%) scale(1)", opacity: 1 }, { transform: "translate(-50%, -50%) scale(1.28, 0.82)", opacity: 1, offset: 0.18 }, { transform: "translate(-50%, -62%) scale(0.92, 1.1)", opacity: 1, offset: 0.4 }, { transform: "translate(-50%, -120%) scale(0.4)", opacity: 0 }], { duration: 560, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" }));
    if (ring && ring.animate) anims.push(ring.animate([{ transform: "translate(-50%, -50%) scale(0.3)", opacity: 0.95 }, { transform: "translate(-50%, -50%) scale(1.9)", opacity: 0 }], { duration: 520, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" }));
    fx.querySelectorAll(".xm-catch-spark").forEach((sp, i) => {
      if (!sp.animate) return;
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.4, d = 34 + Math.random() * 22;
      anims.push(sp.animate([{ transform: "translate(-50%, -50%) scale(1)", opacity: 1 }, { transform: "translate(calc(-50% + " + f1(Math.cos(a) * d) + "px), calc(-50% + " + f1(Math.sin(a) * d) + "px)) scale(0.2)", opacity: 0 }], { duration: 480 + Math.random() * 160, easing: "cubic-bezier(.15,.75,.35,1)", fill: "forwards" }));
    });
    Promise.all(anims.map((a) => a.finished.catch(() => {}))).then(() => fx.remove());
    window.setTimeout(() => fx.remove(), 1200);
  }

  // A present caught in the air at (cx, cy). santa: one of Santa's (or the raccoon's) presents, which pays only when it could have landed as
  // a real one (Rewards on and no gift waiting); otherwise the daily gift ({ christmas, force }) with its cap. Returns what was paid, or null.
  function catchAt(cx, cy, o) {
    const q = o || {};
    catchFx(cx, cy, true);
    if (q.santa && (!rewardsOn() || box)) return null;
    const paid = pay(!!q.christmas, !!q.force, !!q.santa);
    if (!paid) return null;
    try { prodiXmasSound.play("unwrap", { volume: 0.5 }); } catch {}
    showCard(cx, cy - 20, paid);
    return paid;
  }

  function open(christmas, force, santa) {
    if (!box || box.dataset.opened) return;
    const b = box; b.dataset.opened = "1";
    // still falling into place: it is caught where it is
    const midAir = !!(b._drop && b._drop.playState === "running");
    if (b._drop) { try { b._drop.commitStyles(); } catch {} b._drop.cancel(); b._drop = null; }
    const paid = pay(christmas, force, santa);
    if (!paid) { clearBox(); return; }
    const svg = b.querySelector("svg"), lid = svg.querySelector('[data-r="glid"]');
    if (svg.getAnimations) svg.getAnimations().forEach((a) => a.cancel());
    try { prodiXmasSound.play("unwrap", { volume: 0.6 }); } catch {}
    const base = svg.querySelector('[data-r="gbase"]');
    if (base && base.animate) base.animate([{ transform: "translateY(0) scale(1)", opacity: 1 }, { transform: "translateY(-14px) scale(1.12, 0.92)", opacity: 1, offset: 0.35 }, { transform: "translateY(-24px) scale(0.6)", opacity: 0 }], { duration: 700, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" });
    if (lid && lid.animate) lid.animate([{ transform: "translateY(0) rotate(0deg)", opacity: 1 }, { transform: "translateY(-46px) rotate(-18deg)", opacity: 1, offset: 0.5 }, { transform: "translateY(-30px) rotate(-34deg)", opacity: 0 }], { duration: 750, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" });
    const r = b.getBoundingClientRect();
    if (midAir) catchFx(r.left + r.width / 2, r.top + r.height * 0.55, false);
    burst(r.left + r.width / 2, r.top + r.height * 0.5);
    showCard(r.left + r.width / 2, r.top, paid);
    window.clearTimeout(boxTimer);
    boxTimer = window.setTimeout(() => { if (b.animate) { const a = b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 600, fill: "forwards" }); a.onfinish = clearBox; } else clearBox(); }, 4300);
    return paid;
  }

  // A burst of gold stars, played on the stage while it lasts.
  function burst(cx, cy) {
    const eng = E();
    eng.ensureStage();
    const g = eng.el("g", null, eng.stage), parts = [];
    for (let i = 0; i < 22; i++) { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 90 + Math.random() * 190; parts.push({ el: eng.el("path", { d: "M0 -5Q0 0 5 0Q0 0 0 5Q0 0 -5 0Q0 0 0 -5Z", fill: i % 3 ? "#f6cf63" : i % 3 === 1 ? "#ffffff" : "#e8505a" }, g), x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 90, s: 0.5 + Math.random() * 0.9 }); }
    eng.addActor({ g, update: (t, dt) => { parts.forEach((p) => { p.vy += 380 * dt; p.x += p.vx * dt; p.y += p.vy * dt; const k = Math.max(0, 1 - t / 1.3); p.el.setAttribute("transform", "translate(" + f1(p.x) + " " + f1(p.y) + ") rotate(" + f1(p.r + t * 240) + ") scale(" + f1(p.s * (0.4 + k)) + ")"); p.el.setAttribute("opacity", f1(k)); }); if (t > 1.3) g.parentNode && (g.dataset.d = 1); } , get done() { return !!g.dataset.d; }, set done(v) {} });
  }

  // Deliver a gift now. opts: { christmas, force }.
  function deliver(opts) {
    const o = opts || {}, V = window.prodiXmasVisApi32;
    if (!rewardsOn() || !V || V.isBusy() || box || E().actors.size) return false;
    const christmas = !!o.christmas || (!o.force && isXmasDay());
    if (!o.force) { const st = state(); if (christmas ? st.c === year() : st.d === day()) return false; }
    V.setBusy("gift");
    const api = { boxSvg: (s) => gradDef(christmas) + boxInner(s, christmas), place: (x, y) => place(x, y, { christmas, force: !!o.force }), catchAt: (x, y) => catchAt(x, y, { christmas, force: !!o.force }) };
    if (E().calm()) { V.setBusy(null); place(window.innerWidth - 150, window.innerHeight - 12, { christmas, force: !!o.force }); return true; }
    V.elfGift(api);
    return true;
  }

  // The schedule: one gift a day (the big one on 25 December), earned by work. It comes a few minutes after the first points of the
  // calendar day (a task done or a focus session), so it rewards getting started. It looks again every few minutes for as long as Prodi is
  // open, so a new day brings a new gift without reopening the app. A gift left unopened (it goes away after six minutes) is brought
  // again later the same day; the cap (xmasGift32) is written only when one is opened or caught.
  const workedToday = () => { try { return ((prodiRw9(It().settings).days || {})[day()] || {}).points > 0; } catch { return !0; } };
  function arm(api) {
    let offered = { day: "", at: 0 };
    const tryNow = () => {
      const again = (minutes) => api.later(tryNow, minutes * 60 * 1000);
      if (!E().seasonOn()) return;
      const st = state(), christmas = isXmasDay(), today = day();
      if (christmas ? st.c === year() : st.d === today) { again(15); return; }
      // turned off in Settings (Seasonal touches, Christmas, Daily gift): look again later, in case it is turned back on
      try { if ((It().settings || {}).xmasGiftOn32 === !1) { again(10); return; } } catch {}
      if (!workedToday()) { again(4); return; }
      if (offered.day === today && Date.now() - offered.at < 45 * 60 * 1000) { again(5); return; }
      if (box || E().hidden() || (window.prodiXmasVisApi32 && window.prodiXmasVisApi32.isBusy()) || E().actors.size) { again(3); return; }
      if (deliver({ christmas })) offered = { day: today, at: Date.now() };
      again(5);
    };
    api.later(tryNow, (3 + Math.random() * 5) * 60 * 1000);
  }
  window.prodiXmasGiftArm32 = arm;
  // Santa's thrown present, at the spot where it came to rest (or, with fall, dropped from that height above it, as the raccoon does).
  // False when it cannot be a real one (Rewards off, or a gift is waiting).
  function santa(cx, cy, fall) {
    if (!rewardsOn() || box) return false;
    place(Math.max(60, Math.min(window.innerWidth - 60, cx)), cy, { santa: true, fall });
    return true;
  }
  window.prodiXmasGiftApi32 = { deliver, place, open, santa, catchAt };
  return { deliver, amount: prodiXmasGiftAmount32 };
})();
