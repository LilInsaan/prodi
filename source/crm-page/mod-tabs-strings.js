// Scratchbook tab bar (groups, tab colours, deleting empty pages, Spark in the toolbar): the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["No color", "Sin color", "Renk yok", "بلا لون"],
    ["{name} deleted", "{name} eliminada", "{name} silindi", "حُذفت {name}"],
    ["Group moved", "Grupo movido", "Grup taşındı", "نُقلت المجموعة"],
    ["Close Spark", "Cerrar Spark", "Spark'ı kapat", "أغلق Spark"],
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
