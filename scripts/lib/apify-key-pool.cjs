const { createHash } = require('node:crypto');

// Server-side scripts only. Never persist the token in a run ledger or logs.
function configuredCredentials(env = process.env) {
  const keys = (env.APIFY_API_KEYS || '').split(',').map(key => key.trim()).filter(Boolean);
  if (!keys.length) {
    const legacy = (env.APIFY_API_KEY || env.APIFY_API_TOKEN || '').trim();
    if (legacy) keys.push(legacy);
  }
  const selected = env.APIFY_KEY_INDEX || 'auto';
  const credentials = [...new Set(keys)].map((token, index) => ({
    token, keyIndex: index + 1, keyCount: new Set(keys).size,
    credentialRef: createHash('sha256').update(token).digest('hex').slice(0, 20),
  }));
  if (selected === 'auto') return { credentials, automatic: true };
  if (!/^[1-9]\d*$/.test(selected)) throw new Error('APIFY_KEY_INDEX must be auto or a positive integer.');
  const index = Number(selected);
  if (credentials.length && index > credentials.length) throw new Error('APIFY_KEY_INDEX exceeds the number of configured Apify keys.');
  return { credentials, automatic: false, selectedIndex: index };
}

function getApifyCredentials(env = process.env) {
  const config = configuredCredentials(env);
  return config.credentials[(config.selectedIndex || 1) - 1] || { token: undefined, keyCount: 0 };
}

async function selectApifyCredentials({ env = process.env, fetchImpl = fetch, minimumCreditUsd = 0, credentialRef, runId } = {}) {
  const config = configuredCredentials(env);
  if (!config.credentials.length) throw new Error('No Apify keys configured.');
  if (!Number.isFinite(minimumCreditUsd) || minimumCreditUsd < 0) throw new Error('Invalid Apify job budget.');
  // Resuming/reading a paid job must use its original key, even if now exhausted.
  if (credentialRef) {
    const found = config.credentials.find(c => c.credentialRef === credentialRef);
    if (!found) throw new Error('The original Apify job key is missing. Restore it before resuming.');
    return found;
  }
  const read = async (credential, endpoint) => {
    const response = await fetchImpl(`https://api.apify.com/v2/${endpoint}`, {
      headers: { Authorization: `Bearer ${credential.token}` }, signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) { const error = new Error(`Apify credential check HTTP ${response.status}`); error.status = response.status; throw error; }
    return (await response.json()).data;
  };
  // Old ledgers predate credential references. Probe only with GET; never restart.
  if (runId) {
    if (!/^[A-Za-z0-9]+$/.test(runId)) throw new Error('Invalid Apify run ID.');
    for (const credential of config.credentials) {
      try { await read(credential, `actor-runs/${runId}`); return credential; }
      catch (error) { if (![401, 403, 404].includes(error.status)) throw new Error('Cannot confirm the original Apify run account. No new run started.'); }
    }
    throw new Error('No configured key can access the existing Apify run. No new run started.');
  }
  const candidates = config.automatic ? config.credentials : [config.credentials[config.selectedIndex - 1]];
  const checkedAccounts = new Set();
  const checks = [];
  for (const credential of candidates) {
    try {
      const user = await read(credential, 'users/me');
      if (!user?.id) throw new Error('Account identity unavailable');
      if (checkedAccounts.has(user.id)) { checks.push({ keyIndex: credential.keyIndex, reason: 'shared-account' }); continue; }
      const limits = await read(credential, 'users/me/limits');
      const spendingLimit = limits?.limits?.maxMonthlyUsageUsd, used = limits?.current?.monthlyUsageUsd;
      const credits = user.plan?.monthlyUsageCreditsUsd;
      if (![spendingLimit, used, credits].every(n => Number.isFinite(n) && n >= 0)) throw new Error('Account balance unavailable');
      // A paid plan may allow overages. Selection must not treat those as credit.
      const limit = Math.min(spendingLimit, credits);
      checkedAccounts.add(user.id);
      const remainingUsd = Math.max(0, limit - used);
      if (remainingUsd > 0 && remainingUsd + 1e-9 >= minimumCreditUsd) return { ...credential, remainingUsd, checks };
      checks.push({ keyIndex: credential.keyIndex, reason: 'insufficient-credit' });
    } catch { checks.push({ keyIndex: credential.keyIndex, reason: 'unavailable' }); }
  }
  const error = new Error('No configured Apify account has enough confirmed credit for this job.');
  error.code = 'APIFY_NO_FUNDED_KEY';
  error.checks = checks;
  throw error;
}

module.exports = { getApifyCredentials, selectApifyCredentials };
