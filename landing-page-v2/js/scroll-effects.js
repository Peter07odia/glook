// Scroll Effects - Advanced scroll-triggered animations inspired by Eloquent

class EloquentScrollEffects {
  constructor() {
    this.scrollPosition = 0;
    this.ticking = false;
    this.init();
  }

  init() {
    this.bindEvents();
    this.setupScrollProgress();
    this.initializeElements();
  }

  bindEvents() {
    window.addEventListener('scroll', () => this.requestTick(), { passive: true });
    window.addEventListener('resize', () => this.handleResize(), { passive: true });
  }

  requestTick() {
    if (!this.ticking) {
      requestAnimationFrame(() => this.updateElements());
      this.ticking = true;
    }
  }

  updateElements() {
    this.scrollPosition = window.pageYOffset;
    this.updateScrollProgress();
    this.updateParallaxElements();
    this.updateRevealElements();
    this.ticking = false;
  }

  // Scroll progress indicator
  setupScrollProgress() {
    const progressBar = document.createElement('div');
    progressBar.className = 'scroll-progress';
    progressBar.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 0%;
      height: 2px;
      background: var(--color-purple-500);
      z-index: 1000;
      transition: width 0.1s ease-out;
    `;
    document.body.appendChild(progressBar);
    this.progressBar = progressBar;
  }

  updateScrollProgress() {
    const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
    const scrollProgress = (this.scrollPosition / scrollHeight) * 100;
    this.progressBar.style.width = `${Math.min(scrollProgress, 100)}%`;
  }

  // Initialize elements for animation
  initializeElements() {
    // Add reveal classes to elements
    this.addRevealClasses();
    
    // Setup intersection observer for better performance
    this.setupIntersectionObserver();
  }

  addRevealClasses() {
    // Hero elements
    const heroTitle = document.querySelector('.hero-title');
    const heroSubtitle = document.querySelector('.hero-subtitle');
    const heroCta = document.querySelector('.hero-cta');
    
    if (heroTitle) heroTitle.classList.add('fade-in');
    if (heroSubtitle) heroSubtitle.classList.add('fade-in');
    if (heroCta) heroCta.classList.add('fade-in');

    // Section titles
    document.querySelectorAll('.section-title').forEach(title => {
      title.classList.add('fade-in');
    });

    // Section subtitles
    document.querySelectorAll('.section-subtitle').forEach(subtitle => {
      subtitle.classList.add('fade-in');
    });

    // Feature cards
    document.querySelectorAll('.feature-card').forEach((card, index) => {
      card.classList.add('fade-in');
      card.style.transitionDelay = `${index * 0.2}s`;
    });

    // Stats cards
    document.querySelectorAll('.stat-card').forEach((card, index) => {
      card.classList.add('scale-in');
      card.style.transitionDelay = `${index * 0.1}s`;
    });

    // Steps
    document.querySelectorAll('.step').forEach((step, index) => {
      if (index % 2 === 0) {
        step.classList.add('fade-in-left');
      } else {
        step.classList.add('fade-in-right');
      }
      step.style.transitionDelay = `${index * 0.3}s`;
    });
  }

  setupIntersectionObserver() {
    const options = {
      threshold: 0.1,
      rootMargin: '0px 0px -100px 0px'
    };

    this.observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          this.revealElement(entry.target);
        }
      });
    }, options);

    // Observe all elements with reveal classes
    document.querySelectorAll('.fade-in, .fade-in-left, .fade-in-right, .scale-in').forEach(el => {
      this.observer.observe(el);
    });
  }

  revealElement(element) {
    element.classList.add('visible');
    
    // Special handling for different element types
    if (element.classList.contains('stat-number')) {
      this.animateStatNumber(element);
    }
    
    // Unobserve after animation to improve performance
    setTimeout(() => {
      this.observer.unobserve(element);
    }, 1000);
  }

  animateStatNumber(element) {
    const target = parseFloat(element.dataset.target);
    const duration = 2000;
    const startTime = performance.now();

    const animate = (currentTime) => {
      const elapsed = currentTime - startTime;
      const progress = Math.min(elapsed / duration, 1);
      
      // Easing function (ease-out-cubic)
      const easeOut = 1 - Math.pow(1 - progress, 3);
      const current = target * easeOut;

      // Format based on target value
      if (target >= 1000000) {
        element.textContent = (current / 1000000).toFixed(1) + 'M+';
      } else if (target >= 1000) {
        element.textContent = Math.floor(current / 1000) + 'K+';
      } else if (target.toString().includes('.')) {
        element.textContent = current.toFixed(1);
      } else {
        element.textContent = Math.floor(current);
      }

      // Add percentage for satisfaction rate
      if (target === 95) {
        element.textContent = Math.floor(current) + '%';
      }

      if (progress < 1) {
        requestAnimationFrame(animate);
      }
    };

    requestAnimationFrame(animate);
  }

  // Parallax effects for various elements
  updateParallaxElements() {
    const heroCards = document.querySelectorAll('.hero-card');
    const parallaxElements = document.querySelectorAll('.parallax-slow');

    // Hero cards parallax
    heroCards.forEach((card, index) => {
      const speed = 0.1 + (index * 0.05);
      const yPos = this.scrollPosition * speed;
      card.style.transform = `translateY(${yPos}px)`;
    });

    // General parallax elements
    parallaxElements.forEach(element => {
      const speed = element.dataset.speed || 0.5;
      const yPos = this.scrollPosition * speed;
      element.style.transform = `translateY(${yPos}px)`;
    });
  }

  // Reveal elements based on scroll position
  updateRevealElements() {
    const windowHeight = window.innerHeight;
    const revealElements = document.querySelectorAll('.fade-in:not(.visible), .fade-in-left:not(.visible), .fade-in-right:not(.visible), .scale-in:not(.visible)');

    revealElements.forEach(element => {
      const elementTop = element.getBoundingClientRect().top;
      const elementVisible = 150;

      if (elementTop < windowHeight - elementVisible) {
        this.revealElement(element);
      }
    });
  }

  handleResize() {
    // Recalculate positions on resize
    this.debounce(() => {
      this.updateElements();
    }, 250)();
  }

  debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }
}

// Enhanced scroll-triggered animations
class ScrollTrigger {
  constructor() {
    this.triggers = [];
    this.init();
  }

  init() {
    this.setupTriggers();
    this.bindEvents();
  }

  setupTriggers() {
    // Hero section trigger
    this.addTrigger('.hero', {
      start: 'top center',
      end: 'bottom center',
      onEnter: () => this.animateHero(),
      onLeave: () => this.resetHero()
    });

    // Stats section trigger
    this.addTrigger('.stats', {
      start: 'top 80%',
      onEnter: () => this.animateStats()
    });

    // Features section trigger
    this.addTrigger('.features', {
      start: 'top 80%',
      onEnter: () => this.animateFeatures()
    });

    // Steps section trigger
    this.addTrigger('.how-it-works', {
      start: 'top 80%',
      onEnter: () => this.animateSteps()
    });
  }

  addTrigger(selector, options) {
    const element = document.querySelector(selector);
    if (element) {
      this.triggers.push({
        element,
        options,
        triggered: false
      });
    }
  }

  bindEvents() {
    window.addEventListener('scroll', () => this.checkTriggers(), { passive: true });
  }

  checkTriggers() {
    const scrollY = window.pageYOffset;
    const windowHeight = window.innerHeight;

    this.triggers.forEach(trigger => {
      const rect = trigger.element.getBoundingClientRect();
      const elementTop = rect.top + scrollY;
      const elementBottom = rect.bottom + scrollY;

      // Calculate trigger points
      const triggerPoint = elementTop - (windowHeight * 0.2);

      if (scrollY > triggerPoint && !trigger.triggered) {
        trigger.options.onEnter?.();
        trigger.triggered = true;
      }
    });
  }

  animateHero() {
    const heroCards = document.querySelectorAll('.hero-card');
    heroCards.forEach((card, index) => {
      setTimeout(() => {
        card.style.opacity = '1';
        card.style.transform = 'translateY(0) scale(1)';
      }, index * 200);
    });
  }

  resetHero() {
    // Optional: Reset animations when scrolling away
  }

  animateStats() {
    const statNumbers = document.querySelectorAll('.stat-number');
    statNumbers.forEach((number, index) => {
      setTimeout(() => {
        number.classList.add('animate');
      }, index * 100);
    });
  }

  animateFeatures() {
    const featureCards = document.querySelectorAll('.feature-card');
    featureCards.forEach((card, index) => {
      setTimeout(() => {
        card.classList.add('visible');
      }, index * 200);
    });
  }

  animateSteps() {
    const steps = document.querySelectorAll('.step');
    steps.forEach((step, index) => {
      setTimeout(() => {
        step.classList.add('visible');
      }, index * 300);
    });
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new EloquentScrollEffects();
  new ScrollTrigger();
});