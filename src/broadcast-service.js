const fs = require('fs');
const path = require('path');
const cron = require('node-cron');
const { log, DATA_DIR } = require('./utils');
const { getSock } = require('./wa-handler');

const CONFIG_FILE = path.join(DATA_DIR, 'broadcast-config.json');
const JID_LOG_FILE = path.join(DATA_DIR, 'jid-logs.json');
let activeCronJobs = [];

function loadConfig() {
    if (!fs.existsSync(CONFIG_FILE)) return { groups: '', tasks: [] };
    const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    if (!cfg.tasks) cfg.tasks = [];
    return cfg;
}

function saveConfig(cfg) {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2));
    initCron();
}

function logJid(jid, name) {
    let logs = [];
    if (fs.existsSync(JID_LOG_FILE)) {
        try { logs = JSON.parse(fs.readFileSync(JID_LOG_FILE, 'utf8')); } catch(e) {}
    }
    if (!logs.some(l => l.jid === jid)) {
        logs.unshift({ jid, name, time: new Date().toISOString() });
        if (logs.length > 20) logs.pop();
        fs.writeFileSync(JID_LOG_FILE, JSON.stringify(logs, null, 2));
    }
}

function getJidLogs() {
    if (!fs.existsSync(JID_LOG_FILE)) return [];
    try { return JSON.parse(fs.readFileSync(JID_LOG_FILE, 'utf8')); } catch(e) { return []; }
}

async function sendToTargets(targets, text) {
    const sock = getSock();
    if (!sock) return;
    for (const t of targets) {
        try {
            await sock.sendMessage(t, { text });
            log('info', 'broadcast', 'Sent to ' + t);
        } catch (e) { log('error', 'broadcast', 'Fail ' + t); }
    }
}

function initCron() {
    const cfg = loadConfig();
    activeCronJobs.forEach(j => j.stop());
    activeCronJobs = [];
    
    if (!cfg.tasks || !Array.isArray(cfg.tasks)) return;
    cfg.tasks.forEach(task => {
        if (task.name && task.schedule && task.targets && task.message) {
            if (cron.validate(task.schedule)) {
                const job = cron.schedule(task.schedule, async () => {
                    log('info', 'cron', `Executing task: ${task.name}`);
                    await sendToTargets(task.targets, task.message);
                });
                activeCronJobs.push(job);
            }
        }
    });
}

module.exports = { loadConfig, saveConfig, sendToTargets, initCron, logJid, getJidLogs };