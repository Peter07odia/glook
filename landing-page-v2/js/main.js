// Main JavaScript - Entry point for all functionality

class ColorsOfLifeLanding {
  constructor() {
    this.init();
  }

  init() {
    this.setupEventListeners();
    this.initializeComponents();
    this.handleMobileMenu();
    this.initializeTooltips();
    this.setupKeyboardNavigation();
  }

  setupEventListeners() {
    // Window events
    window.addEventListener('load', () => this.onPageLoad());
    window.addEventListener('resize', () => this.onWindowResize());
    
    // Navigation events
    document.addEventListener('click', (e) => this.handleNavClick(e));
    
    // Form events
    document.addEventListener('submit', (e) => this.handleFormSubmit(e));
    
    // Keyboard events
    document.addEventListener('keydown', (e) => this.handleKeydown(e));
  }

  onPageLoad() {
    // Remove loading states
    document.body.classList.add('loaded');
    
    // Start animations
    this.triggerInitialAnimations();
    
    // Setup performance monitoring
    this.monitorPerformance();
  }

  onWindowResize() {
    // Debounce resize events
    clearTimeout(this.resizeTimeout);
    this.resizeTimeout = setTimeout(() => {
      this.handleResize();
    }, 250);
  }

  handleResize() {
    // Recalculate hero card positions
    this.repositionHeroCards();
    
    // Update mobile menu state
    this.updateMobileMenu();
  }

  initializeComponents() {
    // Initialize video players
    this.setupVideoPlayers();
    
    // Initialize download buttons
    this.setupDownloadButtons();
    
    // Initialize feature interactions
    this.setupFeatureInteractions();
    
    // Initialize contact forms
    this.setupContactForms();
  }

  setupVideoPlayers() {
    const videoContainers = document.querySelectorAll('.video-container');
    
    videoContainers.forEach(container => {
      const video = container.querySelector('video');
      const playButton = container.querySelector('.play-button');
      
      if (!video || !playButton) return;

      // Auto-play with intersection observer
      const observer = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            video.play().catch(() => {
              // Auto-play failed, show play button
              playButton.style.display = 'flex';
            });
          } else {
            video.pause();
          }
        });
      }, { threshold: 0.5 });

      observer.observe(video);

      // Manual play/pause
      playButton.addEventListener('click', () => {
        if (video.paused) {
          video.play();
          playButton.style.display = 'none';
        } else {
          video.pause();
          playButton.style.display = 'flex';
        }
      });

      // Video events
      video.addEventListener('play', () => {
        playButton.style.display = 'none';
      });

      video.addEventListener('pause', () => {
        playButton.style.display = 'flex';
      });

      video.addEventListener('ended', () => {
        playButton.style.display = 'flex';
      });
    });
  }

  setupDownloadButtons() {
    const downloadButtons = document.querySelectorAll('.btn-primary[href="#"]');
    
    downloadButtons.forEach(button => {
      button.addEventListener('click', (e) => {
        e.preventDefault();
        
        // Detect platform and redirect accordingly
        const userAgent = navigator.userAgent.toLowerCase();
        let downloadUrl = '';

        if (userAgent.includes('iphone') || userAgent.includes('ipad')) {
          // iOS App Store
          downloadUrl = 'https://apps.apple.com/app/colors-of-life';
        } else if (userAgent.includes('android')) {
          // Google Play Store
          downloadUrl = 'https://play.google.com/store/apps/details?id=com.colorsoflife';
        } else {
          // Desktop - show QR code or redirect to app store
          this.showDownloadModal();
          return;
        }

        // Track download attempt
        this.trackEvent('download_attempt', {
          platform: userAgent.includes('iphone') || userAgent.includes('ipad') ? 'ios' : 'android',
          source: button.closest('section')?.id || 'unknown'
        });

        // Open download link
        window.open(downloadUrl, '_blank');
      });
    });
  }

  showDownloadModal() {
    // Create and show download modal with QR codes
    const modal = document.createElement('div');
    modal.className = 'download-modal';
    modal.innerHTML = `
      <div class="modal-overlay">
        <div class="modal-content">
          <button class="modal-close">&times;</button>
          <h3>Download Colors of Life</h3>
          <p>Scan the QR code with your phone to download:</p>
          <div class="qr-codes">
            <div class="qr-code">
              <img src="../assets/qr-ios.png" alt="iOS QR Code">
              <p>iOS App Store</p>
            </div>
            <div class="qr-code">
              <img src="../assets/qr-android.png" alt="Android QR Code">
              <p>Google Play</p>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);
    
    // Add styles
    modal.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.8);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000;
    `;

    // Close modal functionality
    const closeModal = () => {
      modal.remove();
    };

    modal.querySelector('.modal-close').addEventListener('click', closeModal);
    modal.querySelector('.modal-overlay').addEventListener('click', (e) => {
      if (e.target === e.currentTarget) closeModal();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  }

  setupFeatureInteractions() {
    const featureCards = document.querySelectorAll('.feature-card');
    
    featureCards.forEach(card => {
      card.addEventListener('mouseenter', () => {
        card.style.transform = 'translateY(-8px) scale(1.02)';
      });

      card.addEventListener('mouseleave', () => {
        card.style.transform = 'translateY(0) scale(1)';
      });

      // Add click analytics
      card.addEventListener('click', () => {
        const featureTitle = card.querySelector('.feature-title')?.textContent;
        this.trackEvent('feature_viewed', { feature: featureTitle });
      });
    });
  }

  setupContactForms() {
    const forms = document.querySelectorAll('form');
    
    forms.forEach(form => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        this.handleFormSubmit(e);
      });
    });
  }

  handleFormSubmit(e) {
    const form = e.target;
    if (!form.matches('form')) return;

    // Get form data
    const formData = new FormData(form);
    const data = Object.fromEntries(formData);

    // Validate form
    if (!this.validateForm(form, data)) {
      return;
    }

    // Show loading state
    const submitButton = form.querySelector('button[type="submit"]');
    const originalText = submitButton.textContent;
    submitButton.textContent = 'Sending...';
    submitButton.disabled = true;

    // Submit form (replace with actual endpoint)
    fetch('/api/contact', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
    })
    .then(response => response.json())
    .then(result => {
      this.showNotification('Message sent successfully!', 'success');
      form.reset();
    })
    .catch(error => {
      this.showNotification('Failed to send message. Please try again.', 'error');
    })
    .finally(() => {
      submitButton.textContent = originalText;
      submitButton.disabled = false;
    });
  }

  validateForm(form, data) {
    // Basic validation
    const requiredFields = form.querySelectorAll('[required]');
    let isValid = true;

    requiredFields.forEach(field => {
      if (!data[field.name] || data[field.name].trim() === '') {
        this.showFieldError(field, 'This field is required');
        isValid = false;
      } else {
        this.clearFieldError(field);
      }
    });

    // Email validation
    const emailField = form.querySelector('input[type="email"]');
    if (emailField && data[emailField.name]) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(data[emailField.name])) {
        this.showFieldError(emailField, 'Please enter a valid email address');
        isValid = false;
      }
    }

    return isValid;
  }

  showFieldError(field, message) {
    // Remove existing error
    this.clearFieldError(field);

    // Add error class
    field.classList.add('error');

    // Create error message
    const errorDiv = document.createElement('div');
    errorDiv.className = 'field-error';
    errorDiv.textContent = message;
    field.parentNode.insertBefore(errorDiv, field.nextSibling);
  }

  clearFieldError(field) {
    field.classList.remove('error');
    const errorDiv = field.parentNode.querySelector('.field-error');
    if (errorDiv) {
      errorDiv.remove();
    }
  }

  showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 16px 24px;
      background: ${type === 'success' ? '#10B981' : type === 'error' ? '#EF4444' : '#6B7280'};
      color: white;
      border-radius: 8px;
      z-index: 1000;
      animation: slideIn 0.3s ease-out;
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
      notification.style.animation = 'slideOut 0.3s ease-out';
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }

  handleMobileMenu() {
    const mobileMenuButton = document.querySelector('.mobile-menu-btn');
    const mobileMenu = document.querySelector('.mobile-menu');
    
    if (!mobileMenuButton || !mobileMenu) return;

    mobileMenuButton.addEventListener('click', () => {
      mobileMenu.classList.toggle('active');
      mobileMenuButton.classList.toggle('active');
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!mobileMenu.contains(e.target) && !mobileMenuButton.contains(e.target)) {
        mobileMenu.classList.remove('active');
        mobileMenuButton.classList.remove('active');
      }
    });
  }

  handleNavClick(e) {
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;

    e.preventDefault();
    const targetId = link.getAttribute('href');
    const targetElement = document.querySelector(targetId);
    
    if (targetElement) {
      const headerOffset = 80;
      const elementPosition = targetElement.getBoundingClientRect().top;
      const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth'
      });

      // Track navigation
      this.trackEvent('navigation_click', { target: targetId });
    }
  }

  handleKeydown(e) {
    // Escape key closes modals
    if (e.key === 'Escape') {
      const modal = document.querySelector('.download-modal');
      if (modal) {
        modal.remove();
      }
    }
  }

  triggerInitialAnimations() {
    // Trigger hero animations with delay
    setTimeout(() => {
      document.querySelector('.hero-title')?.classList.add('visible');
    }, 200);

    setTimeout(() => {
      document.querySelector('.hero-subtitle')?.classList.add('visible');
    }, 400);

    setTimeout(() => {
      document.querySelector('.hero-cta')?.classList.add('visible');
    }, 600);
  }

  repositionHeroCards() {
    // Responsive hero card positioning
    const heroCards = document.querySelectorAll('.hero-card');
    const isMobile = window.innerWidth < 768;
    
    if (isMobile) {
      heroCards.forEach(card => {
        card.style.position = 'relative';
        card.style.transform = 'none';
      });
    } else {
      // Reset to original positioning
      heroCards.forEach(card => {
        card.style.position = 'absolute';
      });
    }
  }

  updateMobileMenu() {
    const isMobile = window.innerWidth < 768;
    const mobileMenu = document.querySelector('.mobile-menu');
    
    if (!isMobile && mobileMenu) {
      mobileMenu.classList.remove('active');
    }
  }

  monitorPerformance() {
    // Basic performance monitoring
    if ('performance' in window) {
      const loadTime = performance.now();
      console.log(`Page loaded in ${loadTime.toFixed(2)}ms`);
      
      // Track Core Web Vitals
      this.trackCoreWebVitals();
    }
  }

  trackCoreWebVitals() {
    // Placeholder for Core Web Vitals tracking
    // In production, integrate with Google Analytics or similar
  }

  trackEvent(eventName, properties = {}) {
    // Placeholder for analytics tracking
    console.log('Event tracked:', eventName, properties);
    
    // In production, integrate with your analytics service:
    // gtag('event', eventName, properties);
    // mixpanel.track(eventName, properties);
  }

  initializeTooltips() {
    // Simple tooltip implementation
    const tooltipElements = document.querySelectorAll('[data-tooltip]');
    
    tooltipElements.forEach(element => {
      element.addEventListener('mouseenter', (e) => {
        const tooltip = document.createElement('div');
        tooltip.className = 'tooltip';
        tooltip.textContent = element.dataset.tooltip;
        tooltip.style.cssText = `
          position: absolute;
          background: #333;
          color: white;
          padding: 8px 12px;
          border-radius: 4px;
          font-size: 14px;
          z-index: 1000;
          pointer-events: none;
        `;
        
        document.body.appendChild(tooltip);
        
        const rect = element.getBoundingClientRect();
        tooltip.style.left = rect.left + (rect.width / 2) - (tooltip.offsetWidth / 2) + 'px';
        tooltip.style.top = rect.top - tooltip.offsetHeight - 8 + 'px';
        
        element._tooltip = tooltip;
      });

      element.addEventListener('mouseleave', () => {
        if (element._tooltip) {
          element._tooltip.remove();
          delete element._tooltip;
        }
      });
    });
  }

  setupKeyboardNavigation() {
    // Enhanced keyboard navigation
    const focusableElements = document.querySelectorAll(
      'a, button, input, textarea, select, [tabindex]:not([tabindex="-1"])'
    );

    focusableElements.forEach(element => {
      element.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && element.tagName === 'A') {
          element.click();
        }
      });
    });
  }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
  new ColorsOfLifeLanding();
});

// Service Worker registration for PWA features
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(registration => {
        console.log('SW registered: ', registration);
      })
      .catch(registrationError => {
        console.log('SW registration failed: ', registrationError);
      });
  });
}