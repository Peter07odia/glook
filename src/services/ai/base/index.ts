/**
 * AI Base Services
 * Export all base AI services for easy importing
 */

export { AIServiceConfig } from './ServiceConfig';
export { FalService, type FalRequest, type FalResponse, type ProcessingResult, FalServiceError } from './FalService';
export {
  GeminiService,
  GeminiServiceError,
  type ChatMessage,
  type ChatRequest,
  type ChatResponse,
  type SearchAnalysis,
  type StreamCallbacks
} from './GeminiService';
export { AIDataService, type UserAvatar, type VirtualTryOnResult, type AvatarCreationData, type TryOnCreationData, AIDataServiceError } from './DataService';
export { ProgressTracker, ProgressSession, progressTracker, type ProgressUpdate, type ProgressSubscription } from './ProgressTracker';
