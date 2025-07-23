# Colors of Life Mobile 👗📱

A React Native mobile app for virtual fashion try-on using state-of-the-art AI technology. Discover, search, and virtually try on clothes and accessories with an intuitive mobile interface.

## ✨ Features

- **Personalized Onboarding**: Gender selection and style preference matching
- **Virtual Try-On**: AI-powered virtual changing room using fal.ai models
- **Smart Fashion Search**: Multi-provider search with Brave, Google Shopping APIs
- **AI Chat Stylist**: Emma AI assistant for personalized fashion recommendations
- **Avatar Creation**: Generate personalized avatars for virtual try-on
- **Advanced Search**: Geographic fashion search with Emma's intelligent coordination
- **Wardrobe Management**: Save and organize your favorite fashion items
- **Multi-Platform Search**: Integration with major fashion retailers
- **Real-time Processing**: Live search results with visual feedback
- **Secure Architecture**: Environment variable protection and security-first design

## 🚀 Tech Stack

- **Framework**: React Native 0.79.4 + Expo 53.0.12
- **Navigation**: React Navigation v6 (Stack + Bottom Tabs)
- **State Management**: Zustand with AsyncStorage persistence
- **Backend**: Supabase (auth, database, storage, edge functions)
- **AI/ML**: fal.ai models + n8n workflows for processing
- **Search Providers**: Brave Search API, Google Shopping API
- **AI Assistant**: OpenAI GPT for Emma chat stylist
- **Image Processing**: Expo Camera, ImagePicker
- **Icons**: Lucide React Native
- **Type Safety**: Full TypeScript implementation
- **Security**: Environment variable protection, API key management

## 📱 App Flow

### Onboarding Experience
1. **Splash Screen** - Beautiful branded loading experience (6 seconds)
2. **Gender Selection** - Choose your gender for personalized styling
3. **Style Journey** - Select preferred styles from 8 curated categories:
   - Casual, Professional, Bohemian, Minimalist
   - Vintage, Glamorous, Athleisure, Streetwear
4. **Welcome Screen** - Complete setup and enter the main app

### Main Navigation
```
TabNavigator
├── Discover - Style feed and trending items
├── Chat - AI Chat Stylist for personalized recommendations
├── Try On - Virtual Changing Room with camera
├── Wardrobe - Your saved items and outfits
└── Profile - User settings and account
```

## 🎨 Design System

### Colors
- **Primary**: `#7928CA` (Purple)
- **Primary Light**: `#F5F0FF`
- **Secondary**: `#FF0080` (Pink accent)
- **Text Primary**: `#1C1C1E`
- **Text Secondary**: `#6B7280`
- **Background**: `#FFFFFF`
- **Background Alt**: `#F8F9FA`

### Style Categories
Each style category features:
- Gender-specific imagery
- Custom gradient overlays
- Interactive selection with heart indicators
- Pagination for smooth browsing

## 🛠 Setup Instructions

### Prerequisites
- Node.js 18+
- npm or yarn
- Expo CLI
- iOS Simulator (Mac) or Android Emulator

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/Peter07odia/colors-of-life
   cd colorsoflife-mobile
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up environment variables**
   Copy `.env.example` to `.env` and configure:
   ```env
   # Supabase Configuration
   EXPO_PUBLIC_SUPABASE_URL=your_supabase_url_here
   EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key_here
   
   # Search Providers
   EXPO_PUBLIC_BRAVE_API_KEY=your_brave_api_key_here
   EXPO_PUBLIC_GOOGLE_SHOPPING_API_KEY=your_google_shopping_api_key_here
   
   # AI Services
   EXPO_PUBLIC_OPENAI_API_KEY=your_openai_api_key_here
   FAL_API_KEY=your_fal_api_key_here
   
   # Optional Services
   FIRECRAWL_API_KEY=your_firecrawl_api_key_here
   N8N_WEBHOOK_URL=your_n8n_webhook_url_here
   ```

4. **Start the development server**
   ```bash
   npm start
   ```

5. **Run on device/simulator**
   ```bash
   # iOS
   npm run ios
   
   # Android  
   npm run android
   ```

## 📁 Project Structure

```
src/
├── components/
│   ├── ui/              # Reusable UI components (Button, Card, Typography)
│   ├── shared/          # Shared components (ErrorBoundary)
│   ├── screens/         # Main app screens
│   ├── onboarding/      # Complete onboarding flow
│   │   ├── GenderSelection.tsx
│   │   ├── VisualJourney.tsx
│   │   └── Welcome.tsx
│   ├── tryOn/           # Virtual try-on components
│   ├── feed/            # Fashion feed components
│   ├── aiStylist/       # AI stylist components
│   └── auth/            # Authentication components
├── navigation/          # Navigation configuration
├── services/           # API and external services
├── hooks/              # Custom React hooks
├── lib/                # Utilities and state management
│   ├── store/          # Zustand stores with AsyncStorage
│   └── userPreferences.ts # Mobile-native user preferences
├── constants/          # App constants and colors
└── types/              # TypeScript type definitions
```

## 🔧 Configuration

### AI/ML Integration

**🧠 Core AI Models & Services**
- **fal.ai/imageutils/rembg**: BiRefNet background removal with intelligent queue handling
- **fal.ai/flux-pro/kontext**: Advanced avatar generation with multi-step processing
- **fal.ai/clarity-upscaler**: 2x quality enhancement with dynamic CFG scaling
- **fal.ai/fashn/tryon**: Virtual fashion try-on with FASHN API integration
- **OpenAI GPT-4o-mini**: Powers Emma AI fashion stylist with LangChain framework
- **LangChain Agent System**: Memory buffer, conversation context, and tool integration

**🔄 N8N Workflow Architecture**
- **Avatar Creation Pipeline**: Webhook → Background Removal → Flux Generation → Upscaling → Database
- **Virtual Try-On Engine**: Avatar Validation → fal.ai Try-On → Video Generation → Result Storage
- **Smart Chat RAG System**: Emma Fashion Agent → Memory Management → Personalized Responses

**⚡ Advanced AI Features**
- **Intelligent Queue Management**: Async processing with polling and retry logic
- **Multi-Modal Processing**: Image-to-image generation, text-to-image prompting
- **Conversational AI**: Session-based memory with user preference learning
- **Real-Time Processing**: Webhook-triggered workflows with database synchronization

### Mobile-Native Features
- **AsyncStorage**: All data persistence uses React Native AsyncStorage
- **Dimensions API**: Responsive layout using React Native Dimensions
- **Camera Integration**: Native camera access with proper permissions
- **Error Boundaries**: Mobile-friendly error handling and recovery

### Security Features
- **Environment Variables**: All API keys secured in .env file
- **API Key Rotation**: Easy configuration updates without code changes
- **Secure Headers**: Proper authorization and API key management
- **Development Safety**: .env.example template prevents credential exposure

### Permissions
The app requires camera and photo library access:

**iOS** (`app.json`):
- `NSCameraUsageDescription`: "This app uses the camera for virtual try-on features"
- `NSPhotoLibraryUsageDescription`: "This app needs access to photo library to save your virtual try-on photos"

**Android** (`app.json`):
- `CAMERA`: Camera access for virtual try-on
- `WRITE_EXTERNAL_STORAGE`: Save photos to device storage

## 🎯 Development Status

### ✅ Completed Features (v1.0 - Production Ready)
- [x] Complete onboarding flow with style preferences
- [x] Supabase authentication and user management
- [x] AI-powered virtual try-on with fal.ai integration
- [x] Multi-provider fashion search (Brave, Google Shopping)
- [x] Emma AI chat stylist with OpenAI integration
- [x] Avatar creation and management system
- [x] Wardrobe and favorites functionality
- [x] Real-time search with visual feedback
- [x] Secure environment variable management
- [x] Clean mobile-native architecture
- [x] Comprehensive TypeScript implementation

### 🔄 In Progress (v1.1 - Enhancements)
- [ ] Advanced search filtering and sorting
- [ ] Enhanced virtual try-on with video generation
- [ ] Social features (sharing, collections)
- [ ] Offline mode and data synchronization

### 📋 Planned (v2.0 - Advanced Features)
- [ ] Advanced body measurement estimation
- [ ] Color matching and style recommendation engine
- [ ] Push notifications for new arrivals
- [ ] Advanced analytics and user insights
- [ ] Multi-language support

## 🧹 Recent Improvements

### Security Audit & Cleanup (July 2025)
- ✅ **CRITICAL**: Secured all API keys and secrets in environment variables
- ✅ Created `.env.example` template for safe configuration
- ✅ Removed duplicate search services (mockIntelligentSearch, internetSearchService)
- ✅ Eliminated unused dependencies and code duplication
- ✅ Comprehensive security audit - no exposed credentials
- ✅ Git history cleaned of sensitive information
- ✅ Protected environment variables from version control

### Architecture Improvements
- ✅ Multi-provider search architecture with failover
- ✅ Centralized search coordination with Emma AI
- ✅ Optimized visual result cards for mobile display
- ✅ Enhanced error handling and user feedback
- ✅ Streamlined service layer with clear separation of concerns
- ✅ Improved TypeScript definitions and type safety

## 🧪 Development Commands

```bash
# Start development server
npm start

# Start with cache cleared (recommended after updates)
npm start -- --clear

# Run on iOS simulator
npm run ios

# Run on Android emulator
npm run android

# Building
npm run build:ios          # Build for iOS (EAS)
npm run build:android      # Build for Android (EAS)

# Testing
npm test                   # Run Jest tests
npm test:watch            # Run tests in watch mode
npm test:coverage         # Run with coverage report
```

## 🐛 Troubleshooting

Common issues and solutions:

1. **Metro bundler cache issues**
   ```bash
   npm start -- --clear
   ```

2. **AsyncStorage not working**
   - Ensure `@react-native-async-storage/async-storage` is properly installed
   - Check that you're not mixing localStorage with AsyncStorage

3. **Camera permissions**
   - Verify permissions are set in `app.json`
   - Test on physical device (camera doesn't work in simulator)

See [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) for more detailed solutions.

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch: `git checkout -b feature/your-feature-name`
3. Make your changes
4. Test thoroughly on both iOS and Android
5. Commit with descriptive messages
6. Submit a pull request

### Code Standards
- Use TypeScript for all new code
- Follow React Native best practices
- Use AsyncStorage for data persistence (never localStorage)
- Test on both iOS and Android before submitting

## 📄 License

This project is proprietary software for Colors of Life fashion platform.

## 📞 Support

For technical support or questions:
- Create an issue in the repository
- Check [TROUBLESHOOTING.md](./TROUBLESHOOTING.md) first
- Contact the development team

---

**Built with ❤️ for the future of mobile fashion technology** 

*Last updated: July 2025 - v1.0 Production Ready with Security Audit* 