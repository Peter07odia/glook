#!/usr/bin/env node

/**
 * Direct Local Virtual Try-On Test
 * Tests LocalVirtualTryOnService without edge functions or n8n dependencies
 */

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from the correct path
require('dotenv').config({ path: path.join(__dirname, '../.env') });

// Import local services
import { LocalVirtualTryOnService } from '../src/services/ai/tryon/LocalVirtualTryOnService.js';

console.log('🧪 Testing Local Virtual Try-On Service (Direct FAL.ai)');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// Test configuration
const TEST_CONFIG = {
  userId: 'test-user-local-' + Date.now(),
  avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=600&fit=crop&crop=face',
  clothingItems: [
    {
      id: 'test-dress-1',
      imageUrl: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=400&h=600&fit=crop',
      name: 'Blue Summer Dress',
      category: 'dress',
      categoryType: 'dresses'
    }
  ]
};

async function testLocalVirtualTryOn() {
  try {
    console.log('🚀 Starting Local Virtual Try-On Test...');
    console.log('');

    // Check environment configuration
    console.log('🔧 Environment Check:');
    console.log(`   Local Try-On Enabled: ${process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON}`);
    console.log(`   FAL API Key Present: ${process.env.EXPO_PUBLIC_FAL_API_KEY ? '✅ Yes' : '❌ No'}`);
    console.log('');

    // Initialize service
    console.log('🔧 Initializing LocalVirtualTryOnService...');
    const tryOnService = new LocalVirtualTryOnService();

    // Test service health
    console.log('🏥 Testing service health...');
    const isHealthy = await tryOnService.healthCheck();
    console.log(`   Service Health: ${isHealthy ? '✅ Healthy' : '❌ Unhealthy'}`);

    if (!isHealthy) {
      throw new Error('Service health check failed');
    }
    console.log('');

    // Prepare try-on request
    const tryOnRequest = {
      userId: TEST_CONFIG.userId,
      clothingItems: TEST_CONFIG.clothingItems,
      tryOnMode: 'single',
      qualityLevel: 'high',
      metadata: {
        testMode: true,
        source: 'direct-test-script'
      }
    };

    console.log('📤 Try-On Request:');
    console.log(`   User ID: ${tryOnRequest.userId}`);
    console.log(`   Clothing Items: ${tryOnRequest.clothingItems.length}`);
    console.log(`   Quality Level: ${tryOnRequest.qualityLevel}`);
    console.log(`   Mode: ${tryOnRequest.tryOnMode}`);
    console.log('');

    // Start try-on process
    console.log('🎯 Starting Virtual Try-On Process...');
    console.log('   This may take 30-60 seconds...');
    console.log('');

    const startTime = Date.now();
    const result = await tryOnService.performTryOn(tryOnRequest);
    const endTime = Date.now();
    const processingTime = (endTime - startTime) / 1000;

    console.log('📊 Try-On Results:');
    console.log(`   Success: ${result.success ? '✅' : '❌'}`);
    console.log(`   Processing Time: ${processingTime.toFixed(2)} seconds`);
    console.log(`   Message: ${result.message}`);

    if (result.success) {
      console.log(`   Try-On ID: ${result.tryOnId || 'N/A'}`);
      console.log(`   Result Image URL: ${result.resultImageUrl ? '✅ Generated' : '❌ Missing'}`);
      console.log(`   Quality Score: ${result.qualityScore || 'N/A'}`);
      console.log(`   Execution ID: ${result.executionId || 'N/A'}`);
      console.log(`   Can Generate Video: ${result.canGenerateVideo ? '✅' : '❌'}`);

      if (result.resultImageUrl) {
        console.log(`   Image URL: ${result.resultImageUrl.substring(0, 80)}...`);
      }
    } else {
      console.log(`   Error: ${result.error || 'Unknown error'}`);
    }
    console.log('');

    // Test summary
    console.log('📋 Test Summary:');
    console.log(`   ✅ Service initialization: Success`);
    console.log(`   ✅ Health check: ${isHealthy ? 'Passed' : 'Failed'}`);
    console.log(`   ${result.success ? '✅' : '❌'} Virtual try-on: ${result.success ? 'Success' : 'Failed'}`);
    console.log(`   ⏱️  Processing time: ${processingTime.toFixed(2)}s`);
    console.log('');

    if (result.success) {
      console.log('🎉 Local Virtual Try-On Service is working correctly!');
      console.log('   You can now use the virtual try-on feature in your mobile app.');
    } else {
      console.log('❌ Local Virtual Try-On Service encountered issues.');
      console.log('   Please check the error details above and verify your configuration.');
    }

  } catch (error) {
    console.error('❌ Test Failed:', error.message);
    console.error('');
    console.error('🔧 Troubleshooting Steps:');
    console.error('   1. Verify FAL_API_KEY is correct in .env file');
    console.error('   2. Check network connectivity');
    console.error('   3. Ensure EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON=true');
    console.error('   4. Verify LocalVirtualTryOnService imports are working');
    console.error('');
    console.error('Full error details:');
    console.error(error);
  }
}

// Run the test
testLocalVirtualTryOn();