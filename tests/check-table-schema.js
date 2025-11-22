#!/usr/bin/env node

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabase = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL,
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
);

async function checkTableSchema() {
  console.log('🔍 Checking virtual_tryon_results table schema...');

  try {
    // Get some existing records to see the structure
    const { data, error } = await supabase
      .from('virtual_tryon_results')
      .select('*')
      .limit(1);

    if (error) {
      console.error('❌ Error querying table:', error.message);

      // Check if table exists at all
      if (error.message.includes('relation') && error.message.includes('does not exist')) {
        console.log('📋 Table does not exist. Let me check what tables we have...');

        // Try to list some tables
        const { data: profiles, error: profilesError } = await supabase
          .from('profiles')
          .select('id')
          .limit(1);

        if (!profilesError) {
          console.log('✅ Database connection works (profiles table accessible)');
        }
      }
      return;
    }

    if (!data || data.length === 0) {
      console.log('⚠️ Table exists but has no data. Let me try to insert a test record to see the required schema...');

      // Try a minimal insert to see what columns are required
      const { data: insertData, error: insertError } = await supabase
        .from('virtual_tryon_results')
        .insert({
          id: 'schema-test',
          user_id: 'test-user',
          created_at: new Date().toISOString()
        })
        .select();

      if (insertError) {
        console.error('❌ Insert failed:', insertError.message);
        console.log('📋 This tells us about required columns or constraints');
      } else {
        console.log('✅ Insert successful, table structure:', Object.keys(insertData[0]));

        // Clean up test record
        await supabase
          .from('virtual_tryon_results')
          .delete()
          .eq('id', 'schema-test');
      }

      return;
    }

    console.log('✅ Found existing record! Column structure:');
    console.log('Columns:', Object.keys(data[0]));
    console.log('Sample record:', JSON.stringify(data[0], null, 2));

  } catch (error) {
    console.error('❌ Error:', error.message);
  }
}

checkTableSchema().catch(console.error);