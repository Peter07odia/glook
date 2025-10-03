/**
 * Progress Tracker
 * Real-time progress tracking for AI operations via Supabase realtime
 */

import { supabase } from '../../../lib/supabase';

export interface ProgressUpdate {
  operationId: string;
  operationType: 'avatar_creation' | 'virtual_tryon' | 'video_generation' | 'chat_processing';
  progress: number; // 0-100, -1 for error
  message: string;
  timestamp: number;
  metadata?: Record<string, any>;
}

export interface ProgressSubscription {
  operationId: string;
  callback: (update: ProgressUpdate) => void;
  channel?: any;
}

export class ProgressTracker {
  private subscriptions: Map<string, ProgressSubscription> = new Map();
  private operationProgress: Map<string, ProgressUpdate> = new Map();

  /**
   * Update progress for an operation
   */
  async updateProgress(
    operationType: ProgressUpdate['operationType'],
    operationId: string,
    progress: number,
    message: string,
    metadata?: Record<string, any>
  ): Promise<void> {
    const update: ProgressUpdate = {
      operationId,
      operationType,
      progress: Math.max(-1, Math.min(100, progress)), // Clamp between -1 and 100
      message,
      timestamp: Date.now(),
      metadata
    };

    try {
      // Store progress locally
      this.operationProgress.set(operationId, update);

      // Broadcast via Supabase realtime
      const channelName = `progress_${operationId}`;

      const channel = supabase.channel(channelName);
      await channel.send({
        type: 'broadcast',
        event: 'progress_update',
        payload: update
      });

      // Log progress
      this.logProgress(update);

      // Update database for persistence (optional)
      await this.persistProgress(update);

    } catch (error) {
      console.error('❌ Failed to update progress:', error);
      // Don't throw - progress updates shouldn't break the main flow
    }
  }

  /**
   * Subscribe to progress updates for an operation
   */
  subscribeToProgress(
    operationId: string,
    callback: (update: ProgressUpdate) => void
  ): () => void {
    try {
      const channelName = `progress_${operationId}`;

      const channel = supabase
        .channel(channelName)
        .on('broadcast', { event: 'progress_update' }, (payload) => {
          const update = payload.payload as ProgressUpdate;

          // Store update locally
          this.operationProgress.set(operationId, update);

          // Call subscriber callback
          callback(update);
        })
        .subscribe();

      // Store subscription
      const subscription: ProgressSubscription = {
        operationId,
        callback,
        channel
      };

      this.subscriptions.set(operationId, subscription);

      // Progress subscription active

      // Return unsubscribe function
      return () => {
        this.unsubscribeFromProgress(operationId);
      };

    } catch (error) {
      console.error('❌ Failed to subscribe to progress:', error);

      // Return empty unsubscribe function
      return () => {};
    }
  }

  /**
   * Unsubscribe from progress updates
   */
  unsubscribeFromProgress(operationId: string): void {
    try {
      const subscription = this.subscriptions.get(operationId);

      if (subscription?.channel) {
        subscription.channel.unsubscribe();
      }

      this.subscriptions.delete(operationId);

      // Progress subscription cleaned up
    } catch (error) {
      console.error('❌ Failed to unsubscribe from progress:', error);
    }
  }

  /**
   * Get current progress for an operation
   */
  getCurrentProgress(operationId: string): ProgressUpdate | null {
    return this.operationProgress.get(operationId) || null;
  }

  /**
   * Clear progress data for an operation
   */
  clearProgress(operationId: string): void {
    this.operationProgress.delete(operationId);
    this.unsubscribeFromProgress(operationId);
  }

  /**
   * Get estimated completion time based on progress
   */
  getEstimatedCompletion(operationId: string): number | null {
    const progress = this.getCurrentProgress(operationId);

    if (!progress || progress.progress <= 0) {
      return null;
    }

    const elapsed = Date.now() - progress.timestamp;
    const remainingProgress = 100 - progress.progress;
    const progressRate = progress.progress / elapsed;

    if (progressRate <= 0) {
      return null;
    }

    return Math.round(remainingProgress / progressRate);
  }

  /**
   * Create progress tracking session for operation
   */
  createProgressSession(
    operationType: ProgressUpdate['operationType'],
    operationId: string,
    initialMessage: string = 'Starting operation...'
  ): ProgressSession {
    return new ProgressSession(this, operationType, operationId, initialMessage);
  }

  /**
   * Log progress update
   */
  private logProgress(update: ProgressUpdate): void {
    const { operationType, operationId, progress, message } = update;

    if (progress === -1) {
      console.error(`❌ ${operationType} [${operationId}]: ${message}`);
    } else if (progress === 100) {
      console.log(`✅ ${operationType} [${operationId}]: ${message}`);
    } else if (progress % 20 === 0 || progress > 90) {
      // Log every 20% or near completion
      console.log(`⏳ ${operationType} [${operationId}]: ${progress}% - ${message}`);
    }
  }

  /**
   * Persist progress to database (optional for recovery)
   */
  private async persistProgress(update: ProgressUpdate): Promise<void> {
    try {
      // Only persist significant milestones to avoid database spam
      if (update.progress === -1 || update.progress === 100 || update.progress % 25 === 0) {
        await supabase
          .from('ai_processing_progress')
          .upsert({
            operation_id: update.operationId,
            operation_type: update.operationType,
            progress_percentage: update.progress,
            status_message: update.message,
            metadata: update.metadata,
            updated_at: new Date(update.timestamp).toISOString()
          }, {
            onConflict: 'operation_id'
          });
      }
    } catch (error) {
      // Ignore persistence errors - they shouldn't break progress updates
      console.warn('⚠️ Failed to persist progress:', error.message);
    }
  }

  /**
   * Clean up all subscriptions and data
   */
  cleanup(): void {
    // Unsubscribe from all progress updates
    for (const operationId of this.subscriptions.keys()) {
      this.unsubscribeFromProgress(operationId);
    }

    // Clear all progress data
    this.operationProgress.clear();

    console.log('🧹 Progress tracker cleaned up');
  }
}

/**
 * Progress Session Helper
 * Convenient wrapper for tracking a single operation's progress
 */
export class ProgressSession {
  private startTime: number;

  constructor(
    private tracker: ProgressTracker,
    private operationType: ProgressUpdate['operationType'],
    private operationId: string,
    initialMessage: string
  ) {
    this.startTime = Date.now();
    this.tracker.updateProgress(operationType, operationId, 0, initialMessage);
  }

  /**
   * Update progress
   */
  async update(progress: number, message: string, metadata?: Record<string, any>): Promise<void> {
    await this.tracker.updateProgress(
      this.operationType,
      this.operationId,
      progress,
      message,
      metadata
    );
  }

  /**
   * Mark as completed
   */
  async complete(message: string = 'Operation completed successfully'): Promise<void> {
    const duration = Date.now() - this.startTime;
    await this.tracker.updateProgress(
      this.operationType,
      this.operationId,
      100,
      message,
      { duration }
    );
  }

  /**
   * Mark as failed
   */
  async fail(message: string, error?: any): Promise<void> {
    const duration = Date.now() - this.startTime;
    await this.tracker.updateProgress(
      this.operationType,
      this.operationId,
      -1,
      message,
      { error: error?.message || error, duration }
    );
  }

  /**
   * Get elapsed time
   */
  getElapsedTime(): number {
    return Date.now() - this.startTime;
  }

  /**
   * Subscribe to updates for this session
   */
  subscribe(callback: (update: ProgressUpdate) => void): () => void {
    return this.tracker.subscribeToProgress(this.operationId, callback);
  }

  /**
   * Clean up this session
   */
  cleanup(): void {
    this.tracker.clearProgress(this.operationId);
  }
}

// Global progress tracker instance
export const progressTracker = new ProgressTracker();