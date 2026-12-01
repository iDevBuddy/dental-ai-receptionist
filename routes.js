// ============================================================
// routes.js - Website call start + Retell webhook
//
// POST /start-call      Website asks for a Retell web call token.
//                       The agent id stays on the server, so a visitor
//                       cannot point the call at a different agent.
// POST /webhook/retell  Retell sends tool calls (save_review_request)
//                       and call lifecycle events (call_ended) here.
// ============================================================

const express = require('express');
const axios = require('axios');
const { verify } = require('retell-sdk');
const { saveReviewRequest, attachTranscript } = require('./airtable');

const router = express.Router();

// -------------------------------------------------------
// Simple in-memory rate limit for /start-call.
// Every call costs Retell minutes, so one visitor (IP) gets
// a few calls per window. Resets when the server restarts.
// -------------------------------------------------------
const CALLS_PER_WINDOW = Number(process.env.CALLS_PER_IP_PER_HOUR || 5);
const WINDOW_MS = 60 * 60 * 1000;
const callLog = new Map();

function allowCall(ip) {
  const now = Date.now();
  const recent = (callLog.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= CALLS_PER_WINDOW) {
    callLog.set(ip, recent);
    return false;
  }
  recent.push(now);
  callLog.set(ip, recent);
  if (callLog.size > 5000) {
    for (const [key, times] of callLog) {
      if (!times.some((t) => now - t < WINDOW_MS)) callLog.delete(key);
    }
  }
  return true;
}

router.post('/start-call', async (req, res) => {
  if (!process.env.RETELL_API_KEY || !process.env.RETELL_AGENT_ID) {
    return res.status(503).json({ error: 'Voice agent is not configured yet.' });
  }

  if (!allowCall(req.ip)) {
    return res.status(429).json({ error: 'Too many calls from this connection. Please email the team instead.' });
  }

  try {
    const response = await axios.post(
      'https://api.retellai.com/v2/create-web-call',
      { agent_id: process.env.RETELL_AGENT_ID },
      { headers: { Authorization: `Bearer ${process.env.RETELL_API_KEY}` }, timeout: 10000 }
    );
    res.json({ accessToken: response.data.access_token, callId: response.data.call_id });
  } catch (error) {
    console.error('❌ Failed to create web call:', error.response?.data || error.message);
    res.status(502).json({ error: 'Could not start the call. Please try again.' });
  }
});

// -------------------------------------------------------
// Retell signs every webhook and tool request with the API key.
// Reject anything that is not signed, so nobody can write
// fake review requests into Airtable.
// Set VERIFY_RETELL_SIGNATURE=false only for local testing.
// -------------------------------------------------------
async function isFromRetell(req) {
  if (process.env.VERIFY_RETELL_SIGNATURE === 'false') return true;
  const signature = req.get('x-retell-signature');
  if (!signature || !req.rawBody || !process.env.RETELL_API_KEY) return false;
  try {
    return await verify(req.rawBody, process.env.RETELL_API_KEY, signature);
  } catch {
    return false;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clip = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));

async function handleSaveReviewRequest(args, callId) {
  const lead = {
    name: clip(args.name, 120),
    email: clip(args.email, 160).toLowerCase().replace(/\s+/g, ''),
    company: clip(args.company, 160),
    role: clip(args.role, 120),
    need: clip(args.need, 1500),
    serviceInterest: clip(args.service_interest, 20),
    preferredTime: clip(args.preferred_time, 200),
    phone: clip(args.phone, 40),
    callId: clip(callId, 80)
  };

  if (!lead.name || !lead.need) {
    return 'Not saved: name and what they need are both required. Ask for the missing detail.';
  }
  if (!EMAIL_RE.test(lead.email)) {
    return `Not saved: "${lead.email}" does not look like a valid email. Ask the visitor to spell it again.`;
  }

  await saveReviewRequest(lead);
  return 'Saved. Tell the visitor the Axieora team will reply by email to agree a time. Do not promise a specific time.';
}

router.post('/webhook/retell', async (req, res) => {
  if (!(await isFromRetell(req))) {
    console.warn('⛔ Rejected unsigned or invalid Retell request');
    return res.status(401).json({ error: 'invalid signature' });
  }

  const body = req.body || {};

  // ---- Tool call: Retell sends { name, args, call } (older: arguments) ----
  if (body.name) {
    const args = body.args || body.arguments || {};
    const callId = body.call?.call_id || body.call_id || '';
    console.log(`\n🔧 Tool call: ${body.name} | call ${callId}`);

    let result;
    try {
      if (body.name === 'save_review_request') {
        result = await handleSaveReviewRequest(args, callId);
      } else {
        result = 'Unknown tool. Offer the visitor the email iakifsaeed@gmail.com instead.';
      }
    } catch (error) {
      console.error(`❌ Tool ${body.name} failed:`, error.message);
      result = 'Saving failed. Apologise and give the visitor the email iakifsaeed@gmail.com.';
    }
    return res.json({ result });
  }

  // ---- Call lifecycle events ----
  if (body.event === 'call_ended') {
    const call = body.call || {};
    const durationSec = Math.round((call.duration_ms || 0) / 1000);
    console.log(`\n📊 Call ended | ${call.call_id} | ${durationSec}s`);
    try {
      await attachTranscript(call.call_id, call.transcript, durationSec);
    } catch (error) {
      console.error('❌ Could not attach transcript:', error.message);
    }
  }

  res.json({ received: true });
});

module.exports = router;
