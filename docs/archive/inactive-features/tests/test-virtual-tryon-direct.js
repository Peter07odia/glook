#!/usr/bin/env node

/**
 * Test script for virtual-tryon-direct Edge Function
 * Tests the complete flow: mobile app → Edge Function → fal.ai → database
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

// Initialize Supabase client
const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);

async function testVirtualTryOnDirect() {
  console.log('🧪 Testing virtual-tryon-direct Edge Function...');

  try {
    // Test data - using sample clothing item and avatar
    const testRequest = {
      userId: 'test-user-123',
      avatarId: 'test-avatar-456', // This should be a real avatar ID from your database
      clothingItems: [
        {
          id: 'test-clothing-1',
          imageUrl: 'https://example.com/sample-shirt.jpg', // Replace with real clothing image URL
          name: 'Test Shirt',
          category: 'tops'
        }
      ],
      tryonSettings: {
        qualityLevel: 'high',
        outputFormat: 'image'
      },
      tryOnRecordId: `test-tryon-${Date.now()}`
    };

    console.log('📤 Sending request to virtual-tryon-direct...');
    console.log('Request data:', JSON.stringify(testRequest, null, 2));

    // Call the Edge Function
    const { data, error } = await supabase.functions.invoke('virtual-tryon-direct', {
      body: testRequest
    });

    if (error) {
      console.error('❌ Edge Function Error:', error);
      return;
    }

    console.log('✅ Edge Function Response:');
    console.log(JSON.stringify(data, null, 2));

    if (data.success) {
      console.log('🎉 Virtual try-on completed successfully!');
      console.log('📸 Result image URL:', data.results?.imageUrl);
      console.log('🆔 Try-on result ID:', data.tryonResultId);
    } else {
      console.log('❌ Virtual try-on failed:', data.error);
    }

  } catch (error) {
    console.error('❌ Test failed:', error.message);
  }
}

// Helper function to test with real data from database
async function testWithRealData() {
  console.log('🔍 Finding real avatar and clothing data...');

  try {
    // Get a real avatar from database
    const { data: avatars, error: avatarError } = await supabase
      .from('user_avatars')
      .select('id, user_id, avatar_url')
      .limit(1);

    if (avatarError || !avatars || avatars.length === 0) {
      console.log('⚠️ No avatars found in database. Please create an avatar first.');
      return;
    }

    const avatar = avatars[0];
    console.log('👤 Found avatar:', avatar.id);

    // Get some clothing items from wardrobe
    const { data: wardrobeItems, error: wardrobeError } = await supabase
      .from('wardrobe_items')
      .select('id, name, image_url, category')
      .not('image_url', 'is', null)
      .limit(3);

    if (wardrobeError || !wardrobeItems || wardrobeItems.length === 0) {
      console.log('⚠️ No wardrobe items found. Using test data instead.');
      await testVirtualTryOnDirect();
      return;
    }

    console.log(`👕 Found ${wardrobeItems.length} clothing items`);

    // Test with real data
    const realTestRequest = {
      userId: avatar.user_id,
      avatarId: avatar.id,
      clothingItems: wardrobeItems.slice(0, 1).map(item => ({
        id: item.id,
        imageUrl: item.image_url,
        name: item.name,
        category: item.category || 'tops'
      })),
      tryonSettings: {
        qualityLevel: 'high',
        outputFormat: 'image'
      },
      tryOnRecordId: `real-test-${Date.now()}`
    };

    console.log('📤 Testing with real data...');
    console.log('Request:', JSON.stringify(realTestRequest, null, 2));

    const { data, error } = await supabase.functions.invoke('virtual-tryon-direct', {
      body: realTestRequest
    });

    if (error) {
      console.error('❌ Real Data Test Error:', error);
      return;
    }

    console.log('✅ Real Data Test Response:');
    console.log(JSON.stringify(data, null, 2));

    if (data.success) {
      console.log('🎉 Real data test successful!');
      console.log('📸 Result image:', data.results?.imageUrl);
    }

  } catch (error) {
    console.error('❌ Real data test failed:', error.message);
  }
}

// Main execution
async function main() {
  console.log('🚀 Starting virtual try-on direct integration tests...\n');

  // Test 1: Basic connectivity test
  console.log('=== TEST 1: Basic Edge Function Connectivity ===');
  await testVirtualTryOnDirect();

  console.log('\n=== TEST 2: Real Data Integration Test ===');
  await testWithRealData();

  console.log('\n✅ Testing complete!');
  console.log('\n💡 Next steps:');
  console.log('1. If tests pass, try virtual try-on in your mobile app');
  console.log('2. Check Supabase dashboard for saved results');
  console.log('3. Monitor Edge Function logs for any issues');
}

if (require.main === module) {
  main().catch(console.error);
}

module.exports = { testVirtualTryOnDirect, testWithRealData };