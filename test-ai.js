
require('dotenv').config({path: '/home/server/workspace/wa4group/.env'});
const { getAIConfig } = require('./src/ai-service');
const fetch = require('node-fetch');

async function test() {
    const cfg = getAIConfig();
    const res = await fetch(`${cfg.apiUrl}/chat/completions`, {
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
