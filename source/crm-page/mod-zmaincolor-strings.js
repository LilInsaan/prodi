// The main color: strings (English, Spanish, Turkish, Arabic).
(function () {
  const rows = [
    ["Main color", "Color principal", "Ana renk", "اللون الرئيسي"],
    ["For buttons, icons, links and the shade at the top of every page.", "Para botones, iconos, enlaces y el tono de la parte superior de cada página.", "Düğmeler, simgeler, bağlantılar ve her sayfanın üstündeki gölge için.", "للأزرار والأيقونات والروابط والظل أعلى كل صفحة."],
    ["Hex code", "Código hexadecimal", "Hex kodu", "رمز اللون"],
    ["Use a code like #1A73BE", "Usa un código como #1A73BE", "#1A73BE gibi bir kod yaz", "اكتب رمزًا مثل ‎#1A73BE"],
    ["Black", "Negro", "Siyah", "أسود"],
    ["Pine", "Pino", "Çam yeşili", "صنوبري"],
    ["Sky", "Cielo", "Gök mavisi", "سماوي"],
    ["Teal", "Verde azulado", "Camgöbeği", "أزرق مخضر"],
    ["Clay", "Arcilla", "Kil", "طيني"],
    ["Ochre", "Ocre", "Koyu sarı", "مغرة"],
    ["Graphite", "Grafito", "Grafit", "رصاصي"],
  ];
  for (const [en, a, b, c] of rows) {
    if (typeof prodiLangDict === "object" && prodiLangDict) {
      prodiLangDict.es = prodiLangDict.es || {};
      prodiLangDict.tr = prodiLangDict.tr || {};
      if (!prodiLangDict.es[en]) prodiLangDict.es[en] = a;
      if (!prodiLangDict.tr[en]) prodiLangDict.tr[en] = b;
    }
    if (typeof C0 === "object" && C0 && !C0[en]) C0[en] = c;
  }
})();
