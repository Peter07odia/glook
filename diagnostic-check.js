#!/usr/bin/env node

// Quick diagnostic to check environment setup
require('dotenv').config();

console.log('🔍 Environment Diagnostic Check');
console.log('================================\n');

console.log('📁 File System:');
const fs = require('fs');
console.log('  .env exists:', fs.existsSync('.env') ? '✅' : '❌');
console.log('  package.json exists:', fs.existsSync('package.json') ? '✅' : '❌');
console.log('');

console.log('🔑 Environment Variables:');
const requiredVars = [
  'EXPO_PUBLIC_SUPABASE_URL',
  'EXPO_PUBLIC_SUPABASE_ANON_KEY',
  'EXPO_PUBLIC_GOOGLE_GEMINI_API_KEY',
  'EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY',
  'EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID',
];

requiredVars.forEach(varName => {
  const value = process.env[varName];
  const status = value ? '✅' : '❌';
  const preview = value ? `${value.substring(0, 20)}...` : 'MISSING';
  console.log(`  ${varName}: ${status} ${preview}`);
});

console.log('');
console.log('📊 Summary:');
const allPresent = requiredVars.every(v => process.env[v]);
if (allPresent) {
  console.log('  ✅ All required environment variables are present!');
  console.log('  ✅ Your .env file is working correctly');
  console.log('  ✅ App should work in local development');
  console.log('');
  console.log('💡 If splash screen is stuck, try:');
  console.log('   1. npm start -- --clear (clear Metro cache)');
  console.log('   2. Check Metro logs for actual errors');
  console.log('   3. Verify AsyncStorage permissions on device/simulator');
} else {
  console.log('  ❌ Some environment variables are missing');
  console.log('  ❌ Check your .env file');
}

console.log('');
console.log('🚀 EAS Build Readiness:');
console.log('  Configure EAS Secrets: ./scripts/configure-eas-secrets.sh');
console.log('  Verify secrets: eas secret:list');
console.log('');
