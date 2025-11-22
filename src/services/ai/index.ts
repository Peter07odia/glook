/**
 * AI Services Index
 * Export all AI services for easy importing
 */

// Base services
export * from './base';

// AI-specific services
export { LocalAvatarService } from './avatar/LocalAvatarService';
export { LocalVirtualTryOnService } from './tryon/LocalVirtualTryOnService';
export { LocalVideoService } from './video/LocalVideoService';
export { LocalEmmaService } from './chat/LocalEmmaService';

// Type exports for convenience
export type { AvatarCreationRequest, AvatarCreationResponse } from './avatar/LocalAvatarService';
export type { VirtualTryOnRequest, VirtualTryOnResponse, ClothingItem } from './tryon/LocalVirtualTryOnService';
export type { VideoGenerationRequest, VideoGenerationResponse } from './video/LocalVideoService';
export type { EmmaConversationRequest, EmmaConversationResponse } from './chat/LocalEmmaService';