const test = require('node:test');
const assert = require('node:assert/strict');
const { getApifyCredentials, selectApifyCredentials } = require('./apify-key-pool.cjs');
const env = { APIFY_API_KEYS: 'sample-a,sample-b,sample-c', APIFY_KEY_INDEX: 'auto' };

function api(accounts) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    assert.equal(options.method, undefined, 'Selection can only issue GET requests');
    const key = options.headers.Authorization.slice(7);
    const account = accounts[key];
    calls.push({ key, endpoint: url.split('/v2/')[1] });
    if (account?.networkError) throw new Error('Untrusted error containing sample-a');
    if (!account) return { ok: false, status: 401 };
    const endpoint = url.split('/v2/')[1];
    let data;
    if (endpoint === 'users/me') data = { id: account.id, plan: { monthlyUsageCreditsUsd: account.credits ?? 5 } };
    else if (endpoint === 'users/me/limits') data = account.malformed ? {} : { limits: { maxMonthlyUsageUsd: account.limit ?? 5 }, current: { monthlyUsageUsd: account.used } };
    else if (endpoint.startsWith('actor-runs/')) {
      if (!account.hasRun) return { ok: false, status: 404 };
      data = { id: endpoint.split('/')[1] };
    } else throw new Error('Unexpected endpoint');
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
  return { fetchImpl, calls };
}

test('automatically advances past exhausted and insufficient accounts', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 5 }, 'sample-b': { id: 'b', used: 4.98 }, 'sample-c': { id: 'c', used: 1 } });
  const selected = await selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 });
  assert.equal(selected.keyIndex, 3);
  assert.equal(selected.remainingUsd, 4);
});
test('another key for an exhausted account does not supply new credit', async () => {
  const mock = api({ 'sample-a': { id: 'shared', used: 5 }, 'sample-b': { id: 'shared', used: 5 }, 'sample-c': { id: 'funded', used: 0 } });
  const selected = await selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 });
  assert.equal(selected.keyIndex, 3);
  assert.equal(mock.calls.filter(c => c.key === 'sample-b' && c.endpoint === 'users/me/limits').length, 0);
});
test('paid-plan overage allowance is not counted as included credit', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 19, credits: 19, limit: 100 }, 'sample-b': { id: 'b', used: 0 } });
  assert.equal((await selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 })).keyIndex, 2);
});
test('an explicit numeric selection never switches to another account', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 0 }, 'sample-b': { id: 'b', used: 5 } });
  await assert.rejects(selectApifyCredentials({ env: { ...env, APIFY_KEY_INDEX: '2' }, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 }), { code: 'APIFY_NO_FUNDED_KEY' });
  assert.ok(mock.calls.every(c => c.key === 'sample-b'));
});
test('invalid, unavailable and malformed keys are skipped without leaking errors', async () => {
  const mock = api({ 'sample-a': { networkError: true }, 'sample-b': { id: 'b', malformed: true }, 'sample-c': { id: 'c', used: 0 } });
  assert.equal((await selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 })).keyIndex, 3);
});
test('all unavailable or exhausted accounts stop without starting a job', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 5 } });
  await assert.rejects(selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 }), e => e.code === 'APIFY_NO_FUNDED_KEY' && !e.message.includes('sample-'));
});
test('a saved job stays on its original key after key order changes', async () => {
  const original = getApifyCredentials({ ...env, APIFY_KEY_INDEX: '2' });
  const selected = await selectApifyCredentials({ env: { APIFY_API_KEYS: 'sample-c,sample-b,sample-a' }, credentialRef: original.credentialRef, fetchImpl: () => { throw new Error('No balance check expected'); } });
  assert.equal(selected.token, 'sample-b');
});
test('missing original job credentials fail rather than restart elsewhere', async () => {
  await assert.rejects(selectApifyCredentials({ env, credentialRef: 'missing' }), /original Apify job key is missing/);
});
test('legacy runs are located with reads even when their account is exhausted', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 0 }, 'sample-b': { id: 'b', used: 5, hasRun: true } });
  const selected = await selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, runId: 'ExistingRun' });
  assert.equal(selected.keyIndex, 2);
  assert.ok(mock.calls.every(c => c.endpoint === 'actor-runs/ExistingRun'));
});
test('unconfirmed legacy runs fail without permitting another start', async () => {
  const mock = api({ 'sample-a': { id: 'a', used: 0 } });
  await assert.rejects(selectApifyCredentials({ env, fetchImpl: mock.fetchImpl, runId: 'MissingRun' }), /No new run started/);
});
test('missing mode defaults to automatic and legacy single keys still work', async () => {
  const mock = api({ 'sample-b': { id: 'b', used: 0 } });
  assert.equal((await selectApifyCredentials({ env: { APIFY_API_KEYS: 'sample-a,sample-b' }, fetchImpl: mock.fetchImpl, minimumCreditUsd: .08 })).keyIndex, 2);
  assert.equal((await selectApifyCredentials({ env: { APIFY_API_KEY: 'sample-b' }, fetchImpl: mock.fetchImpl })).token, 'sample-b');
});
test('invalid configuration and budgets are rejected', async () => {
  assert.throws(() => getApifyCredentials({ ...env, APIFY_KEY_INDEX: '4' }), /exceeds/);
  assert.throws(() => getApifyCredentials({ ...env, APIFY_KEY_INDEX: '-1' }), /positive/);
  await assert.rejects(selectApifyCredentials({ env, minimumCreditUsd: NaN }), /Invalid Apify job budget/);
  await assert.rejects(selectApifyCredentials({ env: {} }), /No Apify keys/);
});
