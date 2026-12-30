// About (the credit block in Settings): the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["Made with ❤️ by {name}", "Hecho con ❤️ por {name}", "{name} tarafından ❤️ ile yapıldı", "صُنع بـ ❤️ بواسطة {name}"],
    ["Part of Lil Insaan Initiative", "Parte de Lil Insaan Initiative", "Lil Insaan Initiative'in bir parçası", "جزء من مبادرة Lil Insaan"],
    ["About Prodi", "Acerca de Prodi", "Prodi hakkında", "حول برودي"],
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
