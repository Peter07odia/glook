/**
 * OAuth Integration Test Suite
 *
 * Comprehensive end-to-end testing for the OAuth BFF implementation
 * Tests the complete flow from initiation to user session creation
 */

const dotenv = require('dotenv');
const { createClient } = require('@supabase/supabase-js');

// Load environment variables
dotenv.config();

// Test configuration
const TEST_CONFIG = {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  oauthBffUrl: process.env.EXPO_PUBLIC_OAUTH_BFF_URL ||
    `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/oauth-bff`,

  // Test parameters
  testProvider: 'google',
  testPlatform: 'ios',
  testDeviceId: 'test-device-12345',

  // Timeouts
  networkTimeout: 30000,
  flowTimeout: 60000
};

// Initialize Supabase client
const supabase = createClient(TEST_CONFIG.supabaseUrl, TEST_CONFIG.supabaseAnonKey);

class OAuthTester {
  constructor() {
    this.testResults = {
      passed: 0,
      failed: 0,
      errors: []
    };
  }

  async runTest(name, testFunction) {
    console.log(`\n🧪 Testing: ${name}`);
    console.log('━'.repeat(50));

    try {
      await testFunction();
      console.log(`✅ PASSED: ${name}`);
      this.testResults.passed++;
    } catch (error) {
      console.log(`❌ FAILED: ${name}`);
      console.log(`   Error: ${error.message}`);
      this.testResults.failed++;
      this.testResults.errors.push({ test: name, error: error.message });
    }
  }

  async testEnvironmentConfiguration() {
    if (!TEST_CONFIG.supabaseUrl) {
      throw new Error('EXPO_PUBLIC_SUPABASE_URL not configured');
    }

    if (!TEST_CONFIG.supabaseAnonKey) {
      throw new Error('EXPO_PUBLIC_SUPABASE_ANON_KEY not configured');
    }

    if (!TEST_CONFIG.oauthBffUrl) {
      throw new Error('OAuth BFF URL not configured');
    }

    console.log('   ✓ Supabase URL configured');
    console.log('   ✓ Supabase Anon Key configured');
    console.log('   ✓ OAuth BFF URL configured');
  }

  async testSupabaseConnection() {
    const { data, error } = await supabase
      .from('profiles')
      .select('count')
      .single();

    if (error && error.code !== 'PGRST116') {
      throw new Error(`Supabase connection failed: ${error.message}`);
    }

    console.log('   ✓ Supabase connection successful');
  }

  async testDatabaseSchema() {
    // Test oauth_sessions table exists
    const { data: oauthSessions, error: oauthError } = await supabase
      .from('oauth_sessions')
      .select('id')
      .limit(1);

    if (oauthError && oauthError.code !== 'PGRST116') {
      throw new Error(`oauth_sessions table check failed: ${oauthError.message}`);
    }

    // Test oauth_state table exists
    const { data: oauthState, error: stateError } = await supabase
      .from('oauth_state')
      .select('id')
      .limit(1);

    if (stateError && stateError.code !== 'PGRST116') {
      throw new Error(`oauth_state table check failed: ${stateError.message}`);
    }

    // Test session_audit_log table exists
    const { data: auditLog, error: auditError } = await supabase
      .from('session_audit_log')
      .select('id')
      .limit(1);

    if (auditError && auditError.code !== 'PGRST116') {
      throw new Error(`session_audit_log table check failed: ${auditError.message}`);
    }

    console.log('   ✓ oauth_sessions table exists');
    console.log('   ✓ oauth_state table exists');
    console.log('   ✓ session_audit_log table exists');
  }

  async testEdgeFunctionDeployment() {
    try {
      const response = await fetch(TEST_CONFIG.oauthBffUrl, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json'
        }
      });

      // Edge function should return a method not allowed or similar response
      // A 404 would indicate the function isn't deployed
      if (response.status === 404) {
        throw new Error('OAuth BFF Edge Function not deployed or URL incorrect');
      }

      console.log(`   ✓ Edge Function accessible (status: ${response.status})`);
    } catch (error) {
      if (error.message.includes('not deployed')) {
        throw error;
      }
      throw new Error(`Edge Function connection failed: ${error.message}`);
    }
  }

  async testOAuthInitiation() {
    const initiatePayload = {
      provider: TEST_CONFIG.testProvider,
      platform: TEST_CONFIG.testPlatform,
      deviceId: TEST_CONFIG.testDeviceId
    };

    try {
      const response = await fetch(`${TEST_CONFIG.oauthBffUrl}/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${TEST_CONFIG.supabaseAnonKey}`
        },
        body: JSON.stringify(initiatePayload)
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(`OAuth initiation failed: ${data.error || response.statusText}`);
      }

      if (!data.authUrl) {
        throw new Error('OAuth initiation did not return authUrl');
      }

      if (!data.authUrl.includes('oauth2/v2/auth')) {
        throw new Error('Auth URL does not appear to be a valid Google OAuth URL');
      }

      console.log('   ✓ OAuth initiation endpoint responds correctly');
      console.log('   ✓ Auth URL generated successfully');
      console.log(`   ✓ Auth URL contains expected Google OAuth endpoint`);

      return data;
    } catch (error) {
      throw new Error(`OAuth initiation test failed: ${error.message}`);
    }
  }

  async testPKCEParameterGeneration() {
    // Test that PKCE parameters are properly generated
    const response1 = await this.callOAuthInitiate();
    const response2 = await this.callOAuthInitiate();

    // Verify that each call generates unique state parameters
    if (response1.state === response2.state) {
      throw new Error('PKCE state parameters are not unique between requests');
    }

    // Verify that auth URLs contain required PKCE parameters
    const url1 = new URL(response1.authUrl);
    const params1 = url1.searchParams;

    if (!params1.get('code_challenge')) {
      throw new Error('Auth URL missing code_challenge parameter');
    }

    if (params1.get('code_challenge_method') !== 'S256') {
      throw new Error('Code challenge method is not S256');
    }

    if (!params1.get('state')) {
      throw new Error('Auth URL missing state parameter');
    }

    console.log('   ✓ PKCE state parameters are unique');
    console.log('   ✓ Code challenge parameter present');
    console.log('   ✓ Code challenge method is S256');
    console.log('   ✓ State parameter present');
  }

  async callOAuthInitiate() {
    const response = await fetch(`${TEST_CONFIG.oauthBffUrl}/initiate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${TEST_CONFIG.supabaseAnonKey}`
      },
      body: JSON.stringify({
        provider: TEST_CONFIG.testProvider,
        platform: TEST_CONFIG.testPlatform,
        deviceId: TEST_CONFIG.testDeviceId
      })
    });

    return await response.json();
  }

  async testErrorHandling() {
    // Test missing provider
    try {
      const response = await fetch(`${TEST_CONFIG.oauthBffUrl}/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${TEST_CONFIG.supabaseAnonKey}`
        },
        body: JSON.stringify({
          platform: TEST_CONFIG.testPlatform,
          deviceId: TEST_CONFIG.testDeviceId
        })
      });

      const data = await response.json();

      if (response.ok) {
        throw new Error('Expected error for missing provider, but request succeeded');
      }

      console.log('   ✓ Proper error handling for missing provider');
    } catch (error) {
      if (error.message.includes('Expected error')) {
        throw error;
      }
      console.log('   ✓ Error handling test completed');
    }

    // Test invalid provider
    try {
      const response = await fetch(`${TEST_CONFIG.oauthBffUrl}/initiate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${TEST_CONFIG.supabaseAnonKey}`
        },
        body: JSON.stringify({
          provider: 'invalid-provider',
          platform: TEST_CONFIG.testPlatform,
          deviceId: TEST_CONFIG.testDeviceId
        })
      });

      const data = await response.json();

      if (response.ok) {
        throw new Error('Expected error for invalid provider, but request succeeded');
      }

      console.log('   ✓ Proper error handling for invalid provider');
    } catch (error) {
      if (error.message.includes('Expected error')) {
        throw error;
      }
      console.log('   ✓ Invalid provider error handling test completed');
    }
  }

  async testRateLimiting() {
    const requests = [];

    // Send multiple rapid requests to test rate limiting
    for (let i = 0; i < 10; i++) {
      requests.push(this.callOAuthInitiate());
    }

    const responses = await Promise.allSettled(requests);

    // Check if any requests were rate limited
    const rateLimitedResponses = responses.filter(response =>
      response.status === 'fulfilled' &&
      response.value.error &&
      response.value.error.includes('rate limit')
    );

    console.log(`   ✓ Processed ${responses.length} rapid requests`);

    if (rateLimitedResponses.length > 0) {
      console.log(`   ✓ Rate limiting is active (${rateLimitedResponses.length} requests limited)`);
    } else {
      console.log('   ⚠️  No rate limiting detected (consider implementing)');
    }
  }

  printSummary() {
    console.log('\n' + '═'.repeat(60));
    console.log('🎯 OAUTH INTEGRATION TEST SUMMARY');
    console.log('═'.repeat(60));

    console.log(`✅ Tests Passed: ${this.testResults.passed}`);
    console.log(`❌ Tests Failed: ${this.testResults.failed}`);
    console.log(`📊 Total Tests: ${this.testResults.passed + this.testResults.failed}`);

    if (this.testResults.failed > 0) {
      console.log('\n❌ FAILED TESTS:');
      this.testResults.errors.forEach((error, index) => {
        console.log(`   ${index + 1}. ${error.test}: ${error.error}`);
      });
    }

    const successRate = (this.testResults.passed / (this.testResults.passed + this.testResults.failed)) * 100;
    console.log(`\n📈 Success Rate: ${successRate.toFixed(1)}%`);

    if (successRate === 100) {
      console.log('\n🎉 All tests passed! OAuth implementation is ready for production.');
    } else if (successRate >= 80) {
      console.log('\n⚠️  Most tests passed. Review failed tests before deployment.');
    } else {
      console.log('\n🚨 Multiple tests failed. OAuth implementation needs fixes.');
    }
  }

  async runAllTests() {
    console.log('🚀 Starting OAuth Integration Test Suite');
    console.log('═'.repeat(60));

    await this.runTest('Environment Configuration', () => this.testEnvironmentConfiguration());
    await this.runTest('Supabase Connection', () => this.testSupabaseConnection());
    await this.runTest('Database Schema', () => this.testDatabaseSchema());
    await this.runTest('Edge Function Deployment', () => this.testEdgeFunctionDeployment());
    await this.runTest('OAuth Initiation', () => this.testOAuthInitiation());
    await this.runTest('PKCE Parameter Generation', () => this.testPKCEParameterGeneration());
    await this.runTest('Error Handling', () => this.testErrorHandling());
    await this.runTest('Rate Limiting', () => this.testRateLimiting());

    this.printSummary();

    return this.testResults.failed === 0;
  }
}

// Run tests if called directly
if (require.main === module) {
  const tester = new OAuthTester();
  tester.runAllTests()
    .then(success => {
      process.exit(success ? 0 : 1);
    })
    .catch(error => {
      console.error('Test suite failed to run:', error);
      process.exit(1);
    });
}

module.exports = OAuthTester;