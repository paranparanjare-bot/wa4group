# 📦 Panduan Instalasi & Penggunaan: WA-GROUP Bot (News & Broadcast Engine)

Panduan instalasi untuk menjalankan bot khusus **Grup WhatsApp (News & Broadcast)** di komputer lokal (Windows) atau server Linux.

---

## 🛠️ Prasyarat (Fresh Install dari Nol)

### 1. Install Node.js v18 / v20 LTS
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

## 📥 Clone & Setup Repository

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

## ⚙️ Konfigurasi `.env`

Buka file `.env` menggunakan Notepad atau VS Code, lalu sesuaikan isinya:

```env
ADMIN_PORT=3001
AI_API_URL=
AI_API_KEY=***
TELEGRAM_BOT_TOKEN=token_...
TELEGRAM_ADMIN_ID=id_anda
```

> **Catatan Port**: Menggunakan `3001` agar tidak bentrok jika Anda menjalankan `wa4stb` di port `3000`.

---

## 🚀 Cara Menjalankan

### Mode Development / Manual
```bash
npm start
```

### Mode Production (Latar Belakang menggunakan PM2)
```bash
npx pm2 start src/index.js --name wa4group
```

---

## 🌐 Akses Admin Panel

Buka browser Anda dan akses:
👉 **`http://localhost:3001/admin`** *(Atau IP server Anda jika diinstal di VPS/STB)*

### Alur Setup Pertama Kali:
1. **Login Admin** (Default: `admin / admin`, lalu disarankan langsung ganti password lewat panel).
2. **Setup AI Gateway** (Opsional, untuk fitur generator berita/ucapan otomatis).
3. **Pengaturan Broadcast**: Masukkan daftar JID Grup target (format: `Nama Grup|id_grup@g.us`).
4. **Tab WhatsApp**: Klik **Generate QR**, lalu scan menggunakan HP WhatsApp yang akan dijadikan bot pengirim (misal: nomor *Bagong*).
5. **Atur Tugas Harian (Cron)**: Tambahkan jadwal otomatis dan pilih grup tujuan pengirimannya.
6. ✅ **Selesai!** Bot akan otomatis mengirimkan pesan sesuai jadwal dan **hanya akan merespon pesan dari dalam grup** (mengabaikan pesan pribadi / DM).

---

## 🔧 Troubleshooting

| Masalah | Solusi |
|---|---|
| Port 3001 sudah dipakai | Ubah `ADMIN_PORT=3081` (atau port lain) di dalam file `.env`. |
| QR scan gagal / timeout | Hapus isi folder `data/sessions/`, *restart* bot, lalu scan ulang. |
| Bot tetap merespon chat pribadi (DM) | Pastikan kode di `src/wa-handler.js` memuat filter pengecekan `remoteJid.endsWith('@g.us')`. |
| Error `node_modules` | Hapus folder `node_modules` dan `package-lock.json`, lalu jalankan `npm install` ulang. |
