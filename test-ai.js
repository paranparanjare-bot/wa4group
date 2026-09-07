
require('dotenv').config();
const { getAIConfig } = require('./src/ai-service');
const fetch = require('node-fetch');

async function test() {
    const cfg = getAIConfig();
    const endpoint = cfg.apiUrl.replace(/\/$/, '') + (cfg.apiUrl.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions');
    const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${cfg.apiKey}` },
        body: JSON.stringify({
            model: cfg.model,
            messages: [{ role: 'user', content: 'test' }],
            max_tokens: 50,
            stream: false
        })
    });
    const text = await res.text();
    console.log("Raw text:", text.substring(0, 300));
}
test();
