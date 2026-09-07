const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { DATA_DIR } = require('./utils');

const LICENSE_FILE = path.join(DATA_DIR, 'license-state.json');
const SERVER_ID_FILE = path.join(DATA_DIR, 'server-id');
const WORKER_URL = 'https://wa-stb-license.paranparanjare.workers.dev/activate';

function readLicenseState() {
    try {
        if (fs.existsSync(LICENSE_FILE)) {
            return JSON.parse(fs.readFileSync(LICENSE_FILE, 'utf8'));
        }
    } catch (e) {}
    return null;
}

function getIsLicensed() {
    const state = readLicenseState();
    return Boolean(state && state.active === true);
}

function getServerId() {
    try {
        if (fs.existsSync(SERVER_ID_FILE)) return fs.readFileSync(SERVER_ID_FILE, 'utf8').trim();
        const id = crypto.randomUUID();
        fs.writeFileSync(SERVER_ID_FILE, id, 'utf8');
        return id;
    } catch (e) {
        return 'server-' + crypto.randomBytes(12).toString('hex');
    }
}

async function activateLicense(key) {
    const normalizedKey = String(key || '').trim();
    if (!normalizedKey) return { success: false, message: 'Kode lisensi wajib diisi.' };
    try {
        const response = await fetch(`${WORKER_URL}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: normalizedKey, licenseKey: normalizedKey, server_id: getServerId() })
        });
        const text = await response.text();
        let data;
        try { data = JSON.parse(text); } catch(e) { data = { raw: text }; }
        
        const responseText = text.toLowerCase();
        const confirmed = response.ok && data && (
            data.active === true || data.valid === true || data.licensed === true || data.success === true ||
            data.status === 'active' || data.status === 'valid' ||
            (typeof data.message === 'string' && /valid|aktif|success|berhasil|terdaftar/i.test(data.message)) ||
            (!data.message && /valid|active|success|berhasil|terdaftar/i.test(responseText))
        );
        if (confirmed) {
            const expiresAt = data.expiresAt || data.expires_at || data.expiry || data.expirationDate || null;
            const durationDays = Number(data.duration_days || data.durationDays || data.days || 0);
            const remainingDays = expiresAt
                ? Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86400000))
                : (durationDays > 0 ? durationDays : null);
            fs.writeFileSync(LICENSE_FILE, JSON.stringify({ key: normalizedKey, active: true, activatedAt: new Date().toISOString(), expiresAt, remainingDays, serverId: getServerId(), details: data }, null, 2));
            return { success: true, message: 'Lisensi berhasil divalidasi dan diaktifkan!' };
        } else {
            const workerMessage = data && typeof data.message === 'string' ? data.message.trim() : '';
            return { success: false, message: workerMessage || `Kode lisensi ditolak (HTTP ${response.status}).` };
        }
    } catch (e) {
        return { success: false, message: 'Gagal koneksi ke Cloudflare Worker: ' + e.message };
    }
}

async function revokeLicense() {
    if (fs.existsSync(LICENSE_FILE)) {
        fs.unlinkSync(LICENSE_FILE);
    }
    return { success: true, message: 'Lisensi berhasil dicabut dari lokal.' };
}

module.exports = { getIsLicensed, activateLicense, revokeLicense, readLicenseState };
