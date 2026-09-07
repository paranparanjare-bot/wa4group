
const { log } = require('./utils');
const { handleMessage } = require('./message-handler');
const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./utils');

async function routeDM(sock, remoteJid, msg) {
    const senderId = remoteJid.replace(/@.*/, '');
    const cfgPath = path.join(DATA_DIR, 'broadcast-config.json');
    let whitelist = [];
    try {
        if (fs.existsSync(cfgPath)) {
            const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
            whitelist = (cfg.dmWhitelist || '').split(',').map(s => s.trim()).filter(s => s);
        }
    } catch(e) {}

    if (whitelist.length > 0 && !whitelist.includes(senderId)) {
        log('info', 'wa-handler', `DM dari ${senderId} diabaikan (tidak di whitelist).`);
        return;
    }
    await handleMessage(sock, remoteJid, msg);
}

module.exports = { routeDM };
