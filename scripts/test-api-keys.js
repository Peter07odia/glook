#!/usr/bin/env node

/* eslint-disable no-console */
const fs = require('fs');
const dotenv = require('dotenv');

const fetchImpl = globalThis.fetch
  ? globalThis.fetch.bind(globalThis)
  : require('node-fetch');

const ENV_FILES = ['.env', '.env.local'];
const PLACEHOLDER_PATTERNS = [
  /your_/i,
  /placeholder/i,
  /changeme/i,
  /replace/i,
  /example/i,
  /test/i,
  /xxxxx/i
];

for (const envFile of ENV_FILES) {
  if (fs.existsSync(envFile)) {
    dotenv.config({ path: envFile, override: true, quiet: true });
  }
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

function isPlaceholder(value) {
  if (!value) return true;
  return PLACEHOLDER_PATTERNS.some(pattern => pattern.test(value));
}

function maskKey(value) {
  if (!value) return '(missing)';
  const key = String(value).trim();
  if (key.length <= 8) return `${key.slice(0, 2)}...`;
  return `${key.slice(0, 6)}...${key.slice(-4)}`;
}

function listEnvVars(regex, baseline = []) {
  const discovered = Object.keys(process.env).filter(name => regex.test(name));
  return unique([...baseline, ...discovered]);
}

function extractErrorMessage(body) {
  if (!body) return 'No response body';
  if (typeof body === 'string') return body;
  if (body.error) {
    if (typeof body.error === 'string') return body.error;
    if (typeof body.error.message === 'string') return body.error.message;
  }
  if (typeof body.message === 'string') return body.message;

  try {
    return JSON.stringify(body);
  } catch {
    return 'Unparseable error payload';
  }
}

function redactSensitive(value) {
  const text = String(value || '');
  return text
    .replace(/sk-[A-Za-z0-9_-]+/g, 'sk-REDACTED')
    .replace(/AIza[A-Za-z0-9_-]+/g, 'AIzaREDACTED')
    .replace(/\bAQ\.[A-Za-z0-9._-]+\b/g, 'AQ.REDACTED')
    .replace(/\bsb_publishable_[A-Za-z0-9_-]+\b/g, 'sb_publishable_REDACTED')
    .replace(/\bsb_secret_[A-Za-z0-9_-]+\b/g, 'sb_secret_REDACTED')
    .replace(/\beyJ[A-Za-z0-9._-]+\b/g, 'eyJ_REDACTED');
}

async function safeJson(response) {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

async function validateOpenAI(envVarName, apiKey) {
  if (!apiKey) {
    return {
      provider: 'openai',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'missing',
      httpStatus: null,
      detail: 'Variable is not set'
    };
  }

  if (isPlaceholder(apiKey)) {
    return {
      provider: 'openai',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'placeholder',
      httpStatus: null,
      detail: 'Value looks like a template placeholder'
    };
  }

  try {
    const response = await fetchWithTimeout('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`
      }
    });

    const body = await safeJson(response);
    const detail = extractErrorMessage(body);

    if (response.ok) {
      return {
        provider: 'openai',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'valid',
        httpStatus: response.status,
        detail: 'Authenticated successfully'
      };
    }

    if (response.status === 401) {
      return {
        provider: 'openai',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'invalid_or_revoked',
        httpStatus: response.status,
        detail
      };
    }

    if (response.status === 429) {
      return {
        provider: 'openai',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'quota_limited',
        httpStatus: response.status,
        detail
      };
    }

    if (response.status === 403) {
      return {
        provider: 'openai',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'restricted',
        httpStatus: response.status,
        detail
      };
    }

    return {
      provider: 'openai',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'error',
      httpStatus: response.status,
      detail
    };
  } catch (error) {
    return {
      provider: 'openai',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'network_error',
      httpStatus: null,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

function classifyGoogleError(response, detail) {
  const text = String(detail || '').toLowerCase();

  if (
    response.status === 400 &&
    (text.includes('api key not valid') || text.includes('invalid api key'))
  ) {
    return 'invalid_or_revoked';
  }

  if (response.status === 403) {
    return 'restricted';
  }

  if (response.status === 429) {
    return 'quota_limited';
  }

  if (response.status === 401 && text.includes('api keys are not supported')) {
    return 'auth_type_mismatch';
  }

  return 'error';
}

function classifySupabaseError(response, detail) {
  const text = String(detail || '').toLowerCase();

  if (
    response.status === 401 &&
    (text.includes('invalid api key') ||
      text.includes('apikey') ||
      text.includes('invalid jwt') ||
      text.includes('jwt'))
  ) {
    return 'invalid_or_revoked';
  }

  if (response.status === 403) {
    return 'restricted';
  }

  if (response.status === 429) {
    return 'quota_limited';
  }

  if (response.status === 404) {
    return 'config_missing';
  }

  return 'error';
}

async function validateGemini(envVarName, apiKey) {
  if (!apiKey) {
    return {
      provider: 'google_gemini',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'missing',
      httpStatus: null,
      detail: 'Variable is not set'
    };
  }

  if (isPlaceholder(apiKey)) {
    return {
      provider: 'google_gemini',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'placeholder',
      httpStatus: null,
      detail: 'Value looks like a template placeholder'
    };
  }

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchWithTimeout(url, { method: 'GET' });
    const body = await safeJson(response);
    const detail = extractErrorMessage(body);

    if (response.ok) {
      return {
        provider: 'google_gemini',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'valid',
        httpStatus: response.status,
        detail: 'Authenticated successfully'
      };
    }

    return {
      provider: 'google_gemini',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: classifyGoogleError(response, detail),
      httpStatus: response.status,
      detail
    };
  } catch (error) {
    return {
      provider: 'google_gemini',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'network_error',
      httpStatus: null,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

async function validateGoogleCustomSearch(envVarName, apiKey, searchEngineId) {
  if (!apiKey) {
    return {
      provider: 'google_custom_search',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'missing',
      httpStatus: null,
      detail: 'Variable is not set'
    };
  }

  if (isPlaceholder(apiKey)) {
    return {
      provider: 'google_custom_search',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'placeholder',
      httpStatus: null,
      detail: 'Value looks like a template placeholder'
    };
  }

  if (!searchEngineId || isPlaceholder(searchEngineId)) {
    return {
      provider: 'google_custom_search',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'config_missing',
      httpStatus: null,
      detail: 'EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID is missing or placeholder'
    };
  }

  try {
    const params = new URLSearchParams({
      key: apiKey,
      cx: searchEngineId,
      q: 'site:example.com',
      num: '1'
    });

    const url = `https://www.googleapis.com/customsearch/v1?${params.toString()}`;
    const response = await fetchWithTimeout(url, { method: 'GET' });
    const body = await safeJson(response);
    const detail = extractErrorMessage(body);

    if (response.ok) {
      return {
        provider: 'google_custom_search',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'valid',
        httpStatus: response.status,
        detail: 'Authenticated successfully'
      };
    }

    const status = classifyGoogleError(response, detail);
    return {
      provider: 'google_custom_search',
      envVarName,
      maskedKey: maskKey(apiKey),
      status,
      httpStatus: response.status,
      detail
    };
  } catch (error) {
    return {
      provider: 'google_custom_search',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'network_error',
      httpStatus: null,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

async function validateSupabaseApiKey(envVarName, apiKey, supabaseUrl) {
  if (!apiKey) {
    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'missing',
      httpStatus: null,
      detail: 'Variable is not set'
    };
  }

  if (isPlaceholder(apiKey)) {
    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'placeholder',
      httpStatus: null,
      detail: 'Value looks like a template placeholder'
    };
  }

  if (!supabaseUrl || isPlaceholder(supabaseUrl)) {
    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'config_missing',
      httpStatus: null,
      detail: 'Supabase URL is missing or placeholder'
    };
  }

  if (!/^https:\/\//i.test(supabaseUrl)) {
    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'config_missing',
      httpStatus: null,
      detail: 'Supabase URL must start with https://'
    };
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');

  try {
    const response = await fetchWithTimeout(`${baseUrl}/rest/v1/`, {
      method: 'GET',
      headers: {
        apikey: apiKey
      }
    });
    const body = await safeJson(response);
    const detail = extractErrorMessage(body);

    if (response.ok) {
      return {
        provider: 'supabase_api',
        envVarName,
        maskedKey: maskKey(apiKey),
        status: 'valid',
        httpStatus: response.status,
        detail: 'Authenticated successfully'
      };
    }

    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: classifySupabaseError(response, detail),
      httpStatus: response.status,
      detail
    };
  } catch (error) {
    return {
      provider: 'supabase_api',
      envVarName,
      maskedKey: maskKey(apiKey),
      status: 'network_error',
      httpStatus: null,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

async function validateSupabaseAccessToken(envVarName, accessToken) {
  if (!accessToken) {
    return {
      provider: 'supabase_management',
      envVarName,
      maskedKey: maskKey(accessToken),
      status: 'missing',
      httpStatus: null,
      detail: 'Variable is not set'
    };
  }

  if (isPlaceholder(accessToken)) {
    return {
      provider: 'supabase_management',
      envVarName,
      maskedKey: maskKey(accessToken),
      status: 'placeholder',
      httpStatus: null,
      detail: 'Value looks like a template placeholder'
    };
  }

  try {
    const response = await fetchWithTimeout('https://api.supabase.com/v1/projects', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });
    const body = await safeJson(response);
    const detail = extractErrorMessage(body);

    if (response.ok) {
      return {
        provider: 'supabase_management',
        envVarName,
        maskedKey: maskKey(accessToken),
        status: 'valid',
        httpStatus: response.status,
        detail: 'Authenticated successfully'
      };
    }

    if (response.status === 401) {
      return {
        provider: 'supabase_management',
        envVarName,
        maskedKey: maskKey(accessToken),
        status: 'invalid_or_revoked',
        httpStatus: response.status,
        detail
      };
    }

    if (response.status === 403) {
      return {
        provider: 'supabase_management',
        envVarName,
        maskedKey: maskKey(accessToken),
        status: 'restricted',
        httpStatus: response.status,
        detail
      };
    }

    if (response.status === 429) {
      return {
        provider: 'supabase_management',
        envVarName,
        maskedKey: maskKey(accessToken),
        status: 'quota_limited',
        httpStatus: response.status,
        detail
      };
    }

    return {
      provider: 'supabase_management',
      envVarName,
      maskedKey: maskKey(accessToken),
      status: 'error',
      httpStatus: response.status,
      detail
    };
  } catch (error) {
    return {
      provider: 'supabase_management',
      envVarName,
      maskedKey: maskKey(accessToken),
      status: 'network_error',
      httpStatus: null,
      detail: error instanceof Error ? error.message : String(error)
    };
  }
}

function formatStatus(status) {
  switch (status) {
    case 'valid':
      return 'VALID';
    case 'invalid_or_revoked':
      return 'INVALID/REVOKED';
    case 'restricted':
      return 'RESTRICTED';
    case 'quota_limited':
      return 'QUOTA LIMITED';
    case 'config_missing':
      return 'CONFIG MISSING';
    case 'auth_type_mismatch':
      return 'AUTH TYPE MISMATCH';
    case 'placeholder':
      return 'PLACEHOLDER';
    case 'missing':
      return 'MISSING';
    case 'network_error':
      return 'NETWORK ERROR';
    default:
      return 'ERROR';
  }
}

function truncate(value, max = 120) {
  const text = redactSensitive(String(value || ''));
  if (text.length <= max) return text;
  return `${text.slice(0, max - 3)}...`;
}

function printResults(results) {
  console.log('\nAPI Key Health Check');
  console.log('====================');

  for (const result of results) {
    const http = result.httpStatus ? `HTTP ${result.httpStatus}` : 'HTTP -';
    console.log(
      `- ${result.provider} | ${result.envVarName} | ${result.maskedKey} | ${formatStatus(result.status)} | ${http}`
    );
    console.log(`  ${truncate(result.detail)}`);
  }

  const counts = results.reduce((acc, row) => {
    acc[row.status] = (acc[row.status] || 0) + 1;
    return acc;
  }, {});

  console.log('\nSummary');
  console.log('-------');
  console.log(`valid: ${counts.valid || 0}`);
  console.log(`invalid/revoked: ${counts.invalid_or_revoked || 0}`);
  console.log(`restricted: ${counts.restricted || 0}`);
  console.log(`quota_limited: ${counts.quota_limited || 0}`);
  console.log(`auth_type_mismatch: ${counts.auth_type_mismatch || 0}`);
  console.log(`missing/placeholders: ${(counts.missing || 0) + (counts.placeholder || 0)}`);
  console.log(
    `other_errors: ${(counts.error || 0) + (counts.network_error || 0) + (counts.config_missing || 0)}`
  );
}

async function main() {
  const openAIVars = listEnvVars(/OPENAI.*API_KEY/i, [
    'EXPO_PUBLIC_OPENAI_API_KEY',
    'OPENAI_API_KEY'
  ]);
  const geminiVars = listEnvVars(/(GEMINI|GOOGLE_GENAI|GOOGLE_GEMINI).*API_KEY/i, [
    'EXPO_PUBLIC_GEMINI_API_KEY',
    'EXPO_PUBLIC_GOOGLE_GENAI_API_KEY',
    'EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY',
    'GEMINI_API_KEY'
  ]);
  const googleSearchVars = listEnvVars(/GOOGLE.*(SHOPPING|SEARCH).*API_KEY/i, [
    'EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY'
  ]);
  const supabaseApiVars = listEnvVars(/SUPABASE.*(ANON|SERVICE|PUBLISHABLE|SECRET).*KEY/i, [
    'EXPO_PUBLIC_SUPABASE_ANON_KEY',
    'SUPABASE_ANON_KEY',
    'EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_SERVICE_ROLE_KEY',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_SECRET_KEY'
  ]);
  const supabaseManagementVars = listEnvVars(/SUPABASE.*(ACCESS_TOKEN|ACCESS_KEY)/i, [
    'SUPABASE_ACCESS_TOKEN',
    'SUPABASE_ACCESS_KEY'
  ]);

  const searchEngineId = process.env.EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID || '';
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '';
  const results = [];

  for (const name of openAIVars) {
    results.push(await validateOpenAI(name, process.env[name]));
  }

  for (const name of geminiVars) {
    results.push(await validateGemini(name, process.env[name]));
  }

  for (const name of googleSearchVars) {
    results.push(await validateGoogleCustomSearch(name, process.env[name], searchEngineId));
  }

  for (const name of supabaseApiVars) {
    results.push(await validateSupabaseApiKey(name, process.env[name], supabaseUrl));
  }

  for (const name of supabaseManagementVars) {
    results.push(await validateSupabaseAccessToken(name, process.env[name]));
  }

  printResults(results);

  const hasFailure = results.some(result =>
    ['invalid_or_revoked', 'error', 'network_error', 'auth_type_mismatch'].includes(result.status)
  );
  process.exitCode = hasFailure ? 1 : 0;
}

main().catch(error => {
  console.error('Fatal error running key health check:', error);
  process.exit(1);
});
