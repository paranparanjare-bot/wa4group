const express = require('express');
const session = require('express-session');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { log } = require('./utils');
const { verifyLogin, changePasswordWithVerification } = require('./auth-handler');
const { getWAStatus, getLastQR } = require('./telegram-handler');
const app = express();
const port = Number(process.env.ADMIN_PORT || 3001);
const sessionSecret = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const DATA_DIR = path.join(__dirname, '..', 'data');
const VIEWS_DIR = path.join(__dirname, '..', 'views');

app.use(express.static(path.join(__dirname, '..', 'public')));
app.use((req, res, next) => {
  if (req.path === '/admin' || req.path.startsWith('/admin/') || req.path.startsWith('/api/')) {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.set('Pragma', 'no-cache');
    res.set('Expires', '0');
  }
  next();
});
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({ secret: sessionSecret, resave: false, saveUninitialized: false, cookie: { maxAge: 7200000, httpOnly: true } }));

function listKbFiles() {
  const kbDir = path.join(DATA_DIR, 'knowledge');
  if (!fs.existsSync(kbDir)) return [];
  return fs.readdirSync(kbDir).filter(f => f.endsWith('.txt')).sort();
}

function readEnvAI() {
  const envPath = path.join(DATA_DIR, '..', '.env');
  if (!fs.existsSync(envPath)) return { aiUrl: '', apiKey: '', model: '' };
  const content = fs.readFileSync(envPath, 'utf8');
  const get = (key) => {
    const lines = content.split(/\r?\n/).filter(line => new RegExp('^\\s*' + key + '=').test(line));
    return lines.length ? lines[lines.length - 1].replace(new RegExp('^\\s*' + key + '='), '').trim() : '';
  };
  return { aiUrl: get('AI_API_URL'), apiKey: get('AI_API_KEY'), model: get('AI_MODEL') };
}

function readLicenseState() {
  const f = path.join(DATA_DIR, 'license-state.json');
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch(e) { return null; }
}

function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function renderAdminHtml() {
  const baseHtml = fs.readFileSync(path.join(VIEWS_DIR, 'admin.html'), 'utf8');
  const partialsDir = path.join(VIEWS_DIR, 'partials');
  let injected = '';
  if (fs.existsSync(partialsDir)) {
      const files = fs.readdirSync(partialsDir).sort();
      for (const file of files) {
          if (file.endsWith('.html')) {
              injected += fs.readFileSync(path.join(partialsDir, file), 'utf8') + '\n';
          }
      }
  }
  return baseHtml.replace('<!--INJECT_PARTIALS-->', injected);
}

app.get('/admin/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/admin/login');
  });
});

app.get('/admin/login', (req, res) => {
  res.sendFile(path.join(VIEWS_DIR, 'login.html'));
});

app.post('/admin/login-submit', (req, res) => {
  const { username, password } = req.body || {};
  if (verifyLogin(username, password)) { 
    req.session.isAdmin = true; 
    req.session.username = username; 
    return res.send(renderAdminHtml());
  }
  res.send('Login gagal. <a href="/admin/login">Kembali</a>');
});

app.get('/admin', (req, res) => {
  if (!req.session.isAdmin) return res.sendFile(path.join(VIEWS_DIR, 'login.html'));
  res.send(renderAdminHtml());
});

app.get('/admin/kb/list', (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ error: 'Unauthorized' });
  res.json(listKbFiles());
});

app.post('/admin/kb/save', (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ error: 'Unauthorized' });
  const { filename, content } = req.body;
  const filepath = path.join(DATA_DIR, 'knowledge', filename);
  fs.writeFileSync(filepath, content, 'utf8');
  res.json({ message: 'KB Berhasil disimpan' });
});


app.post('/admin/auth/change-password', async (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ message: 'Login dulu' });
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  if (!currentPassword || !newPassword) return res.status(400).json({ success: false, message: 'Password lama dan baru wajib diisi.' });
  if (newPassword.length < 8) return res.status(400).json({ success: false, message: 'Password baru minimal 8 karakter.' });
  const changed = changePasswordWithVerification(req.session.username, currentPassword, newPassword);
  if (!changed) return res.status(400).json({ success: false, message: 'Password lama salah.' });
  res.json({ success: true, message: 'Password berhasil diganti.' });
});

app.post('/admin/start', async (req, res) => {
  const { startWA, getSock } = require('./wa-handler');
  const { setWASockRef } = require('./telegram-handler');
  try {
    await startWA();
    setWASockRef(getSock);
  } catch (e) {
    log('error', 'admin', 'Failed to start WhatsApp', { error: e.message });
  }
  res.redirect('/admin');
});
app.post('/admin/stop', (req, res) => { const { stopWA } = require('./wa-handler'); stopWA(); res.redirect('/admin'); });

// OTP Reset Session
const OTP_STORE = {};
async function sendOtpToTelegram(otp) {
  const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
  const ADMIN_ID = process.env.TELEGRAM_ADMIN_ID;
  if (!TOKEN || !ADMIN_ID) return;
  try { await fetch(`https://api.telegram.org/bot${TOKEN}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: ADMIN_ID, text: `Reset Session OTP: ${otp}\nBerlaku 2 menit.` }) }); } catch(e) {}
}
app.post('/admin/reset-request-otp', async (req, res) => {
  if (!req.session.isAdmin) return res.json({ success: false, message: 'Unauthorized' });
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  OTP_STORE[otp] = { expires: Date.now() + 120000 };
  await sendOtpToTelegram(otp);
  res.json({ success: true });
});
app.post('/admin/verify-reset-otp', (req, res) => {
  if (!req.session.isAdmin) return res.json({ success: false, message: 'Unauthorized' });
  const entry = OTP_STORE[req.body.otp];
  if (!entry || Date.now() > entry.expires) { delete OTP_STORE[req.body.otp]; return res.json({ success: false, message: 'OTP salah / expired' }); }
  delete OTP_STORE[req.body.otp];
  const sessDir = path.join(DATA_DIR, 'sessions');
  if (fs.existsSync(sessDir)) { fs.rmSync(sessDir, { recursive: true, force: true }); fs.mkdirSync(sessDir, { recursive: true }); }
  res.json({ success: true });
});

const { saveConfig, loadConfig, initCron, sendToTargets, getJidLogs } = require('./broadcast-service');
initCron();

app.get('/api/jid-logs', (req, res) => {
  if (!req.session.isAdmin) return res.json({ success: false });
  res.json({ logs: getJidLogs() });
});
app.get('/admin/broadcast-config', (req, res) => {
  if (!req.session.isAdmin) return res.json({ success: false });
  res.json(loadConfig());
});

app.post('/admin/broadcast-save', (req, res) => {
  if (!req.session.isAdmin) return res.json({ success: false, message: 'Unauthorized' });
  saveConfig(req.body);
  res.json({ success: true, message: 'Data tersimpan' });
});

app.post('/api/manual-send', async (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const text = String(req.body?.text || '').trim();
  const targets = Array.isArray(req.body?.targets) ? req.body.targets
    .map(target => String(target).trim())
    .filter(target => target.endsWith('@g.us') || target.endsWith('@s.whatsapp.net')) : [];
  if (!text) return res.status(400).json({ success: false, message: 'Pesan wajib diisi.' });
  if (!targets.length) return res.status(400).json({ success: false, message: 'Pilih minimal satu target.' });
  try {
    const results = await sendToTargets([...new Set(targets)], text);
    const failed = results.filter(result => !result.success);
    res.status(failed.length ? 207 : 200).json({
      success: failed.length === 0,
      message: failed.length ? `${failed.length} target gagal dikirimi pesan.` : 'Pesan berhasil dikirim.',
      results
    });
  } catch (e) {
    res.status(503).json({ success: false, message: e.message });
  }
});

app.post('/api/external-broadcast', async (req, res) => {
  const { category, message, apiKey } = req.body;
  const externalKey = process.env.EXTERNAL_BROADCAST_API_KEY;
  if (!externalKey || apiKey !== externalKey) {
    return res.status(401).json({ success: false, message: 'Invalid API key' });
  }
  if (!message) return res.status(400).json({ success: false, message: 'Message required' });
  
  // Ambil konfigurasi target broadcast dari config/DB
  const cfg = loadConfig();
  // Asumsi: Kita broadcast ke semua grup yang diset di broadcast-config
  const targets = String(cfg.groups || '')
    .split(/[\r\n,]+/)
    .map(g => g.includes('|') ? g.split('|').slice(-1)[0].trim() : g.trim())
    .filter(g => g.endsWith('@g.us') || g.endsWith('@s.whatsapp.net'));
  
  await sendToTargets(targets, message);
  res.json({ success: true, message: 'Broadcast external berhasil' });
});

app.post('/api/config/ai', (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ message: 'Unauthorized' });
  const aiUrl = String(req.body?.aiUrl || '').trim();
  let apiKey = String(req.body?.apiKey || '').trim();
  const model = String(req.body?.model || '').trim();
  // 1 Des 2026: jangan timpa kunci lama dengan nilai kosong/mask (field panel hanya menampilkan mask).
  const MASKED = '••••••••';
  const existingKey = process.env.AI_API_KEY || readEnvAI().apiKey || '';
  if (!apiKey || apiKey === MASKED) apiKey = existingKey;
  const envPath = path.join(DATA_DIR, '..', '.env');
  let c = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  
  const setEnv = (k, v) => {
    const lines = c.split(/\r?\n/).filter(line => !new RegExp('^\\s*' + k + '=').test(line));
    lines.push(k + '=' + v);
    c = lines.join('\n');
  };

  setEnv('AI_API_URL', aiUrl);
  setEnv('AI_API_KEY', apiKey);
  setEnv('AI_MODEL', model);
  
  fs.writeFileSync(envPath, c.trim() + '\n');
  process.env.AI_API_URL = aiUrl;
  process.env.AI_API_KEY = apiKey;
  process.env.AI_MODEL = model;
  res.json({ success: true, message: 'AI Config saved to .env', config: { aiUrl, apiKey: apiKey ? MASKED : '', model } });
});

app.post('/admin/auth/activate-license', async (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const { activateLicense } = require('./license-handler');
  if (!String(req.body?.key || '').trim()) return res.status(400).json({ success: false, message: 'Kode lisensi wajib diisi.' });
  
  // Retry logic wrapper
  const fetchWithRetry = async (fn, retries = 3, delay = 5000) => {
    for (let i = 0; i < retries; i++) {
      try { return await fn(); }
      catch (e) {
        if (i === retries - 1) throw e;
        await new Promise(r => setTimeout(r, delay));
      }
    }
  };

  try {
    const result = await fetchWithRetry(() => activateLicense(req.body.key));
    res.status(result.success ? 200 : 400).json(result);
  } catch (e) {
    res.json({ success: false, message: 'Gagal menghubungi server lisensi (timeout). Pastikan server aktif.' });
  }
});

app.post('/admin/auth/revoke-license', async (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ success: false, message: 'Unauthorized' });
  const { revokeLicense } = require('./license-handler');
  const result = await revokeLicense();
  res.json(result);
});


app.get('/api/status', (req, res) => {
  const { getWAStatus } = require('./telegram-handler');
  const rawStatus = getWAStatus();
  const isConnected = rawStatus === 'open' || rawStatus === 'connected';
  const ai = readEnvAI();
  const { getIsLicensed } = require('./license-handler');
  const lic = global.licenseData || { isLicensed: getIsLicensed() };
  
  // 1 Des 2026: secret TIDAK BOLEH keluar lewat endpoint tanpa login.
  // Frontend hanya diberi tahu apakah nilainya sudah terpasang (boolean).
  let tgTokSet = false;
  let tgAdmSet = false;
  const envPath = path.join(DATA_DIR, '..', '.env');
  if (fs.existsSync(envPath)) {
      const c = fs.readFileSync(envPath, 'utf8');
      tgTokSet = /^TELEGRAM_BOT_TOKEN=\S+/m.test(c);
      tgAdmSet = /^TELEGRAM_ADMIN_ID=\S+/m.test(c);
  }
  
  const licState = readLicenseState();
  res.json({
    status: isConnected ? 'connected' : (rawStatus === 'starting' ? 'starting' : 'disconnected'),
    aiUrl: ai.aiUrl,
    model: ai.model,
    configured: {
      aiKey: !!ai.apiKey,
      tgToken: tgTokSet,
      tgAdmin: tgAdmSet
    },
    license: { 
        active: getIsLicensed(), 
        info: getIsLicensed() ? 'Aktif' : 'Tidak Aktif',
      keySet: getIsLicensed() && licState ? !!licState.key : false,
      expiresAt: getIsLicensed() && licState ? (licState.expiresAt || null) : null,
      remainingDays: getIsLicensed() && licState ? (licState.expiresAt ? Math.max(0, Math.ceil((new Date(licState.expiresAt).getTime() - Date.now()) / 86400000)) : (licState.remainingDays ?? null)) : null
    }
  });
});

app.get('/api/config', (req, res) => {
  const cfgPath = path.join(DATA_DIR, 'broadcast-config.json');
  if (!fs.existsSync(cfgPath)) return res.json({ groups: '', tasks: [], dmWhitelist: '', aiPersona: '' });
  try {
    res.json(JSON.parse(fs.readFileSync(cfgPath, 'utf8')));
  } catch(e) {
    res.json({ groups: '', tasks: [], dmWhitelist: '', aiPersona: '' });
  }
});

app.post('/api/config', (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ message: 'Unauthorized' });
  const cfgPath = path.join(DATA_DIR, 'broadcast-config.json');
  let current = {};
  try { current = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch(e) {}
  const merged = Object.assign(current, req.body);
  fs.writeFileSync(cfgPath, JSON.stringify(merged, null, 2));
  initCron(); // Reload cron schedules!
  res.json({ success: true, message: 'Config saved' });
});


app.post('/admin/config/telegram', (req, res) => {
  if (!req.session.isAdmin) return res.status(401).json({ message: 'Unauthorized' });
  const { tgToken, tgAdmin } = req.body;
  const envPath = path.join(DATA_DIR, '..', '.env');
  let c = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';
  
  const MASKED = '••••••••';
  const setEnv = (k, v) => {
    if (!v) return; // jangan timpa nilai lama dengan kosong
    if (k === 'TELEGRAM_BOT_TOKEN' && (v.includes('...') || v === MASKED)) return;
    if (c.match(new RegExp('^' + k + '=', 'm'))) {
      c = c.replace(new RegExp('^' + k + '=.*$', 'm'), k + '=' + v);
    } else {
      c += (c === '' ? '' : '\n') + k + '=' + v;
    }
  };
  
  setEnv('TELEGRAM_BOT_TOKEN', tgToken);
  setEnv('TELEGRAM_ADMIN_ID', tgAdmin);
  
  fs.writeFileSync(envPath, c.trim() + '\n');
  res.json({ message: 'Telegram Config saved to .env. Restarting process...' });
  
  // Telegram handler harus diload ulang agar token baru terbaca,
  // Cara paling bersih adalah PM2 akan restart otomatis karena --update-env jika kita kill prosesnya,
  // Atau kita biarkan admin yang /restartnode atau eksekusi restart dari UI.
  // Untuk simpelnya, panggil restart shell:
  const { exec } = require('child_process');
  setTimeout(() => exec('npx pm2 restart wa4group --update-env', { cwd: path.join(__dirname, '..') }), 1500);
});

function startAdminServer() { app.listen(port, () => log('info', 'admin', 'Running')); }
module.exports = { startAdminServer };
