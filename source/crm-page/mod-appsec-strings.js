// App security: the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["From your chat with Spark: {name}", "De tu chat con Spark: {name}", "Spark ile sohbetinizden: {name}", "من محادثتك مع سبارك: {name}"],
    ["The key could not be saved. The Mac keychain is not available.", "No se pudo guardar la clave. El llavero del Mac no está disponible.", "Anahtar kaydedilemedi. Mac anahtar zinciri kullanılamıyor.", "تعذّر حفظ المفتاح. سلسلة مفاتيح الماك غير متاحة."],
    ["This request came after text from a shared list, an imported file or another app was read. That text can try to steer the assistant, so check the details before you allow it.", "Esta petición llegó después de leer texto de una lista compartida, un archivo importado u otra app. Ese texto puede intentar dirigir al asistente, así que revisa los detalles antes de permitirla.", "Bu istek, paylaşılan bir listeden, içe aktarılmış bir dosyadan ya da başka bir uygulamadan metin okunduktan sonra geldi. Bu metin asistanı yönlendirmeye çalışabilir, bu yüzden izin vermeden önce ayrıntılara bakın.", "جاء هذا الطلب بعد قراءة نص من قائمة مشتركة أو ملف مستورد أو تطبيق آخر. قد يحاول ذلك النص توجيه المساعد، لذا راجع التفاصيل قبل أن تسمح به."],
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
