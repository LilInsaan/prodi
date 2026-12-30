// Header picture: strings (English, Spanish, Turkish, Arabic).
(function () {
  const rows = [
    ["Header picture", "Imagen de cabecera", "Başlık resmi", "صورة الترويسة"],
    ["Shows at the top of every page.", "Aparece arriba en cada página.", "Her sayfanın üstünde görünür.", "تظهر أعلى كل صفحة."],
    ["Header pictures show in the light theme.", "Las imágenes de cabecera se ven con el tema claro.", "Başlık resimleri açık temada görünür.", "تظهر صور الترويسة في المظهر الفاتح."],
    ["Dunes", "Dunas", "Kumullar", "كثبان"],
    ["Silk", "Seda", "İpek", "حرير"],
    ["Sea", "Mar", "Deniz", "بحر"],
    ["Winter", "Invierno", "Kış", "شتاء"],
    ["Your photo", "Tu foto", "Senin fotoğrafın", "صورتك"],
    ["Photo removed", "Foto quitada", "Fotoğraf kaldırıldı", "أُزيلت الصورة"],
    ["No picture", "Sin imagen", "Resim yok", "بلا صورة"],
    ["Change header picture", "Cambiar la imagen de cabecera", "Başlık resmini değiştir", "غيّر صورة الترويسة"],
    ["Choose a photo", "Elegir una foto", "Fotoğraf seç", "اختر صورة"],
    ["Choose another photo", "Elegir otra foto", "Başka fotoğraf seç", "اختر صورة أخرى"],
    ["Part of the photo to show", "Parte de la foto que se ve", "Fotoğrafın görünen kısmı", "الجزء الظاهر من الصورة"],
    ["Top", "Arriba", "Üst", "الأعلى"],
    ["Middle", "Centro", "Orta", "الوسط"],
    ["Bottom", "Abajo", "Alt", "الأسفل"],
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
