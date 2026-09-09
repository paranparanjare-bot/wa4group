
// config dideklarasikan di admin-core.js

async function fetchInitialConfig() {
    try {
        const r = await fetch('/api/config');
        const c = await r.json();
        config = c;
        if(document.getElementById('dmWhitelist')) document.getElementById('dmWhitelist').value = c.dmWhitelist || '';
        if(document.getElementById('groupWhitelist')) document.getElementById('groupWhitelist').value = c.groups || '';
        if(document.getElementById('aiPersona')) document.getElementById('aiPersona').value = c.aiPersona || '';
        renderGroupSelectors();
        renderCronList();
    } catch(e) { console.error('Load config error:', e); }
}

function parseGroups() {
    return (config.groups || '').split('\n').map(s => s.trim()).filter(s => s && s.includes('|')).map(line => {
        const parts = line.split('|');
        return { name: parts[0].trim(), jid: parts[1].trim() };
    });
}

function renderGroupSelectors() {
    const groups = parseGroups();
    const manualBox = document.getElementById('manualGroupCheckboxes');
    if(manualBox) {
        manualBox.innerHTML = groups.length ? groups.map(g => `<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;margin:2px 0;"><input type="checkbox" name="manualGroups" value="${g.jid}" checked><span>${g.name}</span></label>`).join('') : '<div class="small">Belum ada grup.</div>';
    }
    const cronBox = document.getElementById('cronGroupCheckboxes');
    if(cronBox) {
        cronBox.innerHTML = groups.length ? groups.map(g => `<label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer;margin:2px 0;"><input type="checkbox" name="cronGroups" value="${g.jid}"><span>${g.name}</span></label>`).join('') : '<div class="small">Belum ada grup.</div>';
    }
}

async function sendManual() {
    const text = document.getElementById('manualText').value.trim();
    const targets = Array.from(document.querySelectorAll('input[name="manualGroups"]:checked')).map(input => input.value);
    const resultBox = document.getElementById('manualResult');
    if (!text || targets.length === 0) {
        if (resultBox) resultBox.innerText = 'Isi pesan dan pilih minimal satu target.';
        return;
    }
    if (resultBox) resultBox.innerText = 'Mengirim...';
    try {
        const response = await fetch('/api/manual-send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, targets })
        });
        const result = await response.json();
        if (result.success) document.getElementById('manualText').value = '';
        if (resultBox) resultBox.innerText = result.message || 'Selesai.';
    } catch (error) {
        if (resultBox) resultBox.innerText = 'Gagal mengirim: ' + error.message;
    }
}

function renderCronList() {
    const list = document.getElementById('cronList');
    if(!list) return;
    const tasks = config.tasks || [];
    const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
    list.innerHTML = tasks.length ? tasks.map((t, idx) => {
        const days = (t.days || '').split(',').map(d => dayNames[parseInt(d)] || d).join(', ');
        const timeDisplay = t.timeRange || t.time || '??:??';
        return `<div style="background:#0f172a; border:1px solid #334155; border-radius:6px; padding:8px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
            <div>
                <div style="font-weight:bold; color:#10b981; font-size:13px;">⏰ ${timeDisplay} <span style="color:#94a3b8; font-size:11px;">(${days})</span></div>
                <div style="font-size:12px; color:#e2e8f0;">"${t.text}"</div>
            </div>
            <div>
                <button class="info" onclick="editCron(${idx})" style="padding:4px 8px; font-size:11px;">Edit</button>
                <button class="danger" onclick="deleteCron(${idx})" style="padding:4px 8px; font-size:11px; margin-left:4px;">Del</button>
            </div>
        </div>`;
    }).join('') : '<div class="small">Belum ada jadwal.</div>';
}

function editCron(idx) {
    const t = config.tasks[idx];
    document.getElementById('cronTime').value = t.time;
    const dArr = (t.days || '').split(',');
    document.querySelectorAll('#cronDays input').forEach(el => el.checked = dArr.includes(el.value));
    document.querySelectorAll('input[name="cronGroups"]').forEach(el => el.checked = (t.targets || []).includes(el.value));
    document.getElementById('cronText').value = t.text;
    const btn = document.querySelector('button[onclick="addCronjob()"]');
    if(btn) { btn.textContent = 'Update Jadwal'; btn.setAttribute('onclick', `saveEditCron(${idx})`); btn.className = 'warn'; }
}

async function saveEditCron(idx) {
    const time = document.getElementById('cronTime').value;
    const days = Array.from(document.querySelectorAll('#cronDays input:checked')).map(el => el.value).join(',');
    const targets = Array.from(document.querySelectorAll('input[name="cronGroups"]:checked')).map(el => el.value);
    const text = document.getElementById('cronText').value.trim();
    config.tasks[idx] = { ...config.tasks[idx], time, days, targets, text };
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
    location.reload();
}

async function addCronjob() {
    const timeStart = document.getElementById('cronTimeStart').value;
    const timeEnd = document.getElementById('cronTimeEnd').value;
    const days = Array.from(document.querySelectorAll('#cronDays input:checked')).map(el => el.value).join(',');
    const targets = Array.from(document.querySelectorAll('input[name="cronGroups"]:checked')).map(el => el.value);
    const text = document.getElementById('cronText').value.trim();
    if(!text || targets.length===0) return alert('Lengkapi data!');
    config.tasks.push({ id: 'cron_'+Date.now(), timeRange: `${timeStart}-${timeEnd}`, days, targets, text });
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
    location.reload();
}

async function deleteCron(idx) {
    if(!confirm('Hapus jadwal?')) return;
    config.tasks.splice(idx, 1);
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
    location.reload();
}

async function refreshJidLogs() {
    const r = await fetch('/api/jid-logs');
    const d = await r.json();
    const arr = Array.isArray(d) ? d : (d.logs || []);
    const box = document.getElementById('jidLogs');
    if(box) box.innerHTML = arr.length ? arr.map(l => `<div><b>${l.name}</b>: ${l.jid}</div>`).join('') : '<div class="small">Menunggu pesan...</div>';
}

async function saveWhitelist() {
    config.groups = document.getElementById('groupWhitelist').value;
    config.dmWhitelist = document.getElementById('dmWhitelist').value;
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
    alert('Whitelist disimpan!'); renderGroupSelectors();
}

async function savePersona() {
    config.aiPersona = document.getElementById('aiPersona').value;
    await fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(config) });
    alert('Persona disimpan!');
}

async function saveAi() {
    const u = document.getElementById('aiUrl').value.trim();
    const k = document.getElementById('aiKey').value.trim();
    const m = document.getElementById('aiModel').value.trim();
    const r = await fetch('/api/config/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ aiUrl:u, apiKey:k, model:m }) });
    const result = await r.json();
    if (result.success && result.config) {
        document.getElementById('aiUrl').value = result.config.aiUrl;
        document.getElementById('aiKey').value = result.config.apiKey;
        document.getElementById('aiModel').value = result.config.model;
    }
    alert(result.message || 'AI Gateway disimpan!');
}

async function saveTelegram() {
    const t = document.getElementById('tgToken').value.trim(), a = document.getElementById('tgAdminId').value.trim();
    await fetch('/admin/config/telegram', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tgToken:t, tgAdmin:a }) });
    alert('Telegram Config disimpan!');
}

async function savePwd() {
    const currentPassword = document.getElementById('p1').value;
    const newPassword = document.getElementById('p2').value;
    if (!currentPassword || !newPassword) return alert('Password lama dan baru wajib diisi.');
    if (newPassword.length < 8) return alert('Password baru minimal 8 karakter.');
    const r = await fetch('/admin/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword })
    });
    const result = await r.json();
    alert(result.message || 'Selesai.');
    if (result.success) {
        document.getElementById('p1').value = '';
        document.getElementById('p2').value = '';
    }
}

async function revokeLicense() {
    if(!confirm('Cabut lisensi saat ini?')) return;
    const r = await fetch('/admin/auth/revoke-license', { method: 'POST' });
    const res = await r.json();
    alert(res.message);
    if (res.success) {
        const status = document.getElementById('licStatus');
        if (status) { status.innerText = ''; status.style.color = '#f59e0b'; }
        const keyInput = document.getElementById('licKeyInput');
        if (keyInput) {
            keyInput.value = '';
            keyInput.dataset.edited = '';
        }
    }
    await fetchStatus();
}

window.addEventListener('DOMContentLoaded', () => {
    fetchInitialConfig();
    setInterval(refreshJidLogs, 5000);
});
