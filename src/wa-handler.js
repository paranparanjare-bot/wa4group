const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestWaWebVersion, fetchLatestBaileysVersion } = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const { log, DATA_DIR } = require('./utils');
const { logJid } = require('./broadcast-service');
const { routeDM } = require('./dm-router');
const { routeGroup } = require('./group-router');
const { setWAStatus, sendMsg } = require('./telegram-handler');

const SESSION_DIR = path.join(DATA_DIR, 'sessions');
let sock = null;
let reconnectTimer = null;
let isConnecting = false;
let isStoppedManual = false;

async function startWA() {
  if (isConnecting) return;
  if (sock && sock.ws?.readyState === 1) return;

  isConnecting = true;
  isStoppedManual = false;
  setWAStatus('starting');
  log('info', 'wa-handler', 'Starting WhatsApp connection...');
  const { state, saveCreds } = await useMultiFileAuthState(SESSION_DIR);

  // 1 Des 2026: versi WA Web bawaan Baileys bisa basi -> server menolak
  // handshake 405 sebelum QR keluar. Ambil versi live tiap kali start.
  let waVersion;
  try {
    const r = await fetchLatestWaWebVersion();
    if (r && r.isLatest && r.version) waVersion = r.version;
    else log('warn', 'wa-handler', 'fetchLatestWaWebVersion tidak latest', { isLatest: r && r.isLatest });
  } catch (e) { log('warn', 'wa-handler', 'fetchLatestWaWebVersion gagal', { error: e.message }); }
  if (!waVersion) {
    try {
      const r2 = await fetchLatestBaileysVersion();
      if (r2 && r2.version) waVersion = r2.version;
    } catch (e) { /* pakai versi bawaan Baileys */ }
  }
  if (waVersion) log('info', 'wa-handler', 'WA Web version', { version: waVersion.join('.') });

  sock = makeWASocket({
    auth: state,
    version: waVersion,
    printQRInTerminal: false,
    logger: pino({ level: 'silent' }),
    browser: ['WA-STB-Bot', 'Chrome', '4.0'],
    markOnlineOnConnect: true,
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      try {
        const QRCode = require('qrcode');
        const qrPath = path.join(DATA_DIR, '..', 'public', 'qr-tmp.png');
        await QRCode.toFile(qrPath, qr, { width: 300, margin: 2 });
        log('info', 'wa-handler', 'WhatsApp QR code generated');
      } catch (e) {}
    }
    if (connection === 'close') {
      isConnecting = false;
      setWAStatus('disconnected');
      const reason = lastDisconnect?.error?.output?.statusCode;
      log('warn', 'wa-handler', `Disconnected (${reason}), reconnecting...`);
      if (reason !== DisconnectReason.loggedOut && !isStoppedManual) {
          setTimeout(() => { startWA(); }, 5000);
      } else {
          log('info', 'wa-handler', 'Auto-reconnect aborted: ' + (isStoppedManual ? 'Manual Stop' : 'Logged Out'));
      }
    }
    if (connection === 'open') {
      isConnecting = false;
      log('info', 'wa-handler', 'WhatsApp connected!');
      setWAStatus('open');
    }
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      if (msg.key.fromMe) continue;
      const remoteJid = msg.key.remoteJid;
      const isGroup = remoteJid.endsWith('@g.us');

      // 1. Ambil nama & catat ke log JID admin
      let name = msg.pushName || (isGroup ? 'Group' : 'User');
      if (isGroup) {
          try {
              const metadata = await sock.groupMetadata(remoteJid);
              name = metadata.subject || name;
          } catch (e) {}
      }
      logJid(remoteJid, name);

      // 2. Lempar ke router yang sesuai berdasarkan request (Grup atau DM)
      if (isGroup) {
          await routeGroup(sock, remoteJid, name, msg);
      } else {
          await routeDM(sock, remoteJid, msg);
      }
    }
  });

  return sock;
}

const getSock = () => sock;

function stopWA() {
  isStoppedManual = true;
  if (sock) {
    try { sock.end(undefined); } catch(e) {}
    sock = null;
  }
  setWAStatus('close');
}

module.exports = { startWA, stopWA, getSock };
