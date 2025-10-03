# EAS Secrets Setup Guide

## Quick Setup (Automated)

Run the automated script:

```bash
cd /Users/ifyodia/colorsoflife
./scripts/configure-eas-secrets.sh
```

This will read your `.env` file and create all necessary EAS secrets.

---

## Manual Setup (If Preferred)

If you prefer to set up secrets manually, run these commands:

```bash
# Supabase (get values from your .env file)
eas secret:create --name SUPABASE_URL --value "YOUR_SUPABASE_URL" --type string
eas secret:create --name SUPABASE_ANON_KEY --value "YOUR_SUPABASE_ANON_KEY" --type string

# AI Services (get values from your .env file)
eas secret:create --name OPENAI_API_KEY --value "YOUR_OPENAI_KEY" --type string
eas secret:create --name FAL_API_KEY --value "YOUR_FAL_KEY" --type string

# Search Services
eas secret:create --name GOOGLE_SHOPPING_API_KEY --value "YOUR_GOOGLE_KEY" --type string
eas secret:create --name BRAVE_API_KEY --value "YOUR_BRAVE_KEY" --type string

# Firecrawl
eas secret:create --name FIRECRAWL_API_KEY --value "YOUR_FIRECRAWL_KEY" --type string

# Google OAuth
eas secret:create --name GOOGLE_CLIENT_ID --value "YOUR_GOOGLE_WEB_CLIENT_ID" --type string
eas secret:create --name GOOGLE_IOS_CLIENT_ID --value "YOUR_GOOGLE_IOS_CLIENT_ID" --type string
eas secret:create --name GOOGLE_ANDROID_CLIENT_ID --value "YOUR_GOOGLE_ANDROID_CLIENT_ID" --type string
```

---

## Verify Secrets

Check that all secrets are configured:

```bash
eas secret:list
```

You should see all 9 secrets listed.

---

## How EAS Secrets Work

1. **During Development**: Your app reads from `.env` file (local only, not committed to Git)
2. **During EAS Build**: EAS injects secrets from their secure vault
3. **At Runtime**: App accesses them via `process.env.EXPO_PUBLIC_*`

**Security Benefits:**
- ✅ No secrets in Git repository
- ✅ Encrypted storage in EAS
- ✅ Secrets only accessible during builds
- ✅ Team members can build without seeing actual keys

---

## Troubleshooting

### Secret not found during build
```bash
# Delete and recreate
eas secret:delete --name SUPABASE_ANON_KEY
eas secret:create --name SUPABASE_ANON_KEY --value "your-key" --type string
```

### See secret value (for debugging)
```bash
# EAS doesn't show values for security
# Check your .env file instead
cat .env | grep SUPABASE_ANON_KEY
```

### Update existing secret
```bash
# Delete old version
eas secret:delete --name OPENAI_API_KEY

# Create new version
eas secret:create --name OPENAI_API_KEY --value "new-key" --type string
```

---

## Next Steps

After configuring secrets:

1. ✅ Secrets are configured in EAS
2. ⏭️ Update `eas.json` to reference secrets (next step)
3. ⏭️ Test build: `eas build --platform ios --profile production`

