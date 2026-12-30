// Christmas mode v2: the new words in Spanish, Turkish and Arabic. Arabic counts have six forms: zero|one|two|few|many|other.
(() => {
  const rows = [
    ["Christmas", "Navidad", "Noel", "عيد الميلاد"],
    ["Automatic runs from 1 December to 1 January.", "Automático va del 1 de diciembre al 1 de enero.", "Otomatik, 1 Aralık ile 1 Ocak arasında çalışır.", "يعمل الوضع التلقائي من 1 ديسمبر إلى 1 يناير."],
    ["Snow", "Nieve", "Kar", "الثلج"],
    ["Light snow keeps only the small, distant flakes.", "La nieve ligera deja solo los copos pequeños y lejanos.", "Hafif kar yalnızca küçük, uzak taneleri bırakır.", "الثلج الخفيف يُبقي الندف الصغيرة البعيدة فقط."],
    ["String lights", "Guirnalda de luces", "Işık zinciri", "سلسلة الأضواء"],
    ["Glass bulbs along the top of the page that glow in turn.", "Bombillas de cristal en la parte superior que brillan por turnos.", "Sayfanın üstünde sırayla parlayan cam ampuller.", "مصابيح زجاجية على أعلى الصفحة تتوهج بالتناوب."],
    ["Christmas tree", "Árbol de Navidad", "Noel ağacı", "شجرة عيد الميلاد"],
    ["A decorated fir with gifts in the bottom corner.", "Un abeto decorado con regalos en la esquina inferior.", "Alt köşede hediyeleriyle süslü bir köknar.", "شجرة تنوب مزينة مع هدايا في الزاوية السفلية."],
    ["Santa", "Papá Noel", "Noel Baba", "بابا نويل"],
    ["Click Santa, the sleigh or a reindeer as they pass. The first touch of a flight throws you a present.", "Haz clic en Papá Noel, el trineo o un reno al pasar. El primer toque de cada vuelo te lanza un regalo.", "Geçerken Noel Baba'ya, kızağa ya da bir rene tıkla. Her uçuştaki ilk dokunuş sana bir hediye atar.", "انقر على بابا نويل أو الزلاجة أو أحد الأيائل أثناء مرورها. أول لمسة في كل رحلة ترمي لك هدية."],
    ["Sounds", "Sonidos", "Sesler", "الأصوات"],
    ["Sleigh bells as Santa passes, his voice, and the sounds of what you touch. The bells play only while you use the window.", "Cascabeles cuando pasa Papá Noel, su voz y los sonidos de lo que tocas. Los cascabeles solo suenan mientras usas la ventana.", "Noel Baba geçerken kızak çanları, sesi ve dokunduğun şeylerin sesleri. Çanlar yalnızca pencereyi kullanırken çalar.", "أجراس الزلاجة عند مرور بابا نويل، وصوته، وأصوات ما تلمسه. لا تُسمع الأجراس إلا أثناء استخدامك للنافذة."],
    ["Every 10 minutes", "Cada 10 minutos", "10 dakikada bir", "كل 10 دقائق"],
    ["Every 20 minutes", "Cada 20 minutos", "20 dakikada bir", "كل 20 دقيقة"],
    ["Every 30 minutes", "Cada 30 minutos", "30 dakikada bir", "كل 30 دقيقة"],
    ["Every hour", "Cada hora", "Saatte bir", "كل ساعة"],
    ["Custom", "Personalizado", "Özel", "مخصص"],
    ["Minutes between flights", "Minutos entre vuelos", "Uçuşlar arası dakika", "الدقائق بين الرحلات"],
    ["min", "min", "dk", "د"],
    ["Every 45 minutes", "Cada 45 minutos", "45 dakikada bir", "كل 45 دقيقة"],
    ["Every 2 hours", "Cada 2 horas", "2 saatte bir", "كل ساعتين"],
    ["Daily gift", "Regalo diario", "Günlük hediye", "الهدية اليومية"],
    ["An elf brings one gift a day, a few minutes after your first task or focus session. It is paid in points.", "Un elfo trae un regalo al día, unos minutos después de tu primera tarea o sesión de enfoque. Se paga en puntos.", "Bir elf, ilk görevinden ya da odak oturumundan birkaç dakika sonra günde bir hediye getirir. Puan olarak ödenir.", "يحضر قزم هدية واحدة كل يوم، بعد دقائق من أول مهمة أو جلسة تركيز. تُدفع بالنقاط."],
    ["Ho ho ho!", "¡Jo, jo, jo!", "Ho ho ho!", "هو هو هو!"],
    ["Oh! Hello there!", "¡Oh! ¡Hola!", "Aa! Merhaba!", "أوه! مرحبًا!"],
    ["That tickles!", "¡Eso hace cosquillas!", "Gıdıklanıyorum!", "هذا يدغدغني!"],
    ["Merry Christmas!", "¡Feliz Navidad!", "Mutlu Noeller!", "عيد ميلاد مجيد!"],
    ["Back to work, you!", "¡A trabajar!", "Hadi, işinin başına!", "عُد إلى عملك!"],
    ["Nice list, I promise!", "¡Lista de los buenos, lo prometo!", "Uslu çocuklar listesi, söz!", "قائمة الطيبين، أعدك!"],
    ["Whoa, steady!", "¡Eh, con calma!", "Hop, yavaş!", "مهلًا، على مهل!"],
    ["Catch!", "¡Atrápalo!", "Yakala!", "التقط!"],
    ["That's enough!", "¡Ya basta!", "Bu kadar yeter!", "هذا يكفي!"],
    ["Show Santa", "Mostrar a Papá Noel", "Noel Baba'yı göster", "أظهر بابا نويل"],
    ["{count} days to Christmas", "Faltan {count} días para Navidad", "Noel'e {count} gün kaldı", "لا أيام حتى عيد الميلاد|يوم واحد حتى عيد الميلاد|يومان حتى عيد الميلاد|{count} أيام حتى عيد الميلاد|{count} يومًا حتى عيد الميلاد|{count} يوم حتى عيد الميلاد"],
    ["Christmas is tomorrow", "Mañana es Navidad", "Noel yarın", "عيد الميلاد غدًا"],
    ["Automatic runs from 1 December to 1 January. Snow, garlands, lights, a hat for Prodi and a visit from Santa now and then.", "Automático va del 1 de diciembre al 1 de enero. Nieve, guirnaldas, luces, un gorro para Prodi y de vez en cuando la visita de Papá Noel.", "Otomatik, 1 Aralık'tan 1 Ocak'a kadar çalışır. Kar, çelenkler, ışıklar, Prodi'ye bir şapka ve ara sıra Noel Baba ziyareti.", "التلقائي يعمل من 1 ديسمبر إلى 1 يناير. ثلج وأكاليل وأضواء وقبعة لـ Prodi وزيارة من بابا نويل بين حين وآخر."],
    ["Snow, garlands, a hat for Prodi and a visit from Santa until 1 January.", "Nieve, guirnaldas, un gorro para Prodi y la visita de Papá Noel hasta el 1 de enero.", "1 Ocak'a kadar kar, çelenkler, Prodi'ye bir şapka ve Noel Baba ziyareti.", "ثلج وأكاليل وقبعة لـ Prodi وزيارة من بابا نويل حتى 1 يناير."],
    ["HO HO HO!", "¡JO JO JO!", "HO HO HO!", "هو هو هو!"],
    ["BONK!", "¡PAF!", "TAK!", "طاخ!"],
    ["Left at the cloud?", "¿A la izquierda en la nube?", "Bulutta sola mı?", "يسار عند السحابة؟"],
    ["Whoops!", "¡Ups!", "Hoppala!", "عفوًا!"],
    ["The Grinch, the elves, a snowman and a penguin drop by now and then. Nothing in your data is ever touched.", "El Grinch, los elfos, un muñeco de nieve y un pingüino pasan de vez en cuando. Nunca se toca nada de tus datos.", "Grinch, elfler, bir kardan adam ve bir penguen ara sıra uğrar. Verilerinize hiçbir zaman dokunulmaz.", "يزورك الغرينتش والجنيّات ورجل ثلج وبطريق من حين إلى آخر. لا يُمسّ شيء من بياناتك أبدًا."],
    ["Open the gift", "Abrir el regalo", "Hediyeyi aç", "افتح الهدية"],
    ["Present from Santa", "Regalo de Papá Noel", "Noel Baba'dan hediye", "هدية من بابا نويل"],
    ["+{amount} points", "+{amount} puntos", "+{amount} puan", "+{amount} نقطة"],
    ["+{amount} points and 1 ticket", "+{amount} puntos y 1 boleto", "+{amount} puan ve 1 bilet", "+{amount} نقطة وتذكرة واحدة"],
    ["+{amount} points and 3 tickets", "+{amount} puntos y 3 boletos", "+{amount} puan ve 3 bilet", "+{amount} نقطة و3 تذاكر"],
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
