# 🔐 Secure Deployment Guide - Colors of Life

This guide documents the secure API key management process for the Colors of Life mobile app, implemented after the security incident on 2025-01-19.

## 📋 Table of Contents

1. [Security Incident Summary](#security-incident-summary)
2. [Secure Architecture](#secure-architecture)
3. [EAS Secrets Setup](#eas-secrets-setup)
4. [Deployment Process](#deployment-process)
5. [Key Rotation](#key-rotation)
6. [Monitoring & Maintenance](#monitoring--maintenance)
7. [Emergency Procedures](#emergency-procedures)

## 🚨 Security Incident Summary

**What Happened**: API keys were accidentally exposed in the `eas.json` file and committed to git, creating a critical security vulnerability.

**Impact**: All production API keys (OpenAI, Google, FAL.ai, Brave, Firecrawl) were exposed in version control.

**Resolution**: Implemented EAS Secrets for secure key management, revoked all exposed keys, and established secure deployment practices.

## 🏗️ Secure Architecture

### Current Secure Setup

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Mobile App    │    │   EAS Secrets    │    │   API Providers │
│                 │    │   (Encrypted)    │    │   (External)    │
│ Public keys:    │    │                  │    │                 │
│ - Supabase URL  │    │ Private keys:    │    │ - OpenAI        │
│ - Anon Key      │───▶│ - OpenAI API     │───▶│ - Google Search │
│ - Config flags  │    │ - Google API     │    │ - FAL.ai        │
│                 │    │ - FAL.ai API     │    │ - Brave Search  │
│                 │    │ - Brave API      │    │ - Firecrawl     │
│                 │    │ - Firecrawl API  │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
```

### Key Classification

**🟢 Safe for Client (Public Keys)**
- `EXPO_PUBLIC_SUPABASE_URL` - Public Supabase URL
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` - Anonymous key with RLS policies
- `EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID` - Public search engine ID
- Configuration flags (boolean values)

**🔴 Sensitive (Private Keys) - Must Use EAS Secrets**
- `OPENAI_API_KEY` - High billing risk, full API access
- `GOOGLE_SHOPPING_API_KEY` - Quota abuse risk
- `FAL_API_KEY` - AI model access, billing risk
- `BRAVE_API_KEY` - Search quota abuse
- `FIRECRAWL_API_KEY` - Web scraping quota

## 🔐 EAS Secrets Setup

### Prerequisites

1. **Install EAS CLI**:
   ```bash
   npm install -g @expo/eas-cli
   eas login
   ```

2. **Revoke Old Keys**: Follow instructions in `SECURITY_INCIDENT_RESPONSE.md`

3. **Generate New Keys**: Create new API keys from each provider

### Automated Setup

Use the provided script for easy setup:

```bash
# Make sure your .env file has the new API keys
./setup-eas-secrets.sh
```

### Manual Setup

If you prefer manual setup:

```bash
# Create secrets from your .env file values
eas secret:create --scope project --name "OPENAI_API_KEY" --value "your_new_openai_key"
eas secret:create --scope project --name "GOOGLE_SHOPPING_API_KEY" --value "your_new_google_key"
eas secret:create --scope project --name "BRAVE_API_KEY" --value "your_new_brave_key"
eas secret:create --scope project --name "FIRECRAWL_API_KEY" --value "your_new_firecrawl_key"
eas secret:create --scope project --name "FAL_API_KEY" --value "your_new_fal_key"
```

### Verify Setup

```bash
# List all project secrets
eas secret:list --scope project

# Should show all 5 secrets without exposing values
```

## 🚀 Deployment Process

### Secure eas.json Configuration

The current `eas.json` now safely references EAS Secrets:

```json
{
  "build": {
    "production": {
      "env": {
        "EXPO_PUBLIC_SUPABASE_URL": "https://jiwiclemrwjojoewmcnc.supabase.co",
        "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGci...",
        "EXPO_PUBLIC_OPENAI_API_KEY": "$OPENAI_API_KEY",
        "EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY": "$GOOGLE_SHOPPING_API_KEY",
        "EXPO_PUBLIC_BRAVE_API_KEY": "$BRAVE_API_KEY",
        "EXPO_PUBLIC_FIRECRAWL_API_KEY": "$FIRECRAWL_API_KEY",
        "FAL_API_KEY": "$FAL_API_KEY"
      }
    }
  }
}
```

### Build Commands

```bash
# Production build (App Store)
eas build --platform ios --profile production

# TestFlight build
eas build --platform ios --profile production-testflight

# Both builds now securely inject secrets at build time
```

### Deployment Checklist

Before each deployment:

- [ ] Verify all EAS secrets are set: `eas secret:list --scope project`
- [ ] Test environment validation in dev: `npm start`
- [ ] No sensitive keys in eas.json: `grep -i "sk-" eas.json` (should return nothing)
- [ ] No sensitive keys in git: `git log --oneline -p | grep -i "sk-"` (should return nothing)

## 🔄 Key Rotation

### Quarterly Rotation (Recommended)

Every 3 months, rotate all API keys:

1. **Generate New Keys**:
   - OpenAI: https://platform.openai.com/api-keys
   - Google: Google Cloud Console → Credentials
   - FAL.ai: Dashboard → API Keys
   - Brave: Brave Search API Dashboard
   - Firecrawl: Dashboard → API Keys

2. **Update EAS Secrets**:
   ```bash
   eas secret:create --scope project --name "OPENAI_API_KEY" --value "new_key" --force
   # Repeat for all keys
   ```

3. **Deploy & Test**:
   ```bash
   eas build --platform ios --profile production-testflight
   # Test in TestFlight before production
   ```

4. **Revoke Old Keys**: Only after confirming new build works

### Emergency Rotation

If a key is compromised:

1. **Immediately revoke** the compromised key at the provider
2. **Generate replacement** key
3. **Update EAS secret** with `--force` flag
4. **Emergency build** and deploy
5. **Monitor usage** for suspicious activity

## 📊 Monitoring & Maintenance

### Weekly Checks

- [ ] Review API usage in provider dashboards
- [ ] Check for unusual billing spikes
- [ ] Verify EAS secrets are still accessible
- [ ] Review app error logs for authentication failures

### Monthly Reviews

- [ ] Audit who has access to EAS project
- [ ] Review git commits for accidental key exposure
- [ ] Update this documentation if processes change
- [ ] Test key rotation process

### Monitoring Setup

1. **API Usage Alerts**:
   - OpenAI: Set billing alerts at $50, $100
   - Google: Set quota alerts at 80% usage
   - FAL.ai: Monitor credit consumption

2. **Security Scanning**:
   - Use GitGuardian or similar for secret detection
   - Regular dependency security audits

## 🚨 Emergency Procedures

### If Keys Are Exposed Again

1. **IMMEDIATE**: Revoke all exposed keys at providers
2. **URGENT**: Generate new keys and update EAS secrets
3. **PRIORITY**: Deploy new build to stop using old keys
4. **FOLLOW-UP**: Investigate how exposure occurred
5. **DOCUMENT**: Update procedures to prevent recurrence

### If EAS Secrets Are Inaccessible

1. **Verify EAS login**: `eas whoami`
2. **Check project access**: `eas project:info`
3. **Re-create secrets** if necessary
4. **Contact Expo support** if platform issues

### Build Failures Due to Missing Secrets

1. **Check secret exists**: `eas secret:list --scope project`
2. **Verify secret name** matches eas.json reference
3. **Re-create secret** if missing
4. **Check EAS build logs** for specific error details

## 📚 Additional Resources

- [EAS Secrets Documentation](https://docs.expo.dev/build-reference/variables/#using-secrets-in-environment-variables)
- [Expo Security Best Practices](https://docs.expo.dev/guides/security/)
- [React Native Security Guidelines](https://reactnative.dev/docs/security)

## 🔍 Verification Commands

```bash
# Verify no sensitive data in git
git log --oneline -p | grep -E "(sk-|AIza|fc-)" || echo "✅ No exposed keys found"

# Verify EAS secrets are set
eas secret:list --scope project

# Test environment validation
npm start  # Should show validation results in console

# Verify eas.json is clean
cat eas.json | grep -E "(sk-|AIza|fc-)" || echo "✅ eas.json is secure"
```

---

**Last Updated**: 2025-01-19
**Next Review**: 2025-02-19
**Responsible**: Development Team
**Emergency Contact**: Project Lead