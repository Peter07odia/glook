// Animations JavaScript - Eloquent-inspired scroll effects

class ScrollAnimations {
  constructor() {
    this.init();
  }

  init() {
    this.setupIntersectionObserver();
    this.setupParallaxEffects();
    this.setupNavbarScroll();
    this.setupSmoothScrolling();
  }

  // Intersection Observer for scroll-triggered animations
  setupIntersectionObserver() {
    const observerOptions = {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px'
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('visible');
          
          // Special handling for different element types
          if (entry.target.classList.contains('stat-number')) {
            this.animateCounter(entry.target);
          }
          
          if (entry.target.classList.contains('feature-card')) {
            this.staggerFeatureCards(entry.target);
          }
        }
      });
    }, observerOptions);

    // Observe all animatable elements
    const animatableElements = document.querySelectorAll(`
      .fade-in,
      .fade-in-left,
      .fade-in-right,
      .scale-in,
      .stat-number,
      .feature-card,
      .step
    `);

    animatableElements.forEach(el => observer.observe(el));
  }

  // Animated counters for statistics
  animateCounter(element) {
    const target = parseInt(element.dataset.target);
    const duration = 2000; // 2 seconds
    const increment = target / (duration / 16); // 60fps
    let current = 0;

    const timer = setInterval(() => {
      current += increment;
      
      if (current >= target) {
        current = target;
        clearInterval(timer);
      }

      // Format the number based on target value
      if (target >= 1000000) {
        element.textContent = (current / 1000000).toFixed(1) + 'M+';
      } else if (target >= 1000) {
        element.textContent = (current / 1000).toFixed(0) + 'K+';
      } else if (target % 1 !== 0) {
        element.textContent = current.toFixed(1);
      } else {
        element.textContent = Math.floor(current);
      }

      if (target < 10 && target % 1 !== 0) {
        element.textContent = current.toFixed(1);
      }
      
      if (target === 95) {
        element.textContent = Math.floor(current) + '%';
      }
    }, 16);

    // Add animated class for scaling effect
    element.classList.add('animate');
  }

  // Stagger animation for feature cards
  staggerFeatureCards(card) {
    const cards = document.querySelectorAll('.feature-card');
    const index = Array.from(cards).indexOf(card);
    
    setTimeout(() => {
      card.style.transitionDelay = `${index * 0.2}s`;
    }, 0);
  }

  // Parallax effects
  setupParallaxEffects() {
    let ticking = false;

    const updateParallax = () => {
      const scrolled = window.pageYOffset;
      const parallaxElements = document.querySelectorAll('.parallax-slow');
      
      parallaxElements.forEach(element => {
        const speed = 0.5;
        const yPos = -(scrolled * speed);
        element.style.transform = `translateY(${yPos}px)`;
      });
      
      ticking = false;
    };

    const requestTick = () => {
      if (!ticking) {
        requestAnimationFrame(updateParallax);
        ticking = true;
      }
    };

    window.addEventListener('scroll', requestTick, { passive: true });
  }

  // Navbar scroll effect
  setupNavbarScroll() {
    const navbar = document.getElementById('nav');
    let lastScrollTop = 0;

    window.addEventListener('scroll', () => {
      const scrollTop = window.pageYOffset || document.documentElement.scrollTop;
      
      if (scrollTop > 100) {
        navbar.classList.add('scrolled');
      } else {
        navbar.classList.remove('scrolled');
      }

      // Hide/show navbar on scroll
      if (scrollTop > lastScrollTop && scrollTop > 200) {
        navbar.style.transform = 'translateY(-100%)';
      } else {
        navbar.style.transform = 'translateY(0)';
      }
      
      lastScrollTop = scrollTop;
    }, { passive: true });
  }

  // Smooth scrolling for anchor links
  setupSmoothScrolling() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
      anchor.addEventListener('click', function (e) {
        e.preventDefault();
        const target = document.querySelector(this.getAttribute('href'));
        
        if (target) {
          const headerOffset = 80;
          const elementPosition = target.getBoundingClientRect().top;
          const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

          window.scrollTo({
            top: offsetPosition,
            behavior: 'smooth'
          });
        }
      });
    });
  }
}

// Mouse movement parallax for hero cards
class HeroParallax {
  constructor() {
    this.hero = document.querySelector('.hero');
    this.cards = document.querySelectorAll('.hero-card');
    this.init();
  }

  init() {
    if (!this.hero || !this.cards.length) return;

    this.hero.addEventListener('mousemove', (e) => {
      const { clientX, clientY } = e;
      const { innerWidth, innerHeight } = window;
      
      const xPercent = (clientX / innerWidth - 0.5) * 2;
      const yPercent = (clientY / innerHeight - 0.5) * 2;

      this.cards.forEach((card, index) => {
        const intensity = (index + 1) * 10;
        const xMove = xPercent * intensity;
        const yMove = yPercent * intensity;
        
        card.style.transform = `translate(${xMove}px, ${yMove}px)`;
      });
    });

    this.hero.addEventListener('mouseleave', () => {
      this.cards.forEach(card => {
        card.style.transform = 'translate(0px, 0px)';
      });
    });
  }
}

// Text reveal animation
class TextReveal {
  constructor() {
    this.init();
  }

  init() {
    const textElements = document.querySelectorAll('.text-reveal');
    
    textElements.forEach(element => {
      const text = element.textContent;
      const words = text.split(' ');
      
      element.innerHTML = words.map(word => 
        `<span style="display: inline-block; overflow: hidden;">
          <span style="display: inline-block;">${word}</span>
        </span>`
      ).join(' ');
    });
  }
}

// Video play functionality
class VideoController {
  constructor() {
    this.init();
  }

  init() {
    const videoContainers = document.querySelectorAll('.video-container');
    
    videoContainers.forEach(container => {
      const video = container.querySelector('video');
      const playButton = container.querySelector('.play-button');
      const overlay = container.querySelector('.video-overlay');
      
      if (video && playButton) {
        playButton.addEventListener('click', () => {
          if (video.paused) {
            video.play();
            overlay.style.opacity = '0';
          } else {
            video.pause();
            overlay.style.opacity = '1';
          }
        });

        video.addEventListener('click', () => {
          if (video.paused) {
            video.play();
            overlay.style.opacity = '0';
          } else {
            video.pause();
            overlay.style.opacity = '1';
          }
        });
      }
    });
  }
}

// Performance optimizations
class PerformanceOptimizer {
  constructor() {
    this.init();
  }

  init() {
    // Debounce scroll events
    this.debounce = (func, wait) => {
      let timeout;
      return function executedFunction(...args) {
        const later = () => {
          clearTimeout(timeout);
          func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
      };
    };

    // Preload images
    this.preloadImages();
    
    // Lazy load non-critical images
    this.setupLazyLoading();
  }

  preloadImages() {
    const criticalImages = [
      '../assets/ColorsOfLifeLogo.svg',
      '../assets/screenshots/virtual-tryon.png',
      '../assets/screenshots/emma-chat.png'
    ];

    criticalImages.forEach(src => {
      const img = new Image();
      img.src = src;
    });
  }

  setupLazyLoading() {
    const images = document.querySelectorAll('img[data-src]');
    
    const imageObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const img = entry.target;
          img.src = img.dataset.src;
          img.classList.remove('loading-skeleton');
          observer.unobserve(img);
        }
      });
    });

    images.forEach(img => imageObserver.observe(img));
  }
}

// Initialize all animations when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
  new ScrollAnimations();
  new HeroParallax();
  new TextReveal();
  new VideoController();
  new PerformanceOptimizer();
});

// Handle page visibility changes
document.addEventListener('visibilitychange', () => {
  const videos = document.querySelectorAll('video');
  
  if (document.hidden) {
    videos.forEach(video => video.pause());
  } else {
    videos.forEach(video => {
      if (video.hasAttribute('autoplay')) {
        video.play();
      }
    });
  }
});