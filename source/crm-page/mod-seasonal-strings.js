// Seasonal touches (the umbrella over Christmas mode, the countdown and later occasions) and catching presents: the words in Spanish,
// Turkish and Arabic.
(function () {
  const rows = [
    ["Seasonal touches", "Toques de temporada", "Mevsimsel dokunuşlar", "لمسات موسمية"],
    ["Small celebrations through the year. Each one can be turned off on its own.", "Pequeñas celebraciones a lo largo del año. Cada una se puede desactivar por separado.", "Yıl boyunca küçük kutlamalar. Her biri ayrı ayrı kapatılabilir.", "احتفالات صغيرة على مدار العام. يمكن إيقاف كل واحدة منها على حدة."],
    ["Snow, lights, a tree and a visit from Santa until 1 January. Change it in Settings, Seasonal touches.", "Nieve, luces, un árbol y la visita de Papá Noel hasta el 1 de enero. Cámbialo en Ajustes, Toques de temporada.", "1 Ocak'a kadar kar, ışıklar, bir ağaç ve Noel Baba ziyareti. Ayarlar, Mevsimsel dokunuşlar bölümünden değiştirebilirsin.", "ثلج وأضواء وشجرة وزيارة من بابا نويل حتى 1 يناير. يمكنك تغييرها من الإعدادات، لمسات موسمية."],
    ["Click Santa, the sleigh or a reindeer as they pass. The first touch of a flight throws you a present. Click it in the air to catch it.", "Haz clic en Papá Noel, el trineo o un reno al pasar. El primer toque de cada vuelo te lanza un regalo. Haz clic en él en el aire para atraparlo.", "Geçerken Noel Baba'ya, kızağa ya da bir rene tıkla. Her uçuştaki ilk dokunuş sana bir hediye atar. Havadayken tıklayıp yakala.", "انقر على بابا نويل أو الزلاجة أو أحد الأيائل أثناء مرورها. أول لمسة في كل رحلة ترمي لك هدية. انقر عليها في الهواء لتلتقطها."],
    ["Christmas visitors", "Visitas navideñas", "Yılbaşı ziyaretçileri", "زوار عيد الميلاد"],
    ["Show visitors", "Mostrar visitas", "Ziyaretçileri göster", "أظهر الزوار"],
    ["Nice catch!", "¡Buena atrapada!", "İyi yakaladın!", "التقاطة رائعة!"],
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
