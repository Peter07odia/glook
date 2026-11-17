import { supabase } from '../lib/supabase';
import { ChatIntent, OutfitPlan } from '../types/chat';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Json, Tables } from '../types/database.types';

// Types for chat messages and sessions
export interface ChatSessionMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  metadata?: {
    searchTriggered?: boolean;
    feedback?: 'thumbs_up' | 'thumbs_down' | null;
    searchResults?: any[];
    userInteractions?: any;
    searchMetadata?: any;
    hasSearchOffer?: boolean;
    searchTerms?: string[];
    recommendations?: any[];
    stylingTips?: string[];
    fashionSuggestions?: any[];
    adviceAnswer?: any;
    isWeeklyPlan?: boolean;
    weeklyPlanData?: any;
    outfitData?: any;
    suggestionsContext?: any;
    hasFashionSuggestions?: boolean;
    intentSnapshot?: ChatIntent;
    outfitPlanSnapshot?: OutfitPlan;
    clientTimestamp?: string;
    source?: 'user' | 'assistant';
    contextTag?: string;
    /** Model-visible description of the cards the message showed (Gem agent). */
    modelContext?: string;
    stylingJourney?: import('../features/chat/journeys/model').StylingJourney;
  };
}

export interface ChatSession {
  id: string;
  user_id?: string;
  session_topic?: string;
  user_context?: any;
  messages: ChatSessionMessage[];
  recommended_items?: any[];
  recommended_outfits?: any[];
  satisfaction_rating?: number;
  session_duration_minutes?: number;
  created_at: string;
  updated_at: string;
}

export interface CreateSessionData {
  userId?: string;
  sessionTopic?: string;
  userContext?: any;
  initialMessage?: ChatSessionMessage;
}

export interface UpdateSessionData {
  sessionId: string;
  newMessage?: ChatSessionMessage;
  sessionTopic?: string;
  recommendedItems?: any[];
  recommendedOutfits?: any[];
  satisfactionRating?: number;
  userContext?: any;
}

const asJson = (value: unknown): Json => value as Json;

const parseMessages = (value: Json | null): ChatSessionMessage[] =>
  Array.isArray(value) ? value as unknown as ChatSessionMessage[] : [];

const normalizeChatSession = (row: Tables<'ai_chat_sessions'>): ChatSession => ({
  id: row.id,
  user_id: row.user_id ?? undefined,
  session_topic: row.session_topic ?? undefined,
  user_context: row.user_context ?? undefined,
  messages: parseMessages(row.messages),
  recommended_items: Array.isArray(row.recommended_items) ? row.recommended_items : undefined,
  recommended_outfits: Array.isArray(row.recommended_outfits) ? row.recommended_outfits : undefined,
  satisfaction_rating: row.satisfaction_rating ?? undefined,
  session_duration_minutes: row.session_duration_minutes ?? undefined,
  created_at: row.created_at ?? '',
  updated_at: row.updated_at ?? '',
});

class ChatSessionService {
  private readonly STORAGE_KEY = 'current_chat_session_id';
  private currentSessionId: string | null = null;

  /**
   * Initialize the service and restore current session
   */
  async initialize(): Promise<void> {
    try {
      const storedSessionId = await AsyncStorage.getItem(this.STORAGE_KEY);
      if (storedSessionId) {
        this.currentSessionId = storedSessionId;
        console.log('📋 Restored chat session:', storedSessionId);
      }
    } catch (error) {
      console.error('❌ Failed to initialize chat session service:', error);
    }
  }

  /**
   * Create a new chat session
   */
  async createSession(data: CreateSessionData): Promise<{ success: boolean; sessionId?: string; error?: string }> {
    try {
      console.log('🆕 Creating new chat session...');

      const sessionData = {
        user_id: data.userId || null,
        session_topic: data.sessionTopic || null,
        user_context: asJson(data.userContext || {}),
        messages: asJson(data.initialMessage ? [data.initialMessage] : []),
        recommended_items: asJson([]),
        recommended_outfits: asJson([]),
        satisfaction_rating: null,
        session_duration_minutes: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      const { data: session, error } = await supabase
        .from('ai_chat_sessions')
        .insert(sessionData)
        .select()
        .single();

      if (error) {
        console.error('❌ Failed to create session:', error);
        return { success: false, error: error.message };
      }

      console.log('✅ Created chat session:', session.id);
      
      // Store as current session
      await this.setCurrentSession(session.id);

      return { success: true, sessionId: session.id };

    } catch (error) {
      console.error('❌ Error creating chat session:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Update an existing chat session
   */
  async updateSession(data: UpdateSessionData): Promise<{ success: boolean; error?: string }> {
    try {
      console.log('📝 Updating chat session:', data.sessionId);

      // Append the message via an atomic jsonb concat in the database.
      // A client-side fetch→append→update loses messages when two sends race.
      if (data.newMessage) {
        // Cast matches this file's existing looseness: the generated Database
        // type collapses to `never` for this whole table (pre-existing debt).
        const { error: appendError } = await supabase.rpc('append_chat_session_message', {
          p_session_id: data.sessionId,
          p_message: data.newMessage,
        } as never);

        if (appendError) {
          console.error('❌ Failed to append session message:', appendError);
          return { success: false, error: appendError.message };
        }
      }

      const hasOtherFields =
        data.sessionTopic !== undefined ||
        data.recommendedItems !== undefined ||
        data.recommendedOutfits !== undefined ||
        data.satisfactionRating !== undefined ||
        data.userContext !== undefined;

      if (!hasOtherFields) {
        return { success: true };
      }

      // Prepare update data
      const updateData: any = {
        updated_at: new Date().toISOString()
      };

      let currentSessionRecord:
        | {
            user_context?: any;
          }
        | null = null;

      if (data.userContext !== undefined) {
        const { data: currentSession, error: fetchError } = await supabase
          .from('ai_chat_sessions')
          .select('messages, user_context')
          .eq('id', data.sessionId)
          .single();

        if (fetchError) {
          console.error('❌ Failed to fetch current session data:', fetchError);
          return { success: false, error: fetchError.message };
        }

        currentSessionRecord = currentSession;
      }

      // Update other fields if provided
      if (data.sessionTopic !== undefined) {
        updateData.session_topic = data.sessionTopic;
      }
      if (data.recommendedItems !== undefined) {
        updateData.recommended_items = data.recommendedItems;
      }
      if (data.recommendedOutfits !== undefined) {
        updateData.recommended_outfits = data.recommendedOutfits;
      }
      if (data.satisfactionRating !== undefined) {
        updateData.satisfaction_rating = data.satisfactionRating;
      }
      if (data.userContext !== undefined) {
        if (
          data.userContext &&
          typeof data.userContext === 'object' &&
          !Array.isArray(data.userContext)
        ) {
          const existingUserContext =
            currentSessionRecord?.user_context &&
            typeof currentSessionRecord.user_context === 'object' &&
            !Array.isArray(currentSessionRecord.user_context)
              ? currentSessionRecord.user_context
              : {};

          updateData.user_context = {
            ...existingUserContext,
            ...data.userContext
          };
        } else {
          updateData.user_context = data.userContext;
        }
      }

      const { error: updateError } = await supabase
        .from('ai_chat_sessions')
        .update(updateData)
        .eq('id', data.sessionId);

      if (updateError) {
        console.error('❌ Failed to update session:', updateError);
        return { success: false, error: updateError.message };
      }

      console.log('✅ Updated chat session successfully');
      return { success: true };

    } catch (error) {
      console.error('❌ Error updating chat session:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Get current session ID
   */
  getCurrentSessionId(): string | null {
    return this.currentSessionId;
  }

  /**
   * Persist the active session identifier
   */
  async setCurrentSession(sessionId: string | null): Promise<void> {
    this.currentSessionId = sessionId;

    try {
      if (sessionId) {
        await AsyncStorage.setItem(this.STORAGE_KEY, sessionId);
      } else {
        await AsyncStorage.removeItem(this.STORAGE_KEY);
      }
    } catch (error) {
      console.error('❌ Failed to persist current session:', error);
    }
  }

  /**
   * Start a new session (create and set as current)
   */
  async startNewSession(data: CreateSessionData): Promise<{ success: boolean; sessionId?: string; error?: string }> {
    const result = await this.createSession(data);
    if (result.success && result.sessionId) {
      await this.setCurrentSession(result.sessionId);
    }
    return result;
  }

  /**
   * Add a message to the current session
   */
  async addMessageToCurrentSession(
    message: ChatSessionMessage
  ): Promise<{ success: boolean; error?: string }> {
    if (!this.currentSessionId) {
      // Create a new session if none exists
      const createResult = await this.startNewSession({
        initialMessage: message
      });
      return createResult.success
        ? { success: true }
        : { success: false, error: createResult.error };
    }

    return await this.updateSession({
      sessionId: this.currentSessionId,
      newMessage: message
    });
  }

  /**
   * Generate session topic from messages
   */
  generateSessionTopic(messages: ChatSessionMessage[]): string {
    if (messages.length === 0) return 'Fashion Chat';

    // Get first user message
    const firstUserMessage = messages.find(m => m.role === 'user');
    if (!firstUserMessage) return 'Fashion Chat';

    const content = firstUserMessage.content.toLowerCase();
    
    // Extract topic based on keywords
    if (content.includes('date') || content.includes('romantic')) {
      return 'Date Night Style';
    } else if (content.includes('work') || content.includes('office') || content.includes('professional')) {
      return 'Work/Professional Outfits';
    } else if (content.includes('wedding') || content.includes('formal')) {
      return 'Formal Event Styling';
    } else if (content.includes('vacation') || content.includes('travel')) {
      return 'Travel & Vacation Looks';
    } else if (content.includes('summer') || content.includes('winter') || content.includes('spring') || content.includes('fall')) {
      return 'Seasonal Fashion';
    } else if (content.includes('dress') || content.includes('outfit')) {
      return 'Outfit Coordination';
    } else if (content.includes('color') || content.includes('match')) {
      return 'Color & Style Matching';
    } else {
      // Use first few words, capitalize first letter
      const words = firstUserMessage.content.split(' ').slice(0, 3).join(' ');
      return words.charAt(0).toUpperCase() + words.slice(1);
    }
  }

  /**
   * Update session topic automatically based on conversation
   */
  async updateSessionTopic(sessionId?: string): Promise<void> {
    const targetSessionId = sessionId || this.currentSessionId;
    if (!targetSessionId) return;

    try {
      // Get current session
      const { data: session, error } = await supabase
        .from('ai_chat_sessions')
        .select('messages, session_topic')
        .eq('id', targetSessionId)
        .single();

      if (error || !session) return;

      // Only generate topic if none exists and we have messages
      const messages = parseMessages(session.messages);
      if (!session.session_topic && messages.length > 0) {
        const topic = this.generateSessionTopic(messages);
        await this.updateSession({
          sessionId: targetSessionId,
          sessionTopic: topic
        });
        console.log('🏷️ Generated session topic:', topic);
      }
    } catch (error) {
      console.error('❌ Failed to update session topic:', error);
    }
  }

  /**
   * Get user's recent sessions
   */
  async getUserSessions(userId: string, limit: number = 10): Promise<{ success: boolean; sessions?: ChatSession[]; error?: string }> {
    try {
      const { data: sessions, error } = await supabase
        .from('ai_chat_sessions')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .limit(limit);

      if (error) {
        console.error('❌ Failed to fetch user sessions:', error);
        return { success: false, error: error.message };
      }

      return { success: true, sessions: (sessions ?? []).map(normalizeChatSession) };

    } catch (error) {
      console.error('❌ Error fetching user sessions:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Get a specific session by ID
   */
  async getSession(sessionId: string): Promise<{ success: boolean; session?: ChatSession; error?: string }> {
    try {
      // maybeSingle() returns null (not a PGRST116 throw) when the row is
      // gone — a stale stored session id is a normal condition, not an error.
      const { data: session, error } = await supabase
        .from('ai_chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();

      if (error) {
        console.error('❌ Failed to fetch session:', error);
        return { success: false, error: error.message };
      }

      if (!session) {
        return { success: false, error: 'not_found' };
      }

      return { success: true, session: normalizeChatSession(session) };

    } catch (error) {
      console.error('❌ Error fetching session:', error);
      return { 
        success: false, 
        error: error instanceof Error ? error.message : 'Unknown error' 
      };
    }
  }

  /**
   * Clear current session (start fresh)
   */
  async clearCurrentSession(): Promise<void> {
    try {
      await this.setCurrentSession(null);
      console.log('🗑️ Cleared current session');
    } catch (error) {
      console.error('❌ Failed to clear current session:', error);
    }
  }

  /**
   * Calculate session duration and update
   */
  async finalizSession(sessionId?: string): Promise<void> {
    const targetSessionId = sessionId || this.currentSessionId;
    if (!targetSessionId) return;

    try {
      const { data: session, error } = await supabase
        .from('ai_chat_sessions')
        .select('created_at, updated_at')
        .eq('id', targetSessionId)
        .single();

      if (error || !session) return;

      const createdAt = new Date(session.created_at);
      const updatedAt = new Date(session.updated_at);
      const durationMinutes = Math.round((updatedAt.getTime() - createdAt.getTime()) / (1000 * 60));

      await this.updateSession({
        sessionId: targetSessionId,
        userContext: { sessionFinalized: true }
      });

      // Update duration
      await supabase
        .from('ai_chat_sessions')
        .update({ session_duration_minutes: durationMinutes })
        .eq('id', targetSessionId);

      console.log(`⏱️ Finalized session ${targetSessionId}, duration: ${durationMinutes} minutes`);
    } catch (error) {
      console.error('❌ Failed to finalize session:', error);
    }
  }
}

// Export singleton instance
export const chatSessionService = new ChatSessionService();
export default chatSessionService;
