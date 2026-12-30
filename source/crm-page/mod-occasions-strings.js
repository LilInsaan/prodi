// Occasions countdown: the words in Spanish, Turkish and Arabic.
(function () {
  const ar = (zero, one, two, few, many) => [zero, one, two, few, many, many].join("|");
  const rows = [
    ["Countdown", "Cuenta atrás", "Geri sayım", "العد التنازلي"],
    ["Countdown on Home", "Cuenta atrás en Inicio", "Ana sayfada geri sayım", "العد التنازلي في الرئيسية"],
    ["A line under the greeting that counts down to the next occasion you choose here.", "Una línea bajo el saludo que cuenta los días hasta la próxima ocasión que elijas aquí.", "Selamlamanın altında, burada seçtiğin bir sonraki özel güne kalan günleri sayan bir satır.", "سطر تحت التحية يعدّ الأيام حتى المناسبة التالية التي تختارها هنا."],
    ["Umm al-Qura calendar; the day can differ by one with the moon sighting.", "Calendario Umm al-Qura; el día puede variar en uno según el avistamiento de la luna.", "Ümmülkura takvimi; gün, hilalin görülmesine göre bir gün değişebilir.", "حسب تقويم أم القرى، وقد يختلف اليوم بيوم واحد حسب رؤية الهلال."],
    ["Today", "Hoy", "Bugün", "اليوم"],
    ["In {count} days", "En {count} días", "{count} gün sonra", ar("اليوم", "بعد يوم واحد", "بعد يومين", "بعد {count} أيام", "بعد {count} يومًا")],
    ["New Year", "Año Nuevo", "Yılbaşı", "رأس السنة الميلادية"],
    ["Ramadan", "Ramadán", "Ramazan", "رمضان"],
    ["Eid al-Fitr", "Eid al-Fitr", "Ramazan Bayramı", "عيد الفطر"],
    ["Eid al-Adha", "Eid al-Adha", "Kurban Bayramı", "عيد الأضحى"],
    ["Islamic New Year", "Año Nuevo islámico", "Hicri Yılbaşı", "رأس السنة الهجرية"],
    ["Merry Christmas", "Feliz Navidad", "Mutlu Noeller", "عيد ميلاد مجيد"],
    ["Happy New Year", "Feliz Año Nuevo", "Mutlu yıllar", "سنة جديدة سعيدة"],
    ["New Year is tomorrow", "Mañana es Año Nuevo", "Yılbaşı yarın", "رأس السنة غدًا"],
    ["{count} days to New Year", "Faltan {count} días para Año Nuevo", "Yılbaşına {count} gün kaldı", ar("لا أيام حتى رأس السنة", "يوم واحد حتى رأس السنة", "يومان حتى رأس السنة", "{count} أيام حتى رأس السنة", "{count} يومًا حتى رأس السنة")],
    ["Ramadan starts today", "El Ramadán empieza hoy", "Ramazan bugün başlıyor", "يبدأ رمضان اليوم"],
    ["Ramadan starts tomorrow", "El Ramadán empieza mañana", "Ramazan yarın başlıyor", "يبدأ رمضان غدًا"],
    ["{count} days to Ramadan", "Faltan {count} días para el Ramadán", "Ramazan'a {count} gün kaldı", ar("لا أيام حتى رمضان", "يوم واحد حتى رمضان", "يومان حتى رمضان", "{count} أيام حتى رمضان", "{count} يومًا حتى رمضان")],
    ["Eid al-Fitr is today, Eid Mubarak", "Hoy es Eid al-Fitr, Eid Mubarak", "Bugün Ramazan Bayramı, bayramın kutlu olsun", "عيد الفطر اليوم، عيد مبارك"],
    ["Eid al-Fitr is tomorrow", "Mañana es Eid al-Fitr", "Ramazan Bayramı yarın", "عيد الفطر غدًا"],
    ["{count} days to Eid al-Fitr", "Faltan {count} días para Eid al-Fitr", "Ramazan Bayramı'na {count} gün kaldı", ar("لا أيام حتى عيد الفطر", "يوم واحد حتى عيد الفطر", "يومان حتى عيد الفطر", "{count} أيام حتى عيد الفطر", "{count} يومًا حتى عيد الفطر")],
    ["Eid al-Adha is today, Eid Mubarak", "Hoy es Eid al-Adha, Eid Mubarak", "Bugün Kurban Bayramı, bayramın kutlu olsun", "عيد الأضحى اليوم، عيد مبارك"],
    ["Eid al-Adha is tomorrow", "Mañana es Eid al-Adha", "Kurban Bayramı yarın", "عيد الأضحى غدًا"],
    ["{count} days to Eid al-Adha", "Faltan {count} días para Eid al-Adha", "Kurban Bayramı'na {count} gün kaldı", ar("لا أيام حتى عيد الأضحى", "يوم واحد حتى عيد الأضحى", "يومان حتى عيد الأضحى", "{count} أيام حتى عيد الأضحى", "{count} يومًا حتى عيد الأضحى")],
    ["Happy Islamic New Year", "Feliz Año Nuevo islámico", "Hicri yılın kutlu olsun", "كل عام وأنتم بخير بالسنة الهجرية"],
    ["The Islamic New Year is tomorrow", "Mañana es el Año Nuevo islámico", "Hicri Yılbaşı yarın", "رأس السنة الهجرية غدًا"],
    ["{count} days to the Islamic New Year", "Faltan {count} días para el Año Nuevo islámico", "Hicri Yılbaşına {count} gün kaldı", ar("لا أيام حتى رأس السنة الهجرية", "يوم واحد حتى رأس السنة الهجرية", "يومان حتى رأس السنة الهجرية", "{count} أيام حتى رأس السنة الهجرية", "{count} يومًا حتى رأس السنة الهجرية")],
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
