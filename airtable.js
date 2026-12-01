// ============================================================
// airtable.js - Stores AI Systems Review requests in Airtable
//
// Table: "Review Requests" (created by: node airtable-setup.js)
// If Airtable is not configured, requests are logged to the
// server console instead, so a local run never crashes.
// ============================================================

const Airtable = require('airtable');

const TABLE = process.env.AIRTABLE_TABLE_NAME || 'Review Requests';
const configured = Boolean(process.env.AIRTABLE_API_KEY && process.env.AIRTABLE_BASE_ID);

const base = configured
  ? new Airtable({ apiKey: process.env.AIRTABLE_API_KEY }).base(process.env.AIRTABLE_BASE_ID)
  : null;

// Airtable formula strings are single-quoted; escape anything user-supplied.
function q(value) {
  return String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

// Save one review request. Returns the Airtable record id (or a local id).
async function saveReviewRequest(lead) {
  const fields = {
    Name: lead.name,
    Email: lead.email,
    Company: lead.company || '',
    Role: lead.role || '',
    Need: lead.need,
    Service: lead.serviceInterest || 'not_sure',
    Preferred_Time: lead.preferredTime || '',
    Phone: lead.phone || '',
    Call_ID: lead.callId || '',
    Status: 'New',
    Source: 'Website voice agent'
  };

  if (!configured) {
    console.log('📝 [Airtable not configured] Review request:', fields);
    return `local-${Date.now()}`;
  }

  const record = await base(TABLE).create(fields, { typecast: true });
  console.log(`✅ Review request saved: ${record.id}`);
  return record.id;
}

// After the call ends, attach the transcript to the request made on that call.
async function attachTranscript(callId, transcript, durationSec) {
  if (!configured || !callId) return false;

  const records = await base(TABLE)
    .select({ filterByFormula: `{Call_ID} = '${q(callId)}'`, maxRecords: 1 })
    .firstPage();

  if (records.length === 0) return false;

  await base(TABLE).update(records[0].id, {
    Transcript: String(transcript || '').slice(0, 90000),
    Call_Seconds: durationSec
  });
  console.log(`🧾 Transcript attached to ${records[0].id}`);
  return true;
}

module.exports = { saveReviewRequest, attachTranscript, airtableConfigured: configured };
