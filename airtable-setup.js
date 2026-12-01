// ============================================================
// airtable-setup.js - Creates the "Review Requests" table
//
//   node airtable-setup.js
//
// Needs in .env:
//   AIRTABLE_API_KEY  (token scopes: schema.bases:write,
//                      data.records:read, data.records:write)
//   AIRTABLE_BASE_ID
// ============================================================

require('dotenv').config();
const axios = require('axios');

const BASE_ID = process.env.AIRTABLE_BASE_ID;
const API_KEY = process.env.AIRTABLE_API_KEY;
const TABLE = process.env.AIRTABLE_TABLE_NAME || 'Review Requests';

const text = (name, description) => ({ name, type: 'singleLineText', description });
const long = (name, description) => ({ name, type: 'multilineText', description });
const select = (name, choices) => ({
  name,
  type: 'singleSelect',
  options: { choices: choices.map((c) => ({ name: c })) }
});

async function main() {
  if (!API_KEY || !BASE_ID) {
    console.error('❌ Set AIRTABLE_API_KEY and AIRTABLE_BASE_ID in .env first');
    process.exit(1);
  }

  const table = {
    name: TABLE,
    description: 'AI Systems Review requests taken by the website voice agent',
    fields: [
      text('Name', 'Visitor full name'),
      { name: 'Email', type: 'email' },
      text('Company'),
      text('Role'),
      long('Need', 'What they want help with'),
      select('Service', ['automation', 'security', 'governance', 'cost', 'api', 'not_sure']),
      text('Preferred_Time'),
      { name: 'Phone', type: 'phoneNumber' },
      select('Status', ['New', 'Contacted', 'Review booked', 'Not a fit']),
      text('Source'),
      text('Call_ID', 'Retell call id, used to attach the transcript'),
      { name: 'Call_Seconds', type: 'number', options: { precision: 0 } },
      long('Transcript', 'Filled after the call ends')
    ]
  };

  try {
    await axios.post(`https://api.airtable.com/v0/meta/bases/${BASE_ID}/tables`, table, {
      headers: { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' }
    });
    console.log(`✅ Table "${TABLE}" created.`);
  } catch (error) {
    const data = error.response?.data;
    if (JSON.stringify(data || '').includes('DUPLICATE_TABLE_NAME')) {
      console.log(`ℹ️  Table "${TABLE}" already exists. Nothing to do.`);
      return;
    }
    console.error('❌ Could not create the table:', data || error.message);
    process.exit(1);
  }
}

main();
