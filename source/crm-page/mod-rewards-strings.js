// Rewards (partner giveaways): the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["Claim all", "Reclamar todo", "Hepsini al", "استلم الكل"],
    ["You have 1 entry this week.", "Tienes 1 participación esta semana.", "Bu hafta 1 katılım hakkın var.", "لديك مشاركة واحدة هذا الأسبوع."],
    ["You have {count} entries this week.", "Tienes {count} participaciones esta semana.", "Bu hafta {count} katılım hakkın var.", "ليست لديك مشاركات هذا الأسبوع.|لديك مشاركة واحدة هذا الأسبوع.|لديك مشاركتان هذا الأسبوع.|لديك {count} مشاركات هذا الأسبوع.|لديك {count} مشاركة هذا الأسبوع.|لديك {count} مشاركة هذا الأسبوع."],
    ["Every day you reach your target adds one. Points and tickets cannot buy entries.", "Cada día que alcanzas tu objetivo suma una. Los puntos y los boletos no compran participaciones.", "Hedefine ulaştığın her gün bir tane ekler. Puan ve biletlerle katılım alınamaz.", "كل يوم تبلغ فيه هدفك يضيف مشاركة. لا تُشترى المشاركات بالنقاط أو التذاكر."],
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
