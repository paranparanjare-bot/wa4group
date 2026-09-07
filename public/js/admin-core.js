
let config = { groups: '', tasks: [], dmWhitelist: '' };

async function fetchStatus() {
    try {
        const r = await fetch('/api/status');
        const d = await r.json();
        
        if(document.getElementById('statusDisplay')) document.getElementById('statusDisplay').innerText = d.status;
        if(document.getElementById('licStatus')) document.getElementById('licStatus').innerText = d.license.info;
        if(document.getElementById('licKeyInput') && !document.getElementById('licKeyInput').value) {
            document.getElementById('licKeyInput').value = d.license.key || '';
        }
        
        // Hanya inisialisasi form sekali saja di awal (first load), jangan ditimpa tiap interval!
        if (!window.__formInitialLoaded) {
            if(document.getElementById('aiUrl')) document.getElementById('aiUrl').value = d.aiUrl || '';
            if(document.getElementById('aiKey')) document.getElementById('aiKey').value = d.apiKey || '';
            if(document.getElementById('aiModel')) document.getElementById('aiModel').value = d.model || '';
            if(document.getElementById('tgToken')) document.getElementById('tgToken').value = d.tgToken || '';
            if(document.getElementById('tgAdminId')) document.getElementById('tgAdminId').value = d.tgAdmin || '';
            window.__formInitialLoaded = true;
        }
        
        // aiInfo dihapus
        const connected = d.status === 'connected' || d.status === 'open';
        
        document.getElementById('statusDisplay').innerText = connected ? 'Connected' : 'Disconnected';
        document.getElementById('statusDisplay').style.color = connected ? '#10b981' : '#f59e0b';
        
        document.getElementById('btnStart').disabled = connected;
        document.getElementById('btnStart').style.opacity = connected ? '0.5' : '1';
        document.getElementById('btnStop').disabled = !connected;
        document.getElementById('btnStop').style.opacity = connected ? '1' : '0.5';
        
        const btnQr = document.getElementById('btnQr');
        if(btnQr) {
            btnQr.disabled = !connected && d.status !== 'starting';
            btnQr.style.opacity = btnQr.disabled ? '0.5' : '1';
        }
    } catch(e) {}
}

let qrInterval = null;
function toggleQrModal() {
    const m = document.getElementById('qrModal');
    m.classList.toggle('active');
    if(m.classList.contains('active')) {
        loadQrImage();
        qrInterval = setInterval(loadQrImage, 3000);
    } else {
        if(qrInterval) clearInterval(qrInterval);
    }
}

function loadQrImage() {
    const img = document.getElementById('qrImage');
    const txt = document.getElementById('qrText');
    const tempImg = new Image();
    tempImg.src = '/qr-tmp.png?t=' + Date.now();
    tempImg.onload = () => { img.src = tempImg.src; img.style.display = 'inline-block'; txt.style.display = 'none'; };
    tempImg.onerror = () => { img.style.display = 'none'; txt.style.display = 'block'; txt.innerText = 'QR Code belum siap atau kadaluarsa. Klik Start Bot lalu tunggu.'; };
}

function showResetModal() {
    document.getElementById('resetModal').classList.add('active');
    document.getElementById('resetStep1').style.display = 'block';
    document.getElementById('resetStep2').style.display = 'none';
    document.getElementById('resetMsg').innerText = '';
    document.getElementById('resetOtp').value = '';
}
function closeResetModal() { document.getElementById('resetModal').classList.remove('active'); }

async function requestResetOtp() {
    document.getElementById('resetMsg').innerText = 'Mengirim...';
    const r = await fetch('/admin/reset-request-otp', { method: 'POST' });
    const d = await r.json();
    if(d.success) {
        document.getElementById('resetStep1').style.display = 'none';
        document.getElementById('resetStep2').style.display = 'block';
        document.getElementById('resetMsg').innerText = 'Cek Telegram.';
    } else { document.getElementById('resetMsg').innerText = 'Gagal: ' + d.message; }
}

async function confirmReset() {
    const otp = document.getElementById('resetOtp').value.trim();
    if(!otp) { alert('Isi OTP'); return; }
    const r = await fetch('/admin/verify-reset-otp', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({otp}) });
    const d = await r.json();
    if(d.success) location.reload();
}

setInterval(fetchStatus, 3000);
fetchStatus();

async function activateLicense() {
    const key = document.getElementById('licKeyInput').value.trim();
    if(!key) return alert('Masukkan kode lisensi');
    try {
        const r = await fetch('/admin/auth/activate-license', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key })
        });
        const res = await r.json();
        alert(res.message || 'Lisensi diproses');
        location.reload();
    } catch(e) {
        alert('Gagal menghubungi server aktivasi');
    }
}
