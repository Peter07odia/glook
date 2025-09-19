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
  action TEXT NOT NULL, -- 'created', 'validated', 'refreshed', 'destroyed'
  ip_address INET,
  user_agent TEXT,
  success BOOLEAN NOT NULL,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add OAuth-specific fields to existing profiles table
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS
  oauth_provider TEXT,
  oauth_provider_id TEXT,
  last_login_at TIMESTAMP WITH TIME ZONE,
  login_count INTEGER DEFAULT 0,
  security_settings JSONB DEFAULT '{}';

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