// The pages behind the links in the emails: GET /invite, /signin and /reset. Each is a tiny static page; the token sits in
// the URL fragment, which the browser never sends, so it stays out of every server and proxy log. The page shows what to do
// (copy the link into Prodi); /reset also holds the form that sets a new password. The Content-Security-Policy allows
// nothing but this page's one script and one stylesheet (by hash) and calls back to the same server.
'use strict';
const crypto = require('node:crypto');

const STRINGS = {
  en: {
    dir: 'ltr', name: 'English',
    invite: { h: 'You are invited to Prodi', p: 'Prodi is a task app. To join, copy the link below and paste it into Prodi, where it asks for an invite link (Settings, Team).' },
    signin: { h: 'Sign in to Prodi', p: 'Copy the link below and paste it into Prodi to finish signing in. It works once.' },
    reset: { h: 'Choose a new password', p: 'Use at least 10 characters. You will be signed out everywhere and can sign in again with the new password.' },
    link: 'Link', copy: 'Copy link', copied: 'Copied', open: 'Open Prodi', missing: 'This page needs the full link from the email, including the part after the # sign. Open the link from the email again.',
    pw: 'New password', pw2: 'Repeat the new password', save: 'Save password', short: 'Use at least 10 characters.', same: 'The two passwords differ.',
    done: 'Your password was changed. Open Prodi and sign in with the new password.', invalid: 'This link no longer works. Ask for a new one.', many: 'Too many tries. Wait a minute and try again.', failed: 'Something went wrong. Try again.'
  },
  es: {
    dir: 'ltr', name: 'Español',
    invite: { h: 'Te han invitado a Prodi', p: 'Prodi es una aplicación de tareas. Para unirte, copia el enlace de abajo y pégalo en Prodi, donde pide un enlace de invitación (Ajustes, Equipo).' },
    signin: { h: 'Entrar en Prodi', p: 'Copia el enlace de abajo y pégalo en Prodi para terminar de entrar. Funciona una vez.' },
    reset: { h: 'Elige una contraseña nueva', p: 'Usa al menos 10 caracteres. Se cerrará tu sesión en todas partes y podrás entrar de nuevo con la contraseña nueva.' },
    link: 'Enlace', copy: 'Copiar enlace', copied: 'Copiado', open: 'Abrir Prodi', missing: 'Esta página necesita el enlace completo del correo, incluida la parte después del signo #. Abre de nuevo el enlace del correo.',
    pw: 'Contraseña nueva', pw2: 'Repite la contraseña nueva', save: 'Guardar contraseña', short: 'Usa al menos 10 caracteres.', same: 'Las dos contraseñas no coinciden.',
    done: 'Se cambió tu contraseña. Abre Prodi y entra con la contraseña nueva.', invalid: 'Este enlace ya no funciona. Pide uno nuevo.', many: 'Demasiados intentos. Espera un minuto e inténtalo de nuevo.', failed: 'Algo salió mal. Inténtalo de nuevo.'
  },
  tr: {
    dir: 'ltr', name: 'Türkçe',
    invite: { h: 'Prodi\'ye davet edildiniz', p: 'Prodi bir görev uygulamasıdır. Katılmak için aşağıdaki bağlantıyı kopyalayın ve Prodi\'de davet bağlantısı istenen yere yapıştırın (Ayarlar, Ekip).' },
    signin: { h: 'Prodi\'de oturum açın', p: 'Oturum açmayı tamamlamak için aşağıdaki bağlantıyı kopyalayıp Prodi\'ye yapıştırın. Bir kez çalışır.' },
    reset: { h: 'Yeni parola seçin', p: 'En az 10 karakter kullanın. Her yerde oturumunuz kapanır ve yeni parolayla yeniden giriş yapabilirsiniz.' },
    link: 'Bağlantı', copy: 'Bağlantıyı kopyala', copied: 'Kopyalandı', open: 'Prodi\'yi aç', missing: 'Bu sayfa e-postadaki bağlantının tamamına, # işaretinden sonraki bölüm dahil, ihtiyaç duyar. E-postadaki bağlantıyı yeniden açın.',
    pw: 'Yeni parola', pw2: 'Yeni parolayı tekrarlayın', save: 'Parolayı kaydet', short: 'En az 10 karakter kullanın.', same: 'İki parola aynı değil.',
    done: 'Parolanız değiştirildi. Prodi\'yi açın ve yeni parolayla giriş yapın.', invalid: 'Bu bağlantı artık çalışmıyor. Yeni bir tane isteyin.', many: 'Çok fazla deneme. Bir dakika bekleyip yeniden deneyin.', failed: 'Bir şeyler ters gitti. Yeniden deneyin.'
  },
  ar: {
    dir: 'rtl', name: 'العربية',
    invite: { h: 'تمت دعوتك إلى Prodi', p: 'Prodi تطبيق للمهام. للانضمام انسخ الرابط أدناه والصقه في Prodi حيث يطلب رابط الدعوة (الإعدادات، الفريق).' },
    signin: { h: 'تسجيل الدخول إلى Prodi', p: 'انسخ الرابط أدناه والصقه في Prodi لإكمال تسجيل الدخول. يعمل مرة واحدة.' },
    reset: { h: 'اختر كلمة مرور جديدة', p: 'استخدم 10 أحرف على الأقل. سيتم تسجيل خروجك من كل مكان ويمكنك الدخول مجددا بكلمة المرور الجديدة.' },
    link: 'الرابط', copy: 'نسخ الرابط', copied: 'تم النسخ', open: 'فتح Prodi', missing: 'تحتاج هذه الصفحة إلى الرابط الكامل من الرسالة، بما فيه الجزء الذي بعد علامة #. افتح الرابط من الرسالة مرة أخرى.',
    pw: 'كلمة المرور الجديدة', pw2: 'أعد كتابة كلمة المرور الجديدة', save: 'حفظ كلمة المرور', short: 'استخدم 10 أحرف على الأقل.', same: 'كلمتا المرور غير متطابقتين.',
    done: 'تم تغيير كلمة المرور. افتح Prodi وسجل الدخول بكلمة المرور الجديدة.', invalid: 'لم يعد هذا الرابط يعمل. اطلب رابطا جديدا.', many: 'محاولات كثيرة. انتظر دقيقة ثم حاول مرة أخرى.', failed: 'حدث خطأ. حاول مرة أخرى.'
  }
};

const CSS = `
html{background:#f7f8f9}
body{margin:0;font:16px/1.5 -apple-system,"Segoe UI",Helvetica,Arial,"Noto Sans Arabic",sans-serif;color:#2B2F36}
main{max-width:520px;margin:0 auto;padding:48px 20px}
h1{font-size:24px;line-height:1.25;margin:0 0 12px}
p{margin:0 0 20px}
label{display:block;font-weight:600;margin:0 0 6px}
input{box-sizing:border-box;width:100%;padding:10px 12px;border:1px solid #2B2F36;border-radius:6px;background:#fff;color:inherit;font:inherit;margin:0 0 16px}
input[readonly]{font-size:14px;direction:ltr;text-align:left}
.row{display:flex;gap:10px;flex-wrap:wrap}
button,.btn{display:inline-block;box-sizing:border-box;padding:10px 16px;border:1px solid #2B2F36;border-radius:6px;background:#2B2F36;color:#fff;font:inherit;font-weight:600;text-decoration:none;cursor:pointer}
.btn{background:#fff;color:#2B2F36}
button:focus-visible,.btn:focus-visible,input:focus-visible,.lang:focus-visible{outline:2px solid #2B2F36;outline-offset:2px}
#msg{margin:16px 0 0;min-height:1.5em;font-weight:600}
#msg.bad{color:#9b1c1c}
nav{margin-top:40px;display:flex;gap:6px;flex-wrap:wrap}
.lang{padding:4px 10px;border:1px solid #2B2F36;border-radius:6px;background:#fff;color:#2B2F36;font:inherit;font-size:14px;font-weight:400;cursor:pointer}
.lang[aria-current=true]{background:#2B2F36;color:#fff}
[hidden]{display:none!important}
`.replace(/\n/g, '');

// The page script. No backticks and no template placeholders: it is embedded as is and hashed for the policy.
const SCRIPT = String.raw`
(function () {
  var S = JSON.parse(document.getElementById('i18n').textContent);
  var kind = document.body.getAttribute('data-kind');
  var token = decodeURIComponent((location.hash || '').replace(/^#/, ''));
  var lang = 'en';
  var q = /[?&]lang=([a-z]{2})/.exec(location.search);
  var wanted = q ? q[1] : (navigator.language || 'en').slice(0, 2).toLowerCase();
  if (S[wanted]) lang = wanted;
  var $ = function (id) { return document.getElementById(id); };
  var linkUrl = location.origin + location.pathname + (token ? '#' + token : '');
  function say(text, bad) { $('msg').textContent = text || ''; $('msg').className = bad ? 'bad' : ''; }
  function render() {
    var t = S[lang];
    document.documentElement.lang = lang;
    document.documentElement.dir = t.dir;
    document.title = t[kind].h + ' - Prodi';
    $('h').textContent = t[kind].h;
    $('p').textContent = token ? t[kind].p : t.missing;
    $('linkLabel').textContent = t.link;
    $('copy').textContent = t.copy;
    $('open').textContent = t.open;
    $('pwLabel').textContent = t.pw;
    $('pw2Label').textContent = t.pw2;
    $('save').textContent = t.save;
    $('linkbox').hidden = !token || kind === 'reset';
    $('actions').hidden = !token || kind === 'reset';
    $('form').hidden = !token || kind !== 'reset' || done;
    $('link').value = linkUrl;
    var nav = $('langs');
    nav.textContent = '';
    Object.keys(S).forEach(function (code) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'lang';
      b.textContent = S[code].name;
      b.setAttribute('lang', code);
      b.setAttribute('aria-current', code === lang ? 'true' : 'false');
      b.addEventListener('click', function () { lang = code; say(''); render(); });
      nav.appendChild(b);
    });
  }
  var done = false;
  $('copy').addEventListener('click', function () {
    var input = $('link');
    var finish = function () { say(S[lang].copied); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(input.value).then(finish, function () { input.select(); document.execCommand('copy'); finish(); });
    else { input.select(); document.execCommand('copy'); finish(); }
  });
  $('link').addEventListener('focus', function () { this.select(); });
  $('form').addEventListener('submit', function (event) {
    event.preventDefault();
    var t = S[lang];
    var a = $('pw').value;
    if (a.length < 10) return say(t.short, true);
    if (a !== $('pw2').value) return say(t.same, true);
    $('save').disabled = true;
    fetch('/v1/auth/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: token, password: a }), credentials: 'omit', referrerPolicy: 'no-referrer' })
      .then(function (res) {
        if (res.ok) { done = true; history.replaceState(null, '', location.pathname); token = ''; render(); say(t.done); return; }
        $('save').disabled = false;
        say(res.status === 429 ? t.many : res.status === 400 ? t.invalid : t.failed, true);
      })
      .catch(function () { $('save').disabled = false; say(t.failed, true); });
  });
  render();
})();
`;

const sha = (text) => `'sha256-${crypto.createHash('sha256').update(text, 'utf8').digest('base64')}'`;
const CSP = [
  "default-src 'none'",
  `script-src ${sha(SCRIPT)}`,
  `style-src ${sha(CSS)}`,
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join('; ');

const HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': CSP,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};

// The JSON sits in a script block of type application/json: "<" is escaped so no text can end the block.
const i18n = JSON.stringify(STRINGS).replace(/</g, '\\u003c');

function page(kind) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta name="referrer" content="no-referrer">
<title>Prodi</title>
<style>${CSS}</style>
</head>
<body data-kind="${kind}">
<main>
<h1 id="h"></h1>
<p id="p"></p>
<div id="linkbox" hidden>
<label for="link" id="linkLabel"></label>
<input id="link" type="text" readonly spellcheck="false" autocomplete="off">
</div>
<div class="row" id="actions"><button id="copy" type="button"></button><a id="open" class="btn" href="prodi://open"></a></div>
<form id="form" hidden>
<label for="pw" id="pwLabel"></label>
<input id="pw" type="password" autocomplete="new-password" minlength="10" maxlength="200">
<label for="pw2" id="pw2Label"></label>
<input id="pw2" type="password" autocomplete="new-password" minlength="10" maxlength="200">
<button id="save" type="submit"></button>
</form>
<p id="msg" role="status"></p>
<nav id="langs" aria-label="Language"></nav>
</main>
<script id="i18n" type="application/json">${i18n}</script>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

const PAGES = { '/invite': page('invite'), '/signin': page('signin'), '/reset': page('reset') };

// route is the app's router function. The handler writes the response itself.
function registerLanding(route) {
  for (const [path, html] of Object.entries(PAGES)) {
    route('GET', path, ({ res }) => {
      const body = Buffer.from(html, 'utf8');
      res.writeHead(200, { ...HEADERS, 'Content-Length': body.length });
      res.end(body);
      return undefined;
    }, { public: true });
  }
}

module.exports = { registerLanding, CSP, PAGES };
