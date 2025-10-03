#!/usr/bin/env node

/**
 * Debug script for virtual-tryon-direct Edge Function
 * Tests with minimal data to isolate the issue
 */

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

// Initialize Supabase client
const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);

async function debugEdgeFunction() {
  console.log('🐛 Debugging virtual-tryon-direct Edge Function...');

  try {
    // First, let's find a real avatar from the database
    console.log('🔍 Finding real avatar data...');
    const { data: avatars, error: avatarError } = await supabase
      .from('user_avatars')
      .select('id, user_id, avatar_url, original_image_url')
      .not('avatar_url', 'is', null)
      .limit(1);

    if (avatarError) {
      console.error('❌ Error fetching avatars:', avatarError);
      return;
    }

    if (!avatars || avatars.length === 0) {
      console.log('⚠️ No avatars found in database');
      return;
    }

    const avatar = avatars[0];
    console.log('👤 Found avatar:', {
      id: avatar.id,
      userId: avatar.user_id,
      hasAvatarUrl: !!avatar.avatar_url,
      hasOriginalUrl: !!avatar.original_image_url
    });

    // Test with minimal valid data
    const testRequest = {
      userId: avatar.user_id,
      avatarId: avatar.id,
      avatarUrl: avatar.avatar_url || avatar.original_image_url,
      clothingItems: [
        {
          id: 'test-item-1',
          imageUrl: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=500',
          name: 'Test Shirt',
          category: 'tops'
        }
      ],
      tryonSettings: {
        qualityLevel: 'high',
        outputFormat: 'image'
      },
      tryOnRecordId: '550e8400-e29b-41d4-a716-446655440000'  // Use proper UUID format
    };

    console.log('📤 Calling virtual-tryon-direct with minimal test data...');
    console.log('Request:', JSON.stringify(testRequest, null, 2));

    const response = await fetch(`${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/virtual-tryon-direct`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
        'apikey': process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(testRequest)
    });

    console.log('📊 Response Status:', response.status, response.statusText);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ Edge Function Error Response:', errorText);
      return;
    }

    const data = await response.json();
    console.log('✅ Success! Edge Function Response:');
    console.log(JSON.stringify(data, null, 2));

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

// Test FAL API connectivity separately
async function testFalApiDirectly() {
  console.log('\n🧪 Testing fal.ai API directly...');

  const falApiKey = process.env.FAL_API_KEY;
  if (!falApiKey) {
    console.error('❌ FAL_API_KEY not found in environment');
    return;
  }

  try {
    const response = await fetch('https://fal.run/fal-ai/nano-banana/edit', {
      method: 'POST',
      headers: {
        'Authorization': `Key ${falApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        image_urls: [
          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300',
          'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?w=300'
        ],
        prompt: 'make a photo of the model trying on those items, Ensure the model\'s face and features remain completely unchanged.',
        num_images: 1,
        output_format: 'png',
        guidance_scale: 7.5,
        inference_steps: 50,
        seed: 42
      })
    });

    console.log('📊 fal.ai Response Status:', response.status);

    if (!response.ok) {
      const errorText = await response.text();
      console.error('❌ fal.ai Error:', errorText);
      return;
    }

    const result = await response.json();
    console.log('✅ fal.ai API working! Response keys:', Object.keys(result));

    if (result.images && result.images.length > 0) {
      console.log('🖼️ Generated image URL:', result.images[0].url || result.images[0]);
    }

  } catch (error) {
    console.error('❌ fal.ai test failed:', error.message);
  }
}

async function main() {
  console.log('🚀 Starting Edge Function Debug Session...\n');

  // Test 1: Check fal.ai API directly
  await testFalApiDirectly();

  // Test 2: Test Edge Function with real data
  console.log('\n' + '='.repeat(50));
  await debugEdgeFunction();

  console.log('\n🏁 Debug session complete!');
}

if (require.main === module) {
  main().catch(console.error);
}