# Google Custom Search API Setup

## Overview
We're switching from Google Shopping Content API (merchant catalog) to Google Custom Search API (public shopping results) to access millions of fashion products from all merchants.

## Setup Steps

### 1. Enable Google Custom Search API
1. Go to [Google Cloud Console](https://console.cloud.google.com/apis/library?project=colors-of-life-shopping)
2. Search for "Custom Search API"
3. Click "Enable" (it's free with quota limits)

### 2. Create Custom Search Engine
1. Go to [Google Custom Search](https://cse.google.com/cse/create/new)
2. **Sites to search**: Add these shopping sites:
   ```
   amazon.com
   ebay.com
   walmart.com
   target.com
   etsy.com
   nordstrom.com
   macys.com
   zara.com
   hm.com
   asos.com
   shein.com
   nike.com
   adidas.com
   ```
3. **Search engine name**: "Fashion Shopping Search"
4. Click "Create"
5. **Copy the Search Engine ID** (looks like: `017576662512468239146:omuauf_lfve`)

### 3. Configure Search Engine
1. In your new search engine settings:
2. Go to "Setup" → "Basics"
3. **Enable**: "Search the entire web"
4. **SafeSearch**: On
5. **Image search**: On
6. Go to "Setup" → "Advanced"
7. Add these **Refinement Labels**:
   - `fashion` - Fashion items
   - `clothing` - Clothing & apparel
   - `shoes` - Footwear
   - `accessories` - Fashion accessories

### 4. Update Environment Variables
Add to your `.env` file:
```bash
EXPO_PUBLIC_GOOGLE_SEARCH_ENGINE_ID=your_search_engine_id_here
# Keep existing:
EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=AIzaSyCJtgZNVgfDfUOCtumsGSeZV-KXrQUOx8Q
EXPO_PUBLIC_GOOGLE_SHOPPING_ENABLED=true
```

## API Endpoints

### Before (Merchant Catalog):
```
https://shoppingcontent.googleapis.com/content/v2.1/{merchantId}/products
```

### After (Public Shopping):
```
https://www.googleapis.com/customsearch/v1?key={API_KEY}&cx={SEARCH_ENGINE_ID}&q={query}
```

## Search Parameters

### Basic Search:
- `q`: Search query (e.g., "red dress")
- `cx`: Custom search engine ID
- `key`: API key
- `num`: Number of results (1-10)

### Shopping-Specific:
- `searchType=image`: For image results
- `imgType=product`: Product images only
- `safe=active`: Safe search
- `lr=lang_en`: English results

## Expected Results

### Product Data Available:
- **Title**: Product name
- **Link**: Direct purchase URL
- **Snippet**: Product description
- **Images**: Product photos
- **Price Data**: In structured data or snippet
- **Merchant**: Store/brand name

### Fashion Sites Covered:
- Major retailers (Amazon, eBay, Walmart, Target)
- Fashion brands (Nike, Adidas, Zara, H&M)
- Specialty stores (Nordstrom, Macy's, ASOS)
- Marketplaces (Etsy, Shein)

## Rate Limits

### Free Tier:
- 100 queries per day
- 10,000 queries per month

### Paid Tier:
- $5 per 1,000 queries after free limit
- No daily limits

## Testing

Once configured, test with:
```bash
curl "https://www.googleapis.com/customsearch/v1?key=YOUR_API_KEY&cx=YOUR_SEARCH_ENGINE_ID&q=red+dress&num=5"
```

Should return shopping results for "red dress" from configured sites.

## Benefits vs. Merchant Catalog

### ✅ Advantages:
- Millions of products available immediately
- No need to populate your own catalog
- Real shopping links for purchases
- Covers all major fashion retailers
- Rich product data and images

### ⚠️ Considerations:
- API quota limits (100/day free)
- Less control over data quality
- Dependent on Google's search index

## Next Steps

1. Complete the setup above
2. Add search engine ID to environment variables
3. Test the updated Google Shopping service
4. Compare results with Brave Search
5. Optimize search parameters for fashion relevance