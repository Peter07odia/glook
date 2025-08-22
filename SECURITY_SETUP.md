# 🔐 Colors of Life - Secure Credential Management

## Overview

This document outlines the secure credential management process for the Colors of Life app after addressing critical security vulnerabilities where API keys and tokens were hardcoded in configuration files.

## ⚠️ Security Issue Resolved

**CRITICAL VULNERABILITY IDENTIFIED & FIXED:**
- Production API keys and JWT tokens were hardcoded in `.claude/mcp_config.json` and `.mcp.json`
- These files have been secured and credentials moved to environment variables

## 🛡️ Security Implementation

### Environment Variables Required

Create a `.env` file in the project root with the following variables:

```env
# MCP (Model Context Protocol) Services Configuration
# N8N MCP Server Configuration
N8N_API_URL=https://your-instance.app.n8n.cloud
N8N_API_KEY=your_n8n_jwt_token_here

# Brave Search MCP Server
BRAVE_SEARCH_API_KEY=your_brave_search_api_key_here

# Firecrawl MCP Server  
FIRECRAWL_API_KEY=your_firecrawl_api_key_here

# Supabase MCP Server
SUPABASE_PROJECT_REF=your_supabase_project_ref_here
SUPABASE_ACCESS_TOKEN=your_supabase_access_token_here

# Other app credentials (see .env.example for complete list)
EXPO_PUBLIC_SUPABASE_URL=your_supabase_url_here
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here
# ... (other required environment variables)
```

### MCP Configuration Setup

The MCP configuration files now use environment variable references:

#### `.claude/mcp_config.json` (auto-generated from template)
- Uses `${N8N_API_URL}`, `${N8N_API_KEY}`, `${BRAVE_SEARCH_API_KEY}`, `${FIRECRAWL_API_KEY}`

#### `.mcp.json` (auto-generated from template)  
- Uses `${SUPABASE_ACCESS_TOKEN}`, `${SUPABASE_PROJECT_REF}`

## 🔄 Setup Process for New Developers

1. **Copy Environment Template**:
   ```bash
   cp .env.example .env
   ```

2. **Fill in Credentials**:
   - Edit `.env` file with your actual API keys and tokens
   - Obtain credentials from respective service dashboards

3. **Copy MCP Configuration Templates**:
   ```bash
   cp .claude/mcp_config.template.json .claude/mcp_config.json
   cp .mcp.template.json .mcp.json
   ```

4. **Verify Setup**:
   - Ensure all environment variables are properly set
   - Test MCP services functionality
   - Confirm no credentials are hardcoded

## 🔐 Security Best Practices

### DO:
✅ Use environment variables for all sensitive data  
✅ Keep `.env` files out of version control  
✅ Use template files for configuration structure  
✅ Regularly rotate API keys and tokens  
✅ Use strong, unique credentials for each service  

### DON'T:
❌ Hardcode API keys in configuration files  
❌ Commit `.env` files to git  
❌ Share credentials through chat or email  
❌ Use production credentials in development  
❌ Leave default/weak credentials in place  

## 🚨 Credential Rotation Process

When rotating credentials:

1. **Update Environment Variables**:
   ```bash
   # Update your .env file with new credentials
   vim .env
   ```

2. **Restart Services**:
   ```bash
   # Restart any running processes to pick up new credentials
   ```

3. **Verify Functionality**:
   - Test all MCP services
   - Verify app authentication flows
   - Check external API integrations

## 🔍 Security Monitoring

### Regular Security Checks:
- Review git history for accidentally committed credentials
- Audit environment variable usage
- Monitor for hardcoded secrets in new code
- Validate `.gitignore` effectiveness

### Automated Security:
- Use pre-commit hooks to scan for secrets
- Implement automated security scanning in CI/CD
- Regular dependency vulnerability audits

## 📞 Emergency Response

If credentials are accidentally exposed:

1. **Immediate Actions**:
   - Rotate all exposed credentials immediately
   - Remove from git history if committed
   - Update all affected services

2. **Assessment**:
   - Determine scope of exposure
   - Check for unauthorized access
   - Document the incident

3. **Prevention**:
   - Review security processes
   - Update training and documentation
   - Implement additional safeguards

## 🔧 Technical Details

### File Structure:
```
/colorsoflife/
├── .env                              # Your actual credentials (gitignored)
├── .env.example                      # Template with placeholder values
├── .claude/
│   ├── mcp_config.json              # Auto-generated from template (gitignored)
│   └── mcp_config.template.json     # Template version (versioned)
├── .mcp.json                        # Auto-generated from template (gitignored)
└── .mcp.template.json               # Template version (versioned)
```

### Environment Variable Resolution:
MCP servers automatically substitute `${VAR_NAME}` with actual environment variable values at runtime.

---

**Last Updated**: August 22, 2025  
**Security Level**: CRITICAL - Follow all procedures strictly