# Axieora AI Receptionist (Ava)

Assistant for the Axieora website. A visitor clicks **Talk to our AI** in the site header, then talks or types, and Ava:

- explains what Axieora does (services, how an engagement runs, the AI Systems Review),
- understands the visitor's process, risk, or AI-spend question,
- takes an AI Systems Review request (name, email, company, need, preferred time) and passes it to the team.

Ava never quotes prices, timelines, ROI, or certifications, and never confirms a meeting time. The team replies by email.

> Branch note: `main` still holds the original dental-clinic demo (Sarah), which the `/work/dental` case study on the site describes.

## How it works (free engine)

1. The visitor's browser turns speech into text (Web Speech API; Chrome, Edge, Safari). Other browsers, or a blocked mic, fall back to typing.
2. `POST /chat` sends the conversation to a free OpenRouter model (`CHAT_MODELS`, first one that answers). The model can call `save_review_request`.
3. `POST /tts` turns Ava's reply into speech with HeyGen Voice Turbo (free) and returns WAV. If it fails, the browser reads the reply in its own voice.
4. Review requests go to `LEADS_WEBHOOK_URL` (a Google Sheet via `google-sheet-leads.gs`), or Airtable if configured, and are always printed in the server log.

Cost: $0. Limits: an OpenRouter free account allows about 50 free-model requests a day, and each Ava turn uses two (reply + voice). Free models can be slow (a reply plus voice took about 8 to 10 seconds in testing) and are sometimes rate-limited upstream.

The paid Retell engine (`routes.js`, `setup.js`) is still here but paused; the website no longer calls `/start-call`.

## Files

| File | What it does |
| --- | --- |
| `axieora-config.js` | Prompt, company knowledge, tools, voice and call limits. Edit this to change what Ava says. |
| `chat.js` | Free engine: `POST /chat` (OpenRouter free model + tool call) and `POST /tts` (HeyGen voice → WAV) |
| `leads.js` | Validates a review request and sends it to the Google Sheet webhook, Airtable, or the log |
| `google-sheet-leads.gs` | Paste into Google Apps Script to receive leads in a Sheet |
| `routes.js` | Paused Retell engine: `POST /start-call` and `POST /webhook/retell` |
| `airtable.js` | Saves review requests, attaches transcripts |
| `index.js` | Express server, CORS allowlist, raw body for signature checks |
| `setup.js` | Creates the Retell LLM + agent, or updates them when IDs are already in `.env` |
| `airtable-setup.js` | Creates the `Review Requests` table |
| `demo.html` | Server-side test page at `/demo` |

## Setup

```bash
npm install
cp .env.example .env          # set OPENROUTER_API_KEY, optionally LEADS_WEBHOOK_URL
npm start                     # http://localhost:3000
```

1. Deploy anywhere that runs Node 20 (Procfile: `node index.js`). Add the `.env` values as host variables.
2. On the `axieora-web` Vercel project, set `VITE_RECEPTIONIST_URL` to this server's URL and redeploy the site.

Edit `axieora-config.js` to change what Ava knows or says; restart the server and it takes effect.

## Safety

- Browsers may only call the server from origins in `ALLOWED_ORIGINS` (plus axieora-web Vercel previews).
- `/chat` and `/tts` limit each IP per hour (`CHAT_TURNS_PER_IP_PER_HOUR`, `TTS_PER_IP_PER_HOUR`), cap message length and history, and keep the key on the server.
- `/start-call` (paused Retell engine) limits each IP to `CALLS_PER_IP_PER_HOUR` calls.
- `/webhook/retell` rejects any request without a valid Retell signature (`x-retell-signature`, HMAC of the raw body with the API key).
- Calls end after 30 s of silence and last at most 8 minutes.
- The agent id never leaves the server.
