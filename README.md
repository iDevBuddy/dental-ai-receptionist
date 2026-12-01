# Axieora AI Receptionist (Ava)

Voice agent for the Axieora website. A visitor clicks **Talk to our AI** in the site header, speaks through the browser mic, and Ava:

- explains what Axieora does (services, how an engagement runs, the AI Systems Review),
- understands the visitor's process, risk, or AI-spend question,
- takes an AI Systems Review request (name, email, company, need, preferred time) and saves it to Airtable,
- attaches the call transcript to that request when the call ends.

Ava never quotes prices, timelines, ROI, or certifications, and never confirms a meeting time. The team replies by email.

> Branch note: `main` still holds the original dental-clinic demo (Sarah), which the `/work/dental` case study on the site describes. This `axieora-receptionist` branch is the Axieora version.

## Files

| File | What it does |
| --- | --- |
| `axieora-config.js` | Prompt, company knowledge, tools, voice and call limits. Edit this to change what Ava says. |
| `routes.js` | `POST /start-call` (web call token for the site) and `POST /webhook/retell` (tool calls + call_ended) |
| `airtable.js` | Saves review requests, attaches transcripts |
| `index.js` | Express server, CORS allowlist, raw body for signature checks |
| `setup.js` | Creates the Retell LLM + agent, or updates them when IDs are already in `.env` |
| `airtable-setup.js` | Creates the `Review Requests` table |
| `demo.html` | Server-side test page at `/demo` |

## Setup

```bash
npm install
cp .env.example .env          # fill RETELL_API_KEY, AIRTABLE_API_KEY, AIRTABLE_BASE_ID
npm run setup:airtable        # creates the Review Requests table
```

1. Deploy to Railway (Procfile: `node index.js`). Add every `.env` value as a Railway variable. Generate a domain.
2. Put that domain in `.env` as `SERVER_URL`, then run `npm run setup`. It writes `RETELL_LLM_ID` and `RETELL_AGENT_ID` to `.env`.
3. Add `RETELL_LLM_ID` and `RETELL_AGENT_ID` to Railway variables and redeploy.
4. On the `axieora-web` Vercel project, set `VITE_RECEPTIONIST_URL` to `SERVER_URL` and redeploy the site.

After editing `axieora-config.js`, run `npm run setup` again. With the IDs set, it updates the same agent in place.

## Safety

- `/start-call` only answers origins in `ALLOWED_ORIGINS` (plus axieora-web Vercel previews), and limits each IP to `CALLS_PER_IP_PER_HOUR` calls.
- `/webhook/retell` rejects any request without a valid Retell signature (`x-retell-signature`, HMAC of the raw body with the API key).
- Calls end after 30 s of silence and last at most 8 minutes.
- The agent id never leaves the server.
