// The words of the Mac menus (menu bar, menu bar icon, right click) in the language the app is set to. The page has its own words; the main
// process draws these menus itself, so they live here. A label without a row stays as it is, which is how task names and spelling
// suggestions pass through. test scripts/menu-words.test.cjs checks that every label in main.js has its row.
'use strict';

const ROWS = [
  // [English, Spanish, Turkish, Arabic]
  ['About Prodi', 'Acerca de Prodi', 'Prodi hakkında', 'حول Prodi'],
  ['Settings…', 'Ajustes…', 'Ayarlar…', 'الإعدادات…'],
  ['Hide Prodi', 'Ocultar Prodi', 'Prodi\'yi Gizle', 'إخفاء Prodi'],
  ['Hide Others', 'Ocultar otros', 'Diğerlerini Gizle', 'إخفاء التطبيقات الأخرى'],
  ['Show All', 'Mostrar todo', 'Tümünü Göster', 'إظهار الكل'],
  ['Quit Prodi', 'Salir de Prodi', 'Prodi\'den Çık', 'إنهاء Prodi'],
  ['File', 'Archivo', 'Dosya', 'ملف'],
  ['New Task', 'Nueva tarea', 'Yeni Görev', 'مهمة جديدة'],
  ['Quick Add From Anywhere', 'Añadir rápido desde cualquier lugar', 'Her Yerden Hızlı Ekle', 'إضافة سريعة من أي مكان'],
  ['New List', 'Nueva lista', 'Yeni Liste', 'قائمة جديدة'],
  ['Wrap Up the Day', 'Cerrar el día', 'Günü Kapat', 'اختم اليوم'],
  ['Export Data…', 'Exportar datos…', 'Verileri Dışa Aktar…', 'تصدير البيانات…'],
  ['Import Data…', 'Importar datos…', 'Verileri İçe Aktar…', 'استيراد البيانات…'],
  ['Save Calendar File…', 'Guardar archivo de calendario…', 'Takvim Dosyasını Kaydet…', 'حفظ ملف التقويم…'],
  ['Close Window', 'Cerrar ventana', 'Pencereyi Kapat', 'إغلاق النافذة'],
  ['Edit', 'Edición', 'Düzen', 'تحرير'],
  ['Undo', 'Deshacer', 'Geri Al', 'تراجع'],
  ['Redo', 'Rehacer', 'Yinele', 'إعادة'],
  ['Cut', 'Cortar', 'Kes', 'قص'],
  ['Copy', 'Copiar', 'Kopyala', 'نسخ'],
  ['Paste', 'Pegar', 'Yapıştır', 'لصق'],
  ['Paste and Match Style', 'Pegar con el mismo estilo', 'Yapıştır ve Stili Eşle', 'لصق بنفس النمط'],
  ['Select All', 'Seleccionar todo', 'Tümünü Seç', 'تحديد الكل'],
  ['Find', 'Buscar', 'Bul', 'بحث'],
  ['Find and Replace', 'Buscar y reemplazar', 'Bul ve Değiştir', 'بحث واستبدال'],
  ['Spelling and Grammar', 'Ortografía y gramática', 'Yazım ve Dil Bilgisi', 'الإملاء والقواعد'],
  ['Show Spelling and Grammar', 'Mostrar ortografía y gramática', 'Yazım ve Dil Bilgisini Göster', 'إظهار الإملاء والقواعد'],
  ['Smart Quotes', 'Comillas inteligentes', 'Akıllı Tırnaklar', 'علامات اقتباس ذكية'],
  ['Smart Dashes', 'Guiones inteligentes', 'Akıllı Tireler', 'شرطات ذكية'],
  ['Text Replacement', 'Sustitución de texto', 'Metin Değiştirme', 'استبدال النص'],
  ['Speech', 'Voz', 'Konuşma', 'الكلام'],
  ['Start Speaking', 'Empezar a hablar', 'Konuşmayı Başlat', 'بدء التحدث'],
  ['Stop Speaking', 'Dejar de hablar', 'Konuşmayı Durdur', 'إيقاف التحدث'],
  ['View', 'Visualización', 'Görüntü', 'عرض'],
  ['Today', 'Hoy', 'Bugün', 'اليوم'],
  ['Upcoming', 'Próximas', 'Yaklaşan', 'القادم'],
  ['Done', 'Hechas', 'Bitenler', 'المكتملة'],
  ['Scratchbook', 'Bloc de notas', 'Defter', 'دفتر المسودات'],
  ['Statistics', 'Estadísticas', 'İstatistikler', 'الإحصاءات'],
  ['Command Palette', 'Paleta de comandos', 'Komut Paleti', 'لوحة الأوامر'],
  ['Assistant', 'Asistente', 'Asistan', 'المساعد'],
  ['Show or Hide Sidebar', 'Mostrar u ocultar la barra lateral', 'Kenar Çubuğunu Göster veya Gizle', 'إظهار الشريط الجانبي أو إخفاؤه'],
  ['Show or Hide Timer Panel', 'Mostrar u ocultar el panel del temporizador', 'Zamanlayıcı Panelini Göster veya Gizle', 'إظهار لوحة المؤقت أو إخفاؤها'],
  ['Enter Full Screen', 'Pantalla completa', 'Tam Ekrana Geç', 'ملء الشاشة'],
  ['Automatic Interface Size', 'Tamaño de interfaz automático', 'Otomatik Arayüz Boyutu', 'حجم الواجهة التلقائي'],
  ['Bigger', 'Más grande', 'Daha Büyük', 'أكبر'],
  ['Smaller', 'Más pequeño', 'Daha Küçük', 'أصغر'],
  ['Developer Tools', 'Herramientas de desarrollo', 'Geliştirici Araçları', 'أدوات المطوّر'],
  ['Timer', 'Temporizador', 'Zamanlayıcı', 'المؤقت'],
  ['Start or Pause', 'Iniciar o pausar', 'Başlat veya Duraklat', 'بدء أو إيقاف مؤقت'],
  ['Skip to the Next Session', 'Pasar a la siguiente sesión', 'Sonraki Oturuma Geç', 'الانتقال إلى الجلسة التالية'],
  ['Restart This Session', 'Reiniciar esta sesión', 'Bu Oturumu Yeniden Başlat', 'إعادة بدء هذه الجلسة'],
  ['Add 5 Minutes', 'Añadir 5 minutos', '5 Dakika Ekle', 'إضافة 5 دقائق'],
  ['End Session', 'Terminar la sesión', 'Oturumu Bitir', 'إنهاء الجلسة'],
  ['Focus Mode', 'Modo de enfoque', 'Odak Modu', 'وضع التركيز'],
  ['Window', 'Ventana', 'Pencere', 'نافذة'],
  ['Minimize', 'Minimizar', 'Küçült', 'تصغير'],
  ['Zoom', 'Zoom', 'Büyüt', 'تكبير/تصغير'],
  ['Move to Next Display', 'Mover a la siguiente pantalla', 'Sonraki Ekrana Taşı', 'نقل إلى الشاشة التالية'],
  ['Bring All to Front', 'Traer todo al frente', 'Tümünü Öne Getir', 'إحضار الكل إلى الأمام'],
  ['Help', 'Ayuda', 'Yardım', 'مساعدة'],
  ['Keyboard Shortcuts', 'Atajos de teclado', 'Klavye Kısayolları', 'اختصارات لوحة المفاتيح'],
  // Right click
  ['Open Link', 'Abrir enlace', 'Bağlantıyı Aç', 'فتح الرابط'],
  ['Copy Link', 'Copiar enlace', 'Bağlantıyı Kopyala', 'نسخ الرابط'],
  ['Copy Image', 'Copiar imagen', 'Görüntüyü Kopyala', 'نسخ الصورة'],
  ['Look Up "{text}"', 'Consultar "{text}"', '"{text}" Araştır', 'البحث عن "{text}"'],
  // The menu bar icon
  ['Short break', 'Descanso corto', 'Kısa mola', 'استراحة قصيرة'],
  ['Long break', 'Descanso largo', 'Uzun mola', 'استراحة طويلة'],
  ['Focus, session {number} of {total}', 'Enfoque, sesión {number} de {total}', 'Odak, oturum {number} / {total}', 'تركيز، الجلسة {number} من {total}'],
  ['{phase}, {time} left', '{phase}, quedan {time}', '{phase}, {time} kaldı', '{phase}، بقي {time}'],
  ['paused', 'en pausa', 'duraklatıldı', 'متوقف مؤقتاً'],
  ['Untitled task', 'Tarea sin título', 'Adsız görev', 'مهمة بلا عنوان'],
  ['Pause', 'Pausar', 'Duraklat', 'إيقاف مؤقت'],
  ['Resume', 'Reanudar', 'Sürdür', 'استئناف'],
  ['Skip to break', 'Pasar al descanso', 'Molaya geç', 'انتقل إلى الاستراحة'],
  ['Skip break', 'Saltar el descanso', 'Molayı atla', 'تخطَّ الاستراحة'],
  ['Add 5 minutes', 'Añadir 5 minutos', '5 dakika ekle', 'أضف 5 دقائق'],
  ['End session', 'Terminar la sesión', 'Oturumu bitir', 'أنهِ الجلسة'],
  ['Session done. Open Prodi to choose what is next.', 'Sesión terminada. Abre Prodi para elegir qué sigue.', 'Oturum bitti. Sırada ne olduğunu seçmek için Prodi\'yi aç.', 'انتهت الجلسة. افتح Prodi لاختيار التالي.'],
  ['No session running', 'No hay ninguna sesión en curso', 'Çalışan oturum yok', 'لا توجد جلسة جارية'],
  ['Start focus', 'Empezar el enfoque', 'Odağı başlat', 'ابدأ التركيز'],
  ['Start short break', 'Empezar el descanso corto', 'Kısa molayı başlat', 'ابدأ استراحة قصيرة'],
  ['Start long break', 'Empezar el descanso largo', 'Uzun molayı başlat', 'ابدأ استراحة طويلة'],
  ['New task', 'Tarea nueva', 'Yeni görev', 'مهمة جديدة'],
  ['Open Prodi', 'Abrir Prodi', 'Prodi\'yi aç', 'افتح Prodi'],
  ['Settings', 'Ajustes', 'Ayarlar', 'الإعدادات'],
  ['Hide this icon', 'Ocultar este icono', 'Bu simgeyi gizle', 'أخفِ هذه الأيقونة'],
  // The open dialog
  ['Prodi data', 'Datos de Prodi', 'Prodi verileri', 'بيانات Prodi']
];

const COLUMN = { es: 1, tr: 2, ar: 3 };
const words = new Map(ROWS.map((row) => [row[0], row]));

function menuText(language, text, values = {}) {
  const row = words.get(text);
  const said = (row && row[COLUMN[language]]) || text;
  return said.replace(/\{(\w+)\}/g, (whole, name) => (name in values ? String(values[name]) : whole));
}

// A menu template with its fixed labels in the language. Items marked own: true carry someone's words (a task name) and are left alone.
function menuItems(language, items) {
  return items.map(({ own, ...item }) => ({
    ...item,
    ...(item.label && !own ? { label: menuText(language, item.label) } : {}),
    ...(Array.isArray(item.submenu) ? { submenu: menuItems(language, item.submenu) } : {})
  }));
}

module.exports = { ROWS, menuText, menuItems };
