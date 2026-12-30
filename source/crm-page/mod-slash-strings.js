// Slash commands: the words in Spanish, Turkish and Arabic. Labels the editor already had (Heading 1, Quote, Table...) keep their translations.
(function () {
  const rows = [
    ["Commands", "Comandos", "Komutlar", "الأوامر"],
    ["Layout", "Diseño", "Düzen", "التخطيط"],
    ["Align left", "Alinear a la izquierda", "Sola hizala", "محاذاة لليسار"],
    ["Line starts at the left edge", "La línea empieza en el borde izquierdo", "Satır sol kenardan başlar", "يبدأ السطر من الحافة اليسرى"],
    ["Align center", "Centrar", "Ortala", "توسيط"],
    ["Center this line", "Centrar esta línea", "Bu satırı ortala", "توسيط هذا السطر"],
    ["Align right", "Alinear a la derecha", "Sağa hizala", "محاذاة لليمين"],
    ["Line ends at the right edge", "La línea termina en el borde derecho", "Satır sağ kenarda biter", "ينتهي السطر عند الحافة اليمنى"],
    ["Clear formatting", "Quitar formato", "Biçimi temizle", "مسح التنسيق"],
    ["Plain text, no styles", "Texto simple, sin estilos", "Düz metin, stil yok", "نص عادي بلا تنسيق"],
    ["Tomorrow's date", "Fecha de mañana", "Yarının tarihi", "تاريخ الغد"],
    ["Basic blocks", "Bloques básicos", "Temel bloklar", "عناصر أساسية"],
    ["Insert", "Insertar", "Ekle", "إدراج"],
    ["Normal text", "Texto normal", "Normal metin", "نص عادي"],
    ["Plain paragraph", "Párrafo simple", "Düz paragraf", "فقرة عادية"],
    ["Heading 1", "Encabezado 1", "Başlık 1", "عنوان 1"],
    ["Heading 2", "Encabezado 2", "Başlık 2", "عنوان 2"],
    ["Heading 3", "Encabezado 3", "Başlık 3", "عنوان 3"],
    ["Big section title", "Título de sección grande", "Büyük bölüm başlığı", "عنوان قسم كبير"],
    ["Medium section title", "Título de sección mediano", "Orta bölüm başlığı", "عنوان قسم متوسط"],
    ["Small section title", "Título de sección pequeño", "Küçük bölüm başlığı", "عنوان قسم صغير"],
    ["Checklist", "Lista de comprobación", "Kontrol listesi", "قائمة تحقق"],
    ["Items you can tick off", "Elementos que puedes marcar", "İşaretleyebileceğin öğeler", "عناصر يمكنك تأشيرها"],
    ["Bulleted list", "Lista con viñetas", "Madde işaretli liste", "قائمة نقطية"],
    ["A simple list", "Una lista sencilla", "Basit bir liste", "قائمة بسيطة"],
    ["Numbered list", "Lista numerada", "Numaralı liste", "قائمة مرقمة"],
    ["A list with numbers", "Una lista con números", "Numaralı bir liste", "قائمة بالأرقام"],
    ["Quote", "Cita", "Alıntı", "اقتباس"],
    ["Set a passage apart", "Destaca un pasaje", "Bir bölümü ayır", "ميّز فقرة عن غيرها"],
    ["Code block", "Bloque de código", "Kod bloğu", "كتلة برمجية"],
    ["Monospaced, no spell check", "Monoespaciado, sin corrector", "Eş aralıklı, yazım denetimi yok", "خط ثابت العرض بلا تدقيق إملائي"],
    ["Divider", "Separador", "Ayırıcı", "فاصل"],
    ["A line between sections", "Una línea entre secciones", "Bölümler arasında bir çizgi", "خط بين الأقسام"],
    ["Table", "Tabla", "Tablo", "جدول"],
    ["Three by three, with a header row", "Tres por tres, con fila de encabezado", "Üçe üç, başlık satırıyla", "ثلاثة في ثلاثة مع صف عناوين"],
    ["Task", "Tarea", "Görev", "مهمة"],
    ["Turn this line into a task for Today", "Convierte esta línea en una tarea para hoy", "Bu satırı bugün için bir göreve dönüştür", "حوّل هذا السطر إلى مهمة لليوم"],
    ["Write or rewrite with Spark", "Escribe o reescribe con Spark", "Spark ile yaz veya yeniden yaz", "اكتب أو أعد الصياغة مع Spark"],
    ["Link", "Enlace", "Bağlantı", "رابط"],
    ["Add a link", "Añade un enlace", "Bağlantı ekle", "أضف رابطًا"],
    ["Find and replace", "Buscar y reemplazar", "Bul ve değiştir", "بحث واستبدال"],
    ["Search this page", "Busca en esta página", "Bu sayfada ara", "ابحث في هذه الصفحة"],
    ["Today's date", "Fecha de hoy", "Bugünün tarihi", "تاريخ اليوم"],
    ["Current time", "Hora actual", "Şu anki saat", "الوقت الحالي"],
    ["No results", "Sin resultados", "Sonuç yok", "لا توجد نتائج"],
    ["Write the task on the line first, then type /task", "Escribe primero la tarea en la línea y luego /task", "Önce görevi satıra yaz, sonra /task yaz", "اكتب المهمة في السطر أولًا ثم اكتب ‎/task"],
    ["Added to Today: {title}", "Añadida a hoy: {title}", "Bugüne eklendi: {title}", "أضيفت إلى اليوم: {title}"],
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
