// ---------------------------------------------------------------------------------------------- header picture (mod-zhead)
// The picture at the top of every page in the light theme (mod-zlook.css draws it). settings.headPicture is dunes, silk, sea, winter, own or none;
// settings.headOwn is the person's own photo: { src, hue, gray, dark: [top, middle, bottom] }, and settings.headOwnPart which part shows.
// Each picture brings ink (the greeting), top and bottom (the window frame). Buttons, icons and tints follow the main color (mod-zmaincolor.js).
const prodiHeads = {
  dunes: { name: "Dunes", src: "@art/dunes.jpg", ink: "#2b1c1c", top: "#eceaf5", bottom: "#f7ece4" },
  silk: { name: "Silk", src: "@art/silk.jpg", ink: "#141a33", top: "#e8edfc", bottom: "#efedfb" },
  sea: { name: "Sea", src: "@art/sea.jpg", ink: "#1b1b3a", top: "#e8eaf8", bottom: "#f6ebe8" },
  winter: { name: "Winter", src: "@art/winter.jpg", ink: "#1e1b3c", top: "#eae8f8", bottom: "#f8ebee" },
  none: { name: "No picture", src: "", ink: "#1c1f24", top: "#f0f1f4", bottom: "#f0f1f4" },
};
const prodiHeadParts = ["top", "middle", "bottom"];
function prodiHeadPick(settings) {
  if (settings.headPicture === "own") return settings.headOwn && settings.headOwn.src ? "own" : "dunes";
  return prodiHeads[settings.headPicture] ? settings.headPicture : "dunes";
}
function prodiHeadLook(settings) {
  const pick = prodiHeadPick(settings);
  if (pick !== "own") return prodiHeads[pick];
  const own = settings.headOwn;
  const part = Math.max(0, prodiHeadParts.indexOf(settings.headOwnPart || "middle"));
  const base = own.gray ? prodiHeads.none : { ink: "hsl(" + own.hue + ", 30%, 13%)", top: "hsl(" + own.hue + ", 45%, 95%)", bottom: "hsl(" + own.hue + ", 45%, 94%)" };
  return { ...base, src: own.src, at: part * 50 + "%", dark: !!(own.dark && own.dark[part]), scrim: !0 };
}
function prodiHeadApply(settings) {
  const look = prodiHeadLook(settings), body = document.body, veil = (color) => "linear-gradient(90deg, " + color + ", transparent 60%)";
  const vars = {
    "--look-ink": look.ink, "--look-top": look.top, "--look-bottom": look.bottom,
    "--look-pic": look.src ? "url(" + look.src + ")" : "none", "--look-at": look.at || "60%",
    "--look-veil": look.scrim ? veil(look.dark ? "rgba(0, 0, 0, 0.42)" : "rgba(255, 255, 255, 0.5)") : veil("transparent"),
    "--look-veil-low": look.scrim ? veil("rgba(255, 255, 255, 0.6)") : veil("transparent"),
  };
  for (const key of Object.keys(vars)) if (body.style.getPropertyValue(key) !== vars[key]) body.style.setProperty(key, vars[key]);
  body.classList.toggle("head-dim", !!look.dark);
  body.classList.toggle("head-plain", !look.src);
}
// Reads a photo, keeps it 1800 wide at most, and measures what the colors need: its main hue, and whether the greeting sits on a dark part.
function prodiHeadRead(file, onDone) {
  if (!file) return;
  if (file.size > 40 * 1024 * 1024) { Ne(x("That picture is too large")); return; }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onerror = () => { URL.revokeObjectURL(url); Ne(x("Prodi could not read that picture")); };
  img.onload = () => {
    const w = Math.min(1800, img.naturalWidth), full = Math.round(img.naturalHeight * w / img.naturalWidth), h = Math.max(1, Math.min(full, Math.round(w * 0.8)));
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff"; context.fillRect(0, 0, w, h);
    context.imageSmoothingQuality = "high";
    context.drawImage(img, 0, (h - full) / 2, w, full);
    URL.revokeObjectURL(url);
    const small = document.createElement("canvas");
    small.width = 90; small.height = Math.max(1, Math.round(90 * h / w));
    const pen = small.getContext("2d", { willReadFrequently: !0 });
    pen.drawImage(canvas, 0, 0, 90, small.height);
    const data = pen.getImageData(0, 0, 90, small.height).data, bins = new Array(24).fill(0);
    let color = 0;
    const light = (i) => (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2], max = Math.max(r, g, b), d = max - Math.min(r, g, b);
      if (d < 20) continue;
      const hue = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
      bins[Math.floor(hue / 15) % 24] += d; color += d;
    }
    // The strip on screen is about 3.8 times as wide as it is tall; the greeting stands in its left part.
    const strip = Math.min(small.height, Math.round(90 / 3.8));
    const dark = [0, 0.5, 1].map((at) => {
      const from = Math.round((small.height - strip) * at);
      let sum = 0, n = 0;
      for (let y = from; y < from + strip; y++) for (let px = 2; px < 40; px++) { sum += light((y * 90 + px) * 4); n++; }
      return sum / n < 0.5;
    });
    onDone({ src: canvas.toDataURL("image/jpeg", 0.82), hue: bins.indexOf(Math.max(...bins)) * 15 + 7, gray: color / (data.length / 4) < 8, dark });
  };
  img.src = url;
}
function prodiHeadChoose() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "image/png, image/jpeg, image/webp, image/gif, image/avif";
  input.onchange = () => prodiHeadRead(input.files && input.files[0], (own) => { Gt("headOwn", own); Gt("headPicture", "own"); });
  input.click();
}
// Takes the photo away for good; if it was showing, the header goes back to Dunes. Undo brings both back.
function prodiHeadRemove(settings) {
  const own = settings.headOwn, picture = settings.headPicture;
  if (picture === "own") Gt("headPicture", "dunes");
  Gt("headOwn", null);
  Ne(x("Photo removed"), { undo: () => { Gt("headOwn", own); if (picture === "own") Gt("headPicture", "own"); } });
}
function prodiHeadSettings({ settings }) {
  const pick = prodiHeadPick(settings), own = settings.headOwn && settings.headOwn.src ? settings.headOwn : null;
  const items = [["dunes", x("Dunes")], ["silk", x("Silk")], ["sea", x("Sea")], ["winter", x("Winter")], ["own", own ? x("Your photo") : x("Choose a photo")], ["none", x("No picture")]];
  return p.jsxs("section", { className: "sx-section", "data-sx-section": "head-picture", children: [
    p.jsx("div", { className: "sx-section-head", children: p.jsx("h2", { className: "sx-section-title", children: x("Header picture") }) }),
    p.jsx("p", { className: "sx-section-hint", children: x("Shows at the top of every page.") + (document.body.classList.contains("theme-dark") ? " " + x("Header pictures show in the light theme.") : "") }),
    p.jsx("div", { className: "zh-choices", role: "radiogroup", "aria-label": x("Header picture"), "data-sx": "head-picture", children: items.map(([id, label]) => {
      const src = id === "own" ? own && own.src : prodiHeads[id].src;
      const choice = p.jsxs("button", { type: "button", role: "radio", "aria-checked": pick === id, "data-head": id, className: "zh-choice" + (pick === id ? " on" : ""), onClick: () => (id === "own" && !own ? prodiHeadChoose() : Gt("headPicture", id)), children: [
        p.jsx("span", { className: "zh-art", children: src ? p.jsx("img", { src, alt: "", draggable: !1 }) : id === "own" ? prodiSxIcon("camera", 18) : null }),
        p.jsx("span", { className: "zh-name", children: label }),
      ] }, id);
      return id === "own" && own ? p.jsxs("div", { className: "zh-mine", children: [choice, p.jsx("button", { type: "button", className: "zh-remove", "aria-label": x("Remove photo"), title: x("Remove photo"), onClick: () => prodiHeadRemove(settings), children: prodiIcon("close", 12) })] }, id) : choice;
    }) }),
    pick === "own" ? p.jsxs("div", { className: "zh-own", children: [
      p.jsx("span", { className: "zh-part", children: x("Part of the photo to show") }),
      p.jsx(prodiSxSeg, { label: x("Part of the photo to show"), value: settings.headOwnPart || "middle", options: [{ value: "top", label: x("Top") }, { value: "middle", label: x("Middle") }, { value: "bottom", label: x("Bottom") }], onChange: (value) => Gt("headOwnPart", value) }),
      p.jsx(prodiSxButton, { label: x("Choose another photo"), onClick: prodiHeadChoose }),
    ] }) : null,
  ] });
}
// On Home, the way in: a small button in the picture's corner.
function prodiHeadButton() {
  return p.jsx("button", { type: "button", className: "zh-open", "aria-label": x("Change header picture"), title: x("Change header picture"), onClick: () => Et("settings", { settingsTab: "Preferences" }), children: prodiSxIcon("camera", 16) });
}
