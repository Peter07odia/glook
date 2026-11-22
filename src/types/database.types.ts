export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "12.2.3 (519615d)"
  }
  public: {
    Tables: {
      fashion_topics: {
        Row: { slug: string; label: string; sort_order: number };
        Insert: { slug: string; label: string; sort_order: number };
        Update: { slug?: string; label?: string; sort_order?: number };
        Relationships: [];
      };
      fashion_articles: {
        Row: {
          slug: string; topic_slug: string; title: string; summary: string;
          body: string[]; sources: Json; styling_note: string | null; published_at: string | null;
          created_at: string; origin: string | null;
        };
        Insert: {
          slug: string; topic_slug: string; title: string; summary: string;
          body: string[]; sources: Json; styling_note?: string | null; published_at?: string | null;
          created_at?: string; origin?: string | null;
        };
        Update: Partial<Database['public']['Tables']['fashion_articles']['Insert']>;
        Relationships: [];
      };
      fashion_topic_follows: {
        Row: { user_id: string; topic_slug: string };
        Insert: { user_id?: string; topic_slug: string };
        Update: { user_id?: string; topic_slug?: string };
        Relationships: [];
      };
      fashion_roundup_preferences: {
        Row: { user_id: string; enabled: boolean };
        Insert: { user_id?: string; enabled?: boolean };
        Update: { user_id?: string; enabled?: boolean };
        Relationships: [];
      };
      addon_purchases: {
        Row: {
          addon_type: string
          amount_paid: number
          created_at: string
          credit_type: string
          credits_added: number
          currency: string
          id: string
          metadata: Json | null
          platform: string
          product_id: string
          purchased_at: string
          receipt_data: string | null
          stripe_customer_id: string | null
          stripe_payment_intent_id: string | null
          transaction_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          addon_type: string
          amount_paid: number
          created_at?: string
          credit_type: string
          credits_added: number
          currency?: string
          id?: string
          metadata?: Json | null
          platform: string
          product_id: string
          purchased_at?: string
          receipt_data?: string | null
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          transaction_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          addon_type?: string
          amount_paid?: number
          created_at?: string
          credit_type?: string
          credits_added?: number
          currency?: string
          id?: string
          metadata?: Json | null
          platform?: string
          product_id?: string
          purchased_at?: string
          receipt_data?: string | null
          stripe_customer_id?: string | null
          stripe_payment_intent_id?: string | null
          transaction_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "addon_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      affiliate_products: {
        Row: {
          additional_images: Json | null
          advertiser_name: string | null
          affiliate_network: string
          affiliate_url: string
          brand: string | null
          category: string | null
          colors: Json | null
          commission_rate: number | null
          commission_type: string | null
          created_at: string | null
          currency: string | null
          description: string | null
          discount_percentage: number | null
          external_id: string
          fashion_relevance_score: number | null
          id: string
          image_url: string | null
          in_stock: boolean | null
          is_active: boolean | null
          last_verified: string | null
          materials: Json | null
          name: string
          original_price: number | null
          popularity_score: number | null
          price: number | null
          quality_score: number | null
          sizes: Json | null
          style_tags: Json | null
          subcategory: string | null
          updated_at: string | null
        }
        Insert: {
          additional_images?: Json | null
          advertiser_name?: string | null
          affiliate_network: string
          affiliate_url: string
          brand?: string | null
          category?: string | null
          colors?: Json | null
          commission_rate?: number | null
          commission_type?: string | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          discount_percentage?: number | null
          external_id: string
          fashion_relevance_score?: number | null
          id?: string
          image_url?: string | null
          in_stock?: boolean | null
          is_active?: boolean | null
          last_verified?: string | null
          materials?: Json | null
          name: string
          original_price?: number | null
          popularity_score?: number | null
          price?: number | null
          quality_score?: number | null
          sizes?: Json | null
          style_tags?: Json | null
          subcategory?: string | null
          updated_at?: string | null
        }
        Update: {
          additional_images?: Json | null
          advertiser_name?: string | null
          affiliate_network?: string
          affiliate_url?: string
          brand?: string | null
          category?: string | null
          colors?: Json | null
          commission_rate?: number | null
          commission_type?: string | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          discount_percentage?: number | null
          external_id?: string
          fashion_relevance_score?: number | null
          id?: string
          image_url?: string | null
          in_stock?: boolean | null
          is_active?: boolean | null
          last_verified?: string | null
          materials?: Json | null
          name?: string
          original_price?: number | null
          popularity_score?: number | null
          price?: number | null
          quality_score?: number | null
          sizes?: Json | null
          style_tags?: Json | null
          subcategory?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      ai_chat_sessions: {
        Row: {
          conversationId: string | null
          created_at: string | null
          id: string
          messages: Json | null
          recommended_items: Json | null
          recommended_outfits: Json | null
          satisfaction_rating: number | null
          session_duration_minutes: number | null
          session_topic: string | null
          updated_at: string | null
          user_context: Json | null
          user_id: string | null
        }
        Insert: {
          conversationId?: string | null
          created_at?: string | null
          id?: string
          messages?: Json | null
          recommended_items?: Json | null
          recommended_outfits?: Json | null
          satisfaction_rating?: number | null
          session_duration_minutes?: number | null
          session_topic?: string | null
          updated_at?: string | null
          user_context?: Json | null
          user_id?: string | null
        }
        Update: {
          conversationId?: string | null
          created_at?: string | null
          id?: string
          messages?: Json | null
          recommended_items?: Json | null
          recommended_outfits?: Json | null
          satisfaction_rating?: number | null
          session_duration_minutes?: number | null
          session_topic?: string | null
          updated_at?: string | null
          user_context?: Json | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ai_chat_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      brand: {
        Row: {
          "Brand Name": string | null
          "HTML Image Link": string | null
          "Logo Filename": string | null
          "Public URL": string | null
        }
        Insert: {
          "Brand Name"?: string | null
          "HTML Image Link"?: string | null
          "Logo Filename"?: string | null
          "Public URL"?: string | null
        }
        Update: {
          "Brand Name"?: string | null
          "HTML Image Link"?: string | null
          "Logo Filename"?: string | null
          "Public URL"?: string | null
        }
        Relationships: []
      }
      brands: {
        Row: {
          "Brand Name": string | null
          created_at: string | null
          description: string | null
          "HTML Image Link": string | null
          id: string
          is_verified: boolean | null
          "Logo Filename": string | null
          logo_url: string | null
          name: string
          "Public URL": string | null
          website_url: string | null
        }
        Insert: {
          "Brand Name"?: string | null
          created_at?: string | null
          description?: string | null
          "HTML Image Link"?: string | null
          id?: string
          is_verified?: boolean | null
          "Logo Filename"?: string | null
          logo_url?: string | null
          name: string
          "Public URL"?: string | null
          website_url?: string | null
        }
        Update: {
          "Brand Name"?: string | null
          created_at?: string | null
          description?: string | null
          "HTML Image Link"?: string | null
          id?: string
          is_verified?: boolean | null
          "Logo Filename"?: string | null
          logo_url?: string | null
          name?: string
          "Public URL"?: string | null
          website_url?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          created_at: string | null
          icon_name: string | null
          id: string
          is_active: boolean | null
          name: string
          parent_id: string | null
          sort_order: number | null
        }
        Insert: {
          created_at?: string | null
          icon_name?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          parent_id?: string | null
          sort_order?: number | null
        }
        Update: {
          created_at?: string | null
          icon_name?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          parent_id?: string | null
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_usage_daily: {
        Row: {
          day: string
          message_count: number
          updated_at: string
          user_id: string
        }
        Insert: {
          day: string
          message_count?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          day?: string
          message_count?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      discover_feed_pool: {
        Row: {
          approved: boolean
          category: string
          expires_at: string
          first_seen_at: string
          gender_segment: string
          image_url: string | null
          item: Json
          last_seen_at: string
          market: string
          pool_key: string
          product_url: string | null
          profile_signature: string | null
          provider: string
          query: string
          segment_key: string
          segment_type: string
          source: string | null
        }
        Insert: {
          approved?: boolean
          category: string
          expires_at?: string
          first_seen_at?: string
          gender_segment?: string
          image_url?: string | null
          item: Json
          last_seen_at?: string
          market?: string
          pool_key: string
          product_url?: string | null
          profile_signature?: string | null
          provider: string
          query: string
          segment_key: string
          segment_type: string
          source?: string | null
        }
        Update: {
          approved?: boolean
          category?: string
          expires_at?: string
          first_seen_at?: string
          gender_segment?: string
          image_url?: string | null
          item?: Json
          last_seen_at?: string
          market?: string
          pool_key?: string
          product_url?: string | null
          profile_signature?: string | null
          provider?: string
          query?: string
          segment_key?: string
          segment_type?: string
          source?: string | null
        }
        Relationships: []
      }
      fashion_items: {
        Row: {
          ar_model_url: string | null
          brand_id: string | null
          care_instructions: string | null
          category_id: string | null
          colors: Json | null
          created_at: string | null
          currency: string | null
          description: string | null
          discount_percentage: number | null
          flat_lay_metadata: Json | null
          flat_lay_processing_status: string | null
          flat_lay_url: string | null
          gender_target: string
          id: string
          images: Json | null
          is_active: boolean | null
          is_featured: boolean | null
          materials: Json | null
          name: string
          original_price: number | null
          popularity_score: number | null
          price: number | null
          product_code: string | null
          safety_checked_at: string | null
          safety_metadata: Json | null
          safety_reason: string | null
          safety_status: string
          sizes: Json | null
          style_attributes: Json | null
          tags: Json | null
          updated_at: string | null
          video_url: string | null
        }
        Insert: {
          ar_model_url?: string | null
          brand_id?: string | null
          care_instructions?: string | null
          category_id?: string | null
          colors?: Json | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          discount_percentage?: number | null
          flat_lay_metadata?: Json | null
          flat_lay_processing_status?: string | null
          flat_lay_url?: string | null
          gender_target?: string
          id?: string
          images?: Json | null
          is_active?: boolean | null
          is_featured?: boolean | null
          materials?: Json | null
          name: string
          original_price?: number | null
          popularity_score?: number | null
          price?: number | null
          product_code?: string | null
          safety_checked_at?: string | null
          safety_metadata?: Json | null
          safety_reason?: string | null
          safety_status?: string
          sizes?: Json | null
          style_attributes?: Json | null
          tags?: Json | null
          updated_at?: string | null
          video_url?: string | null
        }
        Update: {
          ar_model_url?: string | null
          brand_id?: string | null
          care_instructions?: string | null
          category_id?: string | null
          colors?: Json | null
          created_at?: string | null
          currency?: string | null
          description?: string | null
          discount_percentage?: number | null
          flat_lay_metadata?: Json | null
          flat_lay_processing_status?: string | null
          flat_lay_url?: string | null
          gender_target?: string
          id?: string
          images?: Json | null
          is_active?: boolean | null
          is_featured?: boolean | null
          materials?: Json | null
          name?: string
          original_price?: number | null
          popularity_score?: number | null
          price?: number | null
          product_code?: string | null
          safety_checked_at?: string | null
          safety_metadata?: Json | null
          safety_reason?: string | null
          safety_status?: string
          sizes?: Json | null
          style_attributes?: Json | null
          tags?: Json | null
          updated_at?: string | null
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fashion_items_brand_id_fkey"
            columns: ["brand_id"]
            isOneToOne: false
            referencedRelation: "brands"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fashion_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      fashion_knowledge: {
        Row: {
          body_types: Json | null
          brands: Json | null
          categories: Json | null
          category: string
          colors: Json | null
          confidence_score: number | null
          content: string
          created_at: string | null
          effectiveness_rating: number | null
          id: string
          image_urls: Json | null
          is_active: boolean | null
          is_trending: boolean | null
          keywords: Json | null
          language: string | null
          occasions: Json | null
          price_ranges: Json | null
          reference_urls: Json | null
          seasons: Json | null
          source: string | null
          style_personalities: Json | null
          subcategory: string | null
          summary: string | null
          tags: Json | null
          title: string
          updated_at: string | null
          usage_count: number | null
        }
        Insert: {
          body_types?: Json | null
          brands?: Json | null
          categories?: Json | null
          category: string
          colors?: Json | null
          confidence_score?: number | null
          content: string
          created_at?: string | null
          effectiveness_rating?: number | null
          id?: string
          image_urls?: Json | null
          is_active?: boolean | null
          is_trending?: boolean | null
          keywords?: Json | null
          language?: string | null
          occasions?: Json | null
          price_ranges?: Json | null
          reference_urls?: Json | null
          seasons?: Json | null
          source?: string | null
          style_personalities?: Json | null
          subcategory?: string | null
          summary?: string | null
          tags?: Json | null
          title: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Update: {
          body_types?: Json | null
          brands?: Json | null
          categories?: Json | null
          category?: string
          colors?: Json | null
          confidence_score?: number | null
          content?: string
          created_at?: string | null
          effectiveness_rating?: number | null
          id?: string
          image_urls?: Json | null
          is_active?: boolean | null
          is_trending?: boolean | null
          keywords?: Json | null
          language?: string | null
          occasions?: Json | null
          price_ranges?: Json | null
          reference_urls?: Json | null
          seasons?: Json | null
          source?: string | null
          style_personalities?: Json | null
          subcategory?: string | null
          summary?: string | null
          tags?: Json | null
          title?: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Relationships: []
      }
      fashion_search_cache: {
        Row: {
          approved: boolean
          cache_key: string
          created_at: string
          expires_at: string
          market: string
          provider: string
          quality_score: number
          query: string
          results: Json
          surface: string
          updated_at: string
        }
        Insert: {
          approved?: boolean
          cache_key: string
          created_at?: string
          expires_at: string
          market?: string
          provider: string
          quality_score?: number
          query: string
          results?: Json
          surface: string
          updated_at?: string
        }
        Update: {
          approved?: boolean
          cache_key?: string
          created_at?: string
          expires_at?: string
          market?: string
          provider?: string
          quality_score?: number
          query?: string
          results?: Json
          surface?: string
          updated_at?: string
        }
        Relationships: []
      }
      gem_memory: {
        Row: {
          facts: Json
          pending_turns: Json
          summary: string
          turns_since_update: number
          updated_at: string
          user_id: string
        }
        Insert: {
          facts?: Json
          pending_turns?: Json
          summary?: string
          turns_since_update?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          facts?: Json
          pending_turns?: Json
          summary?: string
          turns_since_update?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      internal_test_entitlements: {
        Row: {
          created_at: string
          unlimited_generation: boolean
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          unlimited_generation?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          unlimited_generation?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      iap_transactions: {
        Row: {
          created_at: string
          entitlement_kind: string | null
          environment: string
          google_order_id: string | null
          id: string
          original_transaction_id: string | null
          platform: string
          product_id: string
          purchase_token: string | null
          status: string
          transaction_date: string
          transaction_id: string
          user_id: string
          validated_at: string | null
          validation_response: Json | null
        }
        Insert: {
          created_at?: string
          entitlement_kind?: string | null
          environment?: string
          google_order_id?: string | null
          id?: string
          original_transaction_id?: string | null
          platform?: string
          product_id: string
          purchase_token?: string | null
          status?: string
          transaction_date?: string
          transaction_id: string
          user_id: string
          validated_at?: string | null
          validation_response?: Json | null
        }
        Update: {
          created_at?: string
          entitlement_kind?: string | null
          environment?: string
          google_order_id?: string | null
          id?: string
          original_transaction_id?: string | null
          platform?: string
          product_id?: string
          purchase_token?: string | null
          status?: string
          transaction_date?: string
          transaction_id?: string
          user_id?: string
          validated_at?: string | null
          validation_response?: Json | null
        }
        Relationships: []
      }
      image_hotspots: {
        Row: {
          detected_at: string
          detector_version: number
          hotspots: Json
          image_url: string
          image_url_hash: string
        }
        Insert: {
          detected_at?: string
          detector_version?: number
          hotspots?: Json
          image_url: string
          image_url_hash: string
        }
        Update: {
          detected_at?: string
          detector_version?: number
          hotspots?: Json
          image_url?: string
          image_url_hash?: string
        }
        Relationships: []
      }
      n8n_workflow_executions: {
        Row: {
          completed_at: string | null
          created_at: string | null
          error_message: string | null
          execution_status: string | null
          execution_time_ms: number | null
          id: string
          n8n_execution_id: string | null
          result_data: Json | null
          user_id: string | null
          workflow_data: Json | null
          workflow_type: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          execution_status?: string | null
          execution_time_ms?: number | null
          id?: string
          n8n_execution_id?: string | null
          result_data?: Json | null
          user_id?: string | null
          workflow_data?: Json | null
          workflow_type: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          execution_status?: string | null
          execution_time_ms?: number | null
          id?: string
          n8n_execution_id?: string | null
          result_data?: Json | null
          user_id?: string | null
          workflow_data?: Json | null
          workflow_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_workflow_executions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      native_purchases: {
        Row: {
          created_at: string
          id: string
          metadata: Json | null
          platform: string
          product_id: string
          purchased_at: string
          receipt_data: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          tier: string
          transaction_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          metadata?: Json | null
          platform: string
          product_id: string
          purchased_at?: string
          receipt_data?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier: string
          transaction_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: Json | null
          platform?: string
          product_id?: string
          purchased_at?: string
          receipt_data?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          tier?: string
          transaction_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "native_purchases_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_sessions: {
        Row: {
          access_token_encrypted: string | null
          created_at: string | null
          device_fingerprint: string | null
          expires_at: string | null
          id: string
          ip_address: unknown
          is_active: boolean | null
          platform: string | null
          provider: string
          provider_user_id: string
          refresh_token_encrypted: string | null
          session_token: string
          updated_at: string | null
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          access_token_encrypted?: string | null
          created_at?: string | null
          device_fingerprint?: string | null
          expires_at?: string | null
          id?: string
          ip_address?: unknown
          is_active?: boolean | null
          platform?: string | null
          provider: string
          provider_user_id: string
          refresh_token_encrypted?: string | null
          session_token: string
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          access_token_encrypted?: string | null
          created_at?: string | null
          device_fingerprint?: string | null
          expires_at?: string | null
          id?: string
          ip_address?: unknown
          is_active?: boolean | null
          platform?: string | null
          provider?: string
          provider_user_id?: string
          refresh_token_encrypted?: string | null
          session_token?: string
          updated_at?: string | null
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "oauth_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      oauth_state: {
        Row: {
          code_verifier: string
          created_at: string | null
          expires_at: string
          id: string
          platform: string
          provider: string
          redirect_uri: string
          state_parameter: string
        }
        Insert: {
          code_verifier: string
          created_at?: string | null
          expires_at: string
          id?: string
          platform: string
          provider: string
          redirect_uri: string
          state_parameter: string
        }
        Update: {
          code_verifier?: string
          created_at?: string | null
          expires_at?: string
          id?: string
          platform?: string
          provider?: string
          redirect_uri?: string
          state_parameter?: string
        }
        Relationships: []
      }
      planned_outfits: {
        Row: {
          approved_at: string
          created_at: string
          date: string
          id: string
          notification_at: string | null
          outfit_snapshot: Json
          outfit_version: number
          reveal_at: string | null
          scheduled_generation_at: string | null
          timezone: string
          tryon_input_fingerprint: string | null
          tryon_regeneration_requested_at: string | null
          updated_at: string
          user_id: string
          widget_tryon_enabled: boolean
        }
        Insert: {
          approved_at?: string
          created_at?: string
          date: string
          id?: string
          notification_at?: string | null
          outfit_snapshot: Json
          outfit_version?: number
          reveal_at?: string | null
          scheduled_generation_at?: string | null
          timezone?: string
          tryon_input_fingerprint?: string | null
          tryon_regeneration_requested_at?: string | null
          updated_at?: string
          user_id: string
          widget_tryon_enabled?: boolean
        }
        Update: {
          approved_at?: string
          created_at?: string
          date?: string
          id?: string
          notification_at?: string | null
          outfit_snapshot?: Json
          outfit_version?: number
          reveal_at?: string | null
          scheduled_generation_at?: string | null
          timezone?: string
          tryon_input_fingerprint?: string | null
          tryon_regeneration_requested_at?: string | null
          updated_at?: string
          user_id?: string
          widget_tryon_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "planned_outfits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          body_measurements: Json | null
          clothing_sizes: Json | null
          created_at: string | null
          current_plan_started_at: string | null
          date_of_birth: string | null
          email: string
          favorite_colors: Json | null
          full_name: string | null
          gender: string | null
          id: string
          intro_period_expires_at: string | null
          is_premium: boolean | null
          last_login_at: string | null
          login_count: number | null
          notification_preferences: Json | null
          oauth_provider: string | null
          oauth_provider_id: string | null
          onboarding_completed: boolean | null
          phone_number: string | null
          preferred_brands: Json | null
          privacy_settings: Json | null
          security_settings: Json | null
          signup_at: string | null
          storage_limit_mb: number | null
          storage_used_mb: number | null
          stripe_customer_id: string | null
          style_preferences: Json | null
          subscription_billing_period: string | null
          subscription_cancel_at_period_end: boolean | null
          subscription_canceled_at: string | null
          subscription_source: string | null
          subscription_tier: string | null
          updated_at: string | null
          username: string | null
        }
        Insert: {
          avatar_url?: string | null
          body_measurements?: Json | null
          clothing_sizes?: Json | null
          created_at?: string | null
          current_plan_started_at?: string | null
          date_of_birth?: string | null
          email: string
          favorite_colors?: Json | null
          full_name?: string | null
          gender?: string | null
          id: string
          intro_period_expires_at?: string | null
          is_premium?: boolean | null
          last_login_at?: string | null
          login_count?: number | null
          notification_preferences?: Json | null
          oauth_provider?: string | null
          oauth_provider_id?: string | null
          onboarding_completed?: boolean | null
          phone_number?: string | null
          preferred_brands?: Json | null
          privacy_settings?: Json | null
          security_settings?: Json | null
          signup_at?: string | null
          storage_limit_mb?: number | null
          storage_used_mb?: number | null
          stripe_customer_id?: string | null
          style_preferences?: Json | null
          subscription_billing_period?: string | null
          subscription_cancel_at_period_end?: boolean | null
          subscription_canceled_at?: string | null
          subscription_source?: string | null
          subscription_tier?: string | null
          updated_at?: string | null
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          body_measurements?: Json | null
          clothing_sizes?: Json | null
          created_at?: string | null
          current_plan_started_at?: string | null
          date_of_birth?: string | null
          email?: string
          favorite_colors?: Json | null
          full_name?: string | null
          gender?: string | null
          id?: string
          intro_period_expires_at?: string | null
          is_premium?: boolean | null
          last_login_at?: string | null
          login_count?: number | null
          notification_preferences?: Json | null
          oauth_provider?: string | null
          oauth_provider_id?: string | null
          onboarding_completed?: boolean | null
          phone_number?: string | null
          preferred_brands?: Json | null
          privacy_settings?: Json | null
          security_settings?: Json | null
          signup_at?: string | null
          storage_limit_mb?: number | null
          storage_used_mb?: number | null
          stripe_customer_id?: string | null
          style_preferences?: Json | null
          subscription_billing_period?: string | null
          subscription_cancel_at_period_end?: boolean | null
          subscription_canceled_at?: string | null
          subscription_source?: string | null
          subscription_tier?: string | null
          updated_at?: string | null
          username?: string | null
        }
        Relationships: []
      }
      promotion_usage: {
        Row: {
          applied_at: string
          credits_awarded: Json
          id: string
          promotion_code: string
          user_id: string
        }
        Insert: {
          applied_at?: string
          credits_awarded?: Json
          id?: string
          promotion_code: string
          user_id: string
        }
        Update: {
          applied_at?: string
          credits_awarded?: Json
          id?: string
          promotion_code?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promotion_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      scraped_fashion_items: {
        Row: {
          availability: string | null
          brand: string | null
          confidence_score: number | null
          created_at: string | null
          description: string | null
          enhanced_image_url: string | null
          id: string
          original_images: Json | null
          price: string | null
          product_id: string
          scraped_at: string | null
          search_query: string | null
          search_session_id: string | null
          source_url: string
          title: string | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          availability?: string | null
          brand?: string | null
          confidence_score?: number | null
          created_at?: string | null
          description?: string | null
          enhanced_image_url?: string | null
          id?: string
          original_images?: Json | null
          price?: string | null
          product_id: string
          scraped_at?: string | null
          search_query?: string | null
          search_session_id?: string | null
          source_url: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          availability?: string | null
          brand?: string | null
          confidence_score?: number | null
          created_at?: string | null
          description?: string | null
          enhanced_image_url?: string | null
          id?: string
          original_images?: Json | null
          price?: string | null
          product_id?: string
          scraped_at?: string | null
          search_query?: string | null
          search_session_id?: string | null
          source_url?: string
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scraped_fashion_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      search_results: {
        Row: {
          created_at: string | null
          database_results: number | null
          has_image_analysis: boolean | null
          id: string
          image_analysis: Json | null
          query_text: string
          results_data: Json | null
          search_id: string
          search_type: string
          total_results: number | null
          user_id: string
          web_results: number | null
        }
        Insert: {
          created_at?: string | null
          database_results?: number | null
          has_image_analysis?: boolean | null
          id?: string
          image_analysis?: Json | null
          query_text: string
          results_data?: Json | null
          search_id: string
          search_type?: string
          total_results?: number | null
          user_id?: string
          web_results?: number | null
        }
        Update: {
          created_at?: string | null
          database_results?: number | null
          has_image_analysis?: boolean | null
          id?: string
          image_analysis?: Json | null
          query_text?: string
          results_data?: Json | null
          search_id?: string
          search_type?: string
          total_results?: number | null
          user_id?: string
          web_results?: number | null
        }
        Relationships: []
      }
      session_audit_log: {
        Row: {
          action: string
          created_at: string | null
          error_message: string | null
          id: string
          ip_address: unknown
          session_id: string | null
          success: boolean
          user_agent: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string | null
          error_message?: string | null
          id?: string
          ip_address?: unknown
          session_id?: string | null
          success: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string | null
          error_message?: string | null
          id?: string
          ip_address?: unknown
          session_id?: string | null
          success?: boolean
          user_agent?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "session_audit_log_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "oauth_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_audit_log_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      smart_product_cache: {
        Row: {
          cache_tier: string | null
          created_at: string | null
          expires_at: string
          hit_count: number | null
          id: string
          last_accessed: string | null
          metadata: Json | null
          query_hash: string
          query_intent: Json | null
          ranking_scores: Json | null
          results: Json
          search_query: string
          search_type: string | null
          user_context: Json | null
        }
        Insert: {
          cache_tier?: string | null
          created_at?: string | null
          expires_at: string
          hit_count?: number | null
          id?: string
          last_accessed?: string | null
          metadata?: Json | null
          query_hash: string
          query_intent?: Json | null
          ranking_scores?: Json | null
          results?: Json
          search_query: string
          search_type?: string | null
          user_context?: Json | null
        }
        Update: {
          cache_tier?: string | null
          created_at?: string | null
          expires_at?: string
          hit_count?: number | null
          id?: string
          last_accessed?: string | null
          metadata?: Json | null
          query_hash?: string
          query_intent?: Json | null
          ranking_scores?: Json | null
          results?: Json
          search_query?: string
          search_type?: string | null
          user_context?: Json | null
        }
        Relationships: []
      }
      try_on_sessions: {
        Row: {
          ai_confidence_score: number | null
          background_removed: boolean | null
          created_at: string | null
          id: string
          is_public: boolean | null
          items: Json
          lighting_preference: string | null
          pose_type: string | null
          processing_time_ms: number | null
          result_photo_url: string | null
          session_type: string | null
          shared_count: number | null
          updated_at: string | null
          user_feedback: string | null
          user_id: string | null
          user_photo_url: string | null
          user_rating: number | null
        }
        Insert: {
          ai_confidence_score?: number | null
          background_removed?: boolean | null
          created_at?: string | null
          id?: string
          is_public?: boolean | null
          items: Json
          lighting_preference?: string | null
          pose_type?: string | null
          processing_time_ms?: number | null
          result_photo_url?: string | null
          session_type?: string | null
          shared_count?: number | null
          updated_at?: string | null
          user_feedback?: string | null
          user_id?: string | null
          user_photo_url?: string | null
          user_rating?: number | null
        }
        Update: {
          ai_confidence_score?: number | null
          background_removed?: boolean | null
          created_at?: string | null
          id?: string
          is_public?: boolean | null
          items?: Json
          lighting_preference?: string | null
          pose_type?: string | null
          processing_time_ms?: number | null
          result_photo_url?: string | null
          session_type?: string | null
          shared_count?: number | null
          updated_at?: string | null
          user_feedback?: string | null
          user_id?: string | null
          user_photo_url?: string | null
          user_rating?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "try_on_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_balances: {
        Row: {
          created_at: string
          hourly_tryon_counters: Json
          id: string
          metadata: Json
          period_end: string
          period_start: string
          tier: string
          tryon_credits_total: number
          tryon_credits_used: number
          updated_at: string
          user_id: string
          variation_credits_total: number
          variation_credits_used: number
          video_credits_total: number
          video_credits_used: number
        }
        Insert: {
          created_at?: string
          hourly_tryon_counters?: Json
          id?: string
          metadata?: Json
          period_end?: string
          period_start?: string
          tier: string
          tryon_credits_total?: number
          tryon_credits_used?: number
          updated_at?: string
          user_id: string
          variation_credits_total?: number
          variation_credits_used?: number
          video_credits_total?: number
          video_credits_used?: number
        }
        Update: {
          created_at?: string
          hourly_tryon_counters?: Json
          id?: string
          metadata?: Json
          period_end?: string
          period_start?: string
          tier?: string
          tryon_credits_total?: number
          tryon_credits_used?: number
          updated_at?: string
          user_id?: string
          variation_credits_total?: number
          variation_credits_used?: number
          video_credits_total?: number
          video_credits_used?: number
        }
        Relationships: [
          {
            foreignKeyName: "usage_balances_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_avatars: {
        Row: {
          avatar_generated_url: string | null
          avatar_type: string | null
          avatar_url: string
          background_removed_url: string | null
          created_at: string | null
          enhancement_metadata: Json | null
          gemini_model_used: string | null
          id: string
          is_default_model: boolean
          is_primary: boolean | null
          metadata: Json | null
          n8n_task_id: string | null
          original_image_url: string | null
          processing_status: string | null
          quality_score: number | null
          supports_variations: boolean | null
          updated_at: string | null
          user_id: string
        }
        Insert: {
          avatar_generated_url?: string | null
          avatar_type?: string | null
          avatar_url: string
          background_removed_url?: string | null
          created_at?: string | null
          enhancement_metadata?: Json | null
          gemini_model_used?: string | null
          id?: string
          is_default_model?: boolean
          is_primary?: boolean | null
          metadata?: Json | null
          n8n_task_id?: string | null
          original_image_url?: string | null
          processing_status?: string | null
          quality_score?: number | null
          supports_variations?: boolean | null
          updated_at?: string | null
          user_id: string
        }
        Update: {
          avatar_generated_url?: string | null
          avatar_type?: string | null
          avatar_url?: string
          background_removed_url?: string | null
          created_at?: string | null
          enhancement_metadata?: Json | null
          gemini_model_used?: string | null
          id?: string
          is_default_model?: boolean
          is_primary?: boolean | null
          metadata?: Json | null
          n8n_task_id?: string | null
          original_image_url?: string | null
          processing_status?: string | null
          quality_score?: number | null
          supports_variations?: boolean | null
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_avatars_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_favorites: {
        Row: {
          brand_override: string | null
          category_override: string | null
          collection_name: string | null
          created_at: string | null
          id: string
          is_favorite: boolean
          item_id: string | null
          name_override: string | null
          notes: string | null
          user_id: string | null
        }
        Insert: {
          brand_override?: string | null
          category_override?: string | null
          collection_name?: string | null
          created_at?: string | null
          id?: string
          is_favorite?: boolean
          item_id?: string | null
          name_override?: string | null
          notes?: string | null
          user_id?: string | null
        }
        Update: {
          brand_override?: string | null
          category_override?: string | null
          collection_name?: string | null
          created_at?: string | null
          id?: string
          is_favorite?: boolean
          item_id?: string | null
          name_override?: string | null
          notes?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_favorites_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "fashion_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_favorites_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_follows: {
        Row: {
          created_at: string | null
          follower_id: string | null
          following_id: string | null
          id: string
        }
        Insert: {
          created_at?: string | null
          follower_id?: string | null
          following_id?: string | null
          id?: string
        }
        Update: {
          created_at?: string | null
          follower_id?: string | null
          following_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_follows_follower_id_fkey"
            columns: ["follower_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_follows_following_id_fkey"
            columns: ["following_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_outfits: {
        Row: {
          created_at: string | null
          description: string | null
          id: string
          is_public: boolean | null
          items: Json
          likes_count: number | null
          mood_tags: Json | null
          name: string
          occasion_tags: Json | null
          outfit_photo_url: string | null
          season_tags: Json | null
          shares_count: number | null
          updated_at: string | null
          user_id: string | null
          user_try_on_photo_url: string | null
        }
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_public?: boolean | null
          items: Json
          likes_count?: number | null
          mood_tags?: Json | null
          name: string
          occasion_tags?: Json | null
          outfit_photo_url?: string | null
          season_tags?: Json | null
          shares_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          user_try_on_photo_url?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string
          is_public?: boolean | null
          items?: Json
          likes_count?: number | null
          mood_tags?: Json | null
          name?: string
          occasion_tags?: Json | null
          outfit_photo_url?: string | null
          season_tags?: Json | null
          shares_count?: number | null
          updated_at?: string | null
          user_id?: string | null
          user_try_on_photo_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_outfits_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_posts: {
        Row: {
          comments_count: number | null
          content: string | null
          created_at: string | null
          hashtags: Json | null
          id: string
          likes_count: number | null
          media_urls: Json | null
          post_type: string | null
          related_items: Json | null
          related_outfit_id: string | null
          related_try_on_id: string | null
          shares_count: number | null
          tags: Json | null
          updated_at: string | null
          user_id: string | null
          views_count: number | null
          visibility: string | null
        }
        Insert: {
          comments_count?: number | null
          content?: string | null
          created_at?: string | null
          hashtags?: Json | null
          id?: string
          likes_count?: number | null
          media_urls?: Json | null
          post_type?: string | null
          related_items?: Json | null
          related_outfit_id?: string | null
          related_try_on_id?: string | null
          shares_count?: number | null
          tags?: Json | null
          updated_at?: string | null
          user_id?: string | null
          views_count?: number | null
          visibility?: string | null
        }
        Update: {
          comments_count?: number | null
          content?: string | null
          created_at?: string | null
          hashtags?: Json | null
          id?: string
          likes_count?: number | null
          media_urls?: Json | null
          post_type?: string | null
          related_items?: Json | null
          related_outfit_id?: string | null
          related_try_on_id?: string | null
          shares_count?: number | null
          tags?: Json | null
          updated_at?: string | null
          user_id?: string | null
          views_count?: number | null
          visibility?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_posts_related_outfit_id_fkey"
            columns: ["related_outfit_id"]
            isOneToOne: false
            referencedRelation: "user_outfits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_posts_related_try_on_id_fkey"
            columns: ["related_try_on_id"]
            isOneToOne: false
            referencedRelation: "try_on_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_posts_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_push_tokens: {
        Row: {
          created_at: string
          device_id: string | null
          enabled: boolean
          expo_push_token: string
          id: string
          last_seen_at: string
          platform: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_id?: string | null
          enabled?: boolean
          expo_push_token: string
          id?: string
          last_seen_at?: string
          platform?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string | null
          enabled?: boolean
          expo_push_token?: string
          id?: string
          last_seen_at?: string
          platform?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_push_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_search_history: {
        Row: {
          clicked_items: Json | null
          created_at: string | null
          id: string
          results_count: number | null
          search_filters: Json | null
          search_query: string
          search_type: string | null
          user_id: string | null
        }
        Insert: {
          clicked_items?: Json | null
          created_at?: string | null
          id?: string
          results_count?: number | null
          search_filters?: Json | null
          search_query: string
          search_type?: string | null
          user_id?: string | null
        }
        Update: {
          clicked_items?: Json | null
          created_at?: string | null
          id?: string
          results_count?: number | null
          search_filters?: Json | null
          search_query?: string
          search_type?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_search_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_search_sessions: {
        Row: {
          created_at: string | null
          id: string
          memory_update: string | null
          query: string
          results_count: number | null
          search_id: string
          search_strategy: string | null
          session_data: Json | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          memory_update?: string | null
          query: string
          results_count?: number | null
          search_id: string
          search_strategy?: string | null
          session_data?: Json | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          memory_update?: string | null
          query?: string
          results_count?: number | null
          search_id?: string
          search_strategy?: string | null
          session_data?: Json | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_search_sessions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_storage_usage: {
        Row: {
          bucket_name: string
          created_at: string | null
          file_count: number | null
          id: string
          last_calculated: string | null
          storage_used_mb: number | null
          user_id: string
        }
        Insert: {
          bucket_name: string
          created_at?: string | null
          file_count?: number | null
          id?: string
          last_calculated?: string | null
          storage_used_mb?: number | null
          user_id: string
        }
        Update: {
          bucket_name?: string
          created_at?: string | null
          file_count?: number | null
          id?: string
          last_calculated?: string | null
          storage_used_mb?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_storage_usage_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_style_profiles: {
        Row: {
          budget_range: Json | null
          color_analysis: Json | null
          created_at: string | null
          favorite_categories: Json | null
          id: string
          occasion_preferences: Json | null
          shopping_frequency: string | null
          style_personality: Json | null
          updated_at: string | null
          user_id: string | null
        }
        Insert: {
          budget_range?: Json | null
          color_analysis?: Json | null
          created_at?: string | null
          favorite_categories?: Json | null
          id?: string
          occasion_preferences?: Json | null
          shopping_frequency?: string | null
          style_personality?: Json | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          budget_range?: Json | null
          color_analysis?: Json | null
          created_at?: string | null
          favorite_categories?: Json | null
          id?: string
          occasion_preferences?: Json | null
          shopping_frequency?: string | null
          style_personality?: Json | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "user_style_profiles_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      videos: {
        Row: {
          ai_model: string | null
          ai_prompt: string | null
          allow_downloads: boolean | null
          aspect_ratio: string | null
          content_warnings: Json | null
          created_at: string | null
          description: string | null
          download_count: number | null
          duration_seconds: number | null
          expires_at: string | null
          fal_task_id: string | null
          fashion_categories: Json | null
          file_size_bytes: number | null
          format: string | null
          generation_settings: Json | null
          id: string
          is_featured: boolean | null
          like_count: number | null
          moderation_status: string | null
          mood_tags: Json | null
          n8n_execution_id: string | null
          poster_url: string | null
          processing_error: string | null
          processing_progress: number | null
          processing_status: string | null
          published_at: string | null
          quality: string | null
          quality_score: number | null
          related_fashion_item_id: string | null
          related_outfit_id: string | null
          related_post_id: string | null
          related_tryon_id: string | null
          resolution: string | null
          share_count: number | null
          tags: Json | null
          thumbnail_url: string | null
          title: string | null
          updated_at: string | null
          user_id: string | null
          video_source: string | null
          video_type: string
          video_url: string
          view_count: number | null
          visibility: string | null
        }
        Insert: {
          ai_model?: string | null
          ai_prompt?: string | null
          allow_downloads?: boolean | null
          aspect_ratio?: string | null
          content_warnings?: Json | null
          created_at?: string | null
          description?: string | null
          download_count?: number | null
          duration_seconds?: number | null
          expires_at?: string | null
          fal_task_id?: string | null
          fashion_categories?: Json | null
          file_size_bytes?: number | null
          format?: string | null
          generation_settings?: Json | null
          id?: string
          is_featured?: boolean | null
          like_count?: number | null
          moderation_status?: string | null
          mood_tags?: Json | null
          n8n_execution_id?: string | null
          poster_url?: string | null
          processing_error?: string | null
          processing_progress?: number | null
          processing_status?: string | null
          published_at?: string | null
          quality?: string | null
          quality_score?: number | null
          related_fashion_item_id?: string | null
          related_outfit_id?: string | null
          related_post_id?: string | null
          related_tryon_id?: string | null
          resolution?: string | null
          share_count?: number | null
          tags?: Json | null
          thumbnail_url?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          video_source?: string | null
          video_type: string
          video_url: string
          view_count?: number | null
          visibility?: string | null
        }
        Update: {
          ai_model?: string | null
          ai_prompt?: string | null
          allow_downloads?: boolean | null
          aspect_ratio?: string | null
          content_warnings?: Json | null
          created_at?: string | null
          description?: string | null
          download_count?: number | null
          duration_seconds?: number | null
          expires_at?: string | null
          fal_task_id?: string | null
          fashion_categories?: Json | null
          file_size_bytes?: number | null
          format?: string | null
          generation_settings?: Json | null
          id?: string
          is_featured?: boolean | null
          like_count?: number | null
          moderation_status?: string | null
          mood_tags?: Json | null
          n8n_execution_id?: string | null
          poster_url?: string | null
          processing_error?: string | null
          processing_progress?: number | null
          processing_status?: string | null
          published_at?: string | null
          quality?: string | null
          quality_score?: number | null
          related_fashion_item_id?: string | null
          related_outfit_id?: string | null
          related_post_id?: string | null
          related_tryon_id?: string | null
          resolution?: string | null
          share_count?: number | null
          tags?: Json | null
          thumbnail_url?: string | null
          title?: string | null
          updated_at?: string | null
          user_id?: string | null
          video_source?: string | null
          video_type?: string
          video_url?: string
          view_count?: number | null
          visibility?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "videos_related_fashion_item_id_fkey"
            columns: ["related_fashion_item_id"]
            isOneToOne: false
            referencedRelation: "fashion_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "videos_related_outfit_id_fkey"
            columns: ["related_outfit_id"]
            isOneToOne: false
            referencedRelation: "user_outfits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "videos_related_post_id_fkey"
            columns: ["related_post_id"]
            isOneToOne: false
            referencedRelation: "user_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "videos_related_tryon_id_fkey"
            columns: ["related_tryon_id"]
            isOneToOne: false
            referencedRelation: "virtual_tryon_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "videos_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      virtual_tryon_results: {
        Row: {
          available_poses: string[] | null
          available_scenes: string[] | null
          avatar_id: string | null
          base_try_on_id: string | null
          base_tryon_result_id: string | null
          clothing_item_data: Json | null
          clothing_item_id: string | null
          created_at: string | null
          error_message: string | null
          fal_task_id: string | null
          gemini_model_used: string | null
          id: string
          is_saved: boolean | null
          kling_task_id: string | null
          model_metadata: Json | null
          n8n_execution_id: string | null
          processing_metadata: Json | null
          processing_status: string | null
          processing_time_seconds: number | null
          quality_score: number | null
          result_image_url: string | null
          result_video_url: string | null
          shared_publicly: boolean | null
          supports_variations: boolean | null
          updated_at: string | null
          user_id: string
          user_rating: number | null
          video_generation_error: string | null
          video_generation_status: string | null
          video_requested_at: string | null
        }
        Insert: {
          available_poses?: string[] | null
          available_scenes?: string[] | null
          avatar_id?: string | null
          base_try_on_id?: string | null
          base_tryon_result_id?: string | null
          clothing_item_data?: Json | null
          clothing_item_id?: string | null
          created_at?: string | null
          error_message?: string | null
          fal_task_id?: string | null
          gemini_model_used?: string | null
          id?: string
          is_saved?: boolean | null
          kling_task_id?: string | null
          model_metadata?: Json | null
          n8n_execution_id?: string | null
          processing_metadata?: Json | null
          processing_status?: string | null
          processing_time_seconds?: number | null
          quality_score?: number | null
          result_image_url?: string | null
          result_video_url?: string | null
          shared_publicly?: boolean | null
          supports_variations?: boolean | null
          updated_at?: string | null
          user_id: string
          user_rating?: number | null
          video_generation_error?: string | null
          video_generation_status?: string | null
          video_requested_at?: string | null
        }
        Update: {
          available_poses?: string[] | null
          available_scenes?: string[] | null
          avatar_id?: string | null
          base_try_on_id?: string | null
          base_tryon_result_id?: string | null
          clothing_item_data?: Json | null
          clothing_item_id?: string | null
          created_at?: string | null
          error_message?: string | null
          fal_task_id?: string | null
          gemini_model_used?: string | null
          id?: string
          is_saved?: boolean | null
          kling_task_id?: string | null
          model_metadata?: Json | null
          n8n_execution_id?: string | null
          processing_metadata?: Json | null
          processing_status?: string | null
          processing_time_seconds?: number | null
          quality_score?: number | null
          result_image_url?: string | null
          result_video_url?: string | null
          shared_publicly?: boolean | null
          supports_variations?: boolean | null
          updated_at?: string | null
          user_id?: string
          user_rating?: number | null
          video_generation_error?: string | null
          video_generation_status?: string | null
          video_requested_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "virtual_tryon_results_avatar_id_fkey"
            columns: ["avatar_id"]
            isOneToOne: false
            referencedRelation: "user_avatars"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "virtual_tryon_results_base_try_on_id_fkey"
            columns: ["base_try_on_id"]
            isOneToOne: false
            referencedRelation: "virtual_tryon_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "virtual_tryon_results_base_tryon_result_id_fkey"
            columns: ["base_tryon_result_id"]
            isOneToOne: false
            referencedRelation: "virtual_tryon_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "virtual_tryon_results_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      virtual_tryon_variations: {
        Row: {
          created_at: string | null
          id: string
          image_url: string
          metadata: Json | null
          tryon_result_id: string
          user_id: string
          variation_type: string
          variation_value: string | null
        }
        Insert: {
          created_at?: string | null
          id?: string
          image_url: string
          metadata?: Json | null
          tryon_result_id: string
          user_id: string
          variation_type: string
          variation_value?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string
          image_url?: string
          metadata?: Json | null
          tryon_result_id?: string
          user_id?: string
          variation_type?: string
          variation_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "virtual_tryon_variations_tryon_result_id_fkey"
            columns: ["tryon_result_id"]
            isOneToOne: false
            referencedRelation: "virtual_tryon_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "virtual_tryon_variations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          created_at: string
          event_id: string
          event_type: string
          id: string
          metadata: Json | null
          processed_at: string
        }
        Insert: {
          created_at?: string
          event_id: string
          event_type: string
          id?: string
          metadata?: Json | null
          processed_at?: string
        }
        Update: {
          created_at?: string
          event_id?: string
          event_type?: string
          id?: string
          metadata?: Json | null
          processed_at?: string
        }
        Relationships: []
      }
      widget_devices: {
        Row: {
          created_at: string
          device_id: string
          id: string
          last_seen_at: string
          platform: string
          revoked_at: string | null
          token_hash: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          device_id: string
          id?: string
          last_seen_at?: string
          platform?: string
          revoked_at?: string | null
          token_hash: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
          last_seen_at?: string
          platform?: string
          revoked_at?: string | null
          token_hash?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "widget_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      widget_tryon_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          due_at: string
          error_code: string | null
          error_message: string | null
          id: string
          locked_at: string | null
          notification_due_at: string | null
          notification_sent_at: string | null
          outfit_version: number
          planned_outfit_id: string
          retry_count: number
          reveal_at: string | null
          status: string
          tryon_result_id: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          completed_at?: string | null
          created_at?: string
          due_at: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          locked_at?: string | null
          notification_due_at?: string | null
          notification_sent_at?: string | null
          outfit_version: number
          planned_outfit_id: string
          retry_count?: number
          reveal_at?: string | null
          status?: string
          tryon_result_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          due_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          locked_at?: string | null
          notification_due_at?: string | null
          notification_sent_at?: string | null
          outfit_version?: number
          planned_outfit_id?: string
          retry_count?: number
          reveal_at?: string | null
          status?: string
          tryon_result_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "widget_tryon_jobs_planned_outfit_id_fkey"
            columns: ["planned_outfit_id"]
            isOneToOne: false
            referencedRelation: "planned_outfits"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "widget_tryon_jobs_tryon_result_id_fkey"
            columns: ["tryon_result_id"]
            isOneToOne: false
            referencedRelation: "virtual_tryon_results"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "widget_tryon_jobs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      is_fashion_editor: { Args: Record<PropertyKey, never>; Returns: boolean }
      list_fashion_drafts: {
        Args: Record<PropertyKey, never>
        Returns: Database['public']['Tables']['fashion_articles']['Row'][]
      }
      publish_fashion_article: { Args: { p_slug: string }; Returns: undefined }
      discard_fashion_article: { Args: { p_slug: string }; Returns: undefined }
      append_chat_session_message: {
        Args: { p_message: Json; p_session_id: string }
        Returns: undefined
      }
      create_video_from_workflow: {
        Args: {
          p_ai_model?: string
          p_ai_prompt?: string
          p_aspect_ratio?: string
          p_description?: string
          p_duration_seconds?: number
          p_fal_task_id?: string
          p_generation_settings?: Json
          p_n8n_execution_id?: string
          p_related_tryon_id?: string
          p_title?: string
          p_user_id: string
          p_video_source?: string
          p_video_type?: string
          p_video_url: string
        }
        Returns: string
      }
      delete_user: { Args: never; Returns: Json }
      get_video_stats: {
        Args: { video_uuid: string }
        Returns: {
          engagement_rate: number
          total_downloads: number
          total_likes: number
          total_shares: number
          total_views: number
        }[]
      }
      increment_chat_usage: {
        Args: { p_day: string; p_user_id: string }
        Returns: number
      }
      increment_video_views: {
        Args: { video_uuid: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

// Convenience aliases used by the app. Keep these derived from the generated
// schema so they stay current whenever this file is regenerated.
export type Profile = Tables<"profiles">
export type UsageBalance = Tables<"usage_balances">
