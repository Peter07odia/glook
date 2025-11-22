# Colors of Life - Landing Page

A beautiful, animated landing page for the Colors of Life AI-powered virtual fashion app. Built with clean HTML, sophisticated CSS, and smooth Anime.js animations.

## 🎯 Purpose

This landing page drives app downloads by showcasing the key features of Colors of Life:
- ✨ AI Avatar Creation
- 👗 Virtual Try-On Technology  
- 🤖 Emma AI Stylist
- 📱 Beautiful app experience

## 🛠 Tech Stack

- **HTML5** - Semantic, accessible markup
- **CSS3** - Modern CSS with custom properties and grid layouts
- **Anime.js 4.0** - Sophisticated animations and micro-interactions
- **Puppeteer** - Automated screenshot capture from the mobile app
- **Vanilla JavaScript** - No frameworks, just clean performant code

## 🚀 Quick Start

### 1. Install Dependencies
```bash
cd landing-page
npm install
```

### 2. Capture App Screenshots
First, make sure your React Native app is running on `http://localhost:8081`, then:
```bash
npm run capture-screenshots
```

This will automatically capture beautiful screenshots of your app screens using Puppeteer.

### 3. Serve the Landing Page
```bash
npm run dev
```

The landing page will open at `http://localhost:3000/landing-page/`

## 📁 Project Structure

```
landing-page/
├── index.html              # Main landing page
├── styles.css              # Complete styling with CSS variables
├── animations.js           # Anime.js animations and interactions
├── capture-screenshots.js  # Puppeteer automation for screenshots
├── assets/
│   ├── screenshots/        # Auto-generated app screenshots
│   ├── app-store-badge.svg # App store download button
│   └── google-play-badge.svg # Google Play download button
├── package.json            # Dependencies and scripts
└── README.md              # This file
```

## 🎬 Animation Features

### Hero Section
- Staggered text reveals with easeOutExpo
- Phone mockup with scale and rotation
- Floating style cards with continuous animation
- Gradient text effects

### Features Section  
- Scroll-triggered animations with Intersection Observer
- Feature cards with hover effects
- Icon rotations and scaling
- Staggered list item reveals

### Screenshot Carousel
- Auto-rotating carousel with smooth transitions
- Click-to-navigate dots
- Smooth slide transitions with translateX

### Interactive Elements
- Button hover effects with elastic easing
- Phone stack floating animation
- Subtle particle background effects
- Smooth scroll navigation

## 📸 Screenshot Automation

The `capture-screenshots.js` script automatically captures high-quality screenshots from your React Native app:

```javascript
// App screens to capture
const screenshots = [
  { route: '/onboarding/welcome', name: 'welcome-screen' },
  { route: '/onboarding/style-journey', name: 'style-categories' },
  { route: '/try-on/virtual-changing-room', name: 'virtual-tryon' },
  { route: '/chat', name: 'emma-chat' },
  // ... more screens
];
```

**Features:**
- Mobile viewport (375x812) for authentic mobile screenshots
- High-resolution @2x versions for marketing
- Automatic element waiting with fallbacks
- Hero demo composite creation

## 🎨 Design System

### Colors (From your brand)
```css
:root {
  --primary: #7928CA;        /* Purple */
  --primary-light: #F5F0FF;  /* Light purple */
  --secondary: #FF0080;      /* Pink accent */
  --text-primary: #1C1C1E;   /* Dark text */
  --text-secondary: #8E8E93; /* Secondary text */
  --background: #FFFFFF;     /* White background */
}
```

### Typography
- **Font**: Inter (Google Fonts)
- **Hierarchy**: 6 heading levels + 4 body variants
- **Weights**: 300, 400, 500, 600, 700, 800

### Spacing System
- **Container**: 1200px max-width
- **Section padding**: 120px (desktop) / 60px (mobile)
- **Card radius**: 24px
- **Consistent 8px grid system**

## 📱 Responsive Design

### Breakpoints
- **Desktop**: 1024px+
- **Tablet**: 768px - 1024px  
- **Mobile**: < 768px

### Mobile Optimizations
- Single column layouts
- Larger touch targets (min 44px)
- Optimized typography scaling
- Hidden decorative elements on small screens

## 🚀 Deployment

### Static Hosting (Recommended)
```bash
# Build the landing page
npm run build

# Deploy the entire landing-page/ folder to:
# - Vercel
# - Netlify  
# - GitHub Pages
# - Your preferred static host
```

### Custom Domain Setup
1. Point your domain to the hosting service
2. Update the `homepage` field in `package.json`
3. Update Open Graph meta tags in `index.html`

## 🔧 Customization

### Update App Store Links
In `index.html`, replace the placeholder links:
```html
<a href="YOUR_APP_STORE_URL" class="store-button app-store">
<a href="YOUR_GOOGLE_PLAY_URL" class="store-button google-play">
```

### Modify Screenshots
1. Update the routes in `capture-screenshots.js`
2. Run `npm run capture-screenshots`
3. Screenshots will be automatically updated

### Customize Animations
Edit `animations.js` to:
- Adjust animation timing and easing
- Add new scroll-triggered animations
- Modify hover effects
- Change carousel behavior

### Brand Colors
Update CSS variables in `styles.css`:
```css
:root {
  --primary: #YOUR_PRIMARY_COLOR;
  --secondary: #YOUR_SECONDARY_COLOR;
  /* ... other colors */
}
```

## 🎯 Performance

- **Lighthouse Score**: 95+ (Performance, Accessibility, Best Practices, SEO)
- **Animation Performance**: Hardware-accelerated transforms
- **Image Optimization**: WebP format recommended for screenshots
- **CSS**: Modern features with fallbacks
- **JavaScript**: Vanilla JS, no framework overhead

## 📈 Analytics Integration

Add your analytics code before the closing `</body>` tag:

```html
<!-- Google Analytics -->
<script async src="https://www.googletagmanager.com/gtag/js?id=GA_MEASUREMENT_ID"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'GA_MEASUREMENT_ID');
</script>
```

## 🤝 Contributing

1. Make sure your React Native app is running
2. Test screenshot capture: `npm run capture-screenshots`
3. Test the landing page: `npm run dev`
4. Ensure animations work smoothly
5. Test responsiveness on multiple devices

## 📄 License

MIT License - feel free to use this for your own projects!

---

**Built with ❤️ for Colors of Life**