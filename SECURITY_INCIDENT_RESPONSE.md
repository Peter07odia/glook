# 🚨 SECURITY INCIDENT RESPONSE - API KEY EXPOSURE

**Date**: 2025-01-19
**Severity**: CRITICAL
**Issue**: API keys exposed in git-tracked eas.json file

## IMMEDIATE ACTION REQUIRED

### 1. API Keys That Must Be REVOKED IMMEDIATELY

**OpenAI API Key (HIGHEST PRIORITY)**
- Exposed Key: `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`
- Action: Go to https://platform.openai.com/api-keys → Revoke → Generate new key
- Risk: High billing exposure, API abuse

**Google Custom Search API Key**
- Exposed Key: `AIzaSyCJtgZNVgfDfUOCtumsGSeZV-KXrQUOx8Q`
- Action: Go to Google Cloud Console → APIs & Services → Credentials → Revoke → Generate new
- Risk: Search quota abuse

**FAL.ai API Key**
- Exposed Key: `Key 8c32bf3e-68b7-4760-80fe-88e51933fc90:fa65279850b5af7864ac7d41ea1d5e8c`
- Action: Go to FAL.ai dashboard → API Keys → Revoke → Generate new
- Risk: AI model abuse, billing exposure

**Brave Search API Key**
- Exposed Key: `BSAB7DFZtoaUsW1KMmyq7Dbjo3gs_WL`
- Action: Go to Brave Search API → Revoke → Generate new
- Risk: Search quota abuse

**Firecrawl API Key**
- Exposed Key: `fc-b5e067ea9fd14e9a8326993cd6c54ea6`
- Action: Go to Firecrawl dashboard → Revoke → Generate new
- Risk: Web scraping quota abuse

### 2. Keys That Are Safe (Public/Read-only)

**Supabase Keys (SAFE - these are designed to be public)**
- `EXPO_PUBLIC_SUPABASE_URL`: Public URL, safe to expose
- `EXPO_PUBLIC_SUPABASE_ANON_KEY`: Anonymous key with RLS policies, safe for client-side

### 3. N8N Webhook URLs

**N8N Webhook URL**
- Exposed: `https://jabaranks7.app.n8n.cloud/webhook/personal-stylist`
- Action: Consider rotating webhook endpoint or adding authentication
- Risk: Unauthorized workflow execution

## REVOCATION INSTRUCTIONS

### OpenAI (IMMEDIATE)
1. Go to https://platform.openai.com/api-keys
2. Find key ending in `...OLYA`
3. Click "Revoke"
4. Generate new key
5. Update local .env file only (DO NOT commit)

### Google Cloud (IMMEDIATE)
1. Go to Google Cloud Console
2. APIs & Services → Credentials
3. Find API key `AIzaSyCJtgZNVgfDfUOCtumsGSeZV-KXrQUOx8Q`
4. Delete or restrict
5. Create new API key with same restrictions
6. Update local .env file only

### FAL.ai (IMMEDIATE)
1. Go to FAL.ai dashboard
2. Find API key starting with `8c32bf3e`
3. Revoke key
4. Generate new key
5. Update local .env file only

### Brave Search (HIGH PRIORITY)
1. Go to Brave Search API dashboard
2. Revoke key `BSAB7DFZtoaUsW1KMmyq7Dbjo3gs_WL`
3. Generate new key
4. Update local .env file only

### Firecrawl (HIGH PRIORITY)
1. Go to Firecrawl dashboard
2. Revoke key `fc-b5e067ea9fd14e9a8326993cd6c54ea6`
3. Generate new key
4. Update local .env file only

## SECURE IMPLEMENTATION PLAN

### Phase 1: Immediate (TODAY)
1. ✅ Create this incident response document
2. 🔄 Revoke all exposed keys (USER ACTION REQUIRED)
3. 🔄 Remove keys from eas.json
4. 🔄 Set up EAS Secrets

### Phase 2: Short-term (THIS WEEK)
1. 🔄 Update eas.json to use EAS Secrets
2. 🔄 Test TestFlight builds with new secure configuration
3. 🔄 Document secure deployment process

### Phase 3: Long-term (THIS MONTH)
1. 🔄 Move sensitive API calls to Supabase Edge Functions
2. 🔄 Implement proper server-side API proxy
3. 🔄 Add monitoring and alerting

## MONITORING

After key revocation, monitor for:
- Unusual API usage spikes (may indicate compromised keys being used)
- Failed authentication attempts on old keys
- Any unexpected billing charges

## PREVENTION

- Never commit API keys to version control
- Use EAS Secrets for all sensitive configuration
- Regular security audits and key rotation
- Implement principle of least privilege

---

**Status**: 🔴 ACTIVE INCIDENT - Immediate action required
**Next Review**: After all keys have been revoked and replaced