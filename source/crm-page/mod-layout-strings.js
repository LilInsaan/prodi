// 1.2 layout worker: strings for Interface size and Move to next display (English, Spanish, Turkish, Arabic).
(function () {
  const rows = [
    ["Interface size", "Tamaño de la interfaz", "Arayüz boyutu", "حجم الواجهة"],
    ["Automatic grows the interface on large screens. Laptops stay as they are.", "Automático agranda la interfaz en pantallas grandes. Los portátiles se quedan como están.", "Otomatik, büyük ekranlarda arayüzü büyütür. Dizüstü bilgisayarlar olduğu gibi kalır.", "التلقائي يكبّر الواجهة على الشاشات الكبيرة، وتبقى أجهزة اللابتوب كما هي."],
    ["Automatic", "Automático", "Otomatik", "تلقائي"],
    ["Smaller", "Más pequeña", "Daha küçük", "أصغر"],
    ["Larger", "Más grande", "Daha büyük", "أكبر"],
    ["Default", "Predeterminado", "Varsayılan", "افتراضي"],
    ["Move to next display", "Mover a la siguiente pantalla", "Sonraki ekrana taşı", "نقل إلى الشاشة التالية"],
    ["Move to {display}", "Mover a {display}", "{display} ekranına taşı", "نقل إلى {display}"],
    ["Move to another display", "Mover a otra pantalla", "Başka bir ekrana taşı", "نقل إلى شاشة أخرى"],
    ["Display {count}", "Pantalla {count}", "Ekran {count}", "الشاشة {count}"],
    ["This window", "Esta ventana", "Bu pencere", "هذه النافذة"],
    ["Main display", "Pantalla principal", "Ana ekran", "الشاشة الرئيسية"],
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
