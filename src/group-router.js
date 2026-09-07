
const { log } = require('./utils');
const { handleMessage } = require('./message-handler');

async function routeGroup(sock, remoteJid, name, msg) {
    log('info', 'wa-handler', `Pesan grup ${remoteJid} (${name}) dicatat.`);
    const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
    if (mentioned.some(jid => jid === sock.user?.id || jid.split(':')[0] === sock.user?.id?.split(':')[0])) {
        await handleMessage(sock, remoteJid, msg);
    }
}

module.exports = { routeGroup };
