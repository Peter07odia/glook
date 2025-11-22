#!/usr/bin/env node

// Create placeholder screenshots for the landing page demo
const fs = require('fs');
const path = require('path');

const screenshotDir = './assets/screenshots';

// Ensure directory exists
if (!fs.existsSync(screenshotDir)) {
  fs.mkdirSync(screenshotDir, { recursive: true });
}

// Create SVG placeholders for each screenshot
const screenshots = [
  { name: 'welcome-screen', title: 'Welcome to Colors of Life', subtitle: 'Your AI Fashion Journey Starts Here' },
  { name: 'gender-selection', title: 'Choose Your Style', subtitle: 'Select Your Gender Preference' },
  { name: 'style-categories', title: 'Style Categories', subtitle: 'Casual • Professional • Bohemian • Streetwear' },
  { name: 'avatar-creation', title: 'Create Your Avatar', subtitle: 'AI-Powered Personalization' },
  { name: 'virtual-tryon', title: 'Virtual Try-On', subtitle: 'See Yourself in Any Outfit' },
  { name: 'emma-chat', title: 'Meet Emma', subtitle: 'Your AI Fashion Stylist' },
  { name: 'fashion-feed', title: 'Fashion Discovery', subtitle: 'Trending Styles & Recommendations' },
  { name: 'wardrobe-view', title: 'Your Wardrobe', subtitle: 'Saved Items & Collections' },
  { name: 'hero-demo', title: 'Colors of Life', subtitle: 'AI-Powered Virtual Fashion' }
];

const createSVGPlaceholder = (width, height, title, subtitle, gradientColors) => {
  return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" style="stop-color:${gradientColors[0]};stop-opacity:1" />
      <stop offset="100%" style="stop-color:${gradientColors[1]};stop-opacity:1" />
    </linearGradient>
  </defs>
  
  <!-- Background -->
  <rect width="${width}" height="${height}" fill="url(#grad)" rx="20"/>
  
  <!-- Phone Frame -->
  <rect x="10" y="10" width="${width-20}" height="${height-20}" fill="rgba(255,255,255,0.95)" rx="15" stroke="rgba(121,40,202,0.1)" stroke-width="2"/>
  
  <!-- Status Bar -->
  <rect x="30" y="30" width="${width-60}" height="20" fill="rgba(121,40,202,0.05)" rx="10"/>
  
  <!-- Main Content Area -->
  <rect x="30" y="70" width="${width-60}" height="${height-160}" fill="rgba(255,255,255,0.8)" rx="12" stroke="rgba(121,40,202,0.1)" stroke-width="1"/>
  
  <!-- Title -->
  <text x="${width/2}" y="${height/2-20}" text-anchor="middle" fill="#1C1C1E" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="700">${title}</text>
  
  <!-- Subtitle -->
  <text x="${width/2}" y="${height/2+10}" text-anchor="middle" fill="#8E8E93" font-family="Inter, Arial, sans-serif" font-size="12" font-weight="400">${subtitle}</text>
  
  <!-- Decorative Elements -->
  <circle cx="${width-40}" cy="40" r="8" fill="#7928CA" opacity="0.3"/>
  <circle cx="40" cy="${height-40}" r="6" fill="#FF0080" opacity="0.3"/>
  <circle cx="${width/2}" cy="90" r="4" fill="#7928CA" opacity="0.5"/>
  
  <!-- Bottom Navigation -->
  <rect x="30" y="${height-50}" width="${width-60}" height="30" fill="rgba(121,40,202,0.05)" rx="15"/>
  <circle cx="60" cy="${height-35}" r="3" fill="#7928CA"/>
  <circle cx="${width/2}" cy="${height-35}" r="3" fill="#8E8E93"/>
  <circle cx="${width-60}" cy="${height-35}" r="3" fill="#8E8E93"/>
</svg>`;
};

const gradientSets = [
  ['#F5F0FF', '#FFFFFF'], // Purple to white
  ['#FFF5F8', '#F5F0FF'], // Pink to purple
  ['#7928CA', '#FF0080'], // Purple to pink
  ['#F0F9FF', '#E0E7FF'], // Blue tones
  ['#FDF4FF', '#FAE8FF'], // Light purple
  ['#ECFDF5', '#D1FAE5'], // Green tones
  ['#FEF3C7', '#FDE68A'], // Yellow tones
  ['#F3E8FF', '#E9D5FF'], // Purple variants
  ['#7928CA', '#5E17EB']  // Dark purple gradient
];

console.log('🎨 Creating placeholder screenshots...');

screenshots.forEach((screenshot, index) => {
  const gradientColors = gradientSets[index % gradientSets.length];
  
  // Create regular size
  const svgContent = createSVGPlaceholder(250, 500, screenshot.title, screenshot.subtitle, gradientColors);
  fs.writeFileSync(path.join(screenshotDir, `${screenshot.name}.png.svg`), svgContent);
  
  // Create @2x size
  const svgContent2x = createSVGPlaceholder(500, 1000, screenshot.title, screenshot.subtitle, gradientColors);
  fs.writeFileSync(path.join(screenshotDir, `${screenshot.name}@2x.png.svg`), svgContent2x);
  
  console.log(`✅ Created ${screenshot.name} placeholder`);
});

// Create a simple conversion note
const conversionNote = `
# Placeholder Screenshots Created

These are SVG placeholders for the landing page demo. To use actual app screenshots:

1. Install Puppeteer: \`npm install puppeteer --save-dev\`
2. Make sure your React Native app is running on http://localhost:8081
3. Run: \`npm run capture-screenshots\`

The SVG files have been named with .svg extension for now. The landing page 
expects .png files, so you'll need to either:
- Convert these SVGs to PNGs, or
- Update the HTML to use .svg extensions temporarily, or
- Run the actual screenshot capture script

Current placeholders:
${screenshots.map(s => `- ${s.name}.png.svg (${s.title})`).join('\n')}
`;

fs.writeFileSync(path.join(screenshotDir, 'README.md'), conversionNote);

console.log(`\n🎉 All placeholder screenshots created!`);
console.log(`📁 Screenshots saved to: ${screenshotDir}`);
console.log(`\n💡 Tip: These are SVG placeholders. Update the HTML img src to use .svg files or convert to PNG.`);
console.log(`\n🚀 Run 'npm run dev' to see your landing page!`);