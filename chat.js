// ============================================================
// chat.js - Free engine for the website receptionist.
//
// POST /chat  { messages: [{ role: 'user'|'assistant', content }] }
//             -> { reply }
//             Text in, text out, through OpenRouter free models.
//             The browser turns speech into text and back, so this
//             endpoint serves both the voice and the typed chat.
//
// POST /tts   { text } -> audio/wav
//             HeyGen Voice Turbo (free) through OpenRouter.
//             If it fails, the browser falls back to its own voice.
// ============================================================

const express = require('express');
const axios = require('axios');
const { buildPrompt, SAVE_TOOL_DESCRIPTION, SAVE_TOOL_PARAMETERS } = require('./axieora-config');
const { handleSaveReviewRequest } = require('./leads');

const router = express.Router();

const OPENROUTER = 'https://openrouter.ai/api/v1';
const KEY = () => process.env.OPENROUTER_API_KEY;

// First model answers; the others are tried if it is busy or down.
const CHAT_MODELS = (process.env.CHAT_MODELS ||
  'nvidia/nemotron-3.5-lightning:free,google/gemma-4-31b-it:free,google/gemma-4-26b-a4b-it:free')
  .split(',')
  .map((m) => m.trim())
  .filter(Boolean);

const TTS_MODEL = process.env.TTS_MODEL || 'heygen/heygen-voice-1-turbo:free';
const TTS_VOICE = process.env.TTS_VOICE || 'nadine';
const TTS_SAMPLE_RATE = 44100; // HeyGen returns 16-bit mono PCM at 44.1 kHz

const MAX_MESSAGES = 40;
const MAX_CHARS = 1000;

// -------------------------------------------------------
// In-memory per-IP limit. Free models allow about 50 requests a
// day per account, so one visitor must not use them all.
// -------------------------------------------------------
function limiter(perHour) {
  const log = new Map();
  return (ip) => {
    const now = Date.now();
    const recent = (log.get(ip) || []).filter((t) => now - t < 3600000);
    if (recent.length >= perHour) {
      log.set(ip, recent);
      return false;
    }
    recent.push(now);
    log.set(ip, recent);
    if (log.size > 5000) {
      for (const [k, times] of log) if (!times.some((t) => now - t < 3600000)) log.delete(k);
    }
    return true;
  };
}
const allowChat = limiter(Number(process.env.CHAT_TURNS_PER_IP_PER_HOUR || 30));
const allowTts = limiter(Number(process.env.TTS_PER_IP_PER_HOUR || 30));

const TOOLS = [
  {
    type: 'function',
    function: { name: 'save_review_request', description: SAVE_TOOL_DESCRIPTION, parameters: SAVE_TOOL_PARAMETERS }
  }
];

function cleanHistory(messages) {
  if (!Array.isArray(messages)) return null;
  const out = messages
    .slice(-MAX_MESSAGES)
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.trim().slice(0, MAX_CHARS) }))
    .filter((m) => m.content);
  if (!out.length || out[out.length - 1].role !== 'user') return null;
  return out;
}

// Some models leak their reasoning or markdown; a voice reply needs neither.
function tidy(text) {
  return String(text || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/[*_#`]/g, '')
    .trim();
}

async function complete(messages) {
  const { data } = await axios.post(
    `${OPENROUTER}/chat/completions`,
    { models: CHAT_MODELS, messages, tools: TOOLS, max_tokens: 400, temperature: 0.4 },
    { headers: { Authorization: `Bearer ${KEY()}` }, timeout: 30000 }
  );
  if (data.error) throw new Error(data.error.message || 'model error');
  return data.choices?.[0]?.message || {};
}

router.post('/chat', async (req, res) => {
  if (!KEY()) return res.status(503).json({ error: 'The assistant is not configured yet.' });
  if (!allowChat(req.ip)) {
    return res.status(429).json({ error: 'You have reached the message limit for now. Please email the team instead.' });
  }

  const history = cleanHistory(req.body?.messages);
  if (!history) return res.status(400).json({ error: 'Send messages ending with a user message.' });

  const messages = [{ role: 'system', content: buildPrompt() }, ...history];
  const sessionId = String(req.body?.sessionId || '').slice(0, 80);

  try {
    // At most two tool rounds, then the model must answer in words.
    for (let round = 0; round < 3; round++) {
      const msg = await complete(messages);
      const calls = msg.tool_calls || [];
      if (!calls.length || round === 2) {
        const reply = tidy(msg.content);
        return res.json({ reply: reply || 'Sorry, could you say that again?' });
      }

      messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
      for (const call of calls) {
        let result;
        try {
          if (call.function?.name === 'save_review_request') {
            const args = JSON.parse(call.function.arguments || '{}');
            result = await handleSaveReviewRequest(args, sessionId);
          } else {
            result = 'Unknown tool.';
          }
        } catch (error) {
          console.error('❌ save_review_request failed:', error.message);
          result = 'Saving failed. Apologise and give the visitor the email iakifsaeed@gmail.com.';
        }
        messages.push({ role: 'tool', tool_call_id: call.id, content: result });
      }
    }
  } catch (error) {
    console.error('❌ Chat failed:', error.response?.data?.error?.message || error.message);
    res.status(502).json({ error: 'The assistant is busy right now. Please try again in a moment.' });
  }
});

// Wrap raw 16-bit mono PCM in a WAV header so every browser can play it.
function pcmToWav(pcm, sampleRate) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

router.post('/tts', async (req, res) => {
  if (!KEY()) return res.status(503).json({ error: 'Voice is not configured.' });
  if (!allowTts(req.ip)) return res.status(429).json({ error: 'Voice limit reached.' });

  const text = tidy(req.body?.text).slice(0, 600);
  if (!text) return res.status(400).json({ error: 'No text.' });

  try {
    const { data, headers } = await axios.post(
      `${OPENROUTER}/audio/speech`,
      { model: TTS_MODEL, input: text, voice: TTS_VOICE, response_format: 'pcm' },
      { headers: { Authorization: `Bearer ${KEY()}` }, responseType: 'arraybuffer', timeout: 30000 }
    );
    const type = String(headers['content-type'] || '');
    const rate = Number(/rate=(\d+)/.exec(type)?.[1]) || TTS_SAMPLE_RATE;
    const audio = type.includes('pcm') ? pcmToWav(Buffer.from(data), rate) : Buffer.from(data);
    res.set('Content-Type', type.includes('pcm') ? 'audio/wav' : type || 'audio/mpeg');
    res.set('Cache-Control', 'no-store');
    res.send(audio);
  } catch (error) {
    const detail = error.response?.data ? Buffer.from(error.response.data).toString('utf8').slice(0, 200) : error.message;
    console.error('❌ TTS failed:', detail);
    res.status(502).json({ error: 'Voice unavailable.' });
  }
});

module.exports = router;
