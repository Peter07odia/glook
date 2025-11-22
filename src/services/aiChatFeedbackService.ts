import AsyncStorage from '@react-native-async-storage/async-storage';
import { logger } from '../lib/logger';
import { supabase } from '../lib/supabase';

interface ChatFeedback {
  id: string;
  messageId: string;
  conversationId: string;
  userId?: string;
  feedback: 'thumbs_up' | 'thumbs_down';
  messageContent: string;
  timestamp: string;
  sessionData?: {
    searchQuery?: string;
    searchProvider?: string;
    resultCount?: number;
  };
}

const FEEDBACK_STORAGE_KEY = 'colorsoflife_chat_feedback';
const MAX_STORED_FEEDBACK = 500;

class AIChatFeedbackService {
  private feedbackCache: Map<string, ChatFeedback> = new Map();
  private isInitialized = false;

  /**
   * Initialize the service by loading feedback from local storage
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      const storedFeedback = await this.getStoredFeedback();
      this.feedbackCache = new Map(storedFeedback.map(feedback => [feedback.messageId, feedback]));
      this.isInitialized = true;
      logger.info('AIChatFeedbackService initialized', { count: this.feedbackCache.size }, 'ai-chat-feedback');
    } catch (error) {
      logger.error('Failed to initialize AIChatFeedbackService', error, 'ai-chat-feedback');
      this.isInitialized = true; // Don't block the app
    }
  }

  /**
   * Submit feedback for a chat message
   */
  async submitFeedback(
    messageId: string,
    feedback: 'thumbs_up' | 'thumbs_down',
    messageContent: string,
    conversationId: string,
    userId?: string,
    sessionData?: ChatFeedback['sessionData']
  ): Promise<boolean> {
    try {
      await this.initialize();

      const feedbackEntry: ChatFeedback = {
        id: `feedback_${messageId}_${Date.now()}`,
        messageId,
        conversationId,
        userId: userId || 'anonymous',
        feedback,
        messageContent,
        timestamp: new Date().toISOString(),
        sessionData,
      };

      // Store in cache
      this.feedbackCache.set(messageId, feedbackEntry);

      // Store locally
      await this.saveToStorage();

      // Try to save to Supabase (non-blocking)
      this.saveToSupabase(feedbackEntry).catch(error => {
        logger.error('Failed to save feedback to Supabase', error, 'ai-chat-feedback');
      });

      logger.info('Chat feedback submitted', { 
        messageId, 
        feedback, 
        conversationId,
        hasSessionData: !!sessionData 
      }, 'ai-chat-feedback');

      return true;
    } catch (error) {
      logger.error('Failed to submit chat feedback', error, 'ai-chat-feedback');
      return false;
    }
  }

  /**
   * Get feedback for a specific message
   */
  async getFeedback(messageId: string): Promise<ChatFeedback | null> {
    await this.initialize();
    return this.feedbackCache.get(messageId) || null;
  }

  /**
   * Remove feedback for a message (when user changes their mind)
   */
  async removeFeedback(messageId: string): Promise<boolean> {
    try {
      await this.initialize();
      
      this.feedbackCache.delete(messageId);
      await this.saveToStorage();
      
      logger.info('Chat feedback removed', { messageId }, 'ai-chat-feedback');
      return true;
    } catch (error) {
      logger.error('Failed to remove chat feedback', error, 'ai-chat-feedback');
      return false;
    }
  }

  /**
   * Get all feedback for analytics
   */
  async getAllFeedback(): Promise<ChatFeedback[]> {
    await this.initialize();
    return Array.from(this.feedbackCache.values());
  }

  /**
   * Get feedback stats
   */
  async getFeedbackStats(): Promise<{
    total: number;
    thumbsUp: number;
    thumbsDown: number;
    ratio: number;
  }> {
    await this.initialize();
    
    const feedback = Array.from(this.feedbackCache.values());
    const thumbsUp = feedback.filter(f => f.feedback === 'thumbs_up').length;
    const thumbsDown = feedback.filter(f => f.feedback === 'thumbs_down').length;
    const total = feedback.length;
    const ratio = total > 0 ? thumbsUp / total : 0;

    return {
      total,
      thumbsUp,
      thumbsDown,
      ratio,
    };
  }

  /**
   * Clear all feedback (for reset/testing)
   */
  async clearAllFeedback(): Promise<boolean> {
    try {
      this.feedbackCache.clear();
      await AsyncStorage.removeItem(FEEDBACK_STORAGE_KEY);
      logger.info('All chat feedback cleared', {}, 'ai-chat-feedback');
      return true;
    } catch (error) {
      logger.error('Failed to clear chat feedback', error, 'ai-chat-feedback');
      return false;
    }
  }

  /**
   * Save feedback to local storage
   */
  private async saveToStorage(): Promise<void> {
    try {
      const feedback = Array.from(this.feedbackCache.values());
      
      // Limit storage size by keeping only the most recent feedback
      const limitedFeedback = feedback
        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
        .slice(0, MAX_STORED_FEEDBACK);

      await AsyncStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(limitedFeedback));
      
      // Update cache to match stored data
      if (limitedFeedback.length < feedback.length) {
        this.feedbackCache = new Map(limitedFeedback.map(f => [f.messageId, f]));
      }
    } catch (error) {
      logger.error('Failed to save feedback to storage', error, 'ai-chat-feedback');
    }
  }

  /**
   * Load feedback from local storage
   */
  private async getStoredFeedback(): Promise<ChatFeedback[]> {
    try {
      const stored = await AsyncStorage.getItem(FEEDBACK_STORAGE_KEY);
      if (!stored) return [];

      const feedback = JSON.parse(stored);
      return Array.isArray(feedback) ? feedback : [];
    } catch (error) {
      logger.error('Failed to load stored feedback', error, 'ai-chat-feedback');
      return [];
    }
  }

  /**
   * Save feedback to Supabase for analytics (non-blocking)
   */
  private async saveToSupabase(feedback: ChatFeedback): Promise<void> {
    try {
      const { error } = await supabase
        .from('ai_chat_feedback')
        .upsert({
          id: feedback.id,
          message_id: feedback.messageId,
          conversation_id: feedback.conversationId,
          user_id: feedback.userId,
          feedback_type: feedback.feedback,
          message_content: feedback.messageContent.substring(0, 1000), // Limit length
          session_data: feedback.sessionData,
          created_at: feedback.timestamp,
        }, {
          onConflict: 'message_id'
        });

      if (error) {
        throw error;
      }

      logger.info('Feedback saved to Supabase', { messageId: feedback.messageId }, 'ai-chat-feedback');
    } catch (error) {
      // Don't throw - this is non-blocking
      logger.warn('Supabase feedback save failed (continuing)', error, 'ai-chat-feedback');
    }
  }

  /**
   * Export feedback data for backup/analysis
   */
  async exportFeedback(): Promise<string | null> {
    try {
      const feedback = await this.getAllFeedback();
      return JSON.stringify(feedback, null, 2);
    } catch (error) {
      logger.error('Failed to export feedback', error, 'ai-chat-feedback');
      return null;
    }
  }
}

export const aiChatFeedbackService = new AIChatFeedbackService();
export type { ChatFeedback };