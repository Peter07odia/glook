/**
 * AI Base Services
 * Export all base AI services for easy importing
 */

export { AIServiceConfig } from './ServiceConfig';
export { FalService, type FalRequest, type FalResponse, type ProcessingResult, FalServiceError } from './FalService';
export { OpenAIService, type ChatMessage, type ChatRequest, type ChatResponse, type SearchAnalysis, OpenAIServiceError } from './OpenAIService';
export { AIDataService, type UserAvatar, type VirtualTryOnResult, type AvatarCreationData, type TryOnCreationData, AIDataServiceError } from './DataService';
export { ProgressTracker, ProgressSession, progressTracker, type ProgressUpdate, type ProgressSubscription } from './ProgressTracker';