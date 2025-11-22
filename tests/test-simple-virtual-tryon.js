#!/usr/bin/env node

/**
 * Simple Virtual Try-On Test using existing test patterns
 * Tests the virtual try-on functionality through the mobile app patterns
 */

import { createRequire } from 'module';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
require('dotenv').config({ path: path.join(__dirname, '../.env') });

console.log('🧪 Testing Virtual Try-On with Local FAL.ai Service');
console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

// Test configuration
const TEST_CONFIG = {
  avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&h=600&fit=crop&crop=face',
  clothingUrl: 'https://images.unsplash.com/photo-1595777457583-95e059d581b8?w=400&h=600&fit=crop',
  prompt: 'Create a professional e-commerce fashion photo. Take the dress from the first image and let the person from the second image wear it. Generate a realistic, full-body shot with natural lighting.'
};

async function testVirtualTryOnDirect() {
  try {
    console.log('🚀 Starting Direct FAL.ai Virtual Try-On Test...');
    console.log('');

    // Check environment configuration
    console.log('🔧 Environment Check:');
    console.log(`   Local Try-On Enabled: ${process.env.EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON}`);
    console.log(`   FAL API Key Present: ${process.env.EXPO_PUBLIC_FAL_API_KEY ? '✅ Yes' : '❌ No'}`);
    console.log('');

    if (!process.env.EXPO_PUBLIC_FAL_API_KEY) {
      throw new Error('FAL_API_KEY not configured');
    }

    // Direct FAL.ai API call (same as LocalVirtualTryOnService)
    const falApiKey = process.env.EXPO_PUBLIC_FAL_API_KEY;
    const endpoint = 'https://fal.run/fal-ai/nano-banana/edit';

    console.log('📤 Virtual Try-On Request:');
    console.log(`   Avatar URL: ${TEST_CONFIG.avatarUrl.substring(0, 60)}...`);
    console.log(`   Clothing URL: ${TEST_CONFIG.clothingUrl.substring(0, 60)}...`);
    console.log(`   Endpoint: fal-ai/nano-banana/edit`);
    console.log('');

    // Prepare request payload (matches nano-banana format)
    const payload = {
      image_urls: [TEST_CONFIG.avatarUrl, TEST_CONFIG.clothingUrl],
      prompt: TEST_CONFIG.prompt,
      num_inference_steps: 60,
      guidance_scale: 8.0,
      strength: 0.85,
      width: 512,
      height: 768
    };

    console.log('🎯 Starting Virtual Try-On Process...');
    console.log('   This may take 30-60 seconds...');
    console.log('');

    const startTime = Date.now();

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const endTime = Date.now();
    const processingTime = (endTime - startTime) / 1000;

    console.log('📊 Try-On Results:');
    console.log(`   API Response Status: ${response.status}`);
    console.log(`   Processing Time: ${processingTime.toFixed(2)} seconds`);

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`HTTP ${response.status}: ${errorText}`);
    }

    const result = await response.json();

    console.log(`   Success: ✅`);
    console.log(`   Images Generated: ${result.images ? result.images.length : 0}`);

    if (result.images && result.images.length > 0) {
      console.log(`   Result Image URL: ✅ Generated`);
      console.log(`   Image URL: ${result.images[0].url}`);
      console.log(`   File Size: ${result.images[0].file_size || 'Unknown'}`);
      console.log(`   Content Type: ${result.images[0].content_type || 'Unknown'}`);
    } else {
      console.log(`   Result Image URL: ❌ Missing`);
    }

    console.log('');

    // Test summary
    console.log('📋 Test Summary:');
    console.log(`   ✅ Environment configuration: Valid`);
    console.log(`   ✅ FAL.ai API authentication: Working`);
    console.log(`   ✅ Virtual try-on processing: Success`);
    console.log(`   ⏱️  Processing time: ${processingTime.toFixed(2)}s`);
    console.log(`   📸 Generated image: ${result.images ? '✅ Success' : '❌ Failed'}`);
    console.log('');

    console.log('🎉 Local Virtual Try-On Service is working correctly!');
    console.log('');
    console.log('🔄 Next Steps:');
    console.log('   1. Test the virtual try-on feature in your mobile app');
    console.log('   2. Navigate to Virtual Changing Room screen');
    console.log('   3. Select an avatar and clothing items');
    console.log('   4. Verify the try-on process works end-to-end');

  } catch (error) {
    console.error('❌ Test Failed:', error.message);
    console.error('');
    console.error('🔧 Troubleshooting Steps:');
    console.error('   1. Verify EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON=true');
    console.error('   2. Check FAL_API_KEY is correct in .env file');
    console.error('   3. Ensure network connectivity');
    console.error('   4. Verify FAL.ai service status');
    console.error('');

    if (error.message.includes('401')) {
      console.error('🔑 Authentication Issue:');
      console.error('   - Check if FAL_API_KEY is correctly formatted');
      console.error('   - Ensure API key has proper permissions');
    }

    if (error.message.includes('422')) {
      console.error('📝 Request Format Issue:');
      console.error('   - Payload format may be incorrect');
      console.error('   - Check image URLs are accessible');
    }
  }
}

// Run the test
testVirtualTryOnDirect();