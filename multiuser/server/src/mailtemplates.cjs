// Email texts in en, es, tr and ar for: invite, magic sign-in link, password reset, password changed notice.
// Short and plain. Every message has a plain text part and an HTML part; Arabic is right to left in the HTML part.
'use strict';

const LANGS = ['en', 'es', 'tr', 'ar'];

// Picks a supported language from an explicit value (body.lang) or an Accept-Language header; English otherwise.
function pickLang(explicit, acceptLanguage) {
  const want = (value) => {
    const code = String(value || '').trim().toLowerCase().slice(0, 2);
    return LANGS.includes(code) ? code : null;
  };
  const direct = want(explicit);
  if (direct) return direct;
  for (const part of String(acceptLanguage || '').split(',')) {
    const found = want(part.split(';')[0]);
    if (found) return found;
  }
  return 'en';
}

// Names typed by people are one line, short, without markup characters doing anything.
const oneLine = (value, max = 80) => String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f\u2028\u2029\s]+/g, ' ').trim().slice(0, max);
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Each entry: subject, and a list of paragraphs. A paragraph is a string, or { link: true } for the link line.
// {placeholders}: inviter, org, minutes, days, server.
const T = {
  invite: {
    en: {
      subject: '{inviter} invited you to {org} on Prodi',
      intro: ['{inviter} invited you to join {org} on Prodi.'],
      action: 'Open this page, then copy the link and paste it into Prodi where it asks for an invite link:',
      outro: ['The link works for {days} days and only for this email address. If you were not expecting it, ignore this email.']
    },
    es: {
      subject: '{inviter} te invitó a {org} en Prodi',
      intro: ['{inviter} te invitó a unirte a {org} en Prodi.'],
      action: 'Abre esta página, copia el enlace y pégalo en Prodi donde pide un enlace de invitación:',
      outro: ['El enlace funciona durante {days} días y solo para esta dirección de correo. Si no lo esperabas, ignora este mensaje.']
    },
    tr: {
      subject: '{inviter} sizi Prodi\'de {org} çalışma alanına davet etti',
      intro: ['{inviter} sizi Prodi\'de {org} çalışma alanına katılmaya davet etti.'],
      action: 'Bu sayfayı açın, bağlantıyı kopyalayın ve Prodi\'de davet bağlantısı istenen yere yapıştırın:',
      outro: ['Bağlantı {days} gün geçerlidir ve yalnızca bu e-posta adresi için çalışır. Beklemiyorsanız bu iletiyi yok sayın.']
    },
    ar: {
      subject: 'دعاك {inviter} إلى {org} في Prodi',
      intro: ['دعاك {inviter} للانضمام إلى {org} في Prodi.'],
      action: 'افتح هذه الصفحة ثم انسخ الرابط والصقه في Prodi حيث يطلب رابط الدعوة:',
      outro: ['يعمل الرابط لمدة {days} أيام ولهذا البريد الإلكتروني فقط. إذا لم تكن تتوقع هذه الدعوة فتجاهل الرسالة.']
    }
  },
  magic: {
    en: {
      subject: 'Your Prodi sign-in link',
      intro: ['Use this link to sign in to Prodi.'],
      action: 'Open this page, then copy the link and paste it into Prodi:',
      outro: ['The link works once and expires in {minutes} minutes. If you did not ask for it, ignore this email.']
    },
    es: {
      subject: 'Tu enlace para entrar en Prodi',
      intro: ['Usa este enlace para entrar en Prodi.'],
      action: 'Abre esta página, copia el enlace y pégalo en Prodi:',
      outro: ['El enlace funciona una vez y caduca en {minutes} minutos. Si no lo pediste, ignora este mensaje.']
    },
    tr: {
      subject: 'Prodi giriş bağlantınız',
      intro: ['Prodi\'de oturum açmak için bu bağlantıyı kullanın.'],
      action: 'Bu sayfayı açın, bağlantıyı kopyalayın ve Prodi\'ye yapıştırın:',
      outro: ['Bağlantı bir kez çalışır ve {minutes} dakika içinde sona erer. Siz istemediyseniz bu iletiyi yok sayın.']
    },
    ar: {
      subject: 'رابط تسجيل الدخول إلى Prodi',
      intro: ['استخدم هذا الرابط لتسجيل الدخول إلى Prodi.'],
      action: 'افتح هذه الصفحة ثم انسخ الرابط والصقه في Prodi:',
      outro: ['يعمل الرابط مرة واحدة وينتهي خلال {minutes} دقيقة. إذا لم تطلبه فتجاهل الرسالة.']
    }
  },
  reset: {
    en: {
      subject: 'Reset your Prodi password',
      intro: ['Someone asked to reset the password for your Prodi account on {server}.'],
      action: 'Open this link to choose a new password:',
      outro: ['The link works once and expires in {minutes} minutes. If you did not ask for it, ignore this email. Your password stays the same.']
    },
    es: {
      subject: 'Restablece tu contraseña de Prodi',
      intro: ['Alguien pidió restablecer la contraseña de tu cuenta de Prodi en {server}.'],
      action: 'Abre este enlace para elegir una contraseña nueva:',
      outro: ['El enlace funciona una vez y caduca en {minutes} minutos. Si no lo pediste, ignora este mensaje. Tu contraseña no cambia.']
    },
    tr: {
      subject: 'Prodi parolanızı sıfırlayın',
      intro: ['Biri {server} üzerindeki Prodi hesabınızın parolasını sıfırlamak istedi.'],
      action: 'Yeni parola seçmek için bu bağlantıyı açın:',
      outro: ['Bağlantı bir kez çalışır ve {minutes} dakika içinde sona erer. Siz istemediyseniz bu iletiyi yok sayın. Parolanız değişmez.']
    },
    ar: {
      subject: 'إعادة تعيين كلمة مرور Prodi',
      intro: ['طلب شخص ما إعادة تعيين كلمة المرور لحسابك في Prodi على {server}.'],
      action: 'افتح هذا الرابط لاختيار كلمة مرور جديدة:',
      outro: ['يعمل الرابط مرة واحدة وينتهي خلال {minutes} دقيقة. إذا لم تطلبه فتجاهل الرسالة وستبقى كلمة المرور كما هي.']
    }
  },
  changed: {
    en: {
      subject: 'Your Prodi password was changed',
      intro: ['The password for your Prodi account on {server} was just changed, and you were signed out of your other devices.'],
      action: '',
      outro: ['If this was you, no action is needed. If it was not, use Forgot password on the sign-in screen right away and tell your server admin.']
    },
    es: {
      subject: 'Se cambió tu contraseña de Prodi',
      intro: ['Se acaba de cambiar la contraseña de tu cuenta de Prodi en {server} y se cerró la sesión en tus otros dispositivos.'],
      action: '',
      outro: ['Si fuiste tú, no tienes que hacer nada. Si no fuiste tú, usa Olvidé mi contraseña en la pantalla de acceso ahora mismo y avisa al administrador del servidor.']
    },
    tr: {
      subject: 'Prodi parolanız değiştirildi',
      intro: ['{server} üzerindeki Prodi hesabınızın parolası az önce değiştirildi ve diğer cihazlarınızdaki oturumlar kapatıldı.'],
      action: '',
      outro: ['Bunu siz yaptıysanız bir şey yapmanıza gerek yok. Siz yapmadıysanız hemen giriş ekranındaki Parolamı unuttum seçeneğini kullanın ve sunucu yöneticinize bildirin.']
    },
    ar: {
      subject: 'تم تغيير كلمة مرور Prodi',
      intro: ['تم تغيير كلمة المرور لحسابك في Prodi على {server} للتو، وتم تسجيل خروجك من أجهزتك الأخرى.'],
      action: '',
      outro: ['إذا كنت أنت من فعل ذلك فلا حاجة إلى أي إجراء. وإذا لم تكن أنت فاستخدم خيار نسيت كلمة المرور في شاشة تسجيل الدخول فورا وأبلغ مسؤول الخادم.']
    }
  }
};

const fill = (text, values) => String(text).replace(/\{(\w+)\}/g, (_, key) => (values[key] == null ? '' : String(values[key])));

// kind: invite | magic | reset | changed. data: inviter, org, link, days, minutes, server.
function render(kind, lang, data = {}) {
  const set = T[kind];
  if (!set) throw new Error(`unknown mail kind ${kind}`);
  const code = LANGS.includes(lang) ? lang : 'en';
  const t = set[code];
  const values = { inviter: oneLine(data.inviter, 60) || 'Someone', org: oneLine(data.org, 80), days: data.days, minutes: data.minutes, server: oneLine(data.server, 120) };
  const link = data.link || '';
  const subject = oneLine(fill(t.subject, values), 200);
  const intro = t.intro.map((p) => fill(p, values));
  const outro = t.outro.map((p) => fill(p, values));
  const action = t.action;

  const textParts = [...intro];
  if (action && link) textParts.push(action, link);
  textParts.push(...outro);
  const text = textParts.join('\n\n') + '\n';

  const rtl = code === 'ar';
  const p = (s) => `<p style="margin:0 0 14px 0;line-height:1.5">${escapeHtml(s)}</p>`;
  const body = [
    ...intro.map(p),
    ...(action && link ? [p(action), `<p style="margin:0 0 14px 0;line-height:1.5;word-break:break-all"><a href="${escapeHtml(link)}" style="color:#2B2F36">${escapeHtml(link)}</a></p>`] : []),
    ...outro.map(p)
  ].join('\n');
  const html = `<!DOCTYPE html>
<html lang="${code}" dir="${rtl ? 'rtl' : 'ltr'}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:24px;background:#ffffff;color:#2B2F36;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;font-size:16px;direction:${rtl ? 'rtl' : 'ltr'};text-align:${rtl ? 'right' : 'left'}">
<div dir="${rtl ? 'rtl' : 'ltr'}" style="max-width:520px;margin:0 auto;text-align:${rtl ? 'right' : 'left'}">
${body}
</div>
</body>
</html>
`;
  return { subject, text, html };
}

module.exports = { render, pickLang, LANGS, oneLine };
