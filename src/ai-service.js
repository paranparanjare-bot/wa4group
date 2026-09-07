const fetch = require('node-fetch');
// Load berita terbaru
const fs = require('fs');
function getBerita() {
    try {
    const beritaPath = process.env.NEWS_EXPORT_PATH || path.join(__dirname, '..', 'data', 'daily-export.json');
    return JSON.parse(fs.readFileSync(beritaPath, 'utf8'));
    } catch(e) { return { Nasional: [], JawaTimur: [], Banyuwangi: [] }; }
}

// Dalam persona AI:
// 'Gunakan data di konstanta BERITA (Nasional, JawaTimur, Banyuwangi) untuk menjawab pertanyaan user.'

const path = require('path');
const { log, readKnowledgeBase, findKbAnswer } = require('./utils');

const DEFAULT_PERSONA = 'Kamu adalah sekretaris grup WhatsApp yang ramah dan pintar. Jawab semua pesan dengan santai, sopan, dan menarik.';

function getAIConfig() {
  return {
    apiUrl: process.env.AI_API_URL || 'http://localhost:20128',
    apiKey: process.env.AI_API_KEY || '',
    model: process.env.AI_MODEL || 'combo',
  };
}

function hasAIConfig() {
  const { apiUrl, apiKey, model } = getAIConfig();
  return !!(apiUrl && apiKey && model && apiUrl !== 'http://localhost:20128');
}

async function askAI(userMessage) {
  const kbAnswer = findKbAnswer(userMessage);
  const knowledgeBase = readKnowledgeBase();
  if (!hasAIConfig()) {
    if (kbAnswer) return kbAnswer;
    return knowledgeBase
      ? 'Maaf, layanan AI belum dikonfigurasi. Silakan coba pertanyaan yang tersedia di knowledge base.'
      : 'Maaf, layanan AI belum dikonfigurasi.';
  }

  const HARDCODED_RULES = `\n\nATURAN PENTING:
- DATA BERITA: Kamu PUNYA akses ke data berita terbaru di variabel BERITA (object dengan key: Nasional, JawaTimur, Banyuwangi). Setiap item punya field title dan link. Gunakan data ini untuk menjawab pertanyaan terkait berita, jangan membuat berita sendiri. Tampilkan judul + 2 kalimat ringkasan + link asli (valid, bisa diklik).
- KATEGORI: Jika user tanya "berita nasional" -> pakai BERITA.Nasional. "berita jatim"/"jawa timur" -> BERITA.JawaTimur. "banyuwangi" -> BERITA.Banyuwangi.
- PENTING: DILARANG menggunakan URL shortener (seperti bit.ly, dll) karena sering tidak valid. Gunakan URL sumber asli yang benar-benar bisa diakses atau biarkan tanpa link jika tidak yakin.

- KHUSUS berita Banyuwangi dan Jatim: Jika berita utama nasional sepi, carilah topik dari portal berita lokal Jatim atau Banyuwangi (seperti banyuwangikab.go.id atau portal berita daerah lainnya) jika memungkinkan.
- Jika data RSS tidak ada, jangan bilang "tidak ada berita", tapi sebutkan "Belum ada update terbaru dari portal berita lokal hari ini" dan ajak diskusi santai.

- PENTING: Berita WAJIB diambil dari kejadian dalam 24 jam terakhir. Jika AI tidak menemukan berita baru dalam 24 jam, jangan buat berita bohong/lama. Tuliskan "Belum ada berita signifikan dalam 24 jam terakhir, mari kita seruput kopi saja."
\n- Bicara layaknya manusia sungguhan, jangan berlagak seperti bot/mesin.\n- JANGAN mengeluarkan teks log, kata 'skipped:', atau tulisan teknis.\n- Jika ada yang bertanya soal teknis (server, API key, gateway, cronjob, database), elaklah dengan sopan santai layaknya orang awam.`;

  let systemPrompt = DEFAULT_PERSONA;
  try {
    const cfgPath = path.join(__dirname, '..', 'data', 'broadcast-config.json');
    if (fs.existsSync(cfgPath)) {
      const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (cfg.aiPersona && cfg.aiPersona.trim()) systemPrompt = cfg.aiPersona.trim();
    }
  } catch(e) {}
  
  systemPrompt += HARDCODED_RULES;
  systemPrompt += knowledgeBase
    ? `\n\nKNOWLEDGE BASE USAHA (prioritas utama, gunakan sebagai sumber jawaban):\n${knowledgeBase}`
    : '\n\nKNOWLEDGE BASE USAHA: kosong. Jawab berdasarkan kemampuan AI dan konteks percakapan.';
  // Inject data berita aktual ke prompt (AI tidak bisa baca variabel JS)
  try {
    systemPrompt += `\n\nDATA BERITA TERBARU (JSON):\n${JSON.stringify(getBerita())}`;
  } catch(e) {}
  const { apiUrl, apiKey, model } = getAIConfig();

  try {
    const res = await fetch(`${apiUrl}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userMessage },
        ],
        max_tokens: 600,
        temperature: 0.7,
        stream: false,
      }),
    });
    const data = await res.json();
    if (data.choices && data.choices[0]) {
      return data.choices[0].message.content.trim();
    }
    log('error', 'ai-service', 'No choices in response', data);
    return kbAnswer || 'Maaf, saya tidak bisa memproses pesan saat ini. Silakan coba lagi.';
  } catch (err) {
    log('error', 'ai-service', 'API request failed', { error: err.message });
    return kbAnswer || 'Maaf, layanan AI sedang tidak tersedia. Silakan coba lagi nanti.';
  }
}

module.exports = { askAI, hasAIConfig, getAIConfig };
