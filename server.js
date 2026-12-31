// Khafagy Tools auth server: Google login + phone OTP + subscription flag.
// Env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, BASE_URL, JWT_SECRET,
//      TWILIO_SID, TWILIO_TOKEN, TWILIO_FROM (optional, for real SMS)
const http = require('http'), crypto = require('crypto'), fs = require('fs');
const PORT = process.env.PORT || 8787;
const BASE = process.env.BASE_URL || ('http://localhost:' + PORT);
const SECRET = process.env.JWT_SECRET || 'change-me';
let users = {};
try { users = JSON.parse(fs.readFileSync(__dirname + '/users.json', 'utf8')); } catch (e) {}
const save = () => { try { fs.writeFileSync('/tmp/users.json', JSON.stringify(users, null, 2)); } catch (e) {} };
const otps = {}; const pending = {}; let keyDevices = {}; async function kv(cmd) {   const url = process.env.KV_REST_API_URL, tok = process.env.KV_REST_API_TOKEN;   if (!url || !tok) return null;   try {     const r = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'content-type': 'application/json' }, body: JSON.stringify(cmd) });     const d = await r.json(); return d.result;   } catch (e) { return null; } } try { keyDevices = JSON.parse(fs.readFileSync('/tmp/key-devices.json', 'utf8')); } catch (e) {} const saveKeyDevices = () => { try { fs.writeFileSync('/tmp/key-devices.json', JSON.stringify(keyDevices, null, 2)); } catch (e) {} };
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = u => { const h = b64({ alg: 'HS256' }), p = b64({ sub: u.id, email: u.email || '', phone: u.phone || '', plan: u.plan || 'free', exp: Date.now() + 30 * 864e5 });
  return h + '.' + p + '.' + crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url'); };
const verify = t => { try { const [h, p, s] = t.split('.');
  if (crypto.createHmac('sha256', SECRET).update(h + '.' + p).digest('base64url') !== s) return null;
  const d = JSON.parse(Buffer.from(p, 'base64url')); return d.exp > Date.now() ? d : null; } catch (e) { return null; } };
const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,authorization' }); res.end(JSON.stringify(obj)); };
const body = req => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch (e) { r({}); } }); });

const handler = async (req, res) => {
  const BASE2 = process.env.BASE_URL || ('https://' + (req.headers['x-forwarded-host'] || req.headers.host));  const url = new URL(req.url, BASE2); const pathname = url.searchParams.get('path') || url.pathname;
  if (req.method === 'OPTIONS') return send(res, 200, {}); if (pathname === '/privacy' || pathname === '/') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<h1>Khafagy Tools Privacy Policy</h1><p>Khafagy Tools uses Google sign-in and phone verification only to create and secure your plugin account and manage your subscription plan. We store your email address or phone number, your name if provided by Google, and your plan status. We do not sell your personal data.</p><p>Contact: khafagystudio@gmail.com</p>'); }
  if (pathname === '/subscribe') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<meta charset="utf-8"><body dir="rtl" style="font-family:sans-serif;text-align:center;padding:40px;background:#111;color:#fff"><h1>KHAFAGY.</h1><h2>اشترك في Khafagy Tools Pro</h2><p>شهري: 99 EGP / 30 يوم</p><p>سنوي: 699 EGP / 365 يوم</p><p>الدفع عبر Vodafone Cash على الرقم: 01096532432</p><p>1) حوّل قيمة الاشتراك إلى رقم فودافون كاش. 2) ابعتلنا صورة التحويل على واتساب. 3) هنبعتلك مفتاح التفعيل وتدخله في البلاجن.</p><a href="https://wa.me/201096532432?text=' + encodeURIComponent('أهلاً، عايز أشترك في Khafagy Tools Pro. حوّلت قيمة الاشتراك على فودافون كاش، ودي صورة التحويل.') + '" style="display:inline-block;background:#25D366;color:#fff;padding:14px 28px;border-radius:8px;text-decoration:none;font-weight:bold">كلّمنا على واتساب</a></body>'); } if (pathname === '/auth/google') {
    const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: BASE2 + '/auth/google/callback',
      response_type: 'code', scope: 'openid email profile', state: url.searchParams.get('state') || '' });
    res.writeHead(302, { location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q }); return res.end();
  }
  if (pathname === '/auth/google/callback') {
    const tok = await (await fetch('https://oauth2.googleapis.com/token', { method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ code: url.searchParams.get('code'), client_id: process.env.GOOGLE_CLIENT_ID,
        client_secret: process.env.GOOGLE_CLIENT_SECRET, redirect_uri: BASE2 + '/auth/google/callback', grant_type: 'authorization_code' }) })).json();
    const info = await (await fetch('https://openidconnect.googleapis.com/v1/userinfo',
      { headers: { authorization: 'Bearer ' + tok.access_token } })).json();
    const id = 'g:' + info.sub;
    users[id] = users[id] || { id, email: info.email, name: info.name, plan: 'free' }; save();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    const st = url.searchParams.get('state'); if (st) pending[st] = { token: sign(users[id]), plan: users[id].plan, email: info.email || '', name: info.name || '', exp: Date.now() + 5 * 6e4 }; return res.end('<meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:60px"><h2>تم تسجيل الدخول ✓</h2><p>ارجع للبلاجن، هتلاقي نفسك داخل تلقائيًا. تقدر تقفل الصفحة دي.</p></body>');
  }
  if (pathname === '/auth/poll') { const p = pending[url.searchParams.get('code')]; if (!p || p.exp < Date.now()) return send(res, 200, { ok: false, waiting: true }); delete pending[url.searchParams.get('code')]; return send(res, 200, { ok: true, token: p.token, plan: p.plan, email: p.email, name: p.name }); } if (pathname === '/auth/phone' && req.method === 'POST') {
    const { phone } = await body(req);
    const code = String(Math.floor(100000 + Math.random() * 900000));
    otps[phone] = { code, exp: Date.now() + 5 * 6e4 };
    if (process.env.TWILIO_SID) {
      await fetch('https://api.twilio.com/2010-04-01/Accounts/' + process.env.TWILIO_SID + '/Messages.json', { method: 'POST',
        headers: { authorization: 'Basic ' + Buffer.from(process.env.TWILIO_SID + ':' + process.env.TWILIO_TOKEN).toString('base64'),
          'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: phone, From: process.env.TWILIO_FROM, Body: 'Khafagy Tools code: ' + code }) });
      return send(res, 200, { ok: true });
    }
    console.log('OTP for', phone, code);
    return send(res, 200, { ok: true, dev: 'SMS not configured, code printed in server log' });
  }
  if (pathname === '/auth/phone/verify' && req.method === 'POST') {
    const { phone, code } = await body(req);
    const o = otps[phone];
    if (!o || o.code !== String(code) || o.exp < Date.now()) return send(res, 401, { ok: false, error: 'الكود غلط أو انتهى' });
    delete otps[phone];
    const id = 'p:' + phone;
    users[id] = users[id] || { id, phone, plan: 'free' }; save();
    return send(res, 200, { ok: true, token: sign(users[id]), plan: users[id].plan });
  }
  if ((pathname === '/auth/signup' || pathname === '/auth/login') && req.method === 'POST') { const { email, password } = await body(req); if (!email || !password || String(password).length < 6) return send(res, 400, { ok: false, error: 'Email and a 6+ character password are required' }); const id = 'e:' + String(email).toLowerCase(); const hash = crypto.scryptSync(String(password), 'khafagy:' + id, 32).toString('hex'); if (pathname === '/auth/signup') { if (users[id]) return send(res, 409, { ok: false, error: 'Account already exists, sign in' }); users[id] = { id, email, name: '', plan: 'free', pass: hash }; save(); } else if (!users[id] || users[id].pass !== hash) return send(res, 401, { ok: false, error: 'Wrong email or password' }); return send(res, 200, { ok: true, token: sign(users[id]), plan: users[id].plan, email, name: users[id].name || '' }); } if (pathname === '/admin/keys' && req.method === 'POST') { if (!process.env.ADMIN_SECRET || req.headers['x-admin'] !== process.env.ADMIN_SECRET) return send(res, 401, { ok: false }); const { days, trial, count } = await body(req); const exp = Date.now() + (Number(days) || 30) * 864e5; const n = Math.min(1000, Math.max(1, count || 1)); const keys = []; for (let i = 0; i < n; i++) { const core = (trial ? 'KH-TRIAL-' : 'KH-PRO-') + (Number(days) || 30) + 'D-' + crypto.randomBytes(3).toString('hex').toUpperCase(); const sig = crypto.createHmac('sha256', SECRET).update(core).digest('hex').slice(0, 16).toUpperCase(); keys.push(core + '-' + sig); } return send(res, 200, { ok: true, key: keys[0], keys, exp }); } if (pathname === '/auth/key' && req.method === 'POST') { const { key, device } = await body(req); const m = String(key || '').trim().toUpperCase().match(/^(KH-(?:PRO|TRIAL)-([0-9A-Z]+)(?:-[0-9A-F]{6})?)-([0-9A-F]{16})$/); if (!m) return send(res, 400, { ok: false, error: 'Invalid key' }); const sig = crypto.createHmac('sha256', SECRET).update(m[1]).digest('hex').slice(0, 16).toUpperCase(); if (sig !== m[3]) return send(res, 401, { ok: false, error: 'Key expired or invalid' });     let exp;     const dur = /^([0-9]+)D$/.exec(m[2]);     if (dur) {       const stored = await kv(['GET', 'keyexp:' + m[1]]);       if (stored) { exp = Number(stored); }       else { exp = Date.now() + Number(dur[1]) * 864e5; await kv(['SET', 'keyexp:' + m[1], String(exp)]); }     } else { exp = parseInt(m[2], 36); }     if (exp < Date.now()) return send(res, 401, { ok: false, error: 'Key expired or invalid' }); if (device) {       const bound = await kv(['GET', 'keydev:' + m[1]]) || keyDevices[m[1]];       if (bound && bound !== device) return send(res, 403, { ok: false, error: 'Key already used on another device' });       keyDevices[m[1]] = device;       await kv(['SET', 'keydev:' + m[1], device]);       try { fs.writeFileSync('/tmp/key-devices.json', JSON.stringify(keyDevices)); } catch (e) {}     } const u = { id: 'key:' + m[1], email: '', name: '', plan: m[1].indexOf('TRIAL') > -1 ? 'trial' : 'pro' }; return send(res, 200, { ok: true, token: sign(u), plan: m[1].indexOf('TRIAL') > -1 ? 'trial' : 'pro', exp }); } if (pathname === '/peko' && req.method === 'POST') {     const d = verify((req.headers.authorization || '').replace('Bearer ', ''));     if (!d) return send(res, 401, { ok: false, error: 'فعّل اشتراكك الأول.' });     const { prompt, images } = await body(req);     if (!prompt) return send(res, 400, { ok: false, error: 'اكتب فكرتك الأول.' });     const day = new Date().toISOString().slice(0, 10);     const limitKey = 'peko:' + d.sub + ':' + day;     const used = Number(await kv(['GET', limitKey]) || 0);     const limit = 50;     if (used >= limit) return send(res, 429, { ok: false, error: 'خلصت حد Peko النهاردة، جرّب بكرة.' });     const key = process.env.GEMINI_API_KEY;     if (!key) return send(res, 503, { ok: false, error: 'Peko لسه بيجهز، جرّب بعد شوية.' });     const parts = [{ text: String(prompt).slice(0, 30000) }];     (images || []).slice(0, 6).forEach(im => parts.push({ inline_data: { mime_type: im.mime || 'image/png', data: im.data } }));     const models = ['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-2.5-flash-lite'];     let out = '', lastError = '';     for (const model of models) {       try {         const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {           method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key },           body: JSON.stringify({ contents: [{ parts }] })         });         const j = await r.json().catch(() => ({}));         out = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts.map(x => x.text || '').join('')) || '';         if (out) break;         lastError = (j.error && j.error.message) || ('HTTP ' + r.status);       } catch (e) { lastError = e.message || String(e); }     }     if (!out) return send(res, 502, { ok: false, error: 'Peko: ' + lastError });     await kv(['INCR', limitKey]); await kv(['EXPIRE', limitKey, 172800]);     return send(res, 200, { ok: true, text: out, left: limit - used - 1 });   }   if (pathname === '/me') {
    const d = verify((req.headers.authorization || '').replace('Bearer ', ''));
    if (!d) return send(res, 401, { ok: false });
    const u = users[d.sub] || {};
    return send(res, 200, { ok: true, email: u.email || '', phone: u.phone || '', name: u.name || '', plan: u.plan || 'free' });
  }
  send(res, 404, { ok: false });
}; if (require.main === module) http.createServer(handler).listen(PORT, () => console.log('Khafagy auth on', BASE)); module.exports = handler;
