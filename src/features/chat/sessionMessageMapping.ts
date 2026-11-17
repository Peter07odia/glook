/**
 * Maps chat messages to and from the rows stored in a chat session. Pure.
 * `modelContext` (what the Gem agent showed) round-trips so history built
 * from a restored session still knows which cards the user saw.
 */
import type { ChatSessionMessage } from '../../services/chatSessionService';
import { parseAdviceAnswer } from './adviceAnswerParser';
import type { ChatMessage } from './types';

export function toSessionMessage(chatMessage: ChatMessage): ChatSessionMessage {
  return {
    id: chatMessage.id,
    role: chatMessage.isUser ? 'user' : 'assistant',
    content: chatMessage.text,
    timestamp: chatMessage.timestamp ? chatMessage.timestamp.toISOString() : new Date().toISOString(),
    metadata: {
      searchTerms: chatMessage.currentSearchTerm ? [chatMessage.currentSearchTerm] : undefined,
      hasSearchOffer: Boolean(chatMessage.showSearchFeedback),
      searchTriggered: Boolean(chatMessage.currentSearchTerm),
      isWeeklyPlan: chatMessage.isWeeklyPlan || undefined,
      weeklyPlanData: chatMessage.weeklyPlanData || undefined,
      outfitData: chatMessage.outfitData || undefined,
      adviceAnswer: chatMessage.adviceAnswer || undefined,
      ...(chatMessage.stylingJourney ? { stylingJourney: chatMessage.stylingJourney } : {}),
      ...(chatMessage.modelContext ? { modelContext: chatMessage.modelContext } : {}),
    },
  };
}

export function fromSessionMessage(sessionMessage: ChatSessionMessage, index: number): ChatMessage {
  const timestamp = sessionMessage.timestamp ? new Date(sessionMessage.timestamp) : new Date();
  const modelContext = sessionMessage.metadata?.modelContext;
  return {
    id: sessionMessage.id || `${timestamp.getTime()}-${index}`,
    text: sessionMessage.content,
    isUser: sessionMessage.role === 'user',
    timestamp,
    ...(sessionMessage.metadata?.stylingJourney?.version === 1 ? { stylingJourney: sessionMessage.metadata.stylingJourney } : {}),
    isWeeklyPlan: sessionMessage.metadata?.isWeeklyPlan,
    weeklyPlanData: sessionMessage.metadata?.weeklyPlanData,
    outfitData: sessionMessage.metadata?.outfitData,
    adviceAnswer: sessionMessage.metadata?.adviceAnswer ?? (
      sessionMessage.role === 'assistant'
        ? parseAdviceAnswer(sessionMessage.content) ?? undefined
        : undefined
    ),
    ...(typeof modelContext === 'string' && modelContext ? { modelContext } : {}),
  };
}
