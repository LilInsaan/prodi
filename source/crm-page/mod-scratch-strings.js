// Scratchbook (deleting pages, Recently deleted): the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["Duplicate tab", "Duplicar pestaña", "Sekmeyi çoğalt", "تكرار علامة التبويب"],
    ["Close other tabs", "Cerrar las demás pestañas", "Diğer sekmeleri kapat", "إغلاق علامات التبويب الأخرى"],
    ["Close tabs to the right", "Cerrar pestañas a la derecha", "Sağdaki sekmeleri kapat", "إغلاق علامات التبويب إلى اليمين"],
    ["Open sidebar", "Abrir barra lateral", "Kenar çubuğunu aç", "فتح الشريط الجانبي"],
    ["Close sidebar", "Cerrar barra lateral", "Kenar çubuğunu kapat", "إغلاق الشريط الجانبي"],
    ["Clear done", "Borrar hechos", "Bitenleri temizle", "مسح المنجز"],
    ["Customize toolbar", "Personalizar barra", "Araç çubuğunu özelleştir", "تخصيص الشريط"],
    ["Drag tools into the order you want. Drag a tool off the bar to remove it, or onto the bar to add it.", "Arrastra las herramientas al orden que quieras. Arrástralas fuera de la barra para quitarlas o sobre ella para añadirlas.", "Araçları istediğin sıraya sürükle. Kaldırmak için çubuğun dışına, eklemek için çubuğa sürükle.", "اسحب الأدوات إلى الترتيب الذي تريده. اسحب أداة خارج الشريط لإزالتها أو إلى الشريط لإضافتها."],
    ["More tools", "Más herramientas", "Diğer araçlar", "أدوات أخرى"],
    ["Reset to default", "Restablecer", "Varsayılana dön", "إعادة الضبط"],
    ["Done", "Listo", "Bitti", "تم"],
    ["Copy format", "Copiar formato", "Biçimi kopyala", "نسخ التنسيق"],
    ["Then select text to apply it", "Luego selecciona texto para aplicarlo", "Sonra uygulamak için metni seç", "ثم حدد النص لتطبيقه"],
    ["Attach a file", "Adjuntar un archivo", "Dosya ekle", "إرفاق ملف"],
    ["Drag out to remove", "Arrastra fuera para quitar", "Kaldırmak için dışarı sürükle", "اسحب للخارج للإزالة"],
    ["Divider", "Separador", "Ayırıcı", "فاصل"],
    ["Delete {name}?", "¿Eliminar {name}?", "{name} silinsin mi?", "حذف {name}؟"],
    ["It moves to Recently deleted, where you can restore it for 30 days.", "Pasa a Eliminadas recientemente, donde puedes restaurarla durante 30 días.", "Son silinenlere taşınır, 30 gün boyunca geri yükleyebilirsin.", "تنتقل إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا."],
    ["Its page moves to Recently deleted, where you can restore it for 30 days.", "Su página pasa a Eliminadas recientemente, donde puedes restaurarla durante 30 días.", "Sayfası son silinenlere taşınır, 30 gün boyunca geri yükleyebilirsin.", "تنتقل صفحتها إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا."],
    ["Its {count} pages move to Recently deleted, where you can restore them for 30 days.", "Sus {count} páginas pasan a Eliminadas recientemente, donde puedes restaurarlas durante 30 días.", "{count} sayfası son silinenlere taşınır, 30 gün boyunca geri yükleyebilirsin.", "لا صفحات تنتقل|تنتقل صفحة واحدة إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا.|تنتقل صفحتان إلى المحذوفة مؤخرًا، ويمكنك استعادتهما خلال 30 يومًا.|تنتقل {count} صفحات إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا.|تنتقل {count} صفحة إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا.|تنتقل {count} صفحة إلى المحذوفة مؤخرًا، ويمكنك استعادتها خلال 30 يومًا."],
    ["Delete {name}", "Eliminar {name}", "{name} sil", "حذف {name}"],
    ["Delete page", "Eliminar página", "Sayfayı sil", "حذف الصفحة"],
    ["Delete group", "Eliminar grupo", "Grubu sil", "حذف المجموعة"],
    ["Kept for 30 days", "Se guardan 30 días", "30 gün saklanır", "تُحفظ 30 يومًا"],
    ["Deleted {date}, {count} days left", "Eliminada el {date}, quedan {count} días", "{date} silindi, {count} gün kaldı", "حُذفت {date}، لم يبق شيء|حُذفت {date}، بقي يوم واحد|حُذفت {date}، بقي يومان|حُذفت {date}، بقيت {count} أيام|حُذفت {date}، بقي {count} يومًا|حُذفت {date}، بقي {count} يوم"],
    ["Untitled page", "Página sin título", "Adsız sayfa", "صفحة بلا عنوان"],
    ["Delete for good", "Eliminar para siempre", "Kalıcı olarak sil", "حذف نهائي"],
    ["Delete {name} for good", "Eliminar {name} para siempre", "{name} kalıcı olarak sil", "حذف {name} نهائيًا"],
    ["Delete {name} for good?", "¿Eliminar {name} para siempre?", "{name} kalıcı olarak silinsin mi?", "حذف {name} نهائيًا؟"],
    ["This page and its text are removed. This cannot be undone.", "Se eliminan esta página y su texto. No se puede deshacer.", "Bu sayfa ve metni silinir. Geri alınamaz.", "ستُحذف هذه الصفحة ونصها. لا يمكن التراجع عن ذلك."],
    ["Delete every page in Recently deleted?", "¿Eliminar todas las páginas de Eliminadas recientemente?", "Son silinenlerdeki tüm sayfalar silinsin mi?", "حذف كل الصفحات في المحذوفة مؤخرًا؟"],
    ["{count} pages and their text are removed. This cannot be undone.", "Se eliminan {count} páginas y su texto. No se puede deshacer.", "{count} sayfa ve metinleri silinir. Geri alınamaz.", "لن تُحذف أي صفحة.|ستُحذف صفحة واحدة ونصها. لا يمكن التراجع عن ذلك.|ستُحذف صفحتان ونصهما. لا يمكن التراجع عن ذلك.|ستُحذف {count} صفحات ونصوصها. لا يمكن التراجع عن ذلك.|ستُحذف {count} صفحة ونصوصها. لا يمكن التراجع عن ذلك.|ستُحذف {count} صفحة ونصوصها. لا يمكن التراجع عن ذلك."],
    ["Delete all", "Eliminar todo", "Tümünü sil", "حذف الكل"],
    ["Move left", "Mover a la izquierda", "Sola taşı", "نقل لليسار"],
    ["Move right", "Mover a la derecha", "Sağa taşı", "نقل لليمين"],
    ["Drag to move, click for options", "Arrastra para mover, haz clic para ver opciones", "Taşımak için sürükle, seçenekler için tıkla", "اسحب للنقل، انقر للخيارات"],
    ["Duplicate", "Duplicar", "Çoğalt", "كرّر"],
    ["Line", "Línea", "Satır", "سطر"],
    ["Ask Spark about this page", "Preguntar a Spark sobre esta página", "Bu sayfa hakkında Spark'a sor", "اسأل Spark عن هذه الصفحة"],
    ["Ask Spark about this selection", "Preguntar a Spark sobre la selección", "Seçim hakkında Spark'a sor", "اسأل Spark عن التحديد"],
    ["Improve this page", "Mejorar esta página", "Bu sayfayı iyileştir", "حسّن هذه الصفحة"],
    ["About this text:", "Sobre este texto:", "Bu metin hakkında:", "عن هذا النص:"],
    ["Turn this page into tasks", "Convertir esta página en tareas", "Bu sayfayı görevlere dönüştür", "حوّل هذه الصفحة إلى مهام"],
    ["What is missing from this plan?", "¿Qué le falta a este plan?", "Bu planda eksik olan ne?", "ما الذي ينقص هذه الخطة؟"],
    ["{name} moved to Recently deleted", "{name} pasó a Eliminadas recientemente", "{name} son silinenlere taşındı", "نُقلت {name} إلى المحذوفة مؤخرًا"],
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
