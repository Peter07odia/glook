/**
 * AI Services Index
 * Export all AI services for easy importing
 */

// Base services
export * from './base';

// AI-specific services
export { LocalEmmaService } from './chat/LocalEmmaService';

// Type exports for convenience
export type { EmmaConversationRequest, EmmaConversationResponse } from './chat/LocalEmmaService';
