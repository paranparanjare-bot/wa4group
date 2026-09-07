const { askAI } = require('./ai-service');
const fs = require('fs');
const path = require('path');
const cron = require('node-cron');
const { log, DATA_DIR } = require('./utils');

let activeCronJobs = [];

function loadConfig() {
    const CONFIG_FILE = path.join(DATA_DIR, 'broadcast-config.json');
    if (!fs.existsSync(CONFIG_FILE)) return { groups: '', tasks: [] };
    const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (!cfg.tasks) cfg.tasks = [];
    return cfg;
}

function saveConfig(cfg) {
    const CONFIG_FILE = path.join(DATA_DIR, 'broadcast-config.json');
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
    initCron();
}

async function sendToTargets(targets, text) {
    const { getSock } = require('./wa-handler');
    const sock = getSock();
    if (!sock) throw new Error('WhatsApp belum terhubung.');
    const results = [];
    for (const t of targets) {
        try {
            await sock.sendMessage(t, { text });
            log('info', 'broadcast', 'Sent to ' + t);
            results.push({ target: t, success: true });
        } catch (e) {
            log('error', 'broadcast', 'Failed to ' + t + ': ' + e.message);
            results.push({ target: t, success: false, error: e.message });
        }
    }
    return results;
}

// Handler ambil berita dari news-bank.json berdasarkan perintah berita:kategori:jumlah
function processNewsCommand(rawMessage) {
    const match = rawMessage.trim().match(/^berita:([a-z]+):(\d+)$/i);
    if (!match) return null;

    const category = match[1].toLowerCase();
    const count = parseInt(match[2], 10);

    const newsBankFile = path.join(DATA_DIR, 'news-bank.json');
    if (!fs.existsSync(newsBankFile)) return "Belum ada bank berita yang tersedia.";

    let newsBank = [];
    try { newsBank = JSON.parse(fs.readFileSync(newsBankFile, 'utf8')); } catch { return "Gagal membaca bank berita."; }

    // Filter sesuai kategori
    const filtered = newsBank.filter(n => n.category.toLowerCase() === category);
    if (filtered.length === 0) return `Tidak ada berita baru untuk kategori ${category}.`;

    // Ambil sejumlah count
    const selected = filtered.slice(0, count);
    
    // Hapus yang sudah diambil dari news bank agar tidak terkirim lagi
    const remaining = newsBank.filter(n => !selected.includes(n));
    fs.writeFileSync(newsBankFile, JSON.stringify(remaining, null, 2));

    // Gabungkan pesan
    return selected.map(s => s.message).join('\n\n');
}

function initCron() {
    const cfg = loadConfig();
    activeCronJobs.forEach(j => j.stop());
    activeCronJobs = [];
    if (!cfg.tasks || !Array.isArray(cfg.tasks)) return;
    
    cfg.tasks.forEach((task, idx) => {
        let schedule = task.schedule;
        if (!schedule && task.time) {
            const [hour, min] = task.time.split(':');
            const days = task.days || '*';
            schedule = `${parseInt(min)} ${parseInt(hour)} * * ${days}`;
        }
        
        const rawMessage = task.text || task.message;
        const targets = task.targets || [];
        
        if (schedule && targets.length > 0 && rawMessage) {
            if (cron.validate(schedule)) {
                log('info', 'cron', `Scheduling task [${task.id || idx}]: ${schedule}`);
                const job = cron.schedule(schedule, async () => {
                    log('info', 'cron', `Running task [${task.id || idx}]`);
                    try {
                        let finalMessage = rawMessage;

                        // Cek apakah ini perintah berita:kategori:jumlah
                        const newsContent = processNewsCommand(rawMessage);
                        if (newsContent) {
                            finalMessage = newsContent;
                        } else {
                            // Jika pesan biasa, proses via AI jika ada
                            const aiResponse = await askAI(rawMessage);
                            if (aiResponse) finalMessage = aiResponse;
                        }

                        await sendToTargets(targets, finalMessage);
                    } catch(err) {
                        log('error', 'cron', `Failed: ${err.message}`);
                    }
                }, { timezone: "Asia/Jakarta" });
                activeCronJobs.push(job);
            }
        }
    });
}

function logJid(jid, name) {
    const JID_LOG_FILE = path.join(DATA_DIR, 'jid-logs.json');
    let logs = [];
    if (fs.existsSync(JID_LOG_FILE)) {
        try { logs = JSON.parse(fs.readFileSync(JID_LOG_FILE, 'utf8')); } catch(e) {}
    }
    const existing = logs.findIndex(l => l.jid === jid);
    if (existing >= 0) logs.splice(existing, 1);
    logs.unshift({ jid, name, time: new Date().toISOString() });
    if (logs.length > 20) logs.pop();
    fs.writeFileSync(JID_LOG_FILE, JSON.stringify(logs, null, 2));
}

function getJidLogs() {
    const JID_LOG_FILE = path.join(DATA_DIR, 'jid-logs.json');
    if (!fs.existsSync(JID_LOG_FILE)) return [];
    try { return JSON.parse(fs.readFileSync(JID_LOG_FILE, 'utf8')); } catch(e) { return []; }
}

module.exports = { loadConfig, saveConfig, sendToTargets, initCron, logJid, getJidLogs };
