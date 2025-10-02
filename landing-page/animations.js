// Colors of Life Landing Page Animations
// Using Anime.js 4.0 for sophisticated animations

class LandingPageAnimations {
  constructor() {
    this.isLoaded = false;
    this.observers = [];
    this.init();
  }

  init() {
    // Wait for DOM to be fully loaded
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.setupAnimations());
    } else {
      this.setupAnimations();
    }
  }

  setupAnimations() {
    this.createScrollObserver();
    this.initHeroAnimations();
    this.initCarouselAnimations();
    this.initInteractiveElements();
    this.initFloatingElements();
    this.initNavigationScroll();
    this.initAnnouncementBar();
    this.initMobileMenu();
    this.initHeaderAnimations();
    console.log('🎬 Colors of Life animations initialized');
  }

  // Hero Section Animations
  initHeroAnimations() {
    // Main hero animation sequence
    const heroTimeline = anime.timeline({
      easing: 'easeOutExpo',
      duration: 800,
      autoplay: false
    });

    heroTimeline
      .add({
        targets: '.hero-badge',
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 600,
        delay: 200
      })
      .add({
        targets: '.hero-title',
        opacity: [0, 1],
        translateY: [30, 0],
        duration: 800,
        delay: '-=400'
      })
      .add({
        targets: '.hero-subtitle',
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 600,
        delay: '-=600'
      })
      .add({
        targets: '.hero-cta',
        opacity: [0, 1],
        translateY: [20, 0],
        duration: 600,
        delay: '-=400'
      })
      .add({
        targets: '.hero-visual',
        opacity: [0, 1],
        translateX: [50, 0],
        scale: [0.9, 1],
        duration: 1000,
        delay: '-=800'
      })
      .add({
        targets: '.floating-card',
        opacity: [0, 1],
        scale: [0.8, 1],
        rotate: (el, i) => [anime.random(-20, 20), anime.random(-15, 15)],
        delay: anime.stagger(200, { start: 400 }),
        duration: 800,
        complete: () => this.startFloatingAnimation()
      });

    // Start hero animation
    setTimeout(() => heroTimeline.play(), 100);
  }

  // Floating cards animation
  startFloatingAnimation() {
    anime({
      targets: '.floating-card.card-1',
      translateY: [-20, 0, -20],
      rotate: [-12, -8, -12],
      duration: 4000,
      easing: 'easeInOutSine',
      loop: true
    });

    anime({
      targets: '.floating-card.card-2',
      translateY: [0, -15, 0],
      rotate: [8, 12, 8],
      duration: 5000,
      easing: 'easeInOutSine',
      loop: true,
      delay: 1000
    });

    anime({
      targets: '.floating-card.card-3',
      translateY: [-10, 0, -10],
      rotate: [-18, -13, -18],
      duration: 6000,
      easing: 'easeInOutSine',
      loop: true,
      delay: 2000
    });
  }

  // Scroll-triggered animations
  createScrollObserver() {
    const observerOptions = {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px'
    };

    // Section headers animation
    this.observeElements('.section-title', (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          anime({
            targets: entry.target,
            opacity: [0, 1],
            translateY: [30, 0],
            duration: 800,
            easing: 'easeOutExpo'
          });
        }
      });
    }, observerOptions);

    // Section subtitles animation
    this.observeElements('.section-subtitle', (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          anime({
            targets: entry.target,
            opacity: [0, 1],
            translateY: [20, 0],
            duration: 600,
            easing: 'easeOutExpo',
            delay: 200
          });
        }
      });
    }, observerOptions);

    // Feature preview animation
    this.observeElements('.feature-preview', (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const previewTimeline = anime.timeline({
            easing: 'easeOutExpo'
          });

          previewTimeline
            .add({
              targets: entry.target.querySelector('.video-container'),
              opacity: [0, 1],
              scale: [0.8, 1],
              translateY: [50, 0],
              duration: 800,
              delay: 100
            })
            .add({
              targets: entry.target.querySelector('.preview-text'),
              opacity: [0, 1],
              translateY: [30, 0],
              duration: 800,
              delay: '-=400'
            })
            .add({
              targets: entry.target.querySelectorAll('.feature-point'),
              opacity: [0, 1],
              translateX: [-20, 0],
              duration: 400,
              delay: anime.stagger(100),
              delay: '-=200'
            });
        }
      });
    }, observerOptions);

    // Feature cards animation
    this.observeElements('.feature-card', (entries) => {
      entries.forEach((entry, index) => {
        if (entry.isIntersecting) {
          const featureTimeline = anime.timeline({
            easing: 'easeOutExpo'
          });

          featureTimeline
            .add({
              targets: entry.target.querySelector('.feature-screenshot'),
              opacity: [0, 1],
              scale: [0.8, 1],
              duration: 800,
              delay: 100
            })
            .add({
              targets: entry.target.querySelector('.feature-icon'),
              opacity: [0, 1],
              scale: [0, 1],
              rotate: [180, 0],
              duration: 600,
              delay: '-=600'
            })
            .add({
              targets: entry.target.querySelector('.feature-title'),
              opacity: [0, 1],
              translateY: [20, 0],
              duration: 600,
              delay: '-=400'
            })
            .add({
              targets: entry.target.querySelector('.feature-description'),
              opacity: [0, 1],
              translateY: [15, 0],
              duration: 500,
              delay: '-=400'
            })
            .add({
              targets: entry.target.querySelectorAll('.feature-list li'),
              opacity: [0, 1],
              translateX: [-20, 0],
              duration: 400,
              delay: anime.stagger(100),
              delay: '-=200'
            });
        }
      });
    }, observerOptions);

    // Download section animation
    this.observeElements('.download-title', (entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const downloadTimeline = anime.timeline({
            easing: 'easeOutExpo'
          });

          downloadTimeline
            .add({
              targets: '.download-title',
              opacity: [0, 1],
              translateY: [30, 0],
              duration: 800
            })
            .add({
              targets: '.download-subtitle',
              opacity: [0, 1],
              translateY: [20, 0],
              duration: 600,
              delay: '-=600'
            })
            .add({
              targets: '.download-stats .stat',
              opacity: [0, 1],
              translateY: [20, 0],
              scale: [0.8, 1],
              duration: 600,
              delay: anime.stagger(100),
              delay: '-=400'
            })
            .add({
              targets: '.download-actions',
              opacity: [0, 1],
              translateY: [20, 0],
              duration: 600,
              delay: '-=400'
            });
        }
      });
    }, observerOptions);
  }

  // Carousel animations
  initCarouselAnimations() {
    let currentSlide = 0;
    const slides = document.querySelectorAll('.screenshot-slide');
    const dots = document.querySelectorAll('.nav-dot');
    const totalSlides = slides.length;

    // Auto-rotate carousel
    const rotateCarousel = () => {
      // Hide current slide
      anime({
        targets: slides[currentSlide],
        opacity: 0,
        translateX: -100,
        duration: 600,
        easing: 'easeInExpo'
      });

      // Update current slide
      currentSlide = (currentSlide + 1) % totalSlides;

      // Show new slide
      setTimeout(() => {
        anime({
          targets: slides[currentSlide],
          opacity: 1,
          translateX: [100, 0],
          duration: 800,
          easing: 'easeOutExpo'
        });

        // Update active states
        dots.forEach(dot => dot.classList.remove('active'));
        slides.forEach(slide => slide.classList.remove('active'));
        
        dots[currentSlide].classList.add('active');
        slides[currentSlide].classList.add('active');
      }, 300);
    };

    // Start auto-rotation
    setInterval(rotateCarousel, 4000);

    // Dot click handlers
    dots.forEach((dot, index) => {
      dot.addEventListener('click', () => {
        if (index !== currentSlide) {
          // Hide current slide
          anime({
            targets: slides[currentSlide],
            opacity: 0,
            translateX: index > currentSlide ? -100 : 100,
            duration: 400,
            easing: 'easeInExpo'
          });

          currentSlide = index;

          // Show new slide
          setTimeout(() => {
            anime({
              targets: slides[currentSlide],
              opacity: 1,
              translateX: [index > currentSlide ? 100 : -100, 0],
              duration: 600,
              easing: 'easeOutExpo'
            });

            // Update active states
            dots.forEach(d => d.classList.remove('active'));
            slides.forEach(s => s.classList.remove('active'));
            
            dot.classList.add('active');
            slides[currentSlide].classList.add('active');
          }, 200);
        }
      });
    });
  }

  // Interactive elements
  initInteractiveElements() {
    // CTA button hover animations
    const ctaButtons = document.querySelectorAll('.cta-primary, .store-button');
    ctaButtons.forEach(button => {
      button.addEventListener('mouseenter', () => {
        anime({
          targets: button,
          translateY: -4,
          scale: 1.05,
          duration: 300,
          easing: 'easeOutQuart'
        });
      });

      button.addEventListener('mouseleave', () => {
        anime({
          targets: button,
          translateY: 0,
          scale: 1,
          duration: 400,
          easing: 'easeOutElastic(1, .5)'
        });
      });
    });

    // Feature card hover effects
    const featureCards = document.querySelectorAll('.feature-card');
    featureCards.forEach(card => {
      card.addEventListener('mouseenter', () => {
        anime({
          targets: card.querySelector('.feature-screenshot'),
          scale: 1.05,
          duration: 400,
          easing: 'easeOutQuart'
        });

        anime({
          targets: card.querySelector('.feature-icon'),
          rotate: 360,
          scale: 1.1,
          duration: 600,
          easing: 'easeOutElastic(1, .5)'
        });
      });

      card.addEventListener('mouseleave', () => {
        anime({
          targets: card.querySelector('.feature-screenshot'),
          scale: 1,
          duration: 400,
          easing: 'easeOutQuart'
        });

        anime({
          targets: card.querySelector('.feature-icon'),
          rotate: 0,
          scale: 1,
          duration: 400,
          easing: 'easeOutQuart'
        });
      });
    });

    // Smooth scroll for navigation links
    document.querySelectorAll('a[href^="#"]').forEach(link => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        const target = document.querySelector(link.getAttribute('href'));
        if (target) {
          target.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
          });
        }
      });
    });
  }

  // Stats counter animation
  animateStats() {
    const stats = [
      { element: '.stat-number', finalValue: '10K+', duration: 2000 },
      { element: '.stat-number:nth-child(2)', finalValue: '4.8★', duration: 2500 },
      { element: '.stat-number:nth-child(3)', finalValue: '95%', duration: 3000 }
    ];

    stats.forEach((stat, index) => {
      const element = document.querySelector(stat.element);
      if (element) {
        anime({
          targets: { value: 0 },
          value: 100,
          duration: stat.duration,
          easing: 'easeOutExpo',
          delay: index * 200,
          update: function(anim) {
            const progress = Math.round(anim.progress);
            if (index === 0) {
              element.textContent = Math.round(progress * 0.1) + 'K+';
            } else if (index === 1) {
              element.textContent = (4.0 + (progress * 0.008)).toFixed(1) + '★';
            } else {
              element.textContent = Math.round(progress * 0.95) + '%';
            }
          },
          complete: () => {
            element.textContent = stat.finalValue;
          }
        });
      }
    });
  }

  // Utility function for intersection observer
  observeElements(selector, callback, options = {}) {
    const elements = document.querySelectorAll(selector);
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(callback, {
      threshold: 0.1,
      rootMargin: '0px 0px -50px 0px',
      ...options
    });

    elements.forEach(element => observer.observe(element));
    this.observers.push(observer);
  }

  // Floating particles background effect (subtle)
  initFloatingElements() {
    // Create subtle floating particles
    const createParticle = () => {
      const particle = document.createElement('div');
      particle.className = 'floating-particle';
      particle.style.cssText = `
        position: fixed;
        width: 4px;
        height: 4px;
        background: linear-gradient(45deg, var(--primary), var(--secondary));
        border-radius: 50%;
        pointer-events: none;
        z-index: 1;
        opacity: 0.3;
      `;

      document.body.appendChild(particle);

      // Animate particle
      anime({
        targets: particle,
        translateY: [window.innerHeight + 50, -50],
        translateX: [
          anime.random(-100, window.innerWidth + 100),
          anime.random(-100, window.innerWidth + 100)
        ],
        opacity: [0, 0.3, 0],
        scale: [0, 1, 0],
        duration: anime.random(8000, 15000),
        easing: 'linear',
        complete: () => {
          particle.remove();
        }
      });
    };

    // Create particles periodically
    setInterval(createParticle, 3000);
  }

  // Enhanced Navigation scroll behavior
  initNavigationScroll() {
    let lastScrollY = window.scrollY;
    let ticking = false;
    const nav = document.querySelector('.nav');
    const announcementBar = document.querySelector('.announcement-bar');
    
    const updateNavigation = () => {
      const currentScrollY = window.scrollY;
      
      // Handle navigation hide/show
      if (currentScrollY > 100) {
        if (currentScrollY > lastScrollY) {
          // Scrolling down - hide nav
          nav.classList.add('hidden');
        } else {
          // Scrolling up - show nav
          nav.classList.remove('hidden');
        }
      } else {
        // At top - show nav
        nav.classList.remove('hidden');
      }
      
      // Handle scrolled state
      if (currentScrollY > 50 && !announcementBar.classList.contains('hidden')) {
        nav.classList.add('scrolled');
      } else if (announcementBar.classList.contains('hidden') && currentScrollY > 20) {
        nav.classList.add('scrolled');
      } else {
        nav.classList.remove('scrolled');
      }
      
      lastScrollY = currentScrollY;
      ticking = false;
    };

    const onScroll = () => {
      if (!ticking) {
        requestAnimationFrame(updateNavigation);
        ticking = true;
      }
    };

    window.addEventListener('scroll', onScroll);
  }

  // Announcement bar functionality
  initAnnouncementBar() {
    const announcementBar = document.querySelector('.announcement-bar');
    const closeButton = document.querySelector('.announcement-close');
    const nav = document.querySelector('.nav');
    
    if (closeButton && announcementBar) {
      closeButton.addEventListener('click', () => {
        anime({
          targets: announcementBar,
          translateY: '-100%',
          duration: 300,
          easing: 'easeInQuart',
          complete: () => {
            announcementBar.classList.add('hidden');
            nav.style.top = '0';
            nav.classList.add('scrolled');
          }
        });
      });
    }
  }

  // Mobile menu functionality
  initMobileMenu() {
    const mobileMenuBtn = document.querySelector('.mobile-menu-btn');
    const mobileMenuOverlay = document.querySelector('.mobile-menu-overlay');
    const mobileMenuClose = document.querySelector('.mobile-menu-close');
    const mobileNavLinks = document.querySelectorAll('.mobile-nav-link, .mobile-nav-cta');
    
    const openMobileMenu = () => {
      mobileMenuBtn.classList.add('active');
      mobileMenuOverlay.classList.add('active');
      document.body.style.overflow = 'hidden';
      
      // Animate menu items
      anime({
        targets: '.mobile-nav-link, .mobile-nav-cta',
        translateX: [50, 0],
        opacity: [0, 1],
        duration: 400,
        delay: anime.stagger(100, { start: 200 }),
        easing: 'easeOutExpo'
      });
    };
    
    const closeMobileMenu = () => {
      mobileMenuBtn.classList.remove('active');
      mobileMenuOverlay.classList.remove('active');
      document.body.style.overflow = '';
    };
    
    if (mobileMenuBtn) {
      mobileMenuBtn.addEventListener('click', openMobileMenu);
    }
    
    if (mobileMenuClose) {
      mobileMenuClose.addEventListener('click', closeMobileMenu);
    }
    
    if (mobileMenuOverlay) {
      mobileMenuOverlay.addEventListener('click', (e) => {
        if (e.target === mobileMenuOverlay) {
          closeMobileMenu();
        }
      });
    }
    
    // Close menu when clicking nav links
    mobileNavLinks.forEach(link => {
      link.addEventListener('click', () => {
        closeMobileMenu();
      });
    });
    
    // Close menu on escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileMenuOverlay.classList.contains('active')) {
        closeMobileMenu();
      }
    });
  }

  // Header entrance animation
  initHeaderAnimations() {
    // Animate announcement bar entrance
    anime({
      targets: '.announcement-bar',
      translateY: ['-100%', '0%'],
      duration: 600,
      easing: 'easeOutExpo',
      delay: 500
    });
    
    // Animate navigation entrance
    anime({
      targets: '.nav',
      opacity: [0, 1],
      translateY: [-20, 0],
      duration: 800,
      easing: 'easeOutExpo',
      delay: 800
    });
    
    // Animate logo pulse
    anime({
      targets: '.logo-icon',
      scale: [0.8, 1],
      opacity: [0, 1],
      duration: 800,
      easing: 'easeOutElastic(1, .5)',
      delay: 1000
    });
    
    // Animate navigation links
    anime({
      targets: '.nav-link',
      opacity: [0, 1],
      translateY: [-10, 0],
      duration: 400,
      delay: anime.stagger(100, { start: 1200 }),
      easing: 'easeOutExpo'
    });
    
    // Animate CTA button
    anime({
      targets: '.nav-cta',
      scale: [0.8, 1],
      opacity: [0, 1],
      duration: 600,
      easing: 'easeOutElastic(1, .5)',
      delay: 1400
    });
  }

  // Cleanup function
  destroy() {
    this.observers.forEach(observer => observer.disconnect());
    this.observers = [];
  }
}

// Initialize animations when page loads
const landingAnimations = new LandingPageAnimations();

// Export for potential use in other scripts
window.ColorsOfLifeAnimations = landingAnimations;

class HowItWorksScroller {
  constructor() {
    if (typeof window === 'undefined') return;

    this.section = document.querySelector('.how-it-works');
    if (!this.section) return;

    this.slides = Array.from(this.section.querySelectorAll('.how-slide'));
    if (!this.slides.length) return;

    this.activeIndex = -1;
    this.ticking = false;

    this.observeSlides();
    this.setActiveSlide(0);
    this.bindEvents();
    this.updateActiveSlide();
  }

  observeSlides() {
    const observerOptions = { threshold: 0.2, rootMargin: '0px 0px -20%' };
    this.slideObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
        }
      });
    }, observerOptions);

    this.slides.forEach((slide) => this.slideObserver.observe(slide));
  }

  bindEvents() {
    this.onScroll = this.handleScroll.bind(this);
    this.onResize = this.handleResize.bind(this);

    window.addEventListener('scroll', this.onScroll);
    window.addEventListener('resize', this.onResize);
  }

  handleScroll() {
    if (this.ticking) return;
    this.ticking = true;

    requestAnimationFrame(() => {
      this.updateActiveSlide();
      this.ticking = false;
    });
  }

  handleResize() {
    this.updateActiveSlide();
  }

  updateActiveSlide() {
    const viewportHeight = window.innerHeight || document.documentElement.clientHeight;
    let bestIndex = this.activeIndex;
    let bestScore = 0;

    this.slides.forEach((slide, index) => {
      const rect = slide.getBoundingClientRect();
      const visibleHeight = Math.max(0, Math.min(rect.bottom, viewportHeight * 0.88) - Math.max(rect.top, viewportHeight * 0.12));
      const score = visibleHeight / Math.max(rect.height, 1);

      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });

    this.setActiveSlide(bestIndex);
  }

  setActiveSlide(index) {
    if (this.activeIndex !== index) {
      this.activeIndex = index;

      this.slides.forEach((slide, idx) => {
        if (idx === index) {
          slide.classList.add('is-active');
          slide.classList.add('is-visible');
        } else {
          slide.classList.remove('is-active');
        }
      });
    }

    const stage = this.slides[index]?.dataset.stage;
    if (stage) {
      this.section.setAttribute('data-active-stage', stage);
    }
  }
}

const howItWorksScroller = new HowItWorksScroller();
window.HowItWorksScroller = howItWorksScroller;
