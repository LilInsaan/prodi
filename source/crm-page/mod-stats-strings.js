// The words of the CRM section in Statistics and of the CRM link on tasks, in Spanish, Turkish and Arabic.
// Arabic counts have six forms: zero|one|two|few|many|other. A language that already has a string keeps it.
(() => {
  const rows = [
    ["New contacts", "Contactos nuevos", "Yeni kişiler", "جهات اتصال جديدة"],
    ["People you added in this period, with the change from the period before", "Personas que añadiste en este periodo, con el cambio respecto al periodo anterior", "Bu dönemde eklediğin kişiler ve önceki döneme göre değişim", "الأشخاص الذين أضفتهم في هذه الفترة، مع التغيّر عن الفترة السابقة"],
    ["{count} new companies", "{count} empresas nuevas", "{count} yeni şirket", "لا شركات جديدة|شركة جديدة واحدة|شركتان جديدتان|{count} شركات جديدة|{count} شركة جديدة|{count} شركة جديدة"],
    ["Interactions", "Interacciones", "Etkileşimler", "التفاعلات"],
    ["Calls, emails, meetings and notes you logged", "Llamadas, correos, reuniones y notas que registraste", "Kaydettiğin aramalar, e-postalar, toplantılar ve notlar", "المكالمات والرسائل والاجتماعات والملاحظات التي سجّلتها"],
    ["1 new company", "1 empresa nueva", "1 yeni şirket", "شركة جديدة واحدة"],
    ["1 contact not touched in 30 days", "1 contacto sin tocar en 30 días", "1 kişiyle 30 gündür ilgilenilmedi", "جهة اتصال واحدة دون تواصل خلال 30 يومًا"],
    ["1 was a CRM follow-up", "1 fue un seguimiento del CRM", "1 tanesi CRM takibiydi", "كانت متابعة واحدة من إدارة العملاء"],
    ["Meetings", "Reuniones", "Toplantılar", "اجتماعات"],
    ["Notes", "Notas", "Notlar", "ملاحظات"],
    ["Calls", "Llamadas", "Aramalar", "مكالمات"],
    ["Emails", "Correos", "E-postalar", "رسائل بريد"],
    ["Deals won and lost", "Negocios ganados y perdidos", "Kazanılan ve kaybedilen fırsatlar", "الصفقات الرابحة والخاسرة"],
    ["Deals closed in this period. The win rate is won divided by won plus lost.", "Negocios cerrados en este periodo. La tasa de éxito es ganados entre ganados más perdidos.", "Bu dönemde kapanan fırsatlar. Kazanma oranı, kazanılanların kazanılan artı kaybedilenlere bölümüdür.", "الصفقات التي أُغلقت في هذه الفترة. نسبة الفوز هي الرابحة مقسومة على الرابحة زائد الخاسرة."],
    ["No deals closed in this period", "Ningún negocio cerrado en este periodo", "Bu dönemde kapanan fırsat yok", "لم تُغلق صفقات في هذه الفترة"],
    ["New deals", "Negocios nuevos", "Yeni fırsatlar", "صفقات جديدة"],
    ["The value of deals you won, with the change from the period before", "El valor de los negocios que ganaste, con el cambio respecto al periodo anterior", "Kazandığın fırsatların değeri ve önceki döneme göre değişim", "قيمة الصفقات التي ربحتها، مع التغيّر عن الفترة السابقة"],
    ["1 deal won", "1 negocio ganado", "1 fırsat kazanıldı", "صفقة رابحة واحدة"],
    ["{count} deals won", "{count} negocios ganados", "{count} fırsat kazanıldı", "لا صفقات رابحة|صفقة رابحة واحدة|صفقتان رابحتان|{count} صفقات رابحة|{count} صفقة رابحة|{count} صفقة رابحة"],
    ["Open deals as they stand now, by stage. Weighted is the value after the chance to win at each stage.", "Negocios abiertos tal como están ahora, por etapa. Ponderado es el valor tras la probabilidad de ganar en cada etapa.", "Açık fırsatların şu anki durumu, aşamaya göre. Ağırlıklı, her aşamadaki kazanma olasılığı uygulanmış değerdir.", "الصفقات المفتوحة كما هي الآن، حسب المرحلة. الموزون هو القيمة بعد احتمال الفوز في كل مرحلة."],
    ["Open the pipeline", "Abrir el embudo", "Satış hattını aç", "افتح المسار"],
    ["Follow-ups you finished in this period, and how many are late now", "Seguimientos que terminaste en este periodo y cuántos van con retraso ahora", "Bu dönemde bitirdiğin takipler ve şu an kaç tanesinin geciktiği", "المتابعات التي أنهيتها في هذه الفترة وعدد المتأخرة منها الآن"],
    ["Finished late, on average", "Terminados con retraso, en promedio", "Ortalama gecikmeyle bitirilen", "المنتهية متأخرة، في المتوسط"],
    ["Overdue, late by on average", "Vencidas, con un retraso medio de", "Gecikmiş olanlar, ortalama gecikme", "المتأخرة، متوسط التأخير"],
    ["Contact health", "Salud de los contactos", "Kişi sağlığı", "حالة التواصل مع جهات الاتصال"],
    ["How long since you last touched each contact. Customers and open leads that went quiet are listed.", "Cuánto hace que tuviste contacto con cada persona. Se listan los clientes y oportunidades que se enfriaron.", "Her kişiyle en son ne zaman ilgilendiğin. Sessizleşen müşteriler ve açık fırsatlar listelenir.", "منذ متى تواصلت مع كل جهة اتصال. تُعرض قائمة العملاء والفرص المفتوحة التي هدأت."],
    ["Within a week", "En la última semana", "Son bir hafta içinde", "خلال أسبوع"],
    ["8 to 30 days", "De 8 a 30 días", "8 ile 30 gün arası", "من 8 إلى 30 يومًا"],
    ["31 to 90 days", "De 31 a 90 días", "31 ile 90 gün arası", "من 31 إلى 90 يومًا"],
    ["Over 90 days", "Más de 90 días", "90 günden fazla", "أكثر من 90 يومًا"],
    ["{count} contacts not touched in 30 days", "{count} contactos sin tocar en 30 días", "{count} kişiyle 30 gündür ilgilenilmedi", "لا جهات اتصال دون تواصل خلال 30 يومًا|جهة اتصال واحدة دون تواصل خلال 30 يومًا|جهتا اتصال دون تواصل خلال 30 يومًا|{count} جهات اتصال دون تواصل خلال 30 يومًا|{count} جهة اتصال دون تواصل خلال 30 يومًا|{count} جهة اتصال دون تواصل خلال 30 يومًا"],
    ["Everyone was touched in the last 30 days.", "Tuviste contacto con todos en los últimos 30 días.", "Herkesle son 30 günde ilgilenildi.", "تواصلت مع الجميع خلال آخر 30 يومًا."],
    ["Where the contacts you added in this period came from", "De dónde vienen los contactos que añadiste en este periodo", "Bu dönemde eklediğin kişilerin geldiği yerler", "من أين جاءت جهات الاتصال التي أضفتها في هذه الفترة"],
    ["Focus time by company", "Tiempo de enfoque por empresa", "Şirkete göre odak süresi", "وقت التركيز حسب الشركة"],
    ["Focus time and finished tasks on work linked to each company", "Tiempo de enfoque y tareas terminadas en el trabajo vinculado a cada empresa", "Her şirkete bağlı işlerde odak süresi ve bitirilen görevler", "وقت التركيز والمهام المنجزة في العمل المرتبط بكل شركة"],
    ["1 task done", "1 tarea hecha", "1 görev tamamlandı", "مهمة واحدة منجزة"],
    ["{count} tasks done", "{count} tareas hechas", "{count} görev tamamlandı", "لا مهام منجزة|مهمة واحدة منجزة|مهمتان منجزتان|{count} مهام منجزة|{count} مهمة منجزة|{count} مهمة منجزة"],
    ["Nothing to show for this period yet.", "Aún no hay nada que mostrar en este periodo.", "Bu dönem için henüz gösterilecek bir şey yok.", "لا شيء لعرضه في هذه الفترة بعد."],
    ["Your contacts, companies and deals over the same period", "Tus contactos, empresas y negocios en el mismo periodo", "Aynı dönemde kişilerin, şirketlerin ve fırsatların", "جهات اتصالك وشركاتك وصفقاتك في الفترة نفسها"],
    ["Open CRM", "Abrir el CRM", "CRM'i aç", "افتح إدارة العملاء"],
    ["{count} were CRM follow-ups", "{count} fueron seguimientos del CRM", "{count} tanesi CRM takibiydi", "لا متابعات من إدارة العملاء|كانت متابعة واحدة من إدارة العملاء|كانت متابعتان من إدارة العملاء|كانت {count} متابعات من إدارة العملاء|كانت {count} متابعة من إدارة العملاء|كانت {count} متابعة من إدارة العملاء"],
    ["CRM follow-up done", "Seguimiento del CRM hecho", "CRM takibi tamamlandı", "متابعة منجزة من إدارة العملاء"],
    ["CRM follow-ups done", "Seguimientos del CRM hechos", "CRM takibi tamamlandı", "متابعات منجزة من إدارة العملاء"],
    ["CRM interaction logged", "Interacción del CRM registrada", "CRM etkileşimi kaydedildi", "تفاعل مسجّل في إدارة العملاء"],
    ["CRM interactions logged", "Interacciones del CRM registradas", "CRM etkileşimi kaydedildi", "تفاعلات مسجّلة في إدارة العملاء"],
    ["Link to the CRM", "Vincular al CRM", "CRM'e bağla", "الربط بإدارة العملاء"],
    ["No match in the CRM", "Sin coincidencias en el CRM", "CRM'de eşleşme yok", "لا نتائج في إدارة العملاء"],
    ["Type a name to search", "Escribe un nombre para buscar", "Aramak için bir ad yaz", "اكتب اسمًا للبحث"],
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
