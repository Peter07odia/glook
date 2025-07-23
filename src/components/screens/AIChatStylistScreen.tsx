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

export default function AIChatStylistScreen() {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: '1',
      text: `Hi there! I'm ${STYLIST_NAME}, your personal AI Fashion Stylist! 👗✨ I'm here to help you with outfit ideas, color combinations, style advice, and fashion recommendations. What can I help you with today?`,
      isUser: false,
      timestamp: new Date(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [conversationId] = useState(() => 
    aiStylistService.generateConversationId(user?.id || 'anonymous')
  );
  const flatListRef = useRef<FlatList>(null);
  
  // Product modal states
  const [selectedProduct, setSelectedProduct] = useState<FashionSearchResult | null>(null);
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

  // Initialize saved items and feedback services
  useEffect(() => {
    const initializeServices = async () => {
      try {
        // Initialize both services in parallel
        await Promise.all([
          savedItemsService.initialize(),
          aiChatFeedbackService.initialize()
        ]);
        
        const savedItems = await savedItemsService.getSavedItems();
        setSavedItemIds(new Set(savedItems.map(item => item.id)));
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
        source: item.source,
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
      // First save the item
      await handleSaveItem(item);
      
      // TODO: Add to virtual try-on wardrobe or navigate to try-on screen
      console.log('👗 Item added to wardrobe for try-on:', item.title);
      
      // You can add navigation to try-on screen here
      // navigation.navigate('TryOn', { selectedItem: item });
      
    } catch (error) {
      console.error('❌ Failed to add item to wardrobe:', error);
    }
  };

  // Handle search offer button press
  const handleSearchOffer = async (searchTerm: string) => {
    console.log('🔍 User accepted search for:', searchTerm);
    setIsTyping(true);

    try {
      // Perform the search
      const searchResponse = await fashionSearch.searchFashion(
        searchTerm,
        selectedProvider
      );

      const productResults = searchResponse.results
        .filter((item): item is FashionSearchResult => item.source === 'web')
        .slice(0, 4);

      if (productResults.length > 0) {
        // Add search results as a new message
        const searchMessage: ChatMessage = {
          id: Date.now().toString(),
          text: `Here are ${productResults.length} ${searchTerm} options I found for you:`,
          isUser: false,
          timestamp: new Date(),
          isError: false,
          searchResults: productResults,
          isSearching: false,
          isExpanded: false,
          showSearchFeedback: true,
          searchFeedbackGiven: false,
          hasMoreResults: searchResponse.results.length > 4,
          currentSearchTerm: searchTerm,
          searchMetadata: {
            searchQuery: searchTerm,
            usedProvider: selectedProvider,
            resultCount: productResults.length,
            totalAvailable: searchResponse.results.length
          }
        };

        setMessages(prev => [...prev, searchMessage]);
        console.log('✅ Search completed:', productResults.length, 'products');
      } else {
        const noResultsMessage: ChatMessage = {
          id: Date.now().toString(),
          text: `I couldn't find specific products for "${searchTerm}" right now. Try being more specific or ask about different items!`,
          isUser: false,
          timestamp: new Date(),
          isError: false,
          isSearching: false,
          isExpanded: false,
        };
        setMessages(prev => [...prev, noResultsMessage]);
      }
    } catch (error) {
      console.error('❌ Search failed:', error);
      const errorMessage: ChatMessage = {
        id: Date.now().toString(),
        text: `Sorry, I couldn't perform the search right now. Please try again!`,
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
      const aiMessage: ChatMessage = {
        id: (Date.now() + 1).toString(),
        text: formatAIText(response.message),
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
        <View style={styles.productResultsContainer}>
          <Text style={styles.productResultsTitle}>
            ✨ {item.searchResults.length === 4 ? 'Top 4' : item.searchResults.length} picks for you
            {item.searchMetadata?.usedProvider && (
              <Text style={styles.providerText}> via {item.searchMetadata.usedProvider}</Text>
            )}
          </Text>
          
          <View style={styles.productGrid}>
            {item.searchResults.map((product) => (
              <VisualResultCard
                key={product.id || product.url}
                id={product.id}
                title={product.title}
                brand={product.brand}
                price={product.price}
                originalPrice={product.originalPrice}
                image={product.image}
                source={product.source}
                discount={product.discount}
                isLiked={savedItemIds.has(product.id)}
                aiAdvice={product.aiAdvice}
                onPress={() => {
                  setSelectedProduct(product);
                  setShowProductModal(true);
                }}
                onLike={() => handleSaveItem(product)}
                onWardrobe={() => handleAddToWardrobe(product)}
              />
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
      
      {/* Search loading indicator */}
      {item.isSearching && (
        <View style={styles.searchingContainer}>
          <Text style={styles.searchingText}>🔍 Finding products for you...</Text>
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

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView 
        style={styles.container} 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          style={styles.messagesList}
          contentContainerStyle={styles.messagesContent}
          ListFooterComponent={renderTypingIndicator}
        />
        
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.textInput}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Ask me about fashion, styling tips, outfit ideas..."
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
      
      {/* Product Preview Modal */}
      {selectedProduct && (
        <ProductPreviewModal
          visible={showProductModal}
          product={selectedProduct}
          onClose={() => {
            setShowProductModal(false);
            setSelectedProduct(null);
          }}
          onSaveToWardrobe={async (product) => {
            console.log('Saving product to wardrobe:', product.title);
            // You can add wardrobe save logic here
          }}
          onTryOn={async (product) => {
            console.log('Try on product:', product.title);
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
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 16,
    paddingBottom: 90,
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
  // Product search results styles
  productResultsContainer: {
    marginTop: 12,
    padding: 12,
    backgroundColor: colors.background.off,
    borderRadius: 12,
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
    padding: 8,
    backgroundColor: colors.background.off,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  searchingText: {
    fontSize: 12,
    color: colors.text.secondary,
    fontStyle: 'italic',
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
  // Product grid layout - optimized for 2x2 display
  productGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-around',
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 4,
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