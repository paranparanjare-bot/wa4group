# Instalasi WA4GROUP

Bot WhatsApp universal berbasis Knowledge Base (KB), AI Gateway, dan lisensi Cloudflare Worker.

---

## Prasyarat

### 1. Install Node.js 18 atau lebih baru
- Download dari: **https://nodejs.org/en/download**
- Pilih versi **LTS** (Rekomendasi v18+ atau v20+).
- Pastikan mencentang opsi **Add to PATH** saat instalasi.
- Verifikasi di Terminal / PowerShell:
  ```bash
  node -v  # Harus v18+ atau v20+
  npm -v   # Harus v9+ atau v10+
  ```

*(Catatan khusus PowerShell Windows: Jika muncul error eksekusi script, jalankan PowerShell sebagai Administrator, lalu ketik: `Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned`)*

### 2. Install Git
- Download dari: **https://git-scm.com/download/win** (untuk Windows) atau `sudo apt install git` (untuk Linux).
- Lakukan instalasi dengan pengaturan *default* (`Next` terus sampai *Finish*).

---

## Clone dan Setup Repository

### 1. Clone Repository `wa4group`
```bash
git clone https://github.com/paranparanjare-bot/wa4group.git
cd wa4group
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Buat File `.env`
Salin file contoh konfigurasi:
- **Windows (CMD/PowerShell)**: `copy .env.example .env`
- **Linux / Mac**: `cp .env.example .env`

---

## Konfigurasi `.env`

Buka file `.env` menggunakan Notepad atau VS Code, lalu sesuaikan isinya:

```env
ADMIN_PORT=3010
ADMIN_SESSION_SECRET=gunakan-string-acak-yang-panjang
AI_API_URL=
AI_API_KEY=
AI_MODEL=
TELEGRAM_BOT_TOKEN=
TELEGRAM_ADMIN_ID=
EXTERNAL_BROADCAST_API_KEY=
NEWS_EXPORT_PATH=
```

Nilai AI Gateway dan Telegram juga dapat diisi melalui panel admin. Penyimpanan AI mengganti nilai lama sehingga tidak membuat baris ENV ganda.
Jangan commit `.env`, API key, token, session WhatsApp, log, QR, atau lisensi lokal.

---

## Cara Menjalankan

### Mode Admin/Manual
```bash
npm start
```

Mode production menggunakan PM2:
```bash
npx pm2 start src/index.js --name wa4group
```

Mode tanpa panel:

```bash
node src/index.js --bot-only
```

---

## 🌐 Akses Admin Panel

Buka browser Anda dan akses:
👉 **`http://localhost:3001/admin/login`** *(atau IP server Anda jika diinstal di VPS/STB)*

### Alur Setup Pertama Kali:
1. Login admin dengan akun awal lalu segera ganti password.
2. Aktifkan lisensi pada panel menggunakan key berstatus standby.
3. Isi `data/knowledge/*.txt` atau editor Knowledge Base sesuai kebutuhan.
4. Isi AI Gateway jika ingin menjawab pertanyaan di luar KB.
5. Isi whitelist DM dan grup/cron bila diperlukan.
6. Tekan **Start**, lalu scan QR WhatsApp.
7. Bot aktif: KB menjadi sumber utama, lalu AI menjadi fallback.

Endpoint lisensi Worker yang digunakan:
`https://wa-stb-license.paranparanjare.workers.dev/activate`

Worker menerima `key` dan `server_id`, lalu dapat mengembalikan status, durasi, tanggal kedaluwarsa, dan sisa hari lisensi.

---

## 🔧 Troubleshooting

| Masalah | Solusi |
|---|---|
| Port 3010 sudah dipakai | Ubah `ADMIN_PORT=3011` (atau port lain) di dalam file `.env`. |
| QR scan gagal / timeout | Hapus isi folder `data/sessions/`, *restart* bot, lalu scan ulang. |
| Bot tidak merespons DM | Pastikan nomor pengirim tercantum di `dmWhitelist` pada konfigurasi admin. |
| Bot tidak merespons grup | Sebut atau mention akun WhatsApp bot di dalam grup. |
| Bot hanya meminta lisensi | Aktifkan lisensi dari panel admin dan pastikan status lisensi aktif. |
| Lisensi ditolak | Gunakan key berstatus standby dan pastikan Worker memakai endpoint `/activate` terbaru. |
| Error `node_modules` | Hapus folder `node_modules` dan `package-lock.json`, lalu jalankan `npm install` ulang. |
