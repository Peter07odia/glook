import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as jose from 'https://deno.land/x/jose@v4.14.4/index.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

interface OAuthInitiateRequest {
  provider: 'google' | 'apple'
  platform: 'ios' | 'android' | 'web'
  deviceId?: string
}

interface OAuthCallbackRequest {
  code: string
  state: string
  codeVerifier: string
  provider: 'google' | 'apple'
  platform: 'ios' | 'android' | 'web'
}

// PKCE utilities
function base64URLEncode(buffer: ArrayBuffer): string {
  const base64 = btoa(String.fromCharCode(...new Uint8Array(buffer)))
  return base64.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_')
}

async function generateCodeVerifier(): Promise<string> {
  const array = new Uint8Array(32)
  crypto.getRandomValues(array)
  return base64URLEncode(array.buffer)
}

async function generateCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder()
  const data = encoder.encode(verifier)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return base64URLEncode(digest)
}

// State parameter for CSRF protection
function generateSecureState(platform: string, deviceId?: string): string {
  const timestamp = Date.now().toString()
  const random = crypto.randomUUID()
  const deviceIdentifier = deviceId || 'unknown'
  return `${timestamp}.${random}.${platform}.${deviceIdentifier}`
}

function validateState(receivedState: string, storedState: string): boolean {
  if (receivedState !== storedState) return false

  const parts = receivedState.split('.')
  if (parts.length !== 4) return false

  const timestamp = parseInt(parts[0])
  const maxAge = 10 * 60 * 1000 // 10 minutes

  return (Date.now() - timestamp) <= maxAge
}

// OAuth provider configurations
const getOAuthConfig = async (provider: string) => {
  switch (provider) {
    case 'google':
      return {
        authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        clientId: Deno.env.get('GOOGLE_CLIENT_ID'),
        clientSecret: Deno.env.get('GOOGLE_CLIENT_SECRET'),
        scopes: ['openid', 'email', 'profile'],
        redirectUri: getRedirectUri(provider)
      }
    case 'apple':
      return {
        authorizationEndpoint: 'https://appleid.apple.com/auth/authorize',
        tokenEndpoint: 'https://appleid.apple.com/auth/token',
        clientId: Deno.env.get('APPLE_CLIENT_ID'),
        clientSecret: await generateAppleClientSecret(),
        scopes: ['name', 'email'],
        redirectUri: getRedirectUri(provider)
      }
    default:
      throw new Error(`Unsupported OAuth provider: ${provider}`)
  }
}

function getRedirectUri(provider: string): string {
  const baseUrl = Deno.env.get('SUPABASE_URL')
  return `${baseUrl}/functions/v1/oauth-bff/callback/${provider}`
}

async function generateAppleClientSecret(): Promise<string> {
  // Apple requires JWT client assertion for client secret
  const privateKey = Deno.env.get('APPLE_PRIVATE_KEY')
  const keyId = Deno.env.get('APPLE_KEY_ID')
  const teamId = Deno.env.get('APPLE_TEAM_ID')
  const clientId = Deno.env.get('APPLE_CLIENT_ID')

  if (!privateKey || !keyId || !teamId || !clientId) {
    throw new Error('Missing Apple OAuth configuration')
  }

  const key = await jose.importPKCS8(privateKey, 'ES256')

  const jwt = await new jose.SignJWT({
    iss: teamId,
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 300, // 5 minutes
    aud: 'https://appleid.apple.com',
    sub: clientId,
  })
    .setProtectedHeader({ alg: 'ES256', kid: keyId })
    .sign(key)

  return jwt
}

// Exchange authorization code for tokens
async function exchangeCodeForTokens(
  code: string,
  codeVerifier: string,
  provider: string
): Promise<any> {
  const config = await getOAuthConfig(provider)

  const tokenParams = new URLSearchParams({
    grant_type: 'authorization_code',
    code: code,
    redirect_uri: config.redirectUri,
    client_id: config.clientId,
    code_verifier: codeVerifier,
  })

  if (provider === 'apple') {
    tokenParams.set('client_secret', config.clientSecret)
  }

  const response = await fetch(config.tokenEndpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Accept': 'application/json',
    },
    body: tokenParams.toString(),
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`Token exchange failed: ${error}`)
  }

  return await response.json()
}

// Verify JWT ID token
async function verifyIdToken(idToken: string, provider: string): Promise<jose.JWTPayload> {
  let JWKS_URI: string
  let issuer: string
  let audience: string

  switch (provider) {
    case 'google':
      JWKS_URI = 'https://www.googleapis.com/oauth2/v3/certs'
      issuer = 'https://accounts.google.com'
      audience = Deno.env.get('GOOGLE_CLIENT_ID')!
      break
    case 'apple':
      JWKS_URI = 'https://appleid.apple.com/auth/keys'
      issuer = 'https://appleid.apple.com'
      audience = Deno.env.get('APPLE_CLIENT_ID')!
      break
    default:
      throw new Error(`Unsupported provider: ${provider}`)
  }

  const JWKS = jose.createRemoteJWKSet(new URL(JWKS_URI))

  const { payload } = await jose.jwtVerify(idToken, JWKS, {
    issuer,
    audience,
    algorithms: ['RS256'],
    maxTokenAge: '1h'
  })

  // Additional security validations
  if (!payload.sub || !payload.email) {
    throw new Error('Invalid token claims: missing required fields')
  }

  if (provider === 'google' && !payload.email_verified) {
    throw new Error('Email not verified by OAuth provider')
  }

  // Check token freshness (prevent replay attacks)
  const issuedAt = (payload.iat || 0) * 1000
  const maxAge = 5 * 60 * 1000 // 5 minutes
  if (Date.now() - issuedAt > maxAge) {
    throw new Error('Token too old - potential replay attack')
  }

  return payload
}

// Create user session
async function createUserSession(
  userPayload: jose.JWTPayload,
  provider: string,
  platform: string,
  supabase: any
): Promise<any> {
  // Create or update user in Supabase Auth
  const { data: authData, error: authError } = await supabase.auth.signInWithIdToken({
    provider: provider as any,
    token: userPayload,
  })

  if (authError) {
    throw new Error(`Supabase auth error: ${authError.message}`)
  }

  // Store OAuth session data
  const { data: sessionData, error: sessionError } = await supabase
    .from('oauth_sessions')
    .insert({
      user_id: authData.user.id,
      provider: provider,
      provider_user_id: userPayload.sub,
      platform: platform,
      session_token: authData.session?.access_token,
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
      is_active: true
    })
    .select()
    .single()

  if (sessionError) {
    console.error('Session storage error:', sessionError)
    // Don't throw - user is still authenticated
  }

  return {
    user: authData.user,
    session: authData.session,
    oauth_session: sessionData
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const url = new URL(req.url)
    const path = url.pathname

    // Initialize Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // OAuth initiation endpoint
    if (path.endsWith('/initiate') && req.method === 'POST') {
      const { provider, platform, deviceId }: OAuthInitiateRequest = await req.json()

      // Generate PKCE parameters
      const codeVerifier = await generateCodeVerifier()
      const codeChallenge = await generateCodeChallenge(codeVerifier)
      const state = generateSecureState(platform, deviceId)

      // Store state and code verifier for later validation
      const { error: stateError } = await supabase
        .from('oauth_state')
        .insert({
          state_parameter: state,
          code_verifier: codeVerifier,
          provider: provider,
          platform: platform,
          redirect_uri: getRedirectUri(provider),
          expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() // 10 minutes
        })

      if (stateError) {
        throw new Error(`Failed to store OAuth state: ${stateError.message}`)
      }

      // Build authorization URL
      const config = await getOAuthConfig(provider)
      const authUrl = new URL(config.authorizationEndpoint)
      authUrl.searchParams.set('client_id', config.clientId)
      authUrl.searchParams.set('redirect_uri', config.redirectUri)
      authUrl.searchParams.set('response_type', 'code')
      authUrl.searchParams.set('scope', config.scopes.join(' '))
      authUrl.searchParams.set('state', state)
      authUrl.searchParams.set('code_challenge', codeChallenge)
      authUrl.searchParams.set('code_challenge_method', 'S256')

      return new Response(JSON.stringify({
        authUrl: authUrl.toString(),
        state: state
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // OAuth callback endpoint
    if (path.endsWith('/callback') && req.method === 'POST') {
      const { code, state, codeVerifier, provider, platform }: OAuthCallbackRequest = await req.json()

      // Validate state parameter
      const { data: stateData, error: stateError } = await supabase
        .from('oauth_state')
        .select('*')
        .eq('state_parameter', state)
        .eq('provider', provider)
        .single()

      if (stateError || !stateData) {
        throw new Error('Invalid state parameter - CSRF protection')
      }

      if (!validateState(state, stateData.state_parameter)) {
        throw new Error('State validation failed - potential CSRF attack')
      }

      // Exchange authorization code for tokens
      const tokens = await exchangeCodeForTokens(code, codeVerifier, provider)

      if (!tokens.id_token) {
        throw new Error('No ID token received from OAuth provider')
      }

      // Verify ID token
      const userPayload = await verifyIdToken(tokens.id_token, provider)

      // Create user session
      const sessionData = await createUserSession(userPayload, provider, platform, supabase)

      // Clean up used state
      await supabase
        .from('oauth_state')
        .delete()
        .eq('state_parameter', state)

      return new Response(JSON.stringify({
        success: true,
        user: sessionData.user,
        session: sessionData.session
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Default response for unknown endpoints
    return new Response(JSON.stringify({ error: 'Endpoint not found' }), {
      status: 404,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })

  } catch (error) {
    console.error('OAuth BFF Error:', error)

    return new Response(JSON.stringify({
      error: error.message || 'Internal server error',
      success: false
    }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    })
  }
})