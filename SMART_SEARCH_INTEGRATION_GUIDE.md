# Smart Search Integration Guide - Colors of Life

## 🎯 Overview

Your smart search workflow is now integrated with your React Native app! This guide shows you how to use the search results from your n8n workflow in your app.

## 🔧 Current Integration

### 1. **Smart Search Service** (`src/services/smartSearchService.ts`)
- ✅ Calls your n8n workflow via webhook
- ✅ Handles text and image search
- ✅ Provides fallback database search
- ✅ Includes error handling and logging

### 2. **Updated Search Screen** (`src/components/screens/SearchScreen.tsx`)
- ✅ Real-time search with your n8n workflow
- ✅ Image search integration
- ✅ Color filtering support
- ✅ Search suggestions
- ✅ Error handling and loading states

### 3. **Integration Example** (`src/components/screens/SmartSearchIntegrationExample.tsx`)
- ✅ Shows how to use smart search in other screens
- ✅ Color search examples
- ✅ Result display patterns

## 📝 How to Test Your Integration

### Step 1: Configure Environment Variables

Add to your `.env` file:
```bash
# n8n Configuration
EXPO_PUBLIC_N8N_BASE_URL=http://localhost:5678

# Your n8n workflow should be accessible at:
# http://localhost:5678/webhook/smart-search
```

### Step 2: Test the Search Screen

1. **Navigate to Search Screen** from the app
2. **Type a search query** (e.g., "red dress")
3. **Watch the console** for search logs:
   ```
   🔍 Starting smart search for: red dress
   ✅ Smart search completed: { success: true, total: 5, sources: ['database', 'web'] }
   ```

### Step 3: Test Color Search

1. **Use the color palette** in the search screen
2. **Select a color** and enter a search term
3. **Results should be filtered** by the selected color

### Step 4: Test Image Search

1. **Click the image search icon** in the search bar
2. **Upload an image** or take a photo
3. **View similar fashion items** returned from your workflow

## 🔍 How Search Results Flow

```
📱 React Native App (SearchScreen)
    ↓
🔧 SmartSearchService.searchFashion()
    ↓
🌐 HTTP POST to n8n webhook
    ↓
⚙️ n8n Smart Search Workflow
    ├── 🧠 Query Processing (colors, categories, style)
    ├── 🗄️ Database Search (your Supabase data)
    ├── 🌐 Web Search (Brave API)
    └── 🎯 Results Aggregation
    ↓
📊 JSON Response with Results
    ↓
📱 App displays results in SearchScreen
```

## 🎨 Search Result Format

Your n8n workflow returns results in this format:
```json
{
  "success": true,
  "query": {
    "original": "red dress",
    "expanded": "red dress fashion clothing",
    "colors": ["red"],
    "category": "dresses"
  },
  "results": [
    {
      "id": "item1",
      "title": "Red Summer Dress",
      "brand": "Fashion Brand",
      "price": "$65",
      "image": "https://example.com/image.jpg",
      "source": "database",
      "relevanceScore": 85
    }
  ],
  "metadata": {
    "total": 5,
    "webResults": 2,
    "databaseResults": 3,
    "sources": ["database", "web"]
  }
}
```

## 🧩 Using Smart Search in Other Screens

### Example: Add Search to Any Screen

```typescript
import { smartSearchService } from '../services/smartSearchService';

const MyScreen = () => {
  const [searchResults, setSearchResults] = useState([]);
  
  const searchFashion = async (query: string) => {
    try {
      const response = await smartSearchService.searchFashion({
        query,
        userId: user?.id,
        limit: 10,
      });
      
      if (response.success) {
        setSearchResults(response.results);
      }
    } catch (error) {
      console.error('Search failed:', error);
    }
  };
  
  return (
    // Your UI here
  );
};
```

### Example: Color-based Search

```typescript
const searchByColor = async (color: string) => {
  const response = await smartSearchService.searchWithColors(
    `${color} fashion`,
    [color],
    user?.id
  );
  
  if (response.success) {
    setResults(response.results);
  }
};
```

### Example: Image Search

```typescript
const searchByImage = async (imageUri: string) => {
  const response = await smartSearchService.searchByImage(
    imageUri,
    user?.id
  );
  
  if (response.success) {
    setResults(response.results);
  }
};
```

## 📊 Available Search Methods

### 1. **Text Search**
```typescript
smartSearchService.searchFashion({
  query: "blue jeans",
  userId: user?.id,
  filters: {
    colors: ["blue"],
    categories: ["bottoms"],
    priceRange: { min: 30, max: 100 }
  },
  limit: 20
})
```

### 2. **Color Search**
```typescript
smartSearchService.searchWithColors(
  "summer dress",
  ["red", "blue"],
  user?.id
)
```

### 3. **Image Search**
```typescript
smartSearchService.searchByImage(
  "file://path/to/image.jpg",
  user?.id
)
```

### 4. **Search Suggestions**
```typescript
const suggestions = await smartSearchService.getSearchSuggestions("red");
// Returns: ["red dress", "red shoes", "red tops"]
```

## 🚀 Next Steps

### 1. **Add to Navigation**
Update your navigation to include the search screen:
```typescript
// In your navigation file
<Stack.Screen name="SearchScreen" component={SearchScreen} />
```

### 2. **Add Quick Search to Other Screens**
```typescript
// In DiscoverScreen, WardrobeScreen, etc.
const handleQuickSearch = (query: string) => {
  navigation.navigate('SearchScreen', { initialQuery: query });
};
```

### 3. **Integrate with Try-On**
Connect search results to virtual try-on:
```typescript
const handleTryOn = (searchResult: SearchResult) => {
  navigation.navigate('VirtualChangingRoom', { 
    selectedItem: searchResult 
  });
};
```

### 4. **Add to Favorites**
Allow users to save search results:
```typescript
const addToFavorites = async (item: SearchResult) => {
  await fashionItemService.addToFavorites(item.id);
};
```

## 🔧 Troubleshooting

### Common Issues

1. **n8n Workflow Not Responding**
   - Check if n8n is running: `http://localhost:5678`
   - Verify webhook endpoint: `http://localhost:5678/webhook/smart-search`
   - Check n8n logs for errors

2. **Empty Search Results**
   - Verify database has fashion items
   - Check workflow node connections
   - Review n8n execution logs

3. **Search Taking Too Long**
   - Implement timeout in service
   - Add loading states
   - Consider fallback to database-only search

### Debug Mode

Enable debug logging:
```typescript
// In smartSearchService.ts
const DEBUG_MODE = true;

if (DEBUG_MODE) {
  console.log('Search payload:', searchPayload);
  console.log('n8n response:', response);
}
```

## 🎉 Your Smart Search is Ready!

You now have a fully integrated smart search system that:
- ✅ Combines database and web search results
- ✅ Processes natural language queries
- ✅ Supports image-based search
- ✅ Provides intelligent filtering
- ✅ Includes fallback mechanisms
- ✅ Handles errors gracefully

The search results from your n8n workflow are now seamlessly integrated into your React Native app! 