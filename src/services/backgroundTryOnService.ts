import { virtualTryOnService } from './virtualTryOnService';

interface BackgroundJob {
  id: string;
  userId: string;
  resultId: string;
  startTime: number;
  status: 'processing' | 'completed' | 'failed';
}

interface BackgroundPollResult {
  completed: boolean;
  result?: any;
  error?: string;
}

class BackgroundTryOnService {
  private static activePollers: { [jobId: string]: NodeJS.Timeout } = {};
  private static readonly POLL_INTERVAL = 10000; // 10 seconds
  private static readonly MAX_POLL_DURATION = 300000; // 5 minutes

  /**
   * Start background polling for a try-on result
   * @param job - Background job details
   * @param onComplete - Callback when processing completes
   * @param onFail - Callback when processing fails
   * @returns Polling ID for cleanup
   */
  static startPolling(
    job: BackgroundJob,
    onComplete: (result: any) => void,
    onFail: (error: string) => void
  ): string {
    console.log('🔄 Starting background polling for job:', job.id);

    const startTime = Date.now();
    let pollCount = 0;

    const pollFunction = async () => {
      pollCount++;
      const elapsed = Date.now() - startTime;

      console.log(`📊 Polling attempt ${pollCount} for job ${job.id} (${Math.round(elapsed / 1000)}s elapsed)`);

      // Check if we've exceeded max polling duration
      if (elapsed > this.MAX_POLL_DURATION) {
        console.log('⏰ Polling timeout for job:', job.id);
        this.stopPolling(job.id);
        onFail('Processing timed out after 5 minutes');
        return;
      }

      try {
        const result = await this.checkJobStatus(job.resultId);

        if (result.completed) {
          console.log('✅ Background job completed:', job.id);
          this.stopPolling(job.id);
          onComplete(result.result);
        } else if (result.error) {
          console.log('❌ Background job failed:', job.id, result.error);
          this.stopPolling(job.id);
          onFail(result.error);
        } else {
          // Continue polling
          console.log('⏳ Job still processing, will check again in 10 seconds');
          this.activePollers[job.id] = setTimeout(pollFunction, this.POLL_INTERVAL);
        }
      } catch (error) {
        console.error('💥 Error during background polling:', error);

        // Enhanced error handling with exponential backoff for network errors
        const isNetworkError = error.toString().toLowerCase().includes('network') ||
                              error.toString().toLowerCase().includes('fetch') ||
                              error.message?.toLowerCase().includes('network');

        const maxRetries = isNetworkError ? 5 : 3;
        const backoffDelay = Math.min(this.POLL_INTERVAL * Math.pow(2, pollCount - 1), 60000); // Max 1 minute

        if (pollCount <= maxRetries) {
          console.log(`🔄 Retrying polling due to ${isNetworkError ? 'network' : 'general'} error (attempt ${pollCount}/${maxRetries}), waiting ${backoffDelay/1000}s...`);
          this.activePollers[job.id] = setTimeout(pollFunction, backoffDelay);
        } else {
          console.log(`❌ Max retries (${maxRetries}) exceeded for job ${job.id}`);
          this.stopPolling(job.id);

          // Provide user-friendly error message based on error type
          const errorMessage = isNetworkError
            ? 'Network connection issues prevented completion. Please check your internet connection.'
            : `Processing failed after ${pollCount} attempts: ${error}`;

          onFail(errorMessage);

          // Attempt to mark the database record as failed for cleanup
          try {
            await this.markJobAsFailed(job.resultId);
          } catch (markError) {
            console.error('Failed to mark job as failed in database:', markError);
          }
        }
      }
    };

    // Start first poll after a short delay
    this.activePollers[job.id] = setTimeout(pollFunction, 2000);

    return job.id;
  }

  /**
   * Stop polling for a specific job
   */
  static stopPolling(jobId: string): void {
    if (this.activePollers[jobId]) {
      clearTimeout(this.activePollers[jobId]);
      delete this.activePollers[jobId];
      console.log('🛑 Stopped polling for job:', jobId);
    }
  }

  /**
   * Stop all active polling
   */
  static stopAllPolling(): void {
    console.log('🛑 Stopping all background polling');
    Object.keys(this.activePollers).forEach(jobId => {
      this.stopPolling(jobId);
    });
  }

  /**
   * Check the status of a specific try-on result
   */
  private static async checkJobStatus(resultId: string): Promise<BackgroundPollResult> {
    try {
      // Use existing virtualTryOnService to check status
      const results = await virtualTryOnService.getTryOnResults();
      const targetResult = results.find(r => r.id === resultId);

      if (!targetResult) {
        return {
          completed: false,
          error: 'Result not found'
        };
      }

      // Check if processing is complete
      if (targetResult.processing_status === 'completed' && targetResult.result_image_url) {
        return {
          completed: true,
          result: targetResult
        };
      }

      // Check if processing failed
      if (targetResult.processing_status === 'failed') {
        return {
          completed: false,
          error: 'Try-on processing failed'
        };
      }

      // Still processing
      return {
        completed: false
      };
    } catch (error) {
      console.error('❌ Error checking job status:', error);
      throw error;
    }
  }

  /**
   * Get active polling jobs count
   */
  static getActiveJobsCount(): number {
    return Object.keys(this.activePollers).length;
  }

  /**
   * Get list of active job IDs
   */
  static getActiveJobIds(): string[] {
    return Object.keys(this.activePollers);
  }

  /**
   * Mark a job as failed in the database for cleanup
   */
  private static async markJobAsFailed(resultId: string): Promise<void> {
    try {
      console.log('🚫 Marking job as failed for cleanup:', resultId);
      // Import virtualTryOnService method to update status
      await virtualTryOnService.updateTryOnStatus(resultId, 'failed');
      console.log('✅ Job marked as failed successfully');
    } catch (error) {
      console.error('❌ Failed to mark job as failed:', error);
      // Don't throw here, as this is cleanup and shouldn't fail the main operation
    }
  }
}

export { BackgroundTryOnService };
export type { BackgroundJob, BackgroundPollResult };