import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Image,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Send, Bot, User, AlertCircle, ThumbsUp, ThumbsDown, Heart } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { aiStylistService } from '../../services/aiStylistService';
import { useAuth } from '../../contexts/AuthContext';
import { basicFashionSearch, fashionSearch, FashionSearchResult } from '../../services/basicFashionSearch';
import { SearchProviderType } from '../../services/searchProviders';
import { savedItemsService } from '../../services/savedItemsService';
import { aiChatFeedbackService } from '../../services/aiChatFeedbackService';
import { productAdviceExtractor } from '../../services/productAdviceExtractor';
import { chatSessionService } from '../../services/chatSessionService';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { VisualResultCard } from '../ui/VisualResultCard';

interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  isError?: boolean;
  recommendations?: any[];
  stylingTips?: string[];
  searchResults?: FashionSearchResult[];
  isSearching?: boolean;
  isExpanded?: boolean;
  userFeedback?: 'thumbs_up' | 'thumbs_down' | null;
  searchMetadata?: any;
  hasSearchOffer?: boolean;
  searchTerms?: string[];
  originalText?: string;
  showSearchFeedback?: boolean;
  searchFeedbackGiven?: boolean;
  hasMoreResults?: boolean;
  currentSearchTerm?: string;
}

const STYLIST_NAME = "Emma";
const STYLIST_IMAGE_URL = "https://images.unsplash.com/photo-1551836022-deb4988cc6c0?w=150&h=150&fit=crop&crop=face&auto=format&q=80";

// Fashion chat suggestions that appear when text input is focused
const FASHION_CHAT_SUGGESTIONS = [
  // Style advice
  "What should I wear for a first date?",
  "Help me style a black dress",
  "What colors look good with brown?",
  "How to dress for a job interview?",
  
  // Occasions
  "Beach vacation outfit ideas",
  "Wedding guest outfit help",
  "Business casual looks",
  "Date night outfit inspiration",
  
  // Specific items
  "Show me summer dresses",
  "Help me find the perfect jeans",
  "I need a new handbag",
  "Looking for comfortable sneakers",
  
  // Style types
  "Minimalist fashion tips",
  "Boho style inspiration",
  "Streetwear outfit ideas",
  "Classic wardrobe essentials",
  
  // Color coordination
  "What goes with navy blue?",
  "Help me mix patterns",
  "Neutral color combinations",
  "Bold color outfit ideas",
  
  // Seasonal
  "Fall fashion trends",
  "Winter coat recommendations",
  "Spring outfit ideas",
  "Summer wardrobe must-haves",
  
  // Body type & fit
  "Flattering styles for my body",
  "How to style oversized clothes",
  "Best jeans for my figure",
  "Petite styling tips",
  
  // Accessories
  "How to accessorize outfits",
  "Statement jewelry styling",
  "Bag and shoes pairing",
  "Scarf styling ideas"
];

export default function AIChatStylistScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [conversationId] = useState(() => 
    aiStylistService.generateConversationId(user?.id || 'anonymous')
  );
  const flatListRef = useRef<FlatList>(null);
  const textInputRef = useRef<TextInput>(null);
  
  // Product modal states - using a type compatible with ProductPreviewModal
  const [selectedProduct, setSelectedProduct] = useState<{
    id: string;
    title: string;
    brand?: string;
    price?: string;
    originalPrice?: string;
    image?: string;
    description?: string;
    url?: string;
    source?: 'web' | 'database';
    rating?: number;
    reviewCount?: number;
    discount?: number;
  } | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  
  // Search and feedback states
  const [savedItemIds, setSavedItemIds] = useState<Set<string>>(new Set());
  const [selectedProvider, setSelectedProvider] = useState<SearchProviderType>('google_shopping');
  

  useEffect(() => {
    // Auto-scroll to bottom when new messages are added
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  // Cleanup: finalize chat session when component unmounts
  useEffect(() => {
    return () => {
      // Finalize session on component unmount
      const finalizeSession = async () => {
        try {
          await chatSessionService.finalizSession();
        } catch (error) {
          console.error('❌ Failed to finalize chat session on unmount:', error);
        }
      };
      
      finalizeSession();
    };
  }, []);

  // Initialize saved items, feedback, and chat session services
  useEffect(() => {
    const initializeServices = async () => {
      try {
        // Initialize all services in parallel
        await Promise.all([
          savedItemsService.initialize(),
          aiChatFeedbackService.initialize(),
          chatSessionService.initialize()
        ]);
        
        const savedItems = await savedItemsService.getSavedItems();
        setSavedItemIds(new Set(savedItems.map(item => item.id)));
        
        console.log('✅ All services initialized successfully');
      } catch (error) {
        console.error('Failed to initialize services:', error);
      }
    };
    
    initializeServices();
  }, []);

  // Legacy search function - now replaced by Emma-first + OpenAI coordination
  // Kept for potential fallback scenarios
  const legacyDirectSearch = async (searchQuery: string): Promise<FashionSearchResult[]> => {
    try {
      const searchResponse = await fashionSearch.searchFashion(searchQuery, selectedProvider);
      if (searchResponse.success) {
        return searchResponse.results.slice(0, 4);
      }
      return [];
    } catch (error) {
      console.error('Legacy search failed:', error);
      return [];
    }
  };

  // Simple text formatting
  const formatAIText = (text: string): string => {
    return text
      .replace(/\*\*(.*?)\*\*/g, '$1') // Remove bold markdown
      .replace(/!\[Image\]\([^)]+\)/g, '') // Remove image links
      .trim();
  };

  // Generate engaging loading messages
  const getEngagingLoadingMessage = (): string => {
    const messages = [
      "Emma is curating the perfect look for you... ✨",
      "Styling something amazing just for you... 👗",
      "Emma's picking out beautiful pieces... 💫",
      "Creating your personalized style recommendations... 🎨",
      "Emma's working on something gorgeous... ✨",
      "Crafting the perfect outfit ideas for you... 👠",
      "Emma's browsing through stunning options... 💎",
      "Putting together your dream wardrobe... 🌟",
      "Emma's selecting pieces that'll make you shine... ✨",
      "Designing the perfect look just for you... 🎯"
    ];
    
    return messages[Math.floor(Math.random() * messages.length)];
  };

  // Parse Emma's response for search offers
  const parseSearchOffer = (text: string): { hasOffer: boolean; searchTerms: string[]; textWithoutOffer: string } => {
    const searchPattern = /Would you like me to search for (.+?) to show you some options\?/i;
    const match = text.match(searchPattern);
    
    if (match) {
      const searchTermsText = match[1];
      // Split by 'and' or commas, clean up terms
      const searchTerms = searchTermsText
        .split(/\s+and\s+|,\s*/)
        .map(term => term.trim())
        .filter(term => term.length > 0);
      
      const textWithoutOffer = text.replace(searchPattern, '').trim();
      
      return {
        hasOffer: true,
        searchTerms,
        textWithoutOffer
      };
    }
    
    return {
      hasOffer: false,
      searchTerms: [],
      textWithoutOffer: text
    };
  };

  // Toggle expanded state for a message
  const toggleExpanded = (messageId: string) => {
    setMessages(prev => prev.map(msg => 
      msg.id === messageId ? { ...msg, isExpanded: !msg.isExpanded } : msg
    ));
  };

  // Removed toggleCarouselExpanded - no longer needed with 4-item limit

  // Handle user feedback (thumbs up/down)
  const handleFeedback = async (messageId: string, feedback: 'thumbs_up' | 'thumbs_down') => {
    // Find the message to get its content and metadata
    const message = messages.find(msg => msg.id === messageId);
    if (!message) return;
    
    // Check if user is toggling off existing feedback
    const isRemovingFeedback = message.userFeedback === feedback;
    
    // Update UI immediately
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, userFeedback: isRemovingFeedback ? null : feedback }
        : msg
    ));
    
    try {
      if (isRemovingFeedback) {
        // Remove feedback
        await aiChatFeedbackService.removeFeedback(messageId);
        console.log('💬 Feedback removed for message:', messageId);
      } else {
        // Submit new feedback
        const sessionData = message.searchMetadata ? {
          searchQuery: message.searchMetadata.searchQuery,
          searchProvider: message.searchMetadata.usedProvider,
          resultCount: message.searchResults?.length || 0,
        } : undefined;

        const success = await aiChatFeedbackService.submitFeedback(
          messageId,
          feedback,
          message.text,
          conversationId,
          user?.id,
          sessionData
        );
        
        if (success) {
          console.log('💬 User feedback saved:', feedback, 'for message:', messageId);
        } else {
          console.warn('⚠️ Failed to save feedback, but UI updated');
        }
      }

      // Also update the chat session with feedback metadata
      try {
        const currentSessionId = chatSessionService.getCurrentSessionId();
        if (currentSessionId) {
          // Get current session and update the specific message with feedback
          const sessionResult = await chatSessionService.getSession(currentSessionId);
          if (sessionResult.success && sessionResult.session) {
            // Update message feedback in session - note: we're not re-saving the full messages array
            // This is just for reference, the actual feedback is stored in aiChatFeedbackService

            await chatSessionService.updateSession({
              sessionId: currentSessionId,
              userContext: { 
                ...sessionResult.session.user_context,
                lastFeedbackUpdate: new Date().toISOString() 
              }
            });

            console.log('💾 Feedback updated in chat session');
          }
        }
      } catch (sessionError) {
        console.error('❌ Failed to update feedback in chat session:', sessionError);
      }

    } catch (error) {
      console.error('❌ Error handling feedback:', error);
      // Don't revert UI - feedback is still useful even if not saved
    }
  };

  // Handle saving items (like button)
  const handleSaveItem = async (item: FashionSearchResult) => {
    try {
      const savedItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        originalPrice: item.originalPrice,
        image: item.image,
        source: item.source === 'image' ? 'web' : item.source as 'web' | 'database',
        url: item.url,
        savedAt: new Date().toISOString(),
      };

      const success = await savedItemsService.toggleItemSaved(savedItem);
      
      if (success) {
        // Update saved items state
        setSavedItemIds(prev => {
          const newSet = new Set(prev);
          if (newSet.has(item.id)) {
            newSet.delete(item.id);
          } else {
            newSet.add(item.id);
          }
          return newSet;
        });
        
        console.log('✅ Item save toggled:', item.title);
      }
    } catch (error) {
      console.error('❌ Failed to save item:', error);
    }
  };

  // Handle adding items to wardrobe (try-on button)
  const handleAddToWardrobe = async (item: FashionSearchResult) => {
    try {
      console.log('👗 Item added to wardrobe for try-on:', item.title);
      
      // TODO: Add specific wardrobe/try-on functionality here
      // This should be different from the save/like functionality
      // For now, we'll just log it but you can add:
      // - Navigate to try-on screen
      // - Add to a separate wardrobe collection
      // - Trigger virtual try-on flow
      
      // Example navigation (uncomment when ready):
      // navigation.navigate('TryOn', { selectedItem: item });
      
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
    }
  };

  // Handle search offer button press with progressive loading
  const handleSearchOffer = async (searchTerm: string) => {
    console.log('🔍 User accepted progressive search for:', searchTerm);
    setIsTyping(true);

    // Create initial search message that will be updated progressively
    const searchMessageId = Date.now().toString();
    const initialSearchMessage: ChatMessage = {
      id: searchMessageId,
      text: `Searching for ${searchTerm}... 🔍`,
      isUser: false,
      timestamp: new Date(),
      isError: false,
      searchResults: [],
      isSearching: true,
      isExpanded: false,
      showSearchFeedback: false,
      searchFeedbackGiven: false,
      hasMoreResults: false,
      currentSearchTerm: searchTerm,
      searchMetadata: {
        searchQuery: searchTerm,
        usedProvider: 'progressive',
        resultCount: 0,
        totalAvailable: 0,
        isProgressive: true,
        stagesComplete: 0,
        totalStages: 3
      }
    };

    // Add initial message
    setMessages(prev => [...prev, initialSearchMessage]);

    try {
      // Import the orchestrator
      const { asyncSearchOrchestrator } = await import('../../services/asyncSearchOrchestrator');
      
      let allResults: FashionSearchResult[] = [];
      let stagesCompleted = 0;

      // Start progressive search
      const finalResults = await asyncSearchOrchestrator.searchProgressive(
        searchTerm,
        (stageResult) => {
          // Progressive update callback
          stagesCompleted++;
          allResults = [...allResults, ...stageResult.results];
          
          // Remove duplicates and limit to 4 results for UI
          const uniqueResults = allResults
            .filter((item, index, self) => 
              index === self.findIndex(t => t.url === item.url || t.title === item.title)
            )
            .slice(0, 4);

          // Update the search message progressively
          setMessages(prevMessages => 
            prevMessages.map(msg => {
              if (msg.id === searchMessageId) {
                const stageEmoji = stageResult.stage === 'brave' ? '🔍' : 
                                 stageResult.stage === 'google' ? '🛍️' : '🕷️';
                const stageText = stageResult.stage === 'brave' ? 'Found trending styles' :
                                 stageResult.stage === 'google' ? 'Found products' : 'Enriching details';

                return {
                  ...msg,
                  text: stagesCompleted === 3 
                    ? `Here are ${uniqueResults.length} ${searchTerm} options I found for you:`
                    : `Searching for ${searchTerm}... ${stageEmoji} ${stageText} (${stagesCompleted}/3)`,
                  searchResults: uniqueResults,
                  isSearching: stagesCompleted < 3,
                  showSearchFeedback: stagesCompleted === 3,
                  hasMoreResults: uniqueResults.length === 4,
                  searchMetadata: {
                    ...msg.searchMetadata!,
                    resultCount: uniqueResults.length,
                    totalAvailable: allResults.length,
                    stagesComplete: stagesCompleted,
                    [`${stageResult.stage}Timing`]: stageResult.stageTiming,
                    [`${stageResult.stage}Count`]: stageResult.results.length
                  }
                };
              }
              return msg;
            })
          );

          console.log(`✅ Stage ${stagesCompleted} complete: ${stageResult.stage} (${stageResult.stageTiming}ms) - ${stageResult.results.length} results`);
        }
      );

      // Final update with complete results
      const finalUniqueResults = finalResults
        .filter((item, index, self) => 
          index === self.findIndex(t => t.url === item.url || t.title === item.title)
        )
        .slice(0, 4);

      setMessages(prevMessages => 
        prevMessages.map(msg => {
          if (msg.id === searchMessageId) {
            return {
              ...msg,
              text: finalUniqueResults.length > 0 
                ? `Here are ${finalUniqueResults.length} ${searchTerm} options I found for you:`
                : `I couldn't find specific products for "${searchTerm}" right now. Try being more specific or ask about different items!`,
              searchResults: finalUniqueResults,
              isSearching: false,
              showSearchFeedback: finalUniqueResults.length > 0,
              hasMoreResults: finalResults.length > 4,
              searchMetadata: {
                ...msg.searchMetadata!,
                resultCount: finalUniqueResults.length,
                totalAvailable: finalResults.length,
                stagesComplete: 3,
                isComplete: true,
                totalTime: asyncSearchOrchestrator.getCurrentState()?.totalTiming || 0
              }
            };
          }
          return msg;
        })
      );

      // Clean up orchestrator
      asyncSearchOrchestrator.cleanup();

      // Track successful search
      console.log('✅ Progressive search completed:', {
        query: searchTerm,
        resultCount: finalUniqueResults.length,
        totalTime: asyncSearchOrchestrator.getCurrentState()?.totalTiming
      });

      // Save search results to chat session
      try {
        await chatSessionService.addMessageToCurrentSession({
          id: searchMessageId,
          role: 'assistant',
          content: finalUniqueResults.length > 0 
            ? `Here are ${finalUniqueResults.length} ${searchTerm} options I found for you:`
            : `I couldn't find specific products for "${searchTerm}" right now. Try being more specific or ask about different items!`,
          timestamp: new Date().toISOString(),
          metadata: {
            searchTriggered: true,
            searchResults: finalUniqueResults,
            searchMetadata: {
              searchQuery: searchTerm,
              usedProvider: 'progressive',
              resultCount: finalUniqueResults.length,
              totalAvailable: finalResults.length,
              isProgressive: true,
              stagesComplete: 3,
              isComplete: true,
              totalTime: asyncSearchOrchestrator.getCurrentState()?.totalTiming || 0
            }
          }
        });

        // Update session with recommended items
        if (finalUniqueResults.length > 0 && chatSessionService.getCurrentSessionId()) {
          await chatSessionService.updateSession({
            sessionId: chatSessionService.getCurrentSessionId()!,
            recommendedItems: finalUniqueResults
          });
        }

        console.log('💾 Search results saved to chat session');
      } catch (saveError) {
        console.error('❌ Failed to save search results to chat session:', saveError);
      }

    } catch (error) {
      console.error('❌ Progressive search failed:', error);
      
      // Update with error message
      setMessages(prevMessages => 
        prevMessages.map(msg => {
          if (msg.id === searchMessageId) {
            return {
              ...msg,
              text: `Sorry, I couldn't perform the search right now. Please try again!`,
              searchResults: [],
              isSearching: false,
              isError: true,
              showSearchFeedback: false,
              hasMoreResults: false,
              searchMetadata: {
                ...msg.searchMetadata!,
                isComplete: true,
                error: true
              }
            };
          }
          return msg;
        })
      );
    } finally {
      setIsTyping(false);
    }
  };

  // Handle declining search offer
  const handleDeclineSearch = (messageId: string) => {
    console.log('❌ User declined search offer');
    // Hide the search offer buttons
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, hasSearchOffer: false }
        : msg
    ));
  };

  // Handle search feedback - user loves the results
  const handleLoveResults = (messageId: string) => {
    console.log('😍 User loves the search results');
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, showSearchFeedback: false, searchFeedbackGiven: true }
        : msg
    ));
  };

  // Handle show more results
  const handleShowMoreResults = async (messageId: string, searchTerm: string) => {
    console.log('🔍 User wants more results for:', searchTerm);
    setIsTyping(true);

    try {
      // Hide feedback buttons for current message
      setMessages(prev => prev.map(msg => 
        msg.id === messageId 
          ? { ...msg, showSearchFeedback: false, searchFeedbackGiven: true }
          : msg
      ));

      // Perform search for more results
      const searchResponse = await fashionSearch.searchFashion(
        searchTerm,
        selectedProvider
      );

      const additionalResults = searchResponse.results
        .filter((item): item is FashionSearchResult => item.source === 'web')
        .slice(4, 8); // Get next 4 results

      if (additionalResults.length > 0) {
        const moreResultsMessage: ChatMessage = {
          id: Date.now().toString(),
          text: `Here are ${additionalResults.length} more ${searchTerm} options:`,
          isUser: false,
          timestamp: new Date(),
          isError: false,
          searchResults: additionalResults,
          isSearching: false,
          isExpanded: false,
          showSearchFeedback: true,
          searchFeedbackGiven: false,
          hasMoreResults: searchResponse.results.length > 8,
          currentSearchTerm: searchTerm,
          searchMetadata: {
            searchQuery: searchTerm,
            usedProvider: selectedProvider,
            resultCount: additionalResults.length,
            totalAvailable: searchResponse.results.length,
            isAdditional: true
          }
        };

        setMessages(prev => [...prev, moreResultsMessage]);
        console.log('✅ Additional search completed:', additionalResults.length, 'products');
      } else {
        const noMoreResultsMessage: ChatMessage = {
          id: Date.now().toString(),
          text: `That's all the ${searchTerm} options I could find! Would you like to try searching for something else?`,
          isUser: false,
          timestamp: new Date(),
          isError: false,
          isSearching: false,
          isExpanded: false,
        };
        setMessages(prev => [...prev, noMoreResultsMessage]);
      }
    } catch (error) {
      console.error('❌ Additional search failed:', error);
      const errorMessage: ChatMessage = {
        id: Date.now().toString(),
        text: `Sorry, I couldn't find more results right now. Please try again!`,
        isUser: false,
        timestamp: new Date(),
        isError: true,
        isSearching: false,
        isExpanded: false,
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };

  // Handle try different items
  const handleTryDifferentItems = (messageId: string) => {
    console.log('❌ User wants different items');
    
    // Hide the search results and add Emma's follow-up
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, showSearchFeedback: false, searchResults: [] }
        : msg
    ));

    // Add Emma's follow-up message
    const followUpMessage: ChatMessage = {
      id: Date.now().toString(),
      text: `No problem! What specific type of items would you like to see instead? I can search for different styles, colors, or categories.`,
      isUser: false,
      timestamp: new Date(),
      isError: false,
      isSearching: false,
      isExpanded: false,
    };

    setMessages(prev => [...prev, followUpMessage]);
  };

  const sendMessage = async () => {
    if (!inputText.trim() || isTyping) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      text: inputText.trim(),
      isUser: true,
      timestamp: new Date(),
    };

    // Add Emma's greeting if this is the first message
    const isFirstMessage = messages.length === 0;
    
    setMessages(prev => [...prev, userMessage]);
    const messageText = inputText.trim();
    setInputText('');
    setIsTyping(true);

    try {
      console.log('💬 Emma-first flow: Sending message to n8n...');
      
      // STEP 1: Always get Emma's natural response first
      const response = await aiStylistService.sendMessage({
        message: messageText,
        userId: user?.id || 'anonymous',
        conversationId: conversationId,
      });

      if (!response.success) {
        throw new Error('Emma response failed');
      }

      // STEP 2: Display Emma's natural response immediately
      const responseText = isFirstMessage 
        ? `Hi there! Great to meet you! 👋✨ ${formatAIText(response.message)}`
        : formatAIText(response.message);
        
      const aiMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: responseText,
        isUser: false,
        timestamp: new Date(),
        isError: false,
        recommendations: response.recommendations,
        stylingTips: response.stylingTips,
        isSearching: false, // No loading indicator for Emma's response
        isExpanded: false,
      };
      
      setMessages(prev => [...prev, aiMessage]);
      console.log('✅ Emma responded naturally first');

      // STEP 2.5: Save messages to chat session
      try {
        // Save user message
        await chatSessionService.addMessageToCurrentSession({
          id: userMessage.id,
          role: 'user',
          content: userMessage.text,
          timestamp: userMessage.timestamp.toISOString(),
          metadata: {}
        });

        // Save AI response
        await chatSessionService.addMessageToCurrentSession({
          id: aiMessage.id,
          role: 'assistant',
          content: aiMessage.text,
          timestamp: aiMessage.timestamp.toISOString(),
          metadata: {
            searchTriggered: response.metadata?.searchTriggered || false,
            recommendations: response.recommendations,
            stylingTips: response.stylingTips,
            searchMetadata: response.metadata
          }
        });

        // Auto-generate session topic if this is the first conversation
        if (isFirstMessage) {
          await chatSessionService.updateSessionTopic();
        }

        console.log('💾 Messages saved to chat session successfully');
      } catch (saveError) {
        console.error('❌ Failed to save messages to chat session:', saveError);
        // Don't throw - saving shouldn't break the chat flow
      }

      // STEP 3: Check if Emma is offering a product search
      const searchOffer = parseSearchOffer(response.message);
      
      if (searchOffer.hasOffer) {
        console.log('🔍 Emma is offering search for:', searchOffer.searchTerms);
        
        // Update the message to show search offer buttons
        setMessages(prev => prev.map(msg => 
          msg.id === aiMessage.id 
            ? { 
                ...msg, 
                hasSearchOffer: true,
                searchTerms: searchOffer.searchTerms,
                originalText: searchOffer.textWithoutOffer
              }
            : msg
        ));
      } else {
        console.log('💬 Emma is having a regular conversation');
      }
      
    } catch (error) {
      console.error('Error in Emma-first flow:', error);
      
      const errorMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: "I apologize, but I'm having trouble connecting right now. Please check your internet connection and try again.",
        isUser: false,
        timestamp: new Date(),
        isError: true,
      };
      
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsTyping(false);
    }
  };


  // Enhanced conversation saving is now handled by aiStylistService.saveEnhancedConversation()

  const retryMessage = async (messageText: string) => {
    setIsTyping(true);
    
    try {
      const response = await aiStylistService.sendMessage({
        message: messageText,
        userId: user?.id || 'anonymous',
        conversationId: conversationId,
      });

      const aiMessage: ChatMessage = {
        id: Date.now().toString(),
        text: response.message,
        isUser: false,
        timestamp: new Date(),
        isError: !response.success,
        recommendations: response.recommendations,
        stylingTips: response.stylingTips,
      };
      
      setMessages(prev => [...prev, aiMessage]);
      
    } catch (error) {
      Alert.alert(
        'Connection Error', 
        'Still having trouble connecting. Please check your internet connection and try again later.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsTyping(false);
    }
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    // Split text by lines and show first 3 lines, then "More" for the rest
    const lines = item.text.split('\n');
    const shouldTruncate = lines.length > 3 && !item.isExpanded;
    const displayText = shouldTruncate ? lines.slice(0, 3).join('\n') : item.text;
    
    return (
      <View style={[styles.messageContainer, item.isUser ? styles.userMessage : styles.aiMessage]}>
        <View style={styles.messageHeader}>
          {item.isUser ? (
            <User size={16} color={colors.text.secondary} />
          ) : (
            <View style={styles.aiHeader}>
              {item.isError ? (
                <AlertCircle size={16} color="#FF6B6B" />
              ) : (
                <Image 
                  source={{ uri: STYLIST_IMAGE_URL }}
                  style={styles.stylistImage}
                />
              )}
            </View>
          )}
          <Text style={styles.messageSender}>
            {item.isUser ? 'You' : STYLIST_NAME}
            {item.isError && ' (Connection Issue)'}
          </Text>
        </View>

        <Text style={[
          styles.messageText, 
          item.isUser ? styles.userMessageText : styles.aiMessageText,
          item.isError && styles.errorMessageText
        ]}>
          {item.hasSearchOffer ? item.originalText : displayText}
        </Text>

        {/* Search offer buttons */}
        {item.hasSearchOffer && item.searchTerms && (
          <View style={styles.searchOfferContainer}>
            <Text style={styles.searchOfferQuestion}>
              Would you like me to search for these items?
            </Text>
            <View style={styles.searchOfferButtons}>
              {item.searchTerms.map((term, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.searchOfferButton}
                  onPress={() => handleSearchOffer(term)}
                >
                  <Text style={styles.searchOfferButtonText}>{term}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              style={styles.searchOfferDeclineButton}
              onPress={() => handleDeclineSearch(item.id)}
            >
              <Text style={styles.searchOfferDeclineText}>No thanks</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Simple More button for AI messages */}
        {!item.isUser && lines.length > 3 && (
          <TouchableOpacity onPress={() => toggleExpanded(item.id)}>
            <Text style={styles.moreText}>
              {item.isExpanded ? 'Show Less' : 'More'}
            </Text>
          </TouchableOpacity>
        )}

        {/* Feedback buttons for AI messages */}
        {!item.isUser && !item.isError && (
          <View style={styles.feedbackContainer}>
            <TouchableOpacity 
              style={[
                styles.feedbackButton,
                item.userFeedback === 'thumbs_up' && styles.feedbackButtonActive
              ]}
              onPress={() => handleFeedback(item.id, 'thumbs_up')}
            >
              <ThumbsUp 
                size={16} 
                color={item.userFeedback === 'thumbs_up' ? '#22c55e' : colors.text.secondary} 
              />
            </TouchableOpacity>
            <TouchableOpacity 
              style={[
                styles.feedbackButton,
                item.userFeedback === 'thumbs_down' && styles.feedbackButtonActive
              ]}
              onPress={() => handleFeedback(item.id, 'thumbs_down')}
            >
              <ThumbsDown 
                size={16} 
                color={item.userFeedback === 'thumbs_down' ? '#ef4444' : colors.text.secondary} 
              />
            </TouchableOpacity>
          </View>
        )}
      {item.isError && !item.isUser && (
        <TouchableOpacity 
          style={styles.retryButton}
          onPress={() => {
            // Get the previous user message to retry
            const messageIndex = messages.findIndex(msg => msg.id === item.id);
            const previousMessage = messages[messageIndex - 1];
            if (previousMessage?.isUser) {
              retryMessage(previousMessage.text);
            }
          }}
        >
          <Text style={styles.retryButtonText}>Tap to retry</Text>
        </TouchableOpacity>
      )}
      
      {/* Enhanced Product search results with VisualResultCards */}
      {item.searchResults && item.searchResults.length > 0 && (
        <View style={styles.productResultsSection}>
          <Text style={styles.productResultsTitle}>
            ✨ {item.searchResults.length === 4 ? 'Top 4' : item.searchResults.length} picks for you
            {item.searchMetadata?.usedProvider && (
              <Text style={styles.providerText}> via {item.searchMetadata.usedProvider}</Text>
            )}
          </Text>
          
          <View style={styles.productGrid}>
            {item.searchResults.map((product, index) => (
              <View 
                key={product.id || product.url} 
                style={[
                  styles.resultItem,
                  index % 2 === 0 ? styles.resultItemLeft : styles.resultItemRight
                ]}
              >
                <VisualResultCard
                  id={product.id}
                  title={product.title}
                  brand={product.brand}
                  price={product.price}
                  originalPrice={product.originalPrice}
                  image={product.image}
                  source={product.source === 'image' ? 'web' : product.source}
                  discount={product.discount}
                  isLiked={savedItemIds.has(product.id)}
                onPress={() => {
                  // Convert FashionSearchResult to ProductPreviewModal format
                  const modalProduct = {
                    ...product,
                    source: product.source === 'image' ? 'web' : product.source as 'web' | 'database',
                  };
                  setSelectedProduct(modalProduct);
                  setShowProductModal(true);
                }}
                  onLike={() => handleSaveItem(product)}
                  onWardrobe={() => handleAddToWardrobe(product)}
                />
              </View>
            ))}
          </View>

          {/* Search feedback buttons */}
          {item.showSearchFeedback && !item.searchFeedbackGiven && (
            <View style={styles.searchFeedbackContainer}>
              <Text style={styles.searchFeedbackQuestion}>
                How do these options look?
              </Text>
              <View style={styles.searchFeedbackButtons}>
                <TouchableOpacity
                  style={styles.searchFeedbackButton}
                  onPress={() => handleLoveResults(item.id)}
                >
                  <Text style={styles.searchFeedbackButtonText}>😍 Love these!</Text>
                </TouchableOpacity>
                
                {item.hasMoreResults && (
                  <TouchableOpacity
                    style={styles.searchFeedbackButton}
                    onPress={() => handleShowMoreResults(item.id, item.currentSearchTerm || '')}
                  >
                    <Text style={styles.searchFeedbackButtonText}>🔍 Show more</Text>
                  </TouchableOpacity>
                )}
                
                <TouchableOpacity
                  style={styles.searchFeedbackDeclineButton}
                  onPress={() => handleTryDifferentItems(item.id)}
                >
                  <Text style={styles.searchFeedbackDeclineText}>❌ Try different</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      )}
      
      {/* Enhanced progressive search loading indicator */}
      {item.isSearching && (
        <View style={styles.searchingContainer}>
          <Text style={styles.searchingText}>
            {item.searchMetadata?.isProgressive 
              ? item.text.includes('🔍') ? '🔍 Discovering trending styles...' :
                item.text.includes('🛍️') ? '🛍️ Finding products for you...' :
                item.text.includes('🕷️') ? '🕷️ Enriching product details...' :
                '🔍 Finding products for you...'
              : '🔍 Finding products for you...'
            }
          </Text>
          
          {/* Progressive stage indicator */}
          {item.searchMetadata?.isProgressive && (
            <View style={styles.progressContainer}>
              <View style={styles.progressBar}>
                <View 
                  style={[
                    styles.progressFill,
                    { 
                      width: `${((item.searchMetadata.stagesComplete || 0) / (item.searchMetadata.totalStages || 3)) * 100}%` 
                    }
                  ]} 
                />
              </View>
              <Text style={styles.progressText}>
                Stage {item.searchMetadata.stagesComplete || 0} of {item.searchMetadata.totalStages || 3}
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

  const renderTypingIndicator = () => {
    if (!isTyping) return null;
    
    return (
      <View style={[styles.messageContainer, styles.aiMessage]}>
        <View style={styles.messageHeader}>
          <Image 
            source={{ uri: STYLIST_IMAGE_URL }}
            style={styles.stylistImage}
          />
          <Text style={styles.messageSender}>{STYLIST_NAME}</Text>
        </View>
        <Text style={[styles.messageText, styles.aiMessageText, styles.typingText]}>
          {getEngagingLoadingMessage()}
        </Text>
      </View>
    );
  };

  // Handle suggestion selection
  const handleSuggestionSelect = (suggestion: string) => {
    setInputText(suggestion);
    setShowSuggestions(false);
    // Auto-focus the input after selection
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 100);
  };

  // Handle text input focus
  const handleTextInputFocus = () => {
    if (!inputText.trim() && messages.length > 0) {
      setShowSuggestions(true);
    }
  };

  // Handle text input blur
  const handleTextInputBlur = () => {
    // Delay hiding suggestions to allow taps on suggestion pills
    setTimeout(() => {
      setShowSuggestions(false);
    }, 150);
  };

  // Handle text input change
  const handleTextInputChange = (text: string) => {
    setInputText(text);
    // Hide suggestions when user starts typing
    if (text.trim() && showSuggestions) {
      setShowSuggestions(false);
    }
  };

  // Render welcome screen when no messages
  const renderWelcomeScreen = () => {
    return (
      <View style={styles.welcomeContainer}>
        <View style={styles.welcomeContent}>
          {/* Emma's Profile */}
          <View style={styles.emmaProfile}>
            <Image 
              source={{ uri: STYLIST_IMAGE_URL }}
              style={styles.emmaProfileImage}
            />
            <View style={styles.emmaInfo}>
              <Text style={styles.emmaName}>{STYLIST_NAME}</Text>
              <Text style={styles.emmaTitle}>Your AI Fashion Stylist</Text>
            </View>
          </View>

          {/* Welcome Message */}
          <View style={styles.welcomeMessageContainer}>
            <Text style={styles.welcomeTitle}>Welcome to your personal styling session!</Text>
            <Text style={styles.welcomeDescription}>
              I'm Emma, your AI fashion expert. I can help you with outfit coordination, style advice, color matching, and finding the perfect pieces for any occasion.
            </Text>
            
            {/* Quick Start Options */}
            <View style={styles.quickStartContainer}>
              <Text style={styles.quickStartTitle}>Popular topics:</Text>
              <View style={styles.quickStartOptions}>
                <TouchableOpacity 
                  style={styles.quickStartOption}
                  onPress={() => handleSuggestionSelect("What should I wear for a first date?")}
                >
                  <Text style={styles.quickStartText}>💕 Date night outfit</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.quickStartOption}
                  onPress={() => handleSuggestionSelect("Help me find the perfect jeans")}
                >
                  <Text style={styles.quickStartText}>👖 Perfect jeans</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.quickStartOption}
                  onPress={() => handleSuggestionSelect("What colors look good with brown?")}
                >
                  <Text style={styles.quickStartText}>🎨 Color coordination</Text>
                </TouchableOpacity>
                <TouchableOpacity 
                  style={styles.quickStartOption}
                  onPress={() => handleSuggestionSelect("Summer wardrobe must-haves")}
                >
                  <Text style={styles.quickStartText}>☀️ Summer essentials</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </View>
    );
  };

  // Render fashion chat suggestions
  const renderSuggestions = () => {
    if (!showSuggestions || messages.length === 0) return null;

    return (
      <View style={styles.suggestionsContainer}>
        <Text style={styles.suggestionsTitle}>Try asking Emma about:</Text>
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.suggestionsScrollContent}
          style={styles.suggestionsScroll}
        >
          {FASHION_CHAT_SUGGESTIONS.map((suggestion, index) => (
            <TouchableOpacity
              key={index}
              style={styles.suggestionPill}
              onPress={() => handleSuggestionSelect(suggestion)}
              activeOpacity={0.7}
            >
              <Text style={styles.suggestionText}>{suggestion}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.container}>
        {/* Main Content Area */}
        <View style={styles.contentContainer}>
          {/* Welcome Screen - shows when no messages */}
          {messages.length === 0 ? (
            <ScrollView 
              style={styles.welcomeScrollContainer}
              contentContainerStyle={styles.welcomeScrollContent}
              showsVerticalScrollIndicator={false}
            >
              {renderWelcomeScreen()}
            </ScrollView>
          ) : (
            /* Chat Messages - shows when there are messages */
            <FlatList
              ref={flatListRef}
              data={messages}
              renderItem={renderMessage}
              keyExtractor={(item) => item.id}
              style={styles.messagesList}
              contentContainerStyle={styles.messagesContent}
              ListFooterComponent={renderTypingIndicator}
              showsVerticalScrollIndicator={false}
            />
          )}
        </View>
        
        {/* Fashion Chat Suggestions */}
        {renderSuggestions()}
        
        {/* Input Container with Keyboard Avoiding */}
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={0}
        >
          <View style={[styles.inputContainer, { paddingBottom: insets.bottom + 16 }]}>
            <TextInput
              ref={textInputRef}
              style={styles.textInput}
              value={inputText}
              onChangeText={handleTextInputChange}
              onFocus={handleTextInputFocus}
              onBlur={handleTextInputBlur}
              placeholder="Ask Emma about fashion, styling tips, outfit ideas..."
              placeholderTextColor={colors.text.secondary}
              multiline
              maxLength={500}
              returnKeyType="send"
              onSubmitEditing={sendMessage}
            />
            <TouchableOpacity 
              style={[styles.sendButton, !inputText.trim() && styles.sendButtonDisabled]}
              onPress={sendMessage}
              disabled={!inputText.trim() || isTyping}
            >
              <Send size={20} color={!inputText.trim() ? colors.text.secondary : 'white'} />
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </View>
      
      {/* Product Preview Modal */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          product={selectedProduct}
          onClose={() => {
            setShowProductModal(false);
            setSelectedProduct(null);
          }}
          onSave={() => {
            console.log('Saving product to wardrobe:', selectedProduct?.title);
            // You can add wardrobe save logic here
          }}
          onTryOn={() => {
            console.log('Try on product:', selectedProduct?.title);
            // You can add try-on logic here
          }}
        />
      )}

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  contentContainer: {
    flex: 1,
  },
  welcomeScrollContainer: {
    flex: 1,
  },
  welcomeScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: '100%',
  },
  messagesList: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 100,
  },
  messageContainer: {
    marginBottom: 16,
    maxWidth: '85%',
  },
  userMessage: {
    alignSelf: 'flex-end',
  },
  aiMessage: {
    alignSelf: 'flex-start',
  },
  messageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  messageSender: {
    fontSize: 12,
    color: colors.text.secondary,
    marginLeft: 4,
    fontWeight: '500',
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
    padding: 12,
    borderRadius: 16,
  },
  userMessageText: {
    backgroundColor: '#7928CA',
    color: 'white',
  },
  aiMessageText: {
    backgroundColor: colors.background.off,
    color: colors.text.primary,
  },
  typingText: {
    fontStyle: 'italic',
    opacity: 0.7,
  },
  
  // Fashion Chat Suggestions Styles
  suggestionsContainer: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
  },
  suggestionsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  suggestionsScroll: {
    flexGrow: 0,
  },
  suggestionsScrollContent: {
    paddingRight: 16,
  },
  suggestionPill: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.2)',
  },
  suggestionText: {
    fontSize: 14,
    color: colors.text.primary,
    fontWeight: '500',
  },
  
  // Welcome Screen Styles
  welcomeContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 40,
    minHeight: '90%', // Use minHeight instead of flex for scroll view
  },
  welcomeContent: {
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
  },
  emmaProfile: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 32,
    backgroundColor: colors.background.off,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  emmaProfileImage: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: '#7928CA',
    marginRight: 16,
  },
  emmaInfo: {
    flex: 1,
  },
  emmaName: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
    marginBottom: 4,
  },
  emmaTitle: {
    fontSize: 16,
    color: '#7928CA',
    fontWeight: '600',
  },
  welcomeMessageContainer: {
    alignItems: 'center',
    marginBottom: 32,
  },
  welcomeTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 30,
  },
  welcomeDescription: {
    fontSize: 16,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 24,
    marginBottom: 24,
  },
  quickStartContainer: {
    width: '100%',
  },
  quickStartTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 16,
    textAlign: 'center',
  },
  quickStartOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  quickStartOption: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.2)',
    marginBottom: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  quickStartText: {
    fontSize: 14,
    color: colors.text.primary,
    fontWeight: '500',
  },
  
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 16,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    backgroundColor: colors.background.main,
  },
  textInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.background.off,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginRight: 12,
    maxHeight: 100,
    fontSize: 16,
    color: colors.text.primary,
    backgroundColor: colors.background.off,
  },
  sendButton: {
    backgroundColor: '#7928CA',
    borderRadius: 20,
    padding: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: colors.background.off,
  },
  stylistImage: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#7928CA',
  },
  aiHeader: {
    width: 24,
    height: 24,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorMessageText: {
    backgroundColor: '#FFE5E5',
    color: '#D32F2F',
    borderWidth: 1,
    borderColor: '#FFB3B3',
  },
  retryButton: {
    marginTop: 8,
    backgroundColor: '#7928CA',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  retryButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '500',
  },
  // Product search results styles - no gray container, let cards float freely
  productResultsSection: {
    marginTop: 16,
    marginBottom: 8,
  },
  productResultsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 8,
  },
  productList: {
    paddingHorizontal: 4,
  },
  productCard: {
    backgroundColor: 'white',
    borderRadius: 8,
    marginRight: 12,
    width: 120,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  productImage: {
    width: '100%',
    height: 100,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    backgroundColor: colors.background.off,
  },
  productInfo: {
    padding: 8,
  },
  productName: {
    fontSize: 12,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 4,
  },
  productPrice: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7928CA',
    marginBottom: 2,
  },
  productBrand: {
    fontSize: 10,
    color: colors.text.secondary,
  },
  searchingContainer: {
    marginTop: 8,
    padding: 12,
    backgroundColor: colors.background.off,
    borderRadius: 8,
    alignSelf: 'flex-start',
    minWidth: 200,
  },
  searchingText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
    marginBottom: 6,
  },
  progressContainer: {
    marginTop: 4,
  },
  progressBar: {
    height: 4,
    backgroundColor: colors.border.light,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#7928CA',
    borderRadius: 2,
  },
  progressText: {
    fontSize: 10,
    color: colors.text.tertiary,
    textAlign: 'center',
  },
  // Simple More text
  moreText: {
    fontSize: 14,
    color: '#7928CA',
    marginTop: 8,
    fontWeight: '500',
  },
  // Carousel More button
  carouselMoreButton: {
    alignSelf: 'center',
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: '#7928CA',
    borderRadius: 20,
  },
  carouselMoreText: {
    fontSize: 12,
    fontWeight: '500',
    color: 'white',
  },
  // Feedback buttons
  feedbackContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    gap: 8,
  },
  feedbackButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.background.off,
  },
  feedbackButtonActive: {
    borderColor: '#7928CA',
    backgroundColor: 'rgba(121, 40, 202, 0.1)',
  },
  // Product grid layout - back to space-between but cleaner
  productGrid: {
    paddingBottom: 20,
    paddingHorizontal: 6,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  resultItem: {
    width: '40%',
    marginBottom: 12,
  },
  resultItemLeft: {
    marginLeft: -15,
  },
  resultItemRight: {
    // Right side positioning
  },
  // Provider text styling
  providerText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
  },
  // Inline search offer styles
  searchOfferContainer: {
    marginTop: 12,
    padding: 12,
    backgroundColor: colors.background.off,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#7928CA',
    opacity: 0.95,
  },
  searchOfferQuestion: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  searchOfferButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  searchOfferButton: {
    backgroundColor: '#7928CA',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexShrink: 1,
  },
  searchOfferButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '500',
  },
  searchOfferDeclineButton: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  searchOfferDeclineText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '500',
  },
  // Search feedback styles
  searchFeedbackContainer: {
    marginTop: 12,
    padding: 12,
    backgroundColor: '#f8f9ff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e1e5f2',
  },
  searchFeedbackQuestion: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  searchFeedbackButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'center',
  },
  searchFeedbackButton: {
    backgroundColor: '#7928CA',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    flexShrink: 1,
  },
  searchFeedbackButtonText: {
    color: 'white',
    fontSize: 12,
    fontWeight: '500',
  },
  searchFeedbackDeclineButton: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.text.secondary,
  },
  searchFeedbackDeclineText: {
    color: colors.text.secondary,
    fontSize: 12,
    fontWeight: '500',
  },
}); 