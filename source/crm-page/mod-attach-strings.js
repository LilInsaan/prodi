// Attachments (Download, Download all, the tile actions): the words in Spanish, Turkish and Arabic.
(function () {
  const rows = [
    ["Attachments", "Adjuntos", "Ekler", "المرفقات"],
    ["Download", "Descargar", "İndir", "تنزيل"],
    ["Download all", "Descargar todo", "Tümünü indir", "تنزيل الكل"],
    ["Show in Finder", "Mostrar en Finder", "Finder'da göster", "إظهار في Finder"],
    ["Remove", "Quitar", "Kaldır", "إزالة"],
    ["Saved {name}", "{name} guardado", "{name} kaydedildi", "تم حفظ {name}"],
    ["Could not save {name}", "No se pudo guardar {name}", "{name} kaydedilemedi", "تعذّر حفظ {name}"],
    ["Saved 1 file", "1 archivo guardado", "1 dosya kaydedildi", "تم حفظ ملف واحد"],
    ["Saved {count} files", "{count} archivos guardados", "{count} dosya kaydedildi", "لم يُحفظ أي ملف|تم حفظ ملف واحد|تم حفظ ملفين|تم حفظ {count} ملفات|تم حفظ {count} ملفًا|تم حفظ {count} ملف"],
    ["Saved {count} files, some could not be saved", "{count} archivos guardados, algunos no se pudieron guardar", "{count} dosya kaydedildi, bazıları kaydedilemedi", "لم يُحفظ أي ملف|تم حفظ ملف واحد، وتعذّر حفظ بعض الملفات|تم حفظ ملفين، وتعذّر حفظ بعض الملفات|تم حفظ {count} ملفات، وتعذّر حفظ بعض الملفات|تم حفظ {count} ملفًا، وتعذّر حفظ بعض الملفات|تم حفظ {count} ملف، وتعذّر حفظ بعض الملفات"],
    ["Could not save the files", "No se pudieron guardar los archivos", "Dosyalar kaydedilemedi", "تعذّر حفظ الملفات"],
    ["In the cloud", "En la nube", "Bulutta", "في السحابة"],
    ["Only on the Mac it was added from", "Solo en el Mac desde el que se añadió", "Yalnızca eklendiği Mac'te", "موجود فقط على جهاز Mac الذي أضيف منه"],
    ["Uploading {percent}%", "Subiendo {percent}%", "Yükleniyor {percent}%", "جارٍ الرفع {percent}%"],
    ["Downloading {percent}%", "Descargando {percent}%", "İndiriliyor {percent}%", "جارٍ التنزيل {percent}%"],
    ["Waiting to upload", "Esperando para subir", "Yükleme bekliyor", "في انتظار الرفع"],
    ["Upload failed", "Error al subir", "Yükleme başarısız", "فشل الرفع"],
    ["Download failed", "Error al descargar", "İndirme başarısız", "فشل التنزيل"],
    ["Retry", "Reintentar", "Yeniden dene", "إعادة المحاولة"],
    ["Cancel", "Cancelar", "İptal", "إلغاء"],
    ["This file is not uploaded yet. Try again once the sender is back online.", "Este archivo aún no se ha subido. Inténtalo de nuevo cuando quien lo envió vuelva a estar en línea.", "Bu dosya henüz yüklenmedi. Gönderen yeniden çevrimiçi olunca tekrar deneyin.", "لم يُرفع هذا الملف بعد. حاول مجددًا عندما يعود المرسل إلى الاتصال."],
    ["The team storage is full.", "El almacenamiento del equipo está lleno.", "Takım depolama alanı dolu.", "مساحة تخزين الفريق ممتلئة."],
    ["This file is too large for the team server.", "Este archivo es demasiado grande para el servidor del equipo.", "Bu dosya takım sunucusu için çok büyük.", "هذا الملف أكبر من أن يقبله خادم الفريق."],
    ["You do not have access to this file.", "No tienes acceso a este archivo.", "Bu dosyaya erişiminiz yok.", "ليس لديك صلاحية الوصول إلى هذا الملف."],
    ["The file did not match the original and was discarded.", "El archivo no coincidía con el original y se descartó.", "Dosya aslıyla eşleşmedi ve silindi.", "لم يطابق الملف الأصل وتم تجاهله."],
    ["Could not reach the server. Check your connection.", "No se pudo conectar con el servidor. Revisa tu conexión.", "Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.", "تعذّر الوصول إلى الخادم. تحقق من اتصالك."],
    ["Sign in to open team files.", "Inicia sesión para abrir los archivos del equipo.", "Takım dosyalarını açmak için oturum açın.", "سجّل الدخول لفتح ملفات الفريق."],
    ["Could not save the file on this Mac.", "No se pudo guardar el archivo en este Mac.", "Dosya bu Mac'e kaydedilemedi.", "تعذّر حفظ الملف على هذا الـ Mac."],
    ["The server did not accept it after several tries.", "El servidor no lo aceptó tras varios intentos.", "Sunucu birkaç denemeden sonra kabul etmedi.", "لم يقبله الخادم بعد عدة محاولات."],
    ["Could not download {name}", "No se pudo descargar {name}", "{name} indirilemedi", "تعذّر تنزيل {name}"],
    ["Files attached to shared tasks", "Archivos adjuntos a tareas compartidas", "Paylaşılan görevlere eklenen dosyalar", "الملفات المرفقة بالمهام المشتركة"],
    ["Storage", "Almacenamiento", "Depolama", "التخزين"],
    ["{used} of {total}", "{used} de {total}", "{used} / {total}", "{used} من {total}"],
    ["{used} used", "{used} usados", "{used} kullanıldı", "المستخدم {used}"],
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
