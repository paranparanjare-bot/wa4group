# wa4group
Bot WhatsApp universal berbasis knowledge base (KB) dan AI. Bot dapat menjawab DM yang diizinkan serta pesan grup ketika bot disebut.

## Fitur
- Broadcast terjadwal (Cron) ke beberapa grup.
- Kirim pesan manual ke JID Grup/DM.
- Terintegrasi AI untuk generate konten.
- KB-first: isi `data/knowledge/*.txt` menjadi konteks utama jawaban AI.
- Lisensi mengendalikan apakah bot menjawab atau meminta kode lisensi.
- Admin Panel (Port 3001) dengan Auth.

## Setup
1. `npm install`
2. Konfigurasi `.env` (copy dari `.env.example`).
3. `npm start` atau `npx pm2 start src/index.js --name wa4group`

Buka `http://localhost:3001/admin/login`. Pada mode admin, WhatsApp baru tersambung setelah konfigurasi, lisensi, dan tombol **Start** diproses dari panel.

Lisensi divalidasi melalui endpoint Worker `/activate` dengan `key` dan `server_id`. Sumber jawaban bot adalah KB terlebih dahulu, lalu AI Gateway sebagai fallback. Di grup, bot menjawab ketika di-mention; DM mengikuti whitelist.

Tanpa lisensi aktif, bot menjawab: `Silahkan masukkan kode lisensi di halaman admin.`
Setelah lisensi diaktifkan melalui panel admin, pertanyaan dijawab berdasarkan KB lalu AI.
