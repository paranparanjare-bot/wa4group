const fs = require('fs');
const path = require('path');
const { DATA_DIR } = require('./utils');

const LICENSE_FILE = path.join(DATA_DIR, 'license-state.json');
const WORKER_URL = 'https://wa-stb-license.paranparanjare.workers.dev';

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
    return state && state.active === true;
}

async function activateLicense(key) {
    try {
        const response = await fetch(`${WORKER_URL}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, licenseKey: key })
        });
        const text = await response.text();
        let data;
        try { data = JSON.parse(text); } catch(e) { data = { raw: text }; }
        
        // Asalkan worker merespons (tidak error 404/500), simpan lisensi
        if (response.ok) {
            fs.writeFileSync(LICENSE_FILE, JSON.stringify({ key, active: true, activatedAt: new Date().toISOString(), details: data }, null, 2));
            return { success: true, message: 'Lisensi berhasil divalidasi dan diaktifkan!' };
        } else {
            return { success: false, message: 'Ditolak server worker: ' + (data.message || text) };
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
