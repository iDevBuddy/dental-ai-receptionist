// ============================================================
// index.js - Axieora AI receptionist server
// Run with: node index.js
// ============================================================

require('dotenv').config();

const express = require('express');
const path = require('path');
const routes = require('./routes');
const chat = require('./chat');
const { AGENT_NAME } = require('./axieora-config');
const { airtableConfigured } = require('./airtable');
const { leadsWebhookConfigured } = require('./leads');

const app = express();

// Railway / Render sit behind a proxy; trust it so req.ip is the visitor.
app.set('trust proxy', 1);

// -------------------------------------------------------
// CORS - only the Axieora site (and local dev) may start calls.
// ALLOWED_ORIGINS is a comma-separated list.
// -------------------------------------------------------
const allowedOrigins = (process.env.ALLOWED_ORIGINS ||
  'https://www.axieora.com,https://axieora.com,http://localhost:5173,http://localhost:4173')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''))
  .filter(Boolean);

// Vercel preview deploys of axieora-web (axieora-web-*.vercel.app)
const PREVIEW_RE = /^https:\/\/axieora-web(-[a-z0-9-]+)?\.vercel\.app$/;

app.use((req, res, next) => {
  const origin = req.get('origin');
  if (origin && (allowedOrigins.includes(origin) || PREVIEW_RE.test(origin))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// Keep the raw body: Retell's signature is computed over the exact bytes.
app.use(
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf.toString('utf8');
    }
  })
);

app.use('/', chat);
app.use('/', routes);

app.get('/demo', (_req, res) => {
  res.sendFile(path.join(__dirname, 'demo.html'));
});

app.get('/', (_req, res) => {
  res.json({
    status: 'running',
    agent: `${AGENT_NAME} - Axieora AI receptionist`,
    engine: process.env.RETELL_API_KEY && process.env.RETELL_AGENT_ID ? 'retell' : 'free',
    chatConfigured: Boolean(process.env.OPENROUTER_API_KEY),
    retellConfigured: Boolean(process.env.RETELL_API_KEY && process.env.RETELL_AGENT_ID),
    leads: leadsWebhookConfigured ? 'webhook' : airtableConfigured ? 'airtable' : 'log only',
    timestamp: new Date().toISOString()
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n✅ Axieora receptionist (${AGENT_NAME}) on port ${PORT}`);
  console.log(`   Health:  http://localhost:${PORT}/`);
  console.log(`   Demo:    http://localhost:${PORT}/demo`);
  console.log(`   Webhook: http://localhost:${PORT}/webhook/retell\n`);
});
