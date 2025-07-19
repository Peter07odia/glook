#!/usr/bin/env node

// Test Enhanced Smart Search Workflow
// This script tests the new enhanced workflow with memory and scraping

const fetch = require('node-fetch');

// Configuration
const N8N_BASE_URL = process.env.N8N_BASE_URL || 'https://jabaranks7.app.n8n.cloud';
const WEBHOOK_ENDPOINT = '/webhook/enhanced-smart-search';

// Test data
const testQueries = [
  {
    name: 'Basic Fashion Search',
    payload: {
      query: 'red dress',
      userId: 'test-user-1',
      sessionId: 'test-session-1',
      searchType: 'text',
      filters: {
        colors: ['red'],
        categories: ['dresses'],
        source: 'web_only'
      },
      maxResults: 10,
      userContext: {
        preferences: {
          style: 'casual',
          budget: 'moderate'
        }
      }
    }
  },
  {
    name: 'Brand-Specific Search',
    payload: {
      query: 'nike sneakers',
      userId: 'test-user-2',
      sessionId: 'test-session-2',
      searchType: 'text',
      filters: {
        brands: ['nike'],
        categories: ['shoes'],
        source: 'web_only'
      },
      maxResults: 15,
      userContext: {
        preferences: {
          style: 'athletic',
          budget: 'high'
        }
      }
    }
  },
  {
    name: 'Color and Style Search',
    payload: {
      query: 'black formal jacket',
      userId: 'test-user-3',
      sessionId: 'test-session-3',
      searchType: 'text',
      filters: {
        colors: ['black'],
        categories: ['outerwear'],
        source: 'web_only'
      },
      maxResults: 12,
      userContext: {
        preferences: {
          style: 'formal',
          budget: 'moderate'
        }
      }
    }
  }
];

// Test function
async function testEnhancedSearch(testCase) {
  console.log(`\n🧪 Testing: ${testCase.name}`);
  console.log('📤 Payload:', JSON.stringify(testCase.payload, null, 2));
  
  try {
    const startTime = Date.now();
    const url = `${N8N_BASE_URL}${WEBHOOK_ENDPOINT}`;
    
    console.log(`🚀 Calling: ${url}`);
    
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'ColorsOfLife-EnhancedSearch-Test/1.0'
      },
      body: JSON.stringify(testCase.payload),
      timeout: 60000 // 60 second timeout
    });
    
    const endTime = Date.now();
    const duration = endTime - startTime;
    
    console.log(`⏱️ Response time: ${duration}ms`);
    console.log(`📊 Status: ${response.status} ${response.statusText}`);
    
    if (!response.ok) {
      console.error(`❌ HTTP Error: ${response.status} ${response.statusText}`);
      const errorText = await response.text();
      console.error('Error details:', errorText);
      return false;
    }
    
    const data = await response.json();
    console.log('📥 Response received');
    
    // Validate response structure
    if (!data) {
      console.error('❌ Empty response');
      return false;
    }
    
    if (!data.success) {
      console.error('❌ Search failed:', data.message);
      return false;
    }
    
    // Log results summary
    console.log('✅ Search Results Summary:');
    console.log(`   - Total Results: ${data.metadata?.totalResults || 0}`);
    console.log(`   - Scraped Results: ${data.metadata?.scrapedResults || 0}`);
    console.log(`   - Web Results: ${data.metadata?.webResults || 0}`);
    console.log(`   - Has Memory: ${data.metadata?.hasMemory || false}`);
    console.log(`   - Processing Time: ${data.metadata?.processingTime || 0}ms`);
    console.log(`   - Top Brands: ${JSON.stringify(data.metadata?.topBrands || [])}`);
    
    if (data.results && data.results.length > 0) {
      console.log('📦 Sample Results:');
      data.results.slice(0, 3).forEach((result, index) => {
        console.log(`   ${index + 1}. ${result.title}`);
        console.log(`      - Brand: ${result.brand || 'Unknown'}`);
        console.log(`      - Price: ${result.price || 'N/A'}`);
        console.log(`      - Images: ${result.images?.length || 0}`);
        console.log(`      - Score: ${result.relevanceScore || 0}`);
        console.log(`      - Source: ${result.source}`);
      });
    }
    
    // Check for enhanced features
    console.log('🔍 Enhanced Features Check:');
    console.log(`   - Memory System: ${data.userContext ? '✅' : '❌'}`);
    console.log(`   - Image Processing: ${data.metadata?.imageStats ? '✅' : '❌'}`);
    console.log(`   - Price Analysis: ${data.metadata?.priceRange ? '✅' : '❌'}`);
    console.log(`   - Brand Detection: ${data.metadata?.topBrands?.length > 0 ? '✅' : '❌'}`);
    
    return true;
    
  } catch (error) {
    console.error('❌ Test failed with error:', error.message);
    return false;
  }
}

// Run all tests
async function runAllTests() {
  console.log('🚀 Starting Enhanced Smart Search Workflow Tests');
  console.log('=' .repeat(60));
  
  let passed = 0;
  let failed = 0;
  
  for (const testCase of testQueries) {
    const success = await testEnhancedSearch(testCase);
    if (success) {
      passed++;
      console.log(`✅ ${testCase.name} - PASSED`);
    } else {
      failed++;
      console.log(`❌ ${testCase.name} - FAILED`);
    }
    
    // Wait between tests to avoid rate limiting
    if (testCase !== testQueries[testQueries.length - 1]) {
      console.log('⏳ Waiting 3 seconds before next test...');
      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }
  
  console.log('\n' + '=' .repeat(60));
  console.log('📊 Test Summary:');
  console.log(`   - Passed: ${passed}/${testQueries.length}`);
  console.log(`   - Failed: ${failed}/${testQueries.length}`);
  console.log(`   - Success Rate: ${Math.round((passed / testQueries.length) * 100)}%`);
  
  if (failed === 0) {
    console.log('🎉 All tests passed! Enhanced workflow is working correctly.');
  } else {
    console.log('⚠️ Some tests failed. Check the workflow configuration.');
  }
}

// Simple connectivity test
async function testConnectivity() {
  console.log('🔌 Testing n8n connectivity...');
  try {
    const response = await fetch(`${N8N_BASE_URL}/healthz`, {
      method: 'GET',
      timeout: 10000
    });
    
    if (response.ok) {
      console.log('✅ n8n instance is reachable');
      return true;
    } else {
      console.log('⚠️ n8n instance responded with:', response.status);
      return false;
    }
  } catch (error) {
    console.log('❌ Cannot reach n8n instance:', error.message);
    return false;
  }
}

// Main execution
async function main() {
  console.log('🧪 Enhanced Smart Search Workflow Test Suite');
  console.log(`🔗 Testing against: ${N8N_BASE_URL}`);
  console.log('');
  
  // Test connectivity first
  const isConnected = await testConnectivity();
  if (!isConnected) {
    console.log('❌ Cannot proceed without n8n connectivity');
    process.exit(1);
  }
  
  // Run the tests
  await runAllTests();
}

// Run if called directly
if (require.main === module) {
  main().catch(error => {
    console.error('💥 Test suite failed:', error);
    process.exit(1);
  });
}

module.exports = { testEnhancedSearch, runAllTests }; 