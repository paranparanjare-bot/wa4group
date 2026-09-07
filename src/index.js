const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { log, ensureDir } = require('./utils');
const { startWA, getSock } = require('./wa-handler');
const { cleanupOldReceipts } = require('./media-manager');
const { startTelegramBot, setWASockRef, sendMsg } = require('./telegram-handler');
const { startAdminServer } = require('./admin-server');
const DATA_DIR = path.join(__dirname, '..', 'data');

const botOnlyMode = process.argv.includes('--bot-only');

async function main() {
  log('info', 'main', `Starting WA-STB Bot v1.0.0 (${botOnlyMode ? 'bot-only' : 'admin'})`);

  ['data/sessions', 'data/media/qris', 'data/media/receipts', 'data/knowledge', 'logs'].forEach(d => {
    ensureDir(require('path').join(__dirname, '..', d));
  });

  // Auto-init sample KB if missing
  const sampleSrc = path.join(__dirname, '..', 'sample-kb.txt');
  const targetKb = path.join(DATA_DIR, 'knowledge', 'knowledge-base.txt');
  if (!fs.existsSync(targetKb) && fs.existsSync(sampleSrc)) {
    fs.copyFileSync(sampleSrc, targetKb);
  }

  cleanupOldReceipts();
  setInterval(cleanupOldReceipts, 30 * 60 * 1000);

  if (!botOnlyMode) {
    startAdminServer();
    startTelegramBot();
    log('info', 'main', 'Admin mode ready; WhatsApp can be started from the admin panel.');
    return;
  }

  await startWA();
  setWASockRef(getSock);
  log('info', 'main', botOnlyMode ? 'Bot initialized' : 'Admin and WhatsApp services initialized');

  await sendMsg(process.env.TELEGRAM_ADMIN_ID, 'WA-STB Bot started!');
}

main().catch(err => {
  log('error', 'main', 'Fatal error', { error: err.message, stack: err.stack });
  process.exit(1);
});
