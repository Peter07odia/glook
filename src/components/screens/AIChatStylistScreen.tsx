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
  Animated,
  Modal,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Send, ThumbsUp, ThumbsDown, Camera, ImageIcon, Plus, Search as SearchIcon, X, Edit3, Menu } from 'lucide-react-native';
import { colors } from '../../constants/colors';
import { aiStylistService } from '../../services/aiStylistService';
import { useAuth } from '../../contexts/AuthContext';
import { googleCustomSearchService, SearchResult } from '../../services/search';
import { FashionSuggestion } from '../../services/fashionSuggestionsService';
import { savedItemsService } from '../../services/savedItemsService';
import { searchItemToWardrobeService } from '../../services/searchItemToWardrobeService';
import { aiChatFeedbackService } from '../../services/aiChatFeedbackService';
import { chatSessionService } from '../../services/chatSessionService';
import ProductPreviewModal from '../ui/ProductPreviewModal';
import { VisualResultCard } from '../ui/VisualResultCard';
import Toast from '../ui/Toast';
import FashionSuggestions from '../ui/FashionSuggestions';

interface ChatMessage {
  id: string;
  text: string;
  isUser: boolean;
  timestamp: Date;
  isError?: boolean;
  recommendations?: any[];
  stylingTips?: string[];
  fashionSuggestions?: FashionSuggestion[];
  searchResults?: SearchResult[];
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
  isGreeting?: boolean;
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
  const scrollToBottomTimeoutRef = useRef<NodeJS.Timeout>();
  
  // New state for header functionality
  const [showPhotoOptions, setShowPhotoOptions] = useState(false);
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState('');
  const [showChatHistory, setShowChatHistory] = useState(false);
  const [chatHistory, setChatHistory] = useState<any[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  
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
  
  // Toast state
  const [toastVisible, setToastVisible] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [toastType, setToastType] = useState<'success' | 'error' | 'warning' | 'info'>('success');

  const showToast = (message: string, type: 'success' | 'error' | 'warning' | 'info' = 'success') => {
    setToastMessage(message);
    setToastType(type);
    setToastVisible(true);
  };

  

  // Direct scroll function - no delays
  const scrollToBottom = (animated = true, delay = 100) => {
    setTimeout(() => {
      if (flatListRef.current) {
        flatListRef.current.scrollToEnd({
          animated,
        });
      }
    }, delay);
  };

  useEffect(() => {
    // Auto-scroll to bottom when new messages are added (with stable timing)
    if (messages.length > 0) {
      scrollToBottom(true, 300);
    }
  }, [messages.length]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (scrollToBottomTimeoutRef.current) {
        clearTimeout(scrollToBottomTimeoutRef.current);
      }
    };
  }, []);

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
        // Initialize core services first
        await Promise.all([
          savedItemsService.initialize(),
          aiChatFeedbackService.initialize()
        ]);
        
        const savedItems = await savedItemsService.getSavedItems();
        setSavedItemIds(new Set(savedItems.map(item => item.id)));
        
        // Initialize chat session service separately to avoid blocking
        try {
          await chatSessionService.initialize();
          console.log('✅ Chat session service initialized');
        } catch (chatError) {
          console.error('⚠️ Chat session service failed to initialize:', chatError);
          // Don't block the app if chat session fails
        }
        
        console.log('✅ Core services initialized successfully');
      } catch (error) {
        console.error('❌ Failed to initialize services:', error);
      }
    };
    
    initializeServices();
  }, []);


  // Text formatting - preserve bold for Emma's personality, remove images only
  const formatAIText = (text: string): string => {
    return text
      // Keep bold markdown for emphasis - it's part of Emma's style
      // Only remove image markdown that can't be displayed
      .replace(/!\[Image\]\([^)]+\)/g, '') // Remove image links
      .replace(/!\[.*?\]\([^)]+\)/g, '') // Remove all image markdown
      .trim();
  };


  // Parse Emma's response for search offers
  const parseSearchOffer = (text: string): { hasOffer: boolean; searchTerms: string[]; textWithoutOffer: string } => {
    // Check for bullet-list format with "Tap any suggestion to search!" indicator
    if (text.includes('Tap any suggestion to search!') || text.includes('tap any suggestion to search')) {
      console.log('🎯 Detected Emma\'s bullet-list search offer format');
      
      // Extract bullet points (• character or - or * at start of line)
      const bulletPattern = /^[•\-\*]\s*(.+)$/gm;
      const matches = text.match(bulletPattern);
      
      if (matches && matches.length > 0) {
        const searchTerms = matches
          .map(match => match.replace(/^[•\-\*]\s*/, '').trim())
          .filter(term => term.length > 0)
          .slice(0, 5); // Limit to 5 suggestions
          
        // Remove the bullet points and "Tap any suggestion to search!" part for display
        // Keep only the introductory text before the bullet points
        const textWithoutOffer = text
          .replace(/^([\s\S]*?)\n[•\-\*].*$/s, '$1') // Remove everything from first bullet point onwards
          .replace(/Tap any suggestion to search!/gi, '')
          .replace(/tap any suggestion to search!/gi, '')
          .trim();
        
        console.log('🔍 Bullet-list search offer detected:', {
          searchTerms,
          originalText: text.substring(0, 100) + '...'
        });
        
        return {
          hasOffer: true,
          searchTerms,
          textWithoutOffer
        };
      }
    }
    
    // Fallback to original patterns for backward compatibility
    const searchPatterns = [
      /Would you like me to search for (.+?) (?:to|so I can) show you some options\?/i,
      /Would you like me to search for (.+?) and show you some options\?/i,
      /Let me search for (.+?) to show you some options/i,
      /I can search for (.+?) (?:to|and) show you (?:some )?options/i,
      /Would you like me to find (.+?) for you\?/i,
      /Let me find some (.+?) for you/i,
    ];
    
    for (const pattern of searchPatterns) {
      const match = text.match(pattern);
      if (match) {
        const searchTermsText = match[1];
        // Split by 'and' or commas, clean up terms, and limit to 5 items
        let searchTerms = searchTermsText
          .split(/\s+and\s+|,\s*/)
          .map(term => term.trim())
          .filter(term => term.length > 0)
          .slice(0, 5);
        // If only one term, enrich with simple variations
        if (searchTerms.length === 1) {
          const base = searchTerms[0];
          const variations = [
            `best ${base}`,
            `${base} under $100`,
            `trendy ${base}`,
          ];
          searchTerms = Array.from(new Set([base, ...variations])).slice(0, 4);
        }
        
        const textWithoutOffer = text.replace(pattern, '').trim();
        
        console.log('🔍 Traditional search offer detected:', {
          pattern: pattern.toString(),
          searchTerms,
          originalText: text.substring(0, 100) + '...'
        });
        
        return {
          hasOffer: true,
          searchTerms,
          textWithoutOffer
        };
      }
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
  const handleSaveItem = async (item: SearchResult) => {
    try {
      const savedItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        originalPrice: undefined,
        image: item.image,
        source: 'web' as 'web' | 'database',
        url: item.url,
        savedAt: new Date().toISOString(),
      };

      const success = await savedItemsService.toggleItemSaved(savedItem);
      
      if (success) {
        // Update saved items state
        setSavedItemIds(prev => {
          const newSet = new Set(prev);
          if (newSet.has(item.url)) {
            newSet.delete(item.url);
          } else {
            newSet.add(item.url);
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
  const handleAddToWardrobe = async (item: SearchResult) => {
    if (!user?.id) {
      showToast('Please sign in to add items to your wardrobe', 'warning');
      return;
    }

    try {
      console.log('👗 Adding item to wardrobe:', item.title);
      
      // Convert SearchResult to SearchResultItem format expected by the service
      const searchResultItem = {
        id: item.id,
        title: item.title,
        brand: item.brand,
        price: item.price,
        image: item.image,
        source: 'web' as 'web' | 'database',
        url: item.url,
      };

      const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
      
      if (result.success) {
        console.log('✅ Item added to wardrobe successfully:', result.message);
        showToast(`✨ "${item.title}" added to wardrobe!`, 'success');
      } else {
        console.error('❌ Failed to add item to wardrobe:', result.message);
        if (result.message.includes('already in wardrobe')) {
          showToast(`"${item.title}" is already in your wardrobe`, 'info');
        } else {
          showToast('Failed to add item to wardrobe', 'error');
        }
      }
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
      showToast('Something went wrong. Please try again.', 'error');
    }
  };

  // Handle search offer button press with the new optimized service
  const handleSearchOffer = async (searchTerm: string) => {
    console.log('✅ User accepted search for:', searchTerm);
    setIsTyping(true);

    const searchMessageId = Date.now().toString();
    const initialSearchMessage: ChatMessage = {
      id: searchMessageId,
      text: '',
      isUser: false,
      timestamp: new Date(),
      isSearching: true,
      searchResults: [],
      currentSearchTerm: searchTerm,
      searchMetadata: {
        searchQuery: searchTerm,
      },
    };

    setMessages(prev => [...prev, initialSearchMessage]);

    try {
      // Use the clean fashion search service
      const response = await googleCustomSearchService.search(searchTerm, 1, 8);

      if (response.results.length > 0) {
        setMessages(prev => prev.map(msg =>
          msg.id === searchMessageId
            ? {
                ...msg,
                isSearching: false,
                searchResults: response.results.slice(0, 4), // Show first 4 results
                showSearchFeedback: true,
                // More results if we have leftovers from this page or the provider says more pages exist
                hasMoreResults: (response.results.length > 4) || !!response.hasMore,
                searchMetadata: {
                  ...msg.searchMetadata,
                  resultCount: response.results.length,
                  usedProvider: 'unified_google_firecrawl',
                  totalTime: response.stats?.totalTime,
                  aiInterventionRequired: response.aiInterventionRequired,
                  hasMoreResults: response.hasMore,
                  nextStartIndex: response.nextStartIndex,
                  remainingResults: response.results.slice(4) // keep undisplayed items for Show more
                }
              }
            : msg
        ));
        // Improved scroll timing with requestAnimationFrame
        requestAnimationFrame(() => {
          setTimeout(() => {
            flatListRef.current?.scrollToEnd({ animated: true });
          }, 500);
        });
        console.log(`✅ Unified search successful: ${response.results.length} results found (${response.stats?.productsDetected || 0} products detected, ${response.stats?.scraped || 0} scraped).`);
      } else {
        throw new Error('No products found.');
      }
    } catch (error) {
      console.error('❌ Unified search in chat failed:', error);
      setMessages(prev => prev.map(msg => 
        msg.id === searchMessageId 
          ? { 
              ...msg, 
              isSearching: false, 
              isError: true, 
              text: "Sorry, I couldn't find any items for that search. Please try a different query!"
            }
          : msg
      ));
    } finally {
      setIsTyping(false);
    }
  };

  // Handle show more results using the same optimized service with pagination and in-memory leftovers
  const handleShowMoreResults = async (messageId: string, searchTerm: string) => {
    console.log('🔍 User wants more results for:', searchTerm);

    // First, try to append any remaining results from the current fetch (kept in metadata)
    let appended = false;
    setMessages(prev => prev.map(msg => {
      if (msg.id !== messageId) return msg;
      const remaining: SearchResult[] | undefined = msg.searchMetadata?.remainingResults;
      if (remaining && remaining.length > 0) {
        appended = true;
        const newResults = [...(msg.searchResults || []), ...remaining.slice(0, 8)];
        const stillRemaining = remaining.slice(8);
        return {
          ...msg,
          searchResults: newResults,
          showSearchFeedback: true,
          hasMoreResults: stillRemaining.length > 0 || !!msg.searchMetadata?.hasMoreResults,
          searchMetadata: {
            ...msg.searchMetadata,
            remainingResults: stillRemaining,
          },
        };
      }
      return msg;
    }));

    if (appended) return; // We appended local leftovers; stop here.

    // If no leftovers, fetch next page using service pagination
    const currentMessage = messages.find(m => m.id === messageId);
    const nextStartIndex = currentMessage?.searchMetadata?.nextStartIndex || 1;
    try {
      setIsTyping(true);
      const response = await googleCustomSearchService.search(searchTerm, nextStartIndex, 10);
      if (response.results.length > 0) {
        setMessages(prev => prev.map(msg => {
          if (msg.id !== messageId) return msg;
          const newPage = response.results;
          const merged = [ ...(msg.searchResults || []), ...newPage ];
          return {
            ...msg,
            searchResults: merged,
            showSearchFeedback: true,
            hasMoreResults: !!response.hasMore,
            searchMetadata: {
              ...msg.searchMetadata,
              resultCount: (msg.searchMetadata?.resultCount || 0) + newPage.length,
              usedProvider: 'unified_google_firecrawl',
              totalTime: (msg.searchMetadata?.totalTime || 0) + (response.stats?.totalTime || 0),
              hasMoreResults: response.hasMore,
              nextStartIndex: response.nextStartIndex,
              remainingResults: [],
            },
          };
        }));
      } else {
        setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, hasMoreResults: false, showSearchFeedback: false } : msg));
      }
    } catch (error) {
      console.error('❌ Failed to load more results:', error);
      setMessages(prev => prev.map(msg => msg.id === messageId ? { ...msg, hasMoreResults: false } : msg));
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

  // Handle decline search offer
  const handleDeclineSearch = (messageId: string) => {
    console.log('❌ User declined search offer');
    
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, hasSearchOffer: false, searchTerms: [] }
        : msg
    ));
  };

  // Handle love results
  const handleLoveResults = (messageId: string) => {
    console.log('😍 User loves the results');
    
    setMessages(prev => prev.map(msg => 
      msg.id === messageId 
        ? { ...msg, showSearchFeedback: false, searchFeedbackGiven: true }
        : msg
    ));

    const followUpMessage: ChatMessage = {
      id: Date.now().toString(),
      text: `Great! I'm so glad you love these options! Feel free to save any items you like or ask me for more styling tips.`,
      isUser: false,
      timestamp: new Date(),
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

    // Immediate scroll to show user's message
    scrollToBottom(true, 100);

    try {
      // SMART SEARCH LOGIC: Detect user intent first
      const searchIntent = detectSearchIntent(messageText);
      console.log(`🔍 SEARCH INTENT DEBUG: "${messageText}" -> ${searchIntent}`);

      if (searchIntent === 'direct_search') {
        // DIRECT SEARCH: Show results immediately
        console.log('🚀 DIRECT SEARCH: Triggering immediate search for:', messageText);

        // Trigger immediate search
        await handleSearchOffer(messageText);
        setIsTyping(false);
        return; // Skip Emma response for direct searches
      }

      console.log('💭 INSPIRATION MODE: Getting Emma response first');

      // INSPIRATION FLOW: Get Emma's natural response first
      console.log('Inspiration flow: Sending message to Emma...');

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
      const responseText = formatAIText(response.message);

      // Check if this was a greeting to avoid showing fashion suggestions
      const isGreeting = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening']
        .some(greeting => messageText.toLowerCase().trim() === greeting || messageText.toLowerCase().trim().startsWith(greeting + ' '));

      const aiMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: responseText,
        isUser: false,
        timestamp: new Date(),
        isError: false,
        recommendations: response.recommendations,
        fashionSuggestions: isGreeting ? [] : (response.fashionSuggestions || []), // No suggestions for greetings
        stylingTips: response.stylingTips,
        isSearching: false, // No loading indicator for Emma's response
        isExpanded: false,
        isGreeting,
      };

      setMessages(prev => [...prev, aiMessage]);
      // Ensure AI response is visible
      scrollToBottom(true, 400);
      console.log('Emma responded naturally for inspiration query');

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
            fashionSuggestions: response.fashionSuggestions || [],
            stylingTips: response.stylingTips,
            searchMetadata: response.metadata,
            hasFashionSuggestions: response.metadata?.hasFashionSuggestions || false,
            suggestionsContext: response.metadata?.suggestionsContext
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
        fashionSuggestions: response.fashionSuggestions || [],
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
    const contentText = item.hasSearchOffer ? (item.originalText || '') : displayText;
    const hasContent = (contentText || '').trim().length > 0;

    // Check if this message has search results without text content
    const hasOnlyResults = !hasContent && item.searchResults && item.searchResults.length > 0;

    return (
      <View style={[
        styles.messageContainer,
        item.isUser ? styles.userMessage : styles.aiMessage,
        hasOnlyResults && styles.messageContainerNoMargin  // Remove margin for result-only messages
      ]}>
        {hasContent && (
          <Text
            style={[
              styles.messageText,
              item.isUser ? styles.userMessageText : styles.aiMessageText,
              item.isError && styles.errorMessageText,
            ]}
          >
            {contentText}
          </Text>
        )}

        {/* Search offer buttons */}
        {item.hasSearchOffer && item.searchTerms && (
          <View style={styles.searchOfferContainer}>
            {/* Close (decline) button */}
            <TouchableOpacity
              style={{ position: 'absolute', right: 8, top: 8, padding: 6 }}
              onPress={() => handleDeclineSearch(item.id)}
            >
              <X size={16} color={colors.text.secondary} />
            </TouchableOpacity>
            <ScrollView 
              horizontal 
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.searchOfferScrollContent}
              style={styles.searchOfferScroll}
              keyboardShouldPersistTaps="handled"
            >
              {item.searchTerms.map((term, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.searchOfferButton}
                  onPress={() => handleSearchOffer(term)}
                >
                  <Text style={styles.searchOfferButtonText}>{term}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}


        {/* Feedback buttons for AI messages (only when there is actual text content and no search offer/results) */}
        {!item.isUser && !item.isError && hasContent && !item.hasSearchOffer && !(item.searchResults && item.searchResults.length > 0) && (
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

        {/* Fashion Suggestions - smart filtering for high-quality, contextual suggestions only */}
        {shouldShowSuggestions(item) && (
          <FashionSuggestions
            suggestions={getQualitySuggestions(item)}
            onSuggestionPress={handleFashionSuggestion}
            maxVisible={5}
          />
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
            ✨ {item.searchResults.length} picks for you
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
                  originalPrice={undefined}
                  image={product.image}
                  source="web"
                  discount={undefined}
                  isLiked={savedItemIds.has(product.id)}
                onPress={() => {
                  // Convert FashionSearchResult to ProductPreviewModal format
                  const modalProduct = {
                    id: product.id,
                    title: product.title,
                    brand: product.brand,
                    price: product.price,
                    image: product.image,
                    url: product.url,
                    description: product.description,
                    source: 'web' as 'web' | 'database',
                    rating: undefined,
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
      
      {/* Simple animated dots loading indicator */}
      {item.isSearching && (
        <View style={[styles.messageText, styles.aiMessageText, styles.typingIndicator]}>
          <AnimatedDots />
        </View>
      )}
    </View>
  );
};

  // Animated dots component
  const AnimatedDots = () => {
    const [dotOpacity1] = useState(new Animated.Value(0.3));
    const [dotOpacity2] = useState(new Animated.Value(0.3));
    const [dotOpacity3] = useState(new Animated.Value(0.3));

    useEffect(() => {
      const animateDots = () => {
        const duration = 600;

        Animated.sequence([
          Animated.timing(dotOpacity1, {
            toValue: 1,
            duration,
            useNativeDriver: true,
          }),
          Animated.timing(dotOpacity2, {
            toValue: 1,
            duration,
            useNativeDriver: true,
          }),
          Animated.timing(dotOpacity3, {
            toValue: 1,
            duration,
            useNativeDriver: true,
          }),
          Animated.parallel([
            Animated.timing(dotOpacity1, {
              toValue: 0.3,
              duration,
              useNativeDriver: true,
            }),
            Animated.timing(dotOpacity2, {
              toValue: 0.3,
              duration,
              useNativeDriver: true,
            }),
            Animated.timing(dotOpacity3, {
              toValue: 0.3,
              duration,
              useNativeDriver: true,
            }),
          ]),
        ]).start(() => animateDots());
      };

      animateDots();
    }, []);

    return (
      <View style={styles.dotsContainer}>
        <Animated.View style={[styles.dot, { opacity: dotOpacity1 }]} />
        <Animated.View style={[styles.dot, { opacity: dotOpacity2 }]} />
        <Animated.View style={[styles.dot, { opacity: dotOpacity3 }]} />
      </View>
    );
  };

  const renderTypingIndicator = () => {
    if (!isTyping) return null;
    
    return (
      <View style={[styles.messageContainer, styles.aiMessage]}>
        <View style={[styles.messageText, styles.aiMessageText, styles.typingIndicator]}>
          <AnimatedDots />
        </View>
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
    // Scroll to bottom when keyboard appears
    scrollToBottom(true, 300);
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
        {/* Empty welcome screen - just shows the header */}
      </View>
    );
  };

  // Render fashion chat suggestions - REMOVED
  const renderSuggestions = () => {
    return null;
  };


  // Handle photo options
  const handlePhotoAction = (action: 'camera' | 'photos') => {
    setShowPhotoOptions(false);
    console.log(`📸 ${action} selected`);
    // TODO: Implement camera/photo functionality
  };

  // Handle quick search
  const handleQuickSearch = () => {
    if (!quickSearchQuery.trim()) return;

    setShowQuickSearch(false);
    // Use existing search functionality
    setInputText(`Search for ${quickSearchQuery}`);
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 100);
  };

  // Detect if user query is direct item search vs inspiration request
  const detectSearchIntent = (query: string): 'direct_search' | 'inspiration' => {
    const lowerQuery = query.toLowerCase().trim();

    // GREETINGS AND SIMPLE MESSAGES - should NEVER trigger suggestions
    const greetings = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening'];
    const isGreeting = greetings.some(greeting => lowerQuery === greeting || lowerQuery.startsWith(greeting + ' '));

    if (isGreeting) {
      return 'inspiration'; // But will not show fashion suggestions for greetings
    }

    // EXPLICIT SEARCH VERBS - clear intent to search for products
    const searchVerbs = /\b(find|search|show me|get me|buy|purchase|looking for|shop for|need)\b/.test(lowerQuery);

    // SPECIFIC FASHION ITEMS - clear product searches
    const directSearchKeywords = [
      'dress', 'shirt', 'pants', 'jeans', 'skirt', 'top', 'blouse', 'sweater', 'jacket', 'coat'
    ];

    // DIRECT SEARCH INDICATORS - very specific searches only
    const hasDirectItem = directSearchKeywords.some(keyword => lowerQuery.includes(keyword));

    // Only trigger direct search for VERY specific queries with explicit search intent
    const isVerySpecificSearch = searchVerbs && hasDirectItem;

    if (isVerySpecificSearch) {
      return 'direct_search';
    }

    // DEFAULT: Conversational
    return 'inspiration';
  };

  // Helper: Check if suggestions should be displayed
  const shouldShowSuggestions = (message: ChatMessage): boolean => {
    // Don't show if already searching or has results
    if (message.isSearching || message.searchResults?.length) {
      return false;
    }

    // Don't show for greetings or user messages
    if (message.isGreeting || message.isUser) {
      return false;
    }

    // Must have suggestions
    if (!message.fashionSuggestions || message.fashionSuggestions.length === 0) {
      return false;
    }

    // Filter out low-quality/generic suggestions
    const hasContextualSuggestions = message.fashionSuggestions.some(s =>
      s.context !== 'Curated suggestion' && // Not generic fallback
      s.context !== 'Fallback suggestion'   // Not low-confidence fallback
    );

    // Only show if we have at least one contextual suggestion
    return hasContextualSuggestions;
  };

  // Helper: Get filtered high-quality suggestions for display
  const getQualitySuggestions = (message: ChatMessage): FashionSuggestion[] => {
    if (!message.fashionSuggestions) return [];

    // Filter to only contextual, high-quality suggestions
    return message.fashionSuggestions.filter(s =>
      s.context !== 'Curated suggestion' &&
      s.context !== 'Fallback suggestion'
    );
  };

  // Handle fashion suggestion selection
  const handleFashionSuggestion = async (suggestion: FashionSuggestion) => {
    try {
      console.log('🎯 Fashion suggestion selected:', suggestion.text);

      // Find the last Emma message that has fashion suggestions
      const lastEmmaMessage = messages
        .filter(m => !m.isUser && m.fashionSuggestions && m.fashionSuggestions.length > 0)
        .slice(-1)[0];

      if (!lastEmmaMessage) {
        console.warn('⚠️ No Emma message with fashion suggestions found');
        return;
      }

      // Update Emma's message to show loading and hide suggestions
      setMessages(prev => prev.map(msg =>
        msg.id === lastEmmaMessage.id
          ? {
              ...msg,
              isSearching: true,
              fashionSuggestions: [], // Remove suggestion pills
              currentSearchTerm: suggestion.searchTerm,
              searchMetadata: {
                searchQuery: suggestion.searchTerm,
              },
            }
          : msg
      ));

      setIsTyping(true);

      // Perform search
      const response = await googleCustomSearchService.search(suggestion.searchTerm, 1, 8);

      if (response.results.length > 0) {
        // Update the SAME Emma message with search results
        setMessages(prev => prev.map(msg =>
          msg.id === lastEmmaMessage.id
            ? {
                ...msg,
                text: msg.text || lastEmmaMessage.text, // Ensure Emma's text is preserved
                isSearching: false,
                searchResults: response.results.slice(0, 4),
                showSearchFeedback: true,
                hasMoreResults: (response.results.length > 4) || !!response.hasMore,
                currentSearchTerm: suggestion.searchTerm,
                searchMetadata: {
                  ...msg.searchMetadata,
                  searchQuery: suggestion.searchTerm,
                  resultCount: response.results.length,
                  usedProvider: 'unified_google_firecrawl',
                  totalTime: response.stats?.totalTime,
                  aiInterventionRequired: response.aiInterventionRequired,
                  hasMoreResults: response.hasMore,
                  nextStartIndex: response.nextStartIndex,
                  remainingResults: response.results.slice(4),
                },
              }
            : msg
        ));

        // Improved scroll timing with requestAnimationFrame
        requestAnimationFrame(() => {
          setTimeout(() => {
            flatListRef.current?.scrollToEnd({ animated: true });
          }, 500);
        });

        console.log(`✅ Fashion suggestion search successful: ${response.results.length} results`);
      } else {
        // Update message with error state
        setMessages(prev => prev.map(msg =>
          msg.id === lastEmmaMessage.id
            ? {
                ...msg,
                isSearching: false,
                isError: true,
                text: msg.text + "\n\nSorry, I couldn't find any items for that. Try something else?",
              }
            : msg
        ));
      }

      // Add analytics tracking
      console.log('📊 Fashion suggestion interaction:', {
        suggestionId: suggestion.id,
        category: suggestion.category,
        searchTerm: suggestion.searchTerm,
        priority: suggestion.priority
      });

    } catch (error) {
      console.error('❌ Failed to handle fashion suggestion:', error);
      showToast('Unable to search right now. Please try again.', 'error');

      // Reset searching state on error
      setMessages(prev => prev.map(msg =>
        !msg.isUser && msg.isSearching
          ? { ...msg, isSearching: false }
          : msg
      ));
    } finally {
      setIsTyping(false);
    }
  };

  // Handle new chat
  const handleNewChat = () => {
    setMessages([]);
    setInputText('');
    // Clear current session to start fresh
    chatSessionService.clearCurrentSession();
    console.log('🆕 Starting new chat');
  };

  // Handle chat history
  const handleChatHistory = async () => {
    console.log('🔍 Chat history button clicked');
    console.log('👤 User ID:', user?.id);
    
    if (!user?.id) {
      console.log('⚠️ User not authenticated, cannot load chat history');
      alert('Please sign in to view your chat history');
      return;
    }

    setIsLoadingHistory(true);
    setShowChatHistory(true);

    try {
      console.log('📡 Fetching user sessions...');
      const result = await chatSessionService.getUserSessions(user.id, 20);
      console.log('📡 Chat history result:', result);
      
      if (result.success && result.sessions) {
        setChatHistory(result.sessions);
        console.log(`📜 Loaded ${result.sessions.length} chat sessions:`, result.sessions);
      } else {
        console.error('❌ Failed to load chat history:', result.error);
        setChatHistory([]);
      }
    } catch (error) {
      console.error('❌ Error loading chat history:', error);
      setChatHistory([]);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Load a specific chat session
  const handleLoadChatSession = async (session: any) => {
    try {
      console.log('📂 Loading chat session:', session.id);
      
      // Convert session messages back to our ChatMessage format
      const convertedMessages = session.messages?.map((msg: any, index: number) => ({
        id: msg.id || `${session.id}-${index}`,
        text: msg.content,
        isUser: msg.role === 'user',
        timestamp: new Date(msg.timestamp),
        isError: false,
        recommendations: msg.metadata?.recommendations,
        fashionSuggestions: msg.metadata?.fashionSuggestions || [],
        stylingTips: msg.metadata?.stylingTips,
        searchResults: msg.metadata?.searchResults,
        userFeedback: msg.metadata?.feedback,
        searchMetadata: msg.metadata?.searchMetadata,
        hasSearchOffer: msg.metadata?.hasSearchOffer,
        searchTerms: msg.metadata?.searchTerms,
      })) || [];

      setMessages(convertedMessages);
      setShowChatHistory(false);
      
      // Set this as the current session
      await chatSessionService.initialize();
      // Note: We'd need to set the current session ID, but the service manages this internally
      
      console.log(`✅ Loaded chat session with ${convertedMessages.length} messages`);
    } catch (error) {
      console.error('❌ Error loading chat session:', error);
    }
  };

  // Format date for chat history display
  const formatChatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffInMinutes = Math.floor((now.getTime() - date.getTime()) / (1000 * 60));
    
    if (diffInMinutes < 60) {
      return `${diffInMinutes}m ago`;
    } else if (diffInMinutes < 1440) {
      return `${Math.floor(diffInMinutes / 60)}h ago`;
    } else {
      return `${Math.floor(diffInMinutes / 1440)}d ago`;
    }
  };

  // Render new header with all functionality
  const renderNewHeader = () => {
    return (
      <View style={styles.newHeader}>
        {/* Top Row: Chat History and Quick Search */}
        <View style={styles.headerTopRow}>
          {/* Chat History Button */}
          <TouchableOpacity 
            style={styles.headerButton}
            onPress={handleChatHistory}
          >
            <Menu size={20} color={colors.text.secondary} />
          </TouchableOpacity>
          
          {/* Spacer */}
          <View style={styles.headerSpacer} />
          
          {/* Quick Search / New Chat Button */}
          <TouchableOpacity 
            style={styles.headerButton}
            onPress={messages.length > 0 ? handleNewChat : () => setShowQuickSearch(true)}
          >
            {messages.length > 0 ? (
              <Edit3 size={20} color={colors.text.secondary} />
            ) : (
              <SearchIcon size={20} color={colors.text.secondary} />
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };


  // Render photo options modal
  const renderPhotoOptions = () => (
    <Modal
      visible={showPhotoOptions}
      transparent
      animationType="slide"
      onRequestClose={() => setShowPhotoOptions(false)}
    >
      <View style={styles.photoOptionsContainer}>
        <TouchableOpacity 
          style={styles.photoOptionsBackdrop}
          activeOpacity={1}
          onPress={() => setShowPhotoOptions(false)}
        />
        <View style={styles.photoOptionsContent}>
          <Text style={styles.photoOptionsTitle}>Add Photo</Text>
          
          <TouchableOpacity 
            style={styles.photoOption}
            onPress={() => handlePhotoAction('camera')}
          >
            <Camera size={24} color={colors.primary} />
            <Text style={styles.photoOptionText}>Take Photo</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.photoOption}
            onPress={() => handlePhotoAction('photos')}
          >
            <ImageIcon size={24} color={colors.primary} />
            <Text style={styles.photoOptionText}>Choose from Photos</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  // Render quick search modal
  const renderQuickSearch = () => (
    <Modal
      visible={showQuickSearch}
      transparent
      animationType="slide"
      onRequestClose={() => setShowQuickSearch(false)}
    >
      <View style={styles.quickSearchOverlay}>
        <View style={styles.quickSearchContainer}>
          <View style={styles.quickSearchHeader}>
            <Text style={styles.quickSearchTitle}>Quick Search</Text>
            <TouchableOpacity onPress={() => setShowQuickSearch(false)}>
              <X size={24} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          
          <View style={styles.quickSearchInputContainer}>
            <SearchIcon size={20} color={colors.text.secondary} />
            <TextInput
              style={styles.quickSearchInput}
              placeholder="Search for fashion items..."
              value={quickSearchQuery}
              onChangeText={setQuickSearchQuery}
              onSubmitEditing={handleQuickSearch}
              autoFocus
              returnKeyType="search"
            />
          </View>
          
          <TouchableOpacity 
            style={styles.quickSearchButton}
            onPress={handleQuickSearch}
            disabled={!quickSearchQuery.trim()}
          >
            <Text style={[
              styles.quickSearchButtonText,
              !quickSearchQuery.trim() && styles.quickSearchButtonTextDisabled
            ]}>Search</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  // Render chat history modal
  const renderChatHistory = () => (
    <Modal
      visible={showChatHistory}
      transparent
      animationType="fade"
      onRequestClose={() => setShowChatHistory(false)}
    >
      <View style={styles.chatHistoryOverlay}>
        <View style={styles.chatHistoryContainer}>
          <View style={styles.chatHistoryHeader}>
            <Text style={styles.chatHistoryTitle}>Chat History</Text>
            <TouchableOpacity onPress={() => setShowChatHistory(false)}>
              <X size={24} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          
          {isLoadingHistory ? (
            <View style={styles.chatHistoryLoading}>
              <Text style={styles.chatHistoryLoadingText}>Loading chat history...</Text>
            </View>
          ) : chatHistory.length === 0 ? (
            <View style={styles.chatHistoryEmpty}>
              <Text style={styles.chatHistoryEmptyText}>No chat history yet</Text>
              <Text style={styles.chatHistoryEmptySubtext}>Start a conversation to see your chat sessions here</Text>
              <TouchableOpacity 
                style={styles.debugButton} 
                onPress={() => console.log('Debug - User ID:', user?.id, 'Is authenticated:', !!user)}
              >
                <Text style={styles.debugButtonText}>Debug Info</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <FlatList
              data={chatHistory}
              keyExtractor={(item) => item.id}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.chatHistoryItem}
                  onPress={() => handleLoadChatSession(item)}
                >
                  <View style={styles.chatHistoryItemContent}>
                    <Text style={styles.chatHistoryItemTitle}>
                      {item.session_topic || 'Fashion Chat'}
                    </Text>
                    <Text style={styles.chatHistoryItemPreview}>
                      {item.messages?.[0]?.content?.substring(0, 60) || 'No messages'}...
                    </Text>
                    <View style={styles.chatHistoryItemMeta}>
                      <Text style={styles.chatHistoryItemDate}>
                        {formatChatDate(item.updated_at)}
                      </Text>
                      <Text style={styles.chatHistoryItemCount}>
                        {item.messages?.length || 0} messages
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              )}
              style={styles.chatHistoryList}
            />
          )}
        </View>
        <TouchableOpacity 
          style={styles.chatHistoryBackdrop}
          activeOpacity={1}
          onPress={() => setShowChatHistory(false)}
        />
      </View>
    </Modal>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.container}>
        {/* New Header - always visible */}
        {renderNewHeader()}
        
        {/* Main Content Area */}
        <View 
          style={styles.contentContainer}
        >
          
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
              keyboardShouldPersistTaps="handled"
              removeClippedSubviews={false}
              getItemLayout={undefined}
            />
          )}
        </View>
        
        {/* Fashion Chat Suggestions */}
        {renderSuggestions()}
        
        {/* Quick Search Suggestions above input */}
        {/* Quick actions (chips) show only at the beginning of a chat session */}
        {messages.length === 0 && (
        <View style={styles.quickActionsContainer}>
          <FlatList
            horizontal
            data={[
              'Summer dresses',
              'Casual sneakers',
              'Office wear',
              'Date night outfit',
              'Weekend style',
              'Party dresses',
              'Comfortable jeans'
            ]}
            keyExtractor={(item, index) => index.toString()}
            renderItem={({ item }) => (
              <TouchableOpacity 
                style={styles.quickActionChip}
                onPress={() => {
                  setInputText(`Search for ${item}`);
                  setTimeout(() => {
                    textInputRef.current?.focus();
                  }, 100);
                }}
              >
                <Text style={styles.quickActionText}>{item}</Text>
              </TouchableOpacity>
            )}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickActionsList}
          />
        </View>
        )}
        
        {/* Input Container with Keyboard Avoiding */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 20}
        >
          <View style={[styles.inputContainer, { paddingBottom: Math.max(insets.bottom, 20) + 60 }]}>
            {/* Add Photo Button - Bottom Left */}
            <TouchableOpacity
              style={styles.addPhotoButtonInput}
              onPress={() => setShowPhotoOptions(true)}
            >
              <Plus size={20} color={colors.text.secondary} />
            </TouchableOpacity>
            
            <TextInput
              ref={textInputRef}
              style={styles.textInput}
              value={inputText}
              onChangeText={handleTextInputChange}
              onFocus={handleTextInputFocus}
              onBlur={handleTextInputBlur}
              onSubmitEditing={sendMessage}
              placeholder="Ask anything"
              placeholderTextColor={colors.text.secondary}
              multiline
              maxLength={500}
              returnKeyType="send"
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
            if (selectedProduct) {
              // Convert to SearchResult format and save using saved items service
              const searchResultItem = {
                id: selectedProduct.id,
                title: selectedProduct.title,
                brand: selectedProduct.brand,
                price: selectedProduct.price,
                image: selectedProduct.image,
                source: selectedProduct.source || 'web' as 'web' | 'database',
                url: selectedProduct.url,
                savedAt: new Date().toISOString(),
              };
              savedItemsService.toggleItemSaved(searchResultItem);
              console.log('Saving product to favorites:', selectedProduct.title);
            }
          }}
          onTryOn={() => {
            console.log('Try on product:', selectedProduct?.title);
            // You can add try-on logic here
          }}
          onAddToWardrobe={async () => {
            if (selectedProduct) {
              if (!user?.id) {
                showToast('Please sign in to add items to your wardrobe', 'warning');
                return;
              }

              try {
                // Convert to SearchResult format and add to wardrobe
                const searchResultItem = {
                  id: selectedProduct.id,
                  title: selectedProduct.title,
                  brand: selectedProduct.brand,
                  price: selectedProduct.price,
                  image: selectedProduct.image,
                  source: selectedProduct.source || 'web' as 'web' | 'database',
                  url: selectedProduct.url,
                };

                const result = await searchItemToWardrobeService.saveToWardrobe(searchResultItem);
                
                if (result.success) {
                  console.log('✅ Item added to wardrobe from modal:', result.message);
                  showToast(`✨ "${selectedProduct.title}" added to wardrobe!`, 'success');
                } else {
                  console.error('❌ Failed to add item to wardrobe from modal:', result.message);
                  if (result.message.includes('already in wardrobe')) {
                    showToast(`"${selectedProduct.title}" is already in your wardrobe`, 'info');
                  } else {
                    showToast('Failed to add item to wardrobe', 'error');
                  }
                }
              } catch (error) {
                console.error('❌ Error adding to wardrobe from modal:', error);
                showToast('Something went wrong. Please try again.', 'error');
              }
            }
          }}
        />
      )}
      
      {/* Modals */}
      {renderPhotoOptions()}
      {renderQuickSearch()}
      {renderChatHistory()}

      {/* Toast Notification */}
      <Toast
        visible={toastVisible}
        message={toastMessage}
        type={toastType}
        onHide={() => setToastVisible(false)}
      />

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
    backgroundColor: colors.background.main,
  },
  dropdownDismissOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1,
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
    // Improve scroll performance
    scrollEventThrottle: 16,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 200, // Extra padding to ensure content is visible
    flexGrow: 1,
  },
  messageContainer: {
    marginBottom: 16,
    maxWidth: '85%',
  },
  messageContainerNoMargin: {
    marginBottom: 0,  // Remove margin when message has only search results (no text)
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
  typingIndicator: {
    backgroundColor: colors.background.off,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 40,
  },
  dotsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#7928CA',
  },
  
  
  // Welcome Screen Styles - Simplified
  welcomeContainer: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 16,
    paddingBottom: 16,
    borderTopWidth: 1,
    borderTopColor: colors.background.off,
    backgroundColor: colors.background.main,
    // Prevent layout shifts during keyboard animations
    position: 'relative',
    zIndex: 1,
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
    marginBottom: 20, // Increased spacing to prevent cutoff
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
  // Pinned header styles
  pinnedHeader: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(121, 40, 202, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  pinnedEmmaProfile: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pinnedEmmaImage: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#7928CA',
    marginRight: 12,
  },
  pinnedEmmaInfo: {
    flex: 1,
  },
  pinnedEmmaName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
  },
  pinnedEmmaTitle: {
    fontSize: 12,
    color: '#7928CA',
    fontWeight: '500',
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
    paddingBottom: 40, // Increased to ensure visibility above input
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
  // Removed label above search chips
  searchOfferScroll: {
    flexGrow: 0,
    marginBottom: 0,
  },
  searchOfferScrollContent: {
    paddingHorizontal: 4,
    paddingRight: 16,
  },
  searchOfferButton: {
    backgroundColor: '#7928CA',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginRight: 8,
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
  
  // New Header Styles
  newHeader: {
    backgroundColor: colors.background.main,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSpacer: {
    flex: 1,
  },
  
  // Modal Overlay
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  
  
  // Photo Options Styles
  photoOptionsContainer: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  photoOptionsBackdrop: {
    flex: 1,
  },
  photoOptionsContent: {
    backgroundColor: colors.background.main,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 40,
    marginHorizontal: 0, // Make it full width
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 8,
  },
  photoOptionsTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 20,
  },
  photoOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.off,
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 12,
  },
  photoOptionText: {
    marginLeft: 12,
    fontSize: 16,
    color: colors.text.primary,
    fontWeight: '500',
  },
  
  // Quick Search Styles
  quickSearchOverlay: {
    flex: 1,
    backgroundColor: colors.background.main,
  },
  quickSearchContainer: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 60,
  },
  quickSearchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 30,
  },
  quickSearchTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text.primary,
  },
  quickSearchInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background.off,
    borderRadius: 12,
    paddingHorizontal: 16,
    marginBottom: 20,
    height: 50,
  },
  quickSearchInput: {
    flex: 1,
    fontSize: 16,
    color: colors.text.primary,
    marginLeft: 12,
  },
  quickSearchButton: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  quickSearchButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: '600',
  },
  quickSearchButtonTextDisabled: {
    opacity: 0.5,
  },
  
  // Chat Container Styles
  chatContainer: {
    flex: 1,
  },
  quickActionsContainer: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.light,
  },
  quickActionsList: {
    paddingRight: 16,
  },
  quickActionChip: {
    backgroundColor: colors.background.off,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 12,
    borderWidth: 1,
    borderColor: 'rgba(121, 40, 202, 0.15)',
    shadowColor: '#7928CA',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  quickActionText: {
    fontSize: 14,
    color: colors.text.primary,
    fontWeight: '500',
  },
  
  // Add Photo Button in Input
  addPhotoButtonInput: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.background.off,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  
  // Chat History Styles
  chatHistoryOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  chatHistoryContainer: {
    width: '75%',
    backgroundColor: colors.background.main,
    paddingHorizontal: 20,
    paddingTop: 60,
    shadowColor: '#000',
    shadowOffset: { width: 2, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 10,
  },
  chatHistoryBackdrop: {
    flex: 1,
  },
  chatHistoryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  chatHistoryTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.text.primary,
  },
  chatHistoryLoading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chatHistoryLoadingText: {
    fontSize: 16,
    color: colors.text.secondary,
  },
  chatHistoryEmpty: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
  },
  chatHistoryEmptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.text.primary,
    textAlign: 'center',
    marginBottom: 8,
  },
  chatHistoryEmptySubtext: {
    fontSize: 14,
    color: colors.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  chatHistoryList: {
    flex: 1,
  },
  chatHistoryItem: {
    backgroundColor: colors.background.off,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.border.light,
  },
  chatHistoryItemContent: {
    padding: 16,
  },
  chatHistoryItemTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.text.primary,
    marginBottom: 6,
  },
  chatHistoryItemPreview: {
    fontSize: 14,
    color: colors.text.secondary,
    marginBottom: 8,
    lineHeight: 18,
  },
  chatHistoryItemMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  chatHistoryItemDate: {
    fontSize: 12,
    color: colors.text.secondary,
  },
  chatHistoryItemCount: {
    fontSize: 12,
    color: colors.primary,
    fontWeight: '500',
  },
  debugButton: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 16,
  },
  debugButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: '500',
  },
}); 