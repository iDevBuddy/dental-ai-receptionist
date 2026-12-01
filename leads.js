// ============================================================
// leads.js - Validate and store an AI Systems Review request.
//
// Where a lead goes, first match wins:
//   1. LEADS_WEBHOOK_URL  - e.g. a Google Apps Script web app that
//                           appends a row to a Google Sheet (free).
//   2. Airtable           - when AIRTABLE_API_KEY + AIRTABLE_BASE_ID are set.
//   3. Server log         - always, so nothing is lost while testing.
// ============================================================

const axios = require('axios');
const { saveReviewRequest, airtableConfigured } = require('./airtable');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clip = (v, n) => (v == null ? '' : String(v).trim().slice(0, n));
const leadsWebhookConfigured = Boolean(process.env.LEADS_WEBHOOK_URL);

async function storeLead(lead) {
  console.log('\n📝 Review request:', JSON.stringify(lead));

  if (leadsWebhookConfigured) {
    await axios.post(
      process.env.LEADS_WEBHOOK_URL,
      { ...lead, status: 'New', source: 'Website AI receptionist', createdAt: new Date().toISOString() },
      { timeout: 10000 }
    );
    return;
  }
  if (airtableConfigured) {
    await saveReviewRequest(lead);
  }
}

/**
 * Validate tool arguments from the model and store the lead.
 * Returns a sentence for the model, telling it what happened.
 */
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

  await storeLead(lead);
  return 'Saved. Tell the visitor the Axieora team will reply by email to agree a time. Do not promise a specific time.';
}

module.exports = { handleSaveReviewRequest, leadsWebhookConfigured };
