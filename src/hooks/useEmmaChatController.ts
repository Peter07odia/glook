import { useCallback, useEffect, useRef, useState } from 'react';
import {
  chatSessionService,
  ChatSessionMessage,
  CreateSessionData
} from '../services/chatSessionService';

interface PersistResult {
  success: boolean;
  error?: string;
  sessionId?: string;
}

/**
 * Centralized controller for persisting Emma chat sessions.
 * Keeps track of the active session identifier and mirrors the messages
 * that have been written to Supabase so we can append without refetching.
 */
export function useEmmaChatController() {
  const [conversationId, setConversationId] = useState<string | null>(
    chatSessionService.getCurrentSessionId()
  );
  const [sessionMessages, setSessionMessages] = useState<ChatSessionMessage[]>([]);

  const sessionMessagesRef = useRef<ChatSessionMessage[]>(sessionMessages);
  sessionMessagesRef.current = sessionMessages;

  const syncSessionState = useCallback(
    (messages: ChatSessionMessage[], nextConversationId: string | null) => {
      sessionMessagesRef.current = messages;
      setSessionMessages(messages);
      setConversationId(nextConversationId);
    },
    []
  );

  const initialize = useCallback(async () => {
    await chatSessionService.initialize();
    syncSessionState([], chatSessionService.getCurrentSessionId());
  }, [syncSessionState]);

  const startNewSession = useCallback(
    async (data: CreateSessionData = {}) => {
      const result = await chatSessionService.startNewSession(data);
      if (!result.success || !result.sessionId) {
        return { success: false, error: result.error };
      }

      syncSessionState(data.initialMessage ? [data.initialMessage] : [], result.sessionId);
      return { success: true, sessionId: result.sessionId };
    },
    [syncSessionState]
  );

  const clearSession = useCallback(async () => {
    await chatSessionService.clearCurrentSession();
    syncSessionState([], null);
  }, [syncSessionState]);

  const persistMessage = useCallback(
    async (message: ChatSessionMessage): Promise<PersistResult> => {
      const snapshot = sessionMessagesRef.current;
      const result = await chatSessionService.addMessageToCurrentSession(message, snapshot);

      if (!result.success) {
        return { success: false, error: result.error };
      }

      const nextMessages = [...snapshot, message];
      const nextConversationId = chatSessionService.getCurrentSessionId();
      syncSessionState(nextMessages, nextConversationId);

      return { success: true, sessionId: nextConversationId ?? undefined };
    },
    [syncSessionState]
  );

  const hydrateFromSession = useCallback(
    async (sessionId: string, messages: ChatSessionMessage[] = []) => {
      await chatSessionService.setCurrentSession(sessionId);
      syncSessionState(messages, sessionId);
    },
    [syncSessionState]
  );

  useEffect(() => {
    // Ensure we mirror the stored conversation id if it changes externally.
    const activeId = chatSessionService.getCurrentSessionId();
    if (activeId && activeId !== conversationId) {
      setConversationId(activeId);
    }
  }, [conversationId]);

  return {
    conversationId,
    sessionMessages,
    initialize,
    persistMessage,
    startNewSession,
    clearSession,
    hydrateFromSession,
    syncSessionState
  };
}

export type EmmaChatController = ReturnType<typeof useEmmaChatController>;
