const fs = require('fs');
const path = require('path');
const fetch = global.fetch;
const FormData = require('form-data');
const { log, DATA_DIR, LOGS_DIR, formatCurrency } = require('./utils');
const {
  findTransactionByNota, setTransaction, STATES,
  getFinalNotaMessage, getReceiptMessage, resetTransaction, getAllPending,
} = require('./transaction-manager');


function readEnvDirect(key) {
    const p = path.join(DATA_DIR, '..', '.env');
    if (!fs.existsSync(p)) return '';
    const content = fs.readFileSync(p, 'utf8');
    const m = content.match(new RegExp('^' + key + '=(.*)', 'm'));
    return m ? m[1].trim() : '';
}
function getTgToken() { return process.env.TELEGRAM_BOT_TOKEN || readEnvDirect('TELEGRAM_BOT_TOKEN'); }
function getTgAdmin() { return process.env.TELEGRAM_ADMIN_ID || readEnvDirect('TELEGRAM_ADMIN_ID'); }

const KB_DIR = path.join(DATA_DIR, 'knowledge');
let offset = 0;
let awaitingKB = null;
let getSockRef = null;
let waStatus = 'disconnected';
let lastQR = null;

function setWAStatus(s) { waStatus = s; }
function getWAStatus() { return waStatus; }
function setWASockRef(fn) { getSockRef = fn; }
function getWASock() { return getSockRef ? getSockRef() : null; }

async function sendMsg(chatId, text, opts = {}) {
  if (!getTgToken() || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${getTgToken()}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'Markdown', ...opts }),
    });
  } catch (e) { log('error', 'telegram', 'Send failed', { error: e.message }); }
}

async function sendPhoto(chatId, buffer, opts = {}) {
  if (!getTgToken() || !chatId) return;
  try {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('photo', buffer, { filename: 'qr.png', contentType: 'image/png' });
    if (opts.caption) form.append('caption', opts.caption);
    if (opts.parse_mode) form.append('parse_mode', opts.parse_mode);
    await fetch(`https://api.telegram.org/bot${getTgToken()}/sendPhoto`, {
      method: 'POST',
      body: form,
    });
  } catch (e) { log('error', 'telegram', 'Send photo failed', { error: e.message }); }
}

async function sendPhotoMsg(chatId, buffer, caption = '') {
  await sendPhoto(chatId, buffer, { caption: caption, parse_mode: 'Markdown' });
}

async function sendQRToTelegram(qrString) {
  if (!getTgAdmin()) return;
  lastQR = qrString;
  const QRCode = require('qrcode');
  try {
    const buffer = await QRCode.toBuffer(qrString, { width: 300, margin: 2 });
    await sendPhoto(getTgAdmin(), buffer, { caption: '📱 Scan QR code WhatsApp di bawah ya', parse_mode: 'Markdown' });
  } catch (e) { log('error', 'telegram', 'QR send failed', { error: e.message }); }
}

async function handleCommand(chatId, text) {
  if (String(chatId) !== String(getTgAdmin())) return;

  const lower = text.toLowerCase().trim();

  if (!text.startsWith('/')) {
    // Teruskan obrolan ke AI Asisten Telegram
    await handleTelegramAI(chatId, text);
    return;
  }

  if (['/start', '/menu', '/help'].includes(lower)) {
    const icon = waStatus === 'open' ? '🟢' : '🔴';
    sendMsg(chatId, icon + ' WA Status: *' + waStatus + '*\n\n*Perintah Kontrol:*\n/startbot — Hidupkan engine WhatsApp & kirim QR\n/stopbot — Matikan koneksi WhatsApp\n/getqr — Ambil ulang QR code\n/status — Cek status sistem\n/restartnode — Restart bot\n/log — Lihat log aktivitas');
    return;
  }

  if (lower === '/restartnode') {
    sendMsg(chatId, '🔄 Merestart proses...');
    const { exec } = require('child_process');
    exec('npx pm2 restart wa-stb || pm2 restart wa-stb');
    return;
  }

  if (['/startbot', '/startwa'].includes(lower)) {
    if (waStatus === 'open') {
      sendMsg(chatId, '🟢 WhatsApp sudah terhubung.');
      return;
    }
    sendMsg(chatId, '⏳ Menginisialisasi WhatsApp... QR code akan dikirim otomatis.');
    const { startWA } = require('./wa-handler');
    try {
      await startWA();
    } catch (e) {
      sendMsg(chatId, '❌ Gagal start WA: ' + e.message);
    }
    return;
  }

  if (['/stopbot', '/stopwa'].includes(lower)) {
    const sock = getWASock();
    if (sock) {
      try { sock.ws.close(); } catch (e) {}
    }
    setWAStatus('disconnected');
    sendMsg(chatId, '🔴 WhatsApp dimatikan.');
    return;
  }

  if (['/qr', '/getqr'].includes(lower)) {
    if (lastQR) { sendQRToTelegram(lastQR); }
    else { sendMsg(chatId, 'QR belum tersedia. Ketik /startbot dulu.'); }
    return;
  }

  if (lower === '/status') {
    const icon = waStatus === 'open' ? '🟢' : '🔴';
    sendMsg(chatId, icon + ' WA: *' + waStatus + '*\nUptime: ' + Math.floor(process.uptime()) + 's');
    return;
  }

  if (lower === '/log' || lower === '/logs') {
    const logFile = path.join(LOGS_DIR, new Date().toISOString().slice(0, 10) + '.log');
    if (!fs.existsSync(logFile)) { sendMsg(chatId, 'Belum ada log hari ini.'); return; }
    const lines = fs.readFileSync(logFile, 'utf-8').trim().split('\n');
    sendMsg(chatId, '*Log (20 terakhir):*\n\n' + lines.slice(-20).join('\n').slice(0, 3000));
    return;
  }

  if (lower === '/stats') {
    const receipts = path.join(DATA_DIR, 'media', 'receipts');
    const count = fs.existsSync(receipts) ? fs.readdirSync(receipts).length : 0;
    sendMsg(chatId, '*Stats:*\nWA: ' + waStatus + '\nReceipts: ' + count + '\nUptime: ' + Math.floor(process.uptime()) + 's\nRAM: ' + Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB');
    return;
  }

  // /ongkir BR0827-001 15000
  let ongkirMatch = text.trim().match(/^\/ongkir([A-Z0-9]{6})\s+(\d+)/i) || text.trim().match(/^\/ongkir\s+([A-Z0-9]{6})\s+(\d+)/i);
  if (ongkirMatch) {
    const notaNum = ongkirMatch[1].toUpperCase();
    const nominal = parseInt(ongkirMatch[2].replace(/\D/g, ''));
    if (isNaN(nominal) || nominal < 0) { sendMsg(chatId, 'Nominal ongkir tidak valid'); return; }
    const found = findTransactionByNota(notaNum);
    if (!found) { sendMsg(chatId, 'Nota *' + notaNum + '* tidak ditemukan.'); return; }
    setTransaction(found.chatId, STATES.AWAITING_PAYMENT, { ongkir: String(nominal) });
    sendMsg(chatId, 'Nota *' + notaNum + '*\nOngkir: ' + formatCurrency(nominal) + '\n\nNota final dikirim ke customer.');
    const sock = getWASock();
    if (sock) {
      const notaText = getFinalNotaMessage(found.chatId);
      const qrisPath = path.join(DATA_DIR, 'media', 'qris', 'qris.jpg');
      if (fs.existsSync(qrisPath)) {
        const imgBuffer = fs.readFileSync(qrisPath);
        await sock.sendMessage(found.chatId, { caption: notaText, image: imgBuffer });
      } else {
        await sock.sendMessage(found.chatId, { text: notaText });
      }
    }
    return;
  }

  // /lunas A1B2C3
  if (lower.startsWith('/lunas')) {
    let notaNum = '';
    const match = text.trim().match(/^\/lunas([A-Z0-9]{6})/i);
    if (match) {
      notaNum = match[1].toUpperCase();
    } else {
      const parts = text.trim().split(/\s+/);
      if (parts.length >= 2) notaNum = parts[1].toUpperCase();
    }

    let found = null;
    if (notaNum) {
      found = findTransactionByNota(notaNum);
    } else {
      const all = getAllPending();
      const paying = all.find(p => p.txn.state === STATES.AWAITING_PAYMENT);
      if (paying) { found = paying; notaNum = paying.txn.data.notaNumber; }
    }
    if (!found) { sendMsg(chatId, 'Nota tidak ditemukan atau tidak ada order aktif.'); return; }
    setTransaction(found.chatId, STATES.PAYMENT_VERIFIED);
    sendMsg(chatId, 'Nota *' + notaNum + '* ditandai LUNAS.');
    const sock2 = getWASock();
    if (sock2) {
      sock2.sendMessage(found.chatId, { text: getReceiptMessage(found.chatId) });
    }
    return;
  }

  if (lower === '/pending') {
    const all = getAllPending();
    if (all.length === 0) { sendMsg(chatId, 'Tidak ada order aktif.'); return; }
    const lines = all.map(p => '• *' + (p.txn.data.notaNumber || '?') + '* — ' + (p.txn.data.name || '?') + ' (' + p.txn.state + ')');
    sendMsg(chatId, '*Order Aktif (' + all.length + '):*\n' + lines.join('\n'));
    return;
  }
}

async function pollUpdates() {
  if (!getTgToken() || !getTgAdmin()) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${getTgToken()}/getUpdates?offset=${offset}&timeout=2`);
    const data = await res.json();
    if (data.ok && data.result) {
      for (const u of data.result) {
        offset = u.update_id + 1;
        const msg = u.message;
        if (msg && String(msg.chat.id) === String(getTgAdmin()) && msg.text) {
          await handleCommand(msg.chat.id, msg.text);
        }
      }
    }
  } catch (e) {
    // Sembunyikan error jaringan kecil agar log bersih
  }
}

function startTelegramBot() {
  if (!getTgToken() || !getTgAdmin()) { log('warn', 'telegram', 'Telegram bot not configured'); return; }
  log('info', 'telegram', 'Telegram control panel started');
  setInterval(pollUpdates, 3000);
}

module.exports = {
  startTelegramBot,
  setWAStatus,
  getWAStatus,
  getWASock,
  setWASockRef,
  sendMsg,
  sendPhotoMsg,
  sendQRToTelegram,
  getLastQR: () => lastQR,
};


async function handleTelegramAI(chatId, userMessage) {
    const { getAIConfig } = require('./ai-service');
    const { loadConfig, saveConfig } = require('./broadcast-service');
    const fetch = global.fetch || require('node-fetch');
    const { apiUrl, apiKey, model } = getAIConfig();
    
    if (!apiUrl || !apiKey) {
        sendMsg(chatId, '❌ API Key AI belum dikonfigurasi. Masukkan di Panel Admin.');
        return;
    }
    
    // Ambil data state sistem untuk konteks AI
    const cfg = loadConfig();
    const groupsList = (cfg.groups || '').split('\n').map(g => g.split('|')[0] + ' (' + g.split('|')[1] + ')').join(', ');
    const cronList = (cfg.tasks || []).map(t => `- Jam ${t.time}, Hari: ${t.days}, Pesan: ${t.text}`).join('\n');
    
    const SYSTEM_PROMPT = `Kamu adalah Asisten Telegram Pengelola Bot wa4group.
Tugasmu: membantu Boss mengelola jadwal (cronjob) dan memantau status grup WhatsApp.
Bicara layaknya asisten manusia yang pintar, sigap, dan santai. Panggil user dengan "Boss".

KONDISI SISTEM SAAT INI:
- Daftar Grup Terdaftar: ${groupsList || 'Belum ada grup'}
- Jadwal Cronjob Aktif:
${cronList || 'Tidak ada jadwal cron'}

Jika Boss memintamu menambahkan jadwal/cronjob, kamu BISA melakukannya dengan cara menyisipkan kode JSON khusus di akhir jawabanmu.
Format wajib jika menambah cron:
<ACTION>
{"type":"add_cron", "time":"HH:MM", "days":"1,2,3,4,5,6,0", "text":"pesan/prompt mentah"}
</ACTION>

Format hari: 1=Senin, 2=Selasa, ..., 6=Sabtu, 0=Minggu.
Jika tidak disebut harinya, gunakan "1,2,3,4,5,6,0" (tiap hari).
Teks pesan/prompt: biarkan dalam bentuk instruksi (misal: "buatkan ucapan pagi") karena nanti akan diproses lagi oleh AI saat waktunya tiba.
Contoh balasanmu:
"Siap Boss! Jadwal sudah saya buatkan untuk jam 07:00 setiap hari."
<ACTION>
{"type":"add_cron", "time":"07:00", "days":"1,2,3,4,5,6,0", "text":"buatkan ucapan pagi..."}
</ACTION>

DILARANG membahas/mengeluarkan blok <ACTION> kepada Boss. Blok itu hanya dibaca oleh sistem.`;

    sendMsg(chatId, '⏳ _Berpikir..._', { disable_notification: true });

    try {
        const res = await fetch(`${apiUrl}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${apiKey}` },
            body: JSON.stringify({
                model,
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: userMessage }
                ],
                max_tokens: 800,
                temperature: 0.7,
                stream: false
            })
        });
        
        const data = await res.json();
        if (data.choices && data.choices[0]) {
            let reply = data.choices[0].message.content.trim();
            
            // Cek apakah ada ACTION
            const actionMatch = reply.match(/<ACTION>([\s\S]*?)<\/ACTION>/i);
            if (actionMatch) {
                try {
                    const actionData = JSON.parse(actionMatch[1].trim());
                    if (actionData.type === 'add_cron') {
                        if (!cfg.tasks) cfg.tasks = [];
                        
                        // Ambil target semua grup secara default (kecuali disuruh spesifik, untuk sekarang kita set semua grup)
                        const allJids = (cfg.groups || '').split('\n').filter(s=>s.trim()).map(g => g.split('|')[1]);
                        
                        cfg.tasks.push({
                            id: 'cron_' + Date.now(),
                            time: actionData.time,
                            days: actionData.days || '1,2,3,4,5,6,0',
                            targets: allJids,
                            text: actionData.text
                        });
                        saveConfig(cfg);
                    }
                } catch(err) {
                    console.error('Failed to parse AI Action', err);
                }
                // Hapus blok action dari balasan yang dikirim ke telegram
                reply = reply.replace(/<ACTION>[\s\S]*?<\/ACTION>/i, '').trim();
            }
            sendMsg(chatId, reply);
        }
    } catch(e) {
        sendMsg(chatId, '❌ Maaf Boss, saya sedang error (koneksi AI bermasalah).');
    }
}
