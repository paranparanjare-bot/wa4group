# wa4group
WhatsApp bot khusus broadcast berita dan ucapan otomatis. Mengabaikan DM, hanya memproses pesan grup.

## Fitur
- Broadcast terjadwal (Cron) ke beberapa grup.
- Kirim pesan manual ke JID Grup/DM.
- Terintegrasi AI untuk generate konten.
- Filter pesan: DM diabaikan, hanya Grup (@g.us).
- Admin Panel (Port 3001) dengan Auth.

## Setup
1. `npm install`
2. Konfigurasi `.env` (copy dari `.env.example`).
3. `npx pm2 start src/index.js --name wa4group`
