# Internet Search Setup Guide

This guide will help you set up the internet search feature that allows users to search the web directly from your app.

## Features Implemented

✅ **Supabase Edge Function** - API proxy for secure search API calls  
✅ **Internet Search Service** - TypeScript service for direct API integration  
✅ **Search Type Toggle** - Users can switch between Smart Search and Internet Search  
✅ **Enhanced UI** - Source indicators and web result features  
✅ **Dual Provider Support** - Brave Search API + SerpAPI fallback  

## Architecture

```
SearchScreen ─→ Internet Search Service ─→ Supabase Edge Function ─→ Search APIs
     ↓                                                                      ↓
Search Type Toggle                                                   Brave Search API
     ↓                                                                      ↓  
Result Display                                                         SerpAPI (fallback)
```

## Setup Instructions

### 1. API Keys Required

You'll need at least one of these search APIs:

#### Brave Search API (Recommended)
- Go to [brave.com/search/api](https://brave.com/search/api)
- Sign up for a free account
- Get your API key from the dashboard
- Free tier: 2,000 queries/month

#### SerpAPI (Backup Provider)
- Go to [serpapi.com](https://serpapi.com)
- Sign up for a free account  
- Get your API key from dashboard
- Free tier: 100 searches/month

### 2. Environment Variables

Add these to your Supabase Edge Function environment:

```bash
# In Supabase Dashboard > Edge Functions > Environment Variables
BRAVE_SEARCH_API_KEY=your_brave_api_key_here
SERPAPI_KEY=your_serpapi_key_here
```

### 3. Deploy Edge Function

Deploy the internet search edge function:

```bash
# Deploy the edge function
supabase functions deploy internet-search

# Set environment variables
supabase secrets set BRAVE_SEARCH_API_KEY=your_key_here
supabase secrets set SERPAPI_KEY=your_key_here
```

### 4. Test the Implementation

The internet search feature is now ready! Users can:

1. **Switch Search Types**: Toggle between "Smart Search" and "Internet Search"
2. **Search the Web**: Get real-time results from Brave Search or SerpAPI
3. **View Web Results**: See source indicators (Globe icon for web results)
4. **Visit Original Sites**: Click external link button on web results

## How It Works

### Search Flow

1. **User selects search type** - Smart Search (database + n8n) or Internet Search (web APIs)
2. **Types search query** - Suggestions are provided based on search type
3. **Results are fetched** - From appropriate service (Smart or Internet)
4. **Results displayed** - With source indicators and appropriate actions
5. **User interacts** - Can save, try-on, share, or visit original website

### Search Types

#### Smart Search (Existing)
- Uses n8n workflows 
- Searches fashion database + web scraping
- AI-enhanced results with memory
- Personalized recommendations

#### Internet Search (New)
- Direct API calls to search engines
- Real-time web results
- Fast response times
- No processing overhead

### Result Features

#### Web Results Include:
- **Source indicator** - Globe icon + "WEB" badge
- **External link button** - Opens original website
- **Price extraction** - Automatically detects prices in descriptions
- **Brand detection** - Identifies fashion brands in titles/URLs
- **Color extraction** - Finds color keywords in content
- **Discount calculation** - Computes discounts from original prices

## API Costs

### Brave Search API
- **Free tier**: 2,000 queries/month
- **Paid plans**: Starting at $5/month for 20,000 queries
- **Best for**: High-volume, privacy-focused search

### SerpAPI  
- **Free tier**: 100 searches/month
- **Paid plans**: Starting at $50/month for 5,000 searches
- **Best for**: Google/Bing result access, shopping results

## Customization

### Adding New Search Providers

To add new search providers, update the Edge Function:

1. Add provider case in `performSearch()` function
2. Implement API call logic
3. Map results to standard format
4. Update provider selection in service

### Customizing Result Display

Modify `internetSearchService.ts` to:
- Change result transformation logic
- Add new metadata extraction
- Customize relevance scoring
- Add new suggestion algorithms

### UI Customization

Update `SearchScreen.tsx` to:
- Change search type toggle appearance
- Modify result card layout
- Add new action buttons
- Customize source indicators

## Troubleshooting

### Common Issues

1. **No results returned**
   - Check API keys are correctly set
   - Verify Edge Function is deployed
   - Check Supabase logs for errors

2. **Slow search responses**
   - API rate limits may be hit
   - Network connectivity issues
   - Consider implementing caching

3. **TypeScript errors**
   - Ensure all imports are correct
   - Check interface compatibility
   - Update type definitions if needed

### Debugging

Check logs in:
- Supabase Dashboard > Edge Functions > Logs
- React Native debugger console
- Network requests in development tools

## Security Notes

- API keys are securely stored in Supabase environment
- No sensitive keys exposed in mobile app
- All requests go through secure Edge Function proxy
- Rate limiting implemented to prevent abuse

## Performance Tips

1. **Implement caching** - Store popular search results temporarily
2. **Debounce searches** - Wait for user to stop typing before searching
3. **Limit result count** - Request only needed number of results
4. **Progressive loading** - Load more results as user scrolls

## Next Steps

Consider adding:
- Search result caching
- Voice search integration
- Image search from web APIs
- Advanced filtering options
- User search analytics
- A/B testing between search types

The internet search feature is now fully implemented and ready for users!