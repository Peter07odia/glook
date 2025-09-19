# OAuth Implementation Deployment Guide

## Overview

This guide covers the complete deployment of the BFF (Backend-for-Frontend) OAuth implementation for Colors of Life app, featuring secure PKCE flows with Google and Apple Sign-In integration.

## Prerequisites

- Supabase project with CLI access
- Google Cloud Console project
- Apple Developer Account (for Apple Sign-In)
- EAS CLI configured for Expo builds

## 1. Supabase Configuration

### 1.1 Database Setup

Run the following SQL in your Supabase SQL Editor:

```sql
-- OAuth Sessions Table
CREATE TABLE IF NOT EXISTS oauth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  session_token TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL,
  provider_user_id TEXT NOT NULL,
  access_token_encrypted TEXT,
  refresh_token_encrypted TEXT,
  expires_at TIMESTAMP WITH TIME ZONE,
  platform TEXT CHECK (platform IN ('ios', 'android', 'web')),
  device_fingerprint TEXT,
  ip_address INET,
  user_agent TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- OAuth State Management Table
CREATE TABLE IF NOT EXISTS oauth_state (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_parameter TEXT UNIQUE NOT NULL,
  code_verifier TEXT NOT NULL,
  provider TEXT NOT NULL,
  platform TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Session Audit Log
CREATE TABLE IF NOT EXISTS session_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES oauth_sessions(id),
  user_id UUID REFERENCES profiles(id),
  action TEXT NOT NULL,
  ip_address INET,
  user_agent TEXT,
  success BOOLEAN NOT NULL,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add OAuth-specific fields to existing profiles table
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS oauth_provider TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS oauth_provider_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMP WITH TIME ZONE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS login_count INTEGER DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS security_settings JSONB DEFAULT '{}';

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_oauth_sessions_user_id ON oauth_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_sessions_provider ON oauth_sessions(provider);
CREATE INDEX IF NOT EXISTS idx_oauth_sessions_active ON oauth_sessions(is_active);
CREATE INDEX IF NOT EXISTS idx_oauth_state_expires ON oauth_state(expires_at);
CREATE INDEX IF NOT EXISTS idx_session_audit_user ON session_audit_log(user_id);

-- Row Level Security
ALTER TABLE oauth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE session_audit_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Users can view their own OAuth sessions" ON oauth_sessions
  FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can insert their own OAuth sessions" ON oauth_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own OAuth sessions" ON oauth_sessions
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Service role can manage OAuth state" ON oauth_state
  FOR ALL USING (auth.role() = 'service_role');

CREATE POLICY "Service role can manage session audit" ON session_audit_log
  FOR ALL USING (auth.role() = 'service_role');
```

### 1.2 Deploy Edge Function

Deploy the OAuth BFF Edge Function:

```bash
supabase functions deploy oauth-bff
```

### 1.3 Set Edge Function Environment Variables

Configure the following secrets for the Edge Function:

```bash
# Google OAuth Configuration
supabase secrets set GOOGLE_CLIENT_ID=your_google_web_client_id
supabase secrets set GOOGLE_CLIENT_SECRET=your_google_client_secret

# Apple OAuth Configuration (if using Apple Sign-In)
supabase secrets set APPLE_CLIENT_ID=your_apple_client_id
supabase secrets set APPLE_TEAM_ID=your_apple_team_id
supabase secrets set APPLE_KEY_ID=your_apple_key_id
supabase secrets set APPLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----..."

# JWT Configuration
supabase secrets set JWT_SECRET_KEY=your_jwt_signing_secret
```

## 2. Google Cloud Console Setup

### 2.1 Create OAuth Client IDs

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Navigate to APIs & Services > Credentials
3. Create three OAuth client IDs:

#### Web Application (for OAuth BFF)
- **Application type**: Web application
- **Name**: Colors of Life OAuth BFF
- **Authorized redirect URIs**:
  - `https://your-project.supabase.co/functions/v1/oauth-bff/callback/google`

#### iOS Application
- **Application type**: iOS
- **Name**: Colors of Life iOS
- **Bundle ID**: `com.colorsoflife.mobile`

#### Android Application (if needed)
- **Application type**: Android
- **Name**: Colors of Life Android
- **Package name**: `com.colorsoflife.mobile`
- **SHA-1 certificate fingerprint**: [Your release certificate fingerprint]

### 2.2 Configure OAuth Consent Screen

1. Navigate to APIs & Services > OAuth consent screen
2. Configure the following:
   - **App name**: Colors of Life
   - **User support email**: Your support email
   - **Developer contact information**: Your email
   - **Authorized domains**: `supabase.co`, your domain
   - **Scopes**: `openid`, `email`, `profile`

## 3. Apple Developer Configuration

### 3.1 Enable Sign In with Apple

1. Go to [Apple Developer Console](https://developer.apple.com/)
2. Navigate to Certificates, Identifiers & Profiles
3. Select your App ID and enable "Sign In with Apple"
4. Configure Sign In with Apple:
   - **Primary App ID**: Your main app identifier
   - **Grouped with**: (if applicable)

### 3.2 Create Service ID

1. Create a new Services ID:
   - **Description**: Colors of Life OAuth Service
   - **Identifier**: `com.colorsoflife.mobile.service`
2. Configure Sign In with Apple for the Service ID:
   - **Primary App ID**: Your app identifier
   - **Web Domain**: Your Supabase project domain
   - **Return URLs**: `https://your-project.supabase.co/functions/v1/oauth-bff/callback/apple`

### 3.3 Generate Private Key

1. Create a new Key:
   - **Key Name**: Colors of Life Sign In with Apple Key
   - **Services**: Enable "Sign In with Apple"
   - **Primary App ID**: Your app identifier
2. Download the private key file (.p8)
3. Note the Key ID for environment configuration

## 4. Environment Configuration

### 4.1 Update .env File

```env
# OAuth BFF Configuration
EXPO_PUBLIC_OAUTH_BFF_URL=https://your-project.supabase.co/functions/v1/oauth-bff

# Google OAuth Configuration
EXPO_PUBLIC_GOOGLE_CLIENT_ID=your_google_web_client_id
EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=your_google_ios_client_id
EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID=your_google_android_client_id

# Apple OAuth Configuration
EXPO_PUBLIC_APPLE_CLIENT_ID=com.colorsoflife.mobile.service

# App Configuration
EXPO_PUBLIC_APP_SCHEME=colorsoflife
EXPO_PUBLIC_OAUTH_REDIRECT_URL_DEV=exp://localhost:8081
EXPO_PUBLIC_OAUTH_REDIRECT_URL_PROD=colorsoflife://oauth
```

### 4.2 Configure EAS Build Environment Variables

Add the following to your `eas.json`:

```json
{
  "build": {
    "production": {
      "env": {
        "EXPO_PUBLIC_OAUTH_BFF_URL": "https://your-project.supabase.co/functions/v1/oauth-bff",
        "EXPO_PUBLIC_GOOGLE_CLIENT_ID": "your_google_web_client_id",
        "EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID": "your_google_ios_client_id",
        "EXPO_PUBLIC_APPLE_CLIENT_ID": "com.colorsoflife.mobile.service",
        "EXPO_PUBLIC_APP_SCHEME": "colorsoflife"
      }
    }
  }
}
```

## 5. Testing and Validation

### 5.1 Test OAuth Flow

1. **Development Testing**:
   ```bash
   npm start
   # Test OAuth flows in Expo Go (email auth only)
   # Test OAuth flows in development build (all providers)
   ```

2. **Production Testing**:
   ```bash
   eas build --platform ios --profile production
   eas build --platform android --profile production
   ```

### 5.2 Validation Checklist

- [ ] Database tables created successfully
- [ ] Edge Function deployed and accessible
- [ ] Google OAuth redirect URIs configured correctly
- [ ] Apple Sign-In service configured
- [ ] Environment variables set in all environments
- [ ] Deep linking configured in app.json
- [ ] OAuth buttons appear in AuthScreen
- [ ] PKCE flow completes successfully
- [ ] Session creation works in Supabase
- [ ] User profile updates correctly

## 6. Security Considerations

### 6.1 Production Security Settings

1. **CORS Configuration**: Ensure Edge Function CORS is properly configured
2. **Rate Limiting**: Implement rate limiting on OAuth endpoints
3. **Token Rotation**: Implement refresh token rotation
4. **Session Management**: Regular cleanup of expired sessions
5. **Audit Logging**: Monitor authentication events

### 6.2 Environment Security

1. **Secret Management**: Use Supabase secrets for sensitive data
2. **HTTPS Only**: Ensure all OAuth redirects use HTTPS
3. **Bundle Verification**: Verify app bundle identifiers match OAuth configuration
4. **Certificate Pinning**: Consider certificate pinning for production

## 7. Monitoring and Maintenance

### 7.1 Monitoring Setup

1. **Supabase Logs**: Monitor Edge Function logs
2. **Error Tracking**: Implement error tracking for OAuth failures
3. **Analytics**: Track OAuth success/failure rates
4. **Performance**: Monitor OAuth flow completion times

### 7.2 Maintenance Tasks

1. **Token Cleanup**: Regular cleanup of expired OAuth state
2. **Session Audit**: Regular review of session audit logs
3. **Provider Updates**: Monitor OAuth provider changes
4. **Security Updates**: Regular security audits

## 8. Troubleshooting

### 8.1 Common Issues

1. **CORS Errors**: Check Edge Function CORS configuration
2. **Redirect Mismatch**: Verify redirect URIs in OAuth providers
3. **Certificate Issues**: Ensure certificates match bundle identifiers
4. **Network Timeouts**: Increase timeout values for OAuth requests

### 8.2 Debug Tools

1. **Supabase Logs**: Check Edge Function execution logs
2. **Network Inspector**: Monitor OAuth API calls
3. **Device Logs**: Check mobile app console logs
4. **Provider Console**: Check OAuth provider error logs

## 9. Deployment Commands

### Development
```bash
# Install dependencies
npm install

# Start development server
npm start

# Test on device
npm run ios
npm run android
```

### Production
```bash
# Deploy Edge Function
supabase functions deploy oauth-bff

# Build for production
eas build --platform all --profile production

# Submit to stores
eas submit --platform all
```

## Support

For issues with OAuth implementation:
1. Check Supabase Edge Function logs
2. Verify OAuth provider configuration
3. Test with minimal reproduction case
4. Check environment variable configuration

The OAuth implementation provides secure, PKCE-protected authentication with comprehensive error handling and audit logging. Follow this guide step-by-step for successful deployment.