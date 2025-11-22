#!/usr/bin/env node

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

class AppScreenshotCapture {
  constructor() {
    this.baseURL = 'http://localhost:8081'; // Your React Native app URL when running on web
    this.outputDir = './assets/screenshots';
    this.browser = null;
    this.page = null;
  }

  async init() {
    // Create output directory
    if (!fs.existsSync(this.outputDir)) {
      fs.mkdirSync(this.outputDir, { recursive: true });
    }

    console.log('🚀 Launching Puppeteer...');
    this.browser = await puppeteer.launch({
      headless: true,
      defaultViewport: { width: 375, height: 812 }, // iPhone 12 Pro dimensions
      args: ['--no-sandbox', '--disable-setuid-sandbox']
    });

    this.page = await this.browser.newPage();
    
    // Set mobile user agent for authentic mobile screenshots
    await this.page.setUserAgent(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1'
    );
  }

  async captureScreenshots() {
    const screenshots = [
      {
        route: '/onboarding/welcome',
        name: 'welcome-screen',
        description: 'Beautiful welcome screen with Colors of Life branding',
        waitFor: '.welcome-container, .splash-screen'
      },
      {
        route: '/onboarding/gender-selection',
        name: 'gender-selection',
        description: 'Gender selection with elegant cards',
        waitFor: '.gender-card, .selection-card'
      },
      {
        route: '/onboarding/style-journey',
        name: 'style-categories',
        description: 'Style category selection with beautiful gradients',
        waitFor: '.style-card, .category-card'
      },
      {
        route: '/try-on/avatar-creation',
        name: 'avatar-creation',
        description: 'AI avatar creation flow',
        waitFor: '.avatar-creation, .photo-upload'
      },
      {
        route: '/try-on/virtual-changing-room',
        name: 'virtual-tryon',
        description: 'Virtual try-on interface',
        waitFor: '.virtual-room, .try-on-interface'
      },
      {
        route: '/chat',
        name: 'emma-chat',
        description: 'AI stylist Emma chat interface',
        waitFor: '.chat-container, .ai-chat'
      },
      {
        route: '/discover',
        name: 'fashion-feed',
        description: 'Fashion discovery feed',
        waitFor: '.fashion-feed, .product-grid'
      },
      {
        route: '/wardrobe',
        name: 'wardrobe-view',
        description: 'User wardrobe with saved items',
        waitFor: '.wardrobe-grid, .saved-items'
      }
    ];

    for (const shot of screenshots) {
      try {
        console.log(`📸 Capturing: ${shot.name}`);
        
        // Navigate to the app route
        await this.page.goto(`${this.baseURL}${shot.route}`, {
          waitUntil: 'networkidle2',
          timeout: 10000
        });

        // Wait for specific elements to load
        try {
          await this.page.waitForSelector(shot.waitFor, { timeout: 5000 });
        } catch (error) {
          console.log(`⚠️  Selector ${shot.waitFor} not found, taking screenshot anyway`);
        }

        // Additional wait for animations to complete
        await this.page.waitForTimeout(2000);

        // Take screenshot
        await this.page.screenshot({
          path: path.join(this.outputDir, `${shot.name}.png`),
          type: 'png',
          quality: 100,
          fullPage: false // Mobile viewport screenshot
        });

        console.log(`✅ Captured: ${shot.name}.png`);

        // Also capture a high-res version for marketing
        await this.page.setViewport({ width: 750, height: 1624 }); // 2x resolution
        await this.page.screenshot({
          path: path.join(this.outputDir, `${shot.name}@2x.png`),
          type: 'png',
          quality: 100,
          fullPage: false
        });
        
        // Reset viewport
        await this.page.setViewport({ width: 375, height: 812 });

      } catch (error) {
        console.error(`❌ Failed to capture ${shot.name}:`, error.message);
      }
    }
  }

  async captureHeroDemo() {
    try {
      console.log('🎬 Creating hero demo composite...');
      
      // Navigate to style selection page for hero shot
      await this.page.goto(`${this.baseURL}/onboarding/style-journey`, {
        waitUntil: 'networkidle2'
      });

      await this.page.waitForSelector('.style-card', { timeout: 5000 });
      await this.page.waitForTimeout(3000);

      // Take hero screenshot with specific styling
      await this.page.addStyleTag({
        content: `
          body { 
            background: linear-gradient(135deg, #F5F0FF 0%, #FFFFFF 100%);
          }
          .style-card {
            transform: scale(1.05);
            box-shadow: 0 20px 40px rgba(121, 40, 202, 0.15);
          }
        `
      });

      await this.page.screenshot({
        path: path.join(this.outputDir, 'hero-demo.png'),
        type: 'png',
        quality: 100,
        fullPage: false
      });

      console.log('✅ Hero demo captured');

    } catch (error) {
      console.error('❌ Failed to capture hero demo:', error.message);
    }
  }

  async cleanup() {
    if (this.browser) {
      await this.browser.close();
      console.log('🧹 Cleanup complete');
    }
  }

  async run() {
    try {
      await this.init();
      await this.captureScreenshots();
      await this.captureHeroDemo();
      
      console.log(`\n🎉 All screenshots captured successfully!`);
      console.log(`📁 Screenshots saved to: ${this.outputDir}`);
      console.log(`\n🚀 Ready to build your landing page!`);
      
    } catch (error) {
      console.error('💥 Screenshot capture failed:', error);
    } finally {
      await this.cleanup();
    }
  }
}

// Run the screenshot capture
const capture = new AppScreenshotCapture();
capture.run();

module.exports = AppScreenshotCapture;