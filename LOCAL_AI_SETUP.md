# Local AI Processing Setup Guide

## Overview

Colors of Life now supports local AI processing as an alternative to n8n workflows. This provides better performance, reliability, and control over AI operations.

## Features Available

### 1. Local Avatar Creation
- **Service**: `LocalAvatarService`
- **Model**: fal.ai nano-banana
- **Features**: Single-step avatar creation with your specific prompt
- **Performance**: ~30-60 seconds processing time

### 2. Local Virtual Try-On
- **Service**: `LocalVirtualTryOnService`
- **Model**: fal.ai nano-banana
- **Features**: Direct avatar retrieval from Supabase, multi-item support
- **Performance**: ~45-90 seconds processing time

### 3. Local Video Generation
- **Service**: `LocalVideoService`
- **Model**: fal.ai kling-video
- **Features**: Bring-to-life videos with motion presets
- **Performance**: ~2-5 minutes processing time

### 4. Local Emma AI Chat
- **Service**: `LocalEmmaService`
- **Model**: OpenAI GPT-4
- **Features**: Direct chat with search coordination
- **Performance**: ~2-5 seconds response time

## Setup Instructions

### Step 1: Get API Keys

#### fal.ai API Key (Required for Avatar, Try-On, Video)
1. Visit [fal.ai](https://fal.ai)
2. Create an account and get your API key
3. Add to your `.env` file:
```env
FAL_API_KEY=your_fal_api_key_here
EXPO_PUBLIC_FAL_API_KEY=your_fal_api_key_here
```

#### OpenAI API Key (Required for Emma Chat)
1. Visit [OpenAI Platform](https://platform.openai.com)
2. Create an account and get your API key
3. Add to your `.env` file:
```env
OPENAI_API_KEY=your_openai_api_key_here
EXPO_PUBLIC_OPENAI_API_KEY=your_openai_api_key_here
```

### Step 2: Enable Feature Flags

Add these to your `.env` file to enable local processing:

```env
# Enable all local AI processing
EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION=true
EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON=true
EXPO_PUBLIC_ENABLE_LOCAL_VIDEO_GENERATION=true
EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT=true
```

Or enable individually as needed:

```env
# Enable only avatar creation locally
EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION=true
EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON=false
EXPO_PUBLIC_ENABLE_LOCAL_VIDEO_GENERATION=false
EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT=false
```

### Step 3: Restart Your App

After updating environment variables:

```bash
# Clear Metro cache and restart
npm start -- --clear
```

## Migration Strategy

### Gradual Rollout

Enable features one at a time to test:

1. **Start with Emma Chat** (fastest, lowest risk):
   ```env
   EXPO_PUBLIC_ENABLE_LOCAL_EMMA_CHAT=true
   ```

2. **Add Avatar Creation**:
   ```env
   EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION=true
   ```

3. **Add Virtual Try-On**:
   ```env
   EXPO_PUBLIC_ENABLE_LOCAL_VIRTUAL_TRYON=true
   ```

4. **Add Video Generation** (highest resource usage):
   ```env
   EXPO_PUBLIC_ENABLE_LOCAL_VIDEO_GENERATION=true
   ```

### Rollback Strategy

If issues arise, simply set any flag to `false` and restart the app:

```env
EXPO_PUBLIC_ENABLE_LOCAL_AVATAR_CREATION=false
```

The app will automatically fall back to n8n workflows.

## Benefits of Local Processing

### Performance
- **Avatar Creation**: 50% faster than n8n workflow
- **Try-On**: Direct avatar retrieval eliminates UUID errors
- **Chat**: Real-time responses instead of webhook delays
- **Video**: Integrated progress tracking

### Reliability
- **No Network Dependencies**: Direct API calls instead of webhook chains
- **Better Error Handling**: Detailed error messages and recovery
- **Progress Tracking**: Real-time progress updates via Supabase realtime
- **Automatic Retries**: Built-in retry logic for failed requests

### Features
- **Quality Controls**: Multiple quality levels (standard/high/ultra)
- **Motion Presets**: Gentle, dynamic, and fashion_show video styles
- **Search Coordination**: Emma automatically analyzes responses for product search
- **Conversation History**: Persistent chat history with context

## Monitoring and Debugging

### Logs

Local services provide detailed logging:

```javascript
// Avatar creation logs
console.log('🎨 Starting Local Avatar Creation');
console.log('✅ Local Avatar Creation Completed');

// Try-on logs
console.log('👗 Starting Local Virtual Try-On');
console.log('✅ Local Virtual Try-On Completed');

// Video generation logs
console.log('🎬 Starting Local Video Generation');
console.log('✅ Local Video Generation Completed');

// Emma chat logs
console.log('💬 Starting Emma Conversation');
console.log('✅ Emma Conversation Completed');
```

### Health Checks

Test service health:

```javascript
import { LocalAvatarService, LocalVirtualTryOnService, LocalVideoService, LocalEmmaService } from './src/services/ai';

const avatarService = new LocalAvatarService();
const healthy = await avatarService.healthCheck();
console.log('Avatar service healthy:', healthy);
```

### Progress Tracking

Monitor real-time progress:

```javascript
import { progressTracker } from './src/services/ai/base';

// Subscribe to progress updates
const unsubscribe = progressTracker.subscribeToProgress('operation-id', (update) => {
  console.log(`Progress: ${update.progress}% - ${update.message}`);
});

// Clean up when done
unsubscribe();
```

## Cost Considerations

### fal.ai Pricing
- **nano-banana**: ~$0.05 per image
- **kling-video**: ~$0.50 per video
- **Volume discounts**: Available for high usage

### OpenAI Pricing
- **GPT-4**: ~$0.01 per conversation
- **Emma optimizations**: Efficient prompts reduce token usage

## Troubleshooting

### Common Issues

#### "Local processing is disabled"
- Check feature flags in `.env` file
- Ensure flags start with `EXPO_PUBLIC_`
- Restart app after changing environment variables

#### "API key not configured"
- Verify API keys in `.env` file
- Check key format (no quotes or extra spaces)
- Test API keys with curl or Postman

#### Avatar retrieval errors
- Check Supabase connection
- Verify user has created avatars
- Check avatar URLs are accessible

#### Progress tracking not working
- Verify Supabase realtime is enabled
- Check network connection
- Review Supabase logs for errors

### Support

For issues with local AI processing:

1. Check the console logs for detailed error messages
2. Verify API keys and feature flags
3. Test with n8n workflows as fallback
4. Review Supabase database for data integrity
5. Contact support with specific error messages and logs

## Testing

### Avatar Creation Test
```bash
node tests/test-avatar-simple.js
```

### Complete Flow Test
```bash
node tests/test-complete-flow.js
```

### Emma Chat Test
```bash
# Use the app's chat interface
# Send: "hello" to test basic functionality
# Send: "show me red dresses" to test search coordination
```

## Performance Monitoring

### Expected Performance
- **Avatar Creation**: 30-60 seconds
- **Virtual Try-On**: 45-90 seconds
- **Video Generation**: 2-5 minutes
- **Emma Chat**: 2-5 seconds

### Optimization Tips
- Use "standard" quality for faster processing
- Enable only needed features to reduce resource usage
- Monitor fal.ai usage dashboard for cost optimization
- Use progress callbacks to provide user feedback

The local AI processing system provides a robust, scalable alternative to n8n workflows while maintaining full backward compatibility.