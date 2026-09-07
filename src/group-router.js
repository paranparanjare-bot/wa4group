
const { log } = require('./utils');

async function routeGroup(remoteJid, name) {
    // Tuli: hanya log, tidak ada balasan otomatis
    log('info', 'wa-handler', `Pesan grup ${remoteJid} (${name}) dicatat (tuli).`);
}

module.exports = { routeGroup };
