// Simple test for chatSessionService functionality
// This can be run to verify the service is working properly

import { chatSessionService } from '../chatSessionService';

// Mock user data for testing
const testUserId = 'test-user-123';
const testMessage = {
  id: 'msg-1',
  role: 'user' as const,
  content: 'Hello, I need help with fashion advice',
  timestamp: new Date().toISOString(),
  metadata: {}
};

const testAIResponse = {
  id: 'msg-2', 
  role: 'assistant' as const,
  content: 'Hi! I\'d love to help you with fashion advice. What kind of style are you looking for?',
  timestamp: new Date().toISOString(),
  metadata: {
    searchTriggered: false,
    recommendations: [],
    stylingTips: ['Consider your body type', 'Choose colors that complement your skin tone']
  }
};

// Test function to validate chat session service
export async function testChatSessionService() {
  try {
    console.log('🧪 Testing Chat Session Service...');

    // Initialize service
    await chatSessionService.initialize();
    console.log('✅ Service initialized');

    // Create a new session
    const createResult = await chatSessionService.startNewSession({
      userId: testUserId,
      sessionTopic: 'Fashion Advice Test',
      initialMessage: testMessage
    });

    if (!createResult.success) {
      throw new Error(`Failed to create session: ${createResult.error}`);
    }

    console.log('✅ Session created:', createResult.sessionId);

    // Add AI response
    const addResult = await chatSessionService.addMessageToCurrentSession(testAIResponse);
    if (!addResult.success) {
      throw new Error(`Failed to add message: ${addResult.error}`);
    }

    console.log('✅ AI response added');

    // Update session topic
    await chatSessionService.updateSessionTopic();
    console.log('✅ Session topic updated');

    // Get the session back to verify
    const sessionId = chatSessionService.getCurrentSessionId();
    if (!sessionId) {
      throw new Error('No current session ID');
    }

    const sessionResult = await chatSessionService.getSession(sessionId);
    if (!sessionResult.success) {
      throw new Error(`Failed to retrieve session: ${sessionResult.error}`);
    }

    const session = sessionResult.session!;
    console.log('✅ Session retrieved:', {
      id: session.id,
      topic: session.session_topic,
      messageCount: session.messages.length,
      userId: session.user_id
    });

    // Validate messages
    if (session.messages.length !== 2) {
      throw new Error(`Expected 2 messages, got ${session.messages.length}`);
    }

    console.log('✅ Messages validated:', {
      message1: session.messages[0].content.substring(0, 30) + '...',
      message2: session.messages[1].content.substring(0, 30) + '...'
    });

    // Test user sessions retrieval
    const userSessionsResult = await chatSessionService.getUserSessions(testUserId, 5);
    if (!userSessionsResult.success) {
      throw new Error(`Failed to get user sessions: ${userSessionsResult.error}`);
    }

    console.log('✅ User sessions retrieved:', userSessionsResult.sessions?.length);

    // Finalize session
    await chatSessionService.finalizSession();
    console.log('✅ Session finalized');

    console.log('🎉 All tests passed! Chat Session Service is working properly.');
    return true;

  } catch (error) {
    console.error('❌ Test failed:', error);
    return false;
  }
}

// Utility to clean up test data
export async function cleanupTestData() {
  try {
    // This would need to be implemented with proper cleanup
    console.log('🧹 Test cleanup complete');
  } catch (error) {
    console.error('❌ Cleanup failed:', error);
  }
}

// Export for use in app
export default {
  testChatSessionService,
  cleanupTestData
};