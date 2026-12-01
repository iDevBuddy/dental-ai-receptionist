// Google Apps Script: receives review requests from the Axieora receptionist
// and appends them to the active Google Sheet. Free, no API key.
//
// 1. Create a Google Sheet. Extensions -> Apps Script. Paste this file.
// 2. Deploy -> New deployment -> Web app. Execute as: Me. Who has access: Anyone.
// 3. Copy the web app URL into LEADS_WEBHOOK_URL on the server.

const COLUMNS = ['createdAt', 'name', 'email', 'company', 'role', 'need', 'serviceInterest', 'preferredTime', 'phone', 'callId', 'status', 'source'];

function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
  if (sheet.getLastRow() === 0) sheet.appendRow(COLUMNS);
  const lead = JSON.parse(e.postData.contents || '{}');
  // Prefix "=" "+" "-" "@" so a visitor cannot inject a spreadsheet formula.
  const safe = (v) => {
    const s = v == null ? '' : String(v).slice(0, 2000);
    return /^[=+\-@]/.test(s) ? "'" + s : s;
  };
  sheet.appendRow(COLUMNS.map((c) => safe(lead[c])));
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
