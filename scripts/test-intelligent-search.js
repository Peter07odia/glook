#!/usr/bin/env node

/**
 * Test script for the intelligent fashion search system
 * Tests the new GPT-4 powered search with affiliate product integration
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const n8nUrl = process.env.EXPO_PUBLIC_N8N_BASE_URL || 'https://jabaranks7.app.n8n.cloud';

if (!supabaseUrl || !supabaseKey) {
  console.error('❌ Missing Supabase configuration. Please check your environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function testIntelligentSearch() {
  console.log('🧠 Testing Intelligent Fashion Search System');
  console.log('='.repeat(50));

  // Test queries with different complexity levels
  const testQueries = [
    {
      query: 'black dress for party',
      description: 'Specific color and occasion',
      expectedElements: ['color: black', 'category: dresses', 'occasion: party']
    },
    {
      query: 'casual summer tops under $50',
      description: 'Style, season, category, and price constraint',
      expectedElements: ['style: casual', 'season: summer', 'category: tops', 'price: under $50']
    },
    {
      query: 'Nike running shoes',
      description: 'Brand and category specific',
      expectedElements: ['brand: Nike', 'category: shoes', 'subcategory: running']
    },
    {
      query: 'formal office wear',
      description: 'Style and occasion',
      expectedElements: ['style: formal', 'occasion: office/work']
    },
    {
      query: 'vintage leather jacket',
      description: 'Style and material',
      expectedElements: ['style: vintage', 'material: leather', 'category: jackets']
    }
  ];

  console.log(`📋 Running ${testQueries.length} test queries...\n`);

  for (let i = 0; i < testQueries.length; i++) {
    const test = testQueries[i];
    console.log(`\n🔍 Test ${i + 1}: ${test.description}`);
    console.log(`Query: "${test.query}"`);
    console.log(`Expected: ${test.expectedElements.join(', ')}`);
    console.log('-'.repeat(40));

    try {
      const startTime = Date.now();
      
      // Call the intelligent search endpoint
      const response = await fetch(`${n8nUrl}/webhook/intelligent-search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'ColorsOfLife-TestScript/1.0'
        },
        body: JSON.stringify({
          query: test.query,
          userId: 'test-user-123',
          sessionId: `test-session-${Date.now()}`,
          searchType: 'intelligent',
          maxResults: 10,
          userContext: {
            preferences: {
              categories: ['dresses', 'tops'],
              colors: ['black', 'blue'],
              priceRange: { min: 20, max: 100 }
            },
            searchHistory: [
              { query: 'summer dresses', timestamp: new Date(Date.now() - 86400000).toISOString() }
            ]
          },
          timestamp: new Date().toISOString()
        })
      });

      const responseTime = Date.now() - startTime;

      if (!response.ok) {
        console.log(`❌ HTTP Error: ${response.status} ${response.statusText}`);
        continue;
      }

      const data = await response.json();
      
      console.log(`✅ Response received in ${responseTime}ms`);
      console.log(`📊 Results: ${data.results?.length || 0} items found`);
      
      if (data.query) {
        console.log(`🎯 Parsed Intent:`);
        console.log(`   - Original: "${data.query.original}"`);
        console.log(`   - Optimized: "${data.query.optimized || 'N/A'}"`);
        console.log(`   - Category: ${data.query.category || 'N/A'}`);
        console.log(`   - Colors: ${data.query.colors?.join(', ') || 'N/A'}`);
        console.log(`   - Style: ${data.query.style || 'N/A'}`);
        console.log(`   - Confidence: ${data.query.intent || 'N/A'}`);
      }

      if (data.metadata) {
        console.log(`📈 Metadata:`);
        console.log(`   - Processing Time: ${data.metadata.processingTime || responseTime}ms`);
        console.log(`   - AI Confidence: ${data.metadata.aiConfidence || 'N/A'}`);
        console.log(`   - Sources: ${data.metadata.sources?.join(', ') || 'N/A'}`);
        console.log(`   - Top Brands: ${data.metadata.topBrands?.join(', ') || 'N/A'}`);
        if (data.metadata.priceRange) {
          console.log(`   - Price Range: $${data.metadata.priceRange.min} - $${data.metadata.priceRange.max} (avg: $${data.metadata.priceRange.average})`);
        }
      }

      // Show sample results
      if (data.results && data.results.length > 0) {
        console.log(`🛍️ Sample Results:`);
        data.results.slice(0, 3).forEach((result, idx) => {
          console.log(`   ${idx + 1}. ${result.title}`);
          console.log(`      Brand: ${result.brand || 'Unknown'} | Price: ${result.price || 'N/A'} | Source: ${result.source}`);
          if (result.affiliate) {
            console.log(`      Affiliate: ${result.affiliate.network} (${result.affiliate.commissionRate}% commission)`);
          }
        });
      }

      // Show suggestions
      if (data.suggestions) {
        console.log(`💡 Suggestions: ${data.suggestions.tryBroaderTerms?.join(', ') || 'None'}`);
      }

    } catch (error) {
      console.log(`❌ Error: ${error.message}`);
    }
  }

  console.log('\n' + '='.repeat(50));
  console.log('🎉 Intelligent Search Testing Complete!');
}

async function testDatabaseSetup() {
  console.log('\n🗄️ Testing Database Setup');
  console.log('-'.repeat(30));

  try {
    // Test if affiliate_products table exists
    const { data: affiliateProducts, error: affiliateError } = await supabase
      .from('affiliate_products')
      .select('count')
      .limit(1);

    if (affiliateError) {
      console.log('❌ Affiliate products table not found. Run the migration first.');
      console.log('   Command: Apply the smart_search_enhancements migration');
    } else {
      console.log('✅ Affiliate products table exists');
    }

    // Test if smart_product_cache table exists  
    const { data: cacheData, error: cacheError } = await supabase
      .from('smart_product_cache')
      .select('count')
      .limit(1);

    if (cacheError) {
      console.log('❌ Smart product cache table not found. Run the migration first.');
    } else {
      console.log('✅ Smart product cache table exists');
    }

    // Test if user_search_sessions table exists
    const { data: sessionsData, error: sessionsError } = await supabase
      .from('user_search_sessions')
      .select('count')
      .limit(1);

    if (sessionsError) {
      console.log('❌ User search sessions table not found. Run the migration first.');
    } else {
      console.log('✅ User search sessions table exists');
    }

  } catch (error) {
    console.log(`❌ Database test error: ${error.message}`);
  }
}

async function populateTestData() {
  console.log('\n📦 Populating Test Data');
  console.log('-'.repeat(30));

  const testProducts = [
    {
      external_id: 'test-001',
      affiliate_network: 'cj',
      advertiser_name: 'Fashion Forward',
      name: 'Classic Black Cocktail Dress',
      description: 'Elegant black dress perfect for cocktail parties and evening events. Made with premium materials.',
      brand: 'ElegantStyle',
      category: 'dresses',
      subcategory: 'cocktail',
      price: 129.99,
      original_price: 179.99,
      discount_percentage: 28,
      image_url: 'https://example.com/black-cocktail-dress.jpg',
      affiliate_url: 'https://example.com/affiliate/black-dress',
      commission_rate: 8.5,
      colors: ['black'],
      style_tags: ['elegant', 'formal', 'evening'],
      fashion_relevance_score: 0.95,
      quality_score: 0.88
    },
    {
      external_id: 'test-002',
      affiliate_network: 'amazon',
      advertiser_name: 'Amazon Fashion',
      name: 'Casual Summer Cotton Top',
      description: 'Lightweight cotton top perfect for casual summer days. Breathable and comfortable.',
      brand: 'ComfortWear',
      category: 'tops',
      subcategory: 'casual',
      price: 34.99,
      image_url: 'https://example.com/summer-cotton-top.jpg',
      affiliate_url: 'https://amazon.com/affiliate/summer-top',
      commission_rate: 6.0,
      colors: ['white', 'blue'],
      style_tags: ['casual', 'summer', 'comfortable'],
      fashion_relevance_score: 0.82,
      quality_score: 0.75
    },
    {
      external_id: 'test-003',
      affiliate_network: 'cj',
      advertiser_name: 'SportStyle',
      name: 'Nike Air Max Running Shoes',
      description: 'Premium running shoes with advanced cushioning technology. Perfect for athletic activities.',
      brand: 'Nike',
      category: 'shoes',
      subcategory: 'running',
      price: 159.99,
      original_price: 179.99,
      discount_percentage: 11,
      image_url: 'https://example.com/nike-air-max.jpg',
      affiliate_url: 'https://example.com/affiliate/nike-shoes',
      commission_rate: 7.5,
      colors: ['black', 'white'],
      style_tags: ['athletic', 'running', 'comfortable'],
      fashion_relevance_score: 0.90,
      quality_score: 0.92
    }
  ];

  try {
    for (const product of testProducts) {
      const { data, error } = await supabase
        .from('affiliate_products')
        .upsert(product, { 
          onConflict: 'external_id,affiliate_network',
          ignoreDuplicates: false 
        });

      if (error) {
        console.log(`❌ Error inserting ${product.name}: ${error.message}`);
      } else {
        console.log(`✅ Inserted: ${product.name}`);
      }
    }

    console.log(`📊 Test data population complete!`);

  } catch (error) {
    console.log(`❌ Test data error: ${error.message}`);
  }
}

async function main() {
  console.log('🚀 Colors of Life - Intelligent Search Test Suite');
  console.log('📅 Date:', new Date().toISOString());
  console.log('🔗 N8N URL:', n8nUrl);
  console.log('🔗 Supabase URL:', supabaseUrl);
  
  // Run tests
  await testDatabaseSetup();
  await populateTestData();
  await testIntelligentSearch();
  
  console.log('\n✨ All tests completed! Check the results above.');
  console.log('\n📝 Next Steps:');
  console.log('   1. Import the intelligent-fashion-search-workflow.json into n8n');
  console.log('   2. Configure OpenAI API key in n8n environment');
  console.log('   3. Test the SearchScreen in your React Native app');
  console.log('   4. Monitor search analytics in Supabase dashboard');
}

// Run the test suite
main().catch(console.error);