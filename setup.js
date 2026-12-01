// ============================================================
// setup.js - Create or update the Axieora receptionist in Retell AI
//
//   node setup.js
//
// First run:  creates the Retell LLM (prompt + tools) and the Agent,
//             then writes RETELL_LLM_ID and RETELL_AGENT_ID into .env.
// Later runs: if RETELL_LLM_ID and RETELL_AGENT_ID are set, it UPDATES
//             them in place (use this after editing axieora-config.js).
//
// Needs in .env: RETELL_API_KEY, SERVER_URL (the deployed server URL)
// ============================================================

require('dotenv').config();
const axios = require('axios');
const fs = require('fs');
const { getRetellLLMConfig, getRetellAgentConfig } = require('./axieora-config');

const RETELL_API = 'https://api.retellai.com';

function fail(message, error) {
  console.error(`❌ ${message}`);
  if (error?.response) console.error(JSON.stringify(error.response.data, null, 2));
  else if (error) console.error(error.message);
  process.exit(1);
}

function saveEnv(key, value) {
  if (!fs.existsSync('.env')) {
    console.log(`   ⚠️  No .env file. Save this manually: ${key}=${value}`);
    return;
  }
  let env = fs.readFileSync('.env', 'utf8');
  const line = new RegExp(`^${key}=.*$`, 'm');
  env = line.test(env) ? env.replace(line, `${key}=${value}`) : `${env.trimEnd()}\n${key}=${value}\n`;
  fs.writeFileSync('.env', env);
  console.log(`   💾 ${key} saved to .env`);
}

async function main() {
  const { RETELL_API_KEY, SERVER_URL, RETELL_LLM_ID, RETELL_AGENT_ID } = process.env;

  if (!RETELL_API_KEY) fail('RETELL_API_KEY is missing (app.retellai.com → Settings → API Keys)');
  if (!SERVER_URL || SERVER_URL.includes('your-app')) fail('SERVER_URL must be your deployed server URL');

  const serverUrl = SERVER_URL.replace(/\/$/, '');
  const headers = { Authorization: `Bearer ${RETELL_API_KEY}`, 'Content-Type': 'application/json' };
  const llmConfig = getRetellLLMConfig(serverUrl);

  console.log(`\n🌐 Server URL: ${serverUrl}`);

  // ---- Update existing agent ----
  if (RETELL_LLM_ID && RETELL_AGENT_ID) {
    console.log('🔄 Updating existing LLM and agent...');
    try {
      await axios.patch(`${RETELL_API}/update-retell-llm/${RETELL_LLM_ID}`, llmConfig, { headers });
      console.log(`   ✅ LLM updated (${RETELL_LLM_ID})`);
      await axios.patch(
        `${RETELL_API}/update-agent/${RETELL_AGENT_ID}`,
        getRetellAgentConfig(RETELL_LLM_ID, serverUrl),
        { headers }
      );
      console.log(`   ✅ Agent updated (${RETELL_AGENT_ID})`);
    } catch (error) {
      fail('Update failed', error);
    }
    console.log('\n🎉 Done. The next website call uses the new prompt.\n');
    return;
  }

  // ---- First-time create ----
  console.log('📝 Creating LLM (prompt + tools)...');
  let llmId;
  try {
    const r = await axios.post(`${RETELL_API}/create-retell-llm`, llmConfig, { headers });
    llmId = r.data.llm_id;
    console.log(`   ✅ LLM ${llmId}`);
    saveEnv('RETELL_LLM_ID', llmId);
  } catch (error) {
    fail('Failed to create LLM', error);
  }

  console.log('🎙️  Creating agent (voice + call limits)...');
  try {
    const r = await axios.post(`${RETELL_API}/create-agent`, getRetellAgentConfig(llmId, serverUrl), { headers });
    console.log(`   ✅ Agent ${r.data.agent_id} (${r.data.agent_name})`);
    saveEnv('RETELL_AGENT_ID', r.data.agent_id);
  } catch (error) {
    fail('Failed to create agent', error);
  }

  console.log('\n🎉 Created. Next:');
  console.log('   1. Add RETELL_LLM_ID and RETELL_AGENT_ID to the server host variables (Railway).');
  console.log('   2. Redeploy the server.');
  console.log('   3. Set VITE_RECEPTIONIST_URL on the axieora-web Vercel project to SERVER_URL.\n');
}

main();
