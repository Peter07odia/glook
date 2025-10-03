// Main JavaScript - Eloquent-style scroll effects and interactions

class EloquentStyleAnimations {
    constructor() {
        this.scrollPosition = 0;
        this.ticking = false;
        this.init();
    }

    init() {
        this.setupScrollTriggers();
        this.setupSmoothScroll();
        this.setupScrollEffects();
        this.setupNavigation();
        this.setupParallax();
    }

    // Scroll-triggered animations exactly like Eloquent
    setupScrollTriggers() {
        const observerOptions = {
            threshold: 0.1,
            rootMargin: '0px 0px -50px 0px'
        };

        this.observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('visible');
                    
                    // Animate stats numbers
                    if (entry.target.classList.contains('stat-number')) {
                        this.animateNumber(entry.target);
                    }
                }
            });
        }, observerOptions);

        // Observe all elements that should animate
        const animateElements = document.querySelectorAll(`
            .section-title,
            .section-label,
            .stat-item,
            .service-card,
            .step-item,
            .comparison-item
        `);

        animateElements.forEach(el => {
            el.classList.add('animate-on-scroll');
            this.observer.observe(el);
        });

        this.prepareTextAnimations();
    }

    prepareTextAnimations() {
        // Apply scroll-triggered animation to textual elements across the page
        const textSelectors = [
            '.nav-link',
            '.nav-cta',
            '.section-label',
            '.section-title',
            '.stat-number',
            '.stat-description',
            '.service-title',
            '.service-description',
            '.service-features-label',
            '.service-feature',
            '.service-feature-note',
            '.service-link-text',
            '.demo-link-text',
            '.process-title',
            '.process-link-text',
            '.step-title',
            '.step-description',
            '.step-label',
            '.step-number',
            '.comparison-title',
            '.comparison-description',
            '.comparison-features-label',
            '.comparison-feature',
            '.comparison-link-text',
            '.get-started-description',
            '.get-started-link',
            '.contact-title-text',
            '.contact-form-title-line',
            '.testimonials-label',
            '.contact-form-placeholder p',
            '.contact-cta',
            '.footer-nav-title',
            '.footer-nav-link',
            '.footer-features-title',
            '.footer-feature-link',
            '.footer-categories-title',
            '.footer-category-link',
            '.newsletter-title',
            '.newsletter-disclaimer',
            '.newsletter-submit',
            '.newsletter-link',
            '.social-title',
            '.copyright-text',
            '.privacy-link'
        ];

        const textElements = document.querySelectorAll(textSelectors.join(', '));
        let delayIndex = 0;
        const processed = new Set();

        textElements.forEach(element => {
            if (processed.has(element)) return;
            if (element.matches('.hero-title, .hero-cta, .hero-subtitle')) {
                processed.add(element);
                return;
            }

            const textContent = element.textContent ? element.textContent.trim() : '';
            if (!textContent) {
                processed.add(element);
                return;
            }

            if (!element.classList.contains('animate-text')) {
                element.classList.add('animate-text');
                const delay = (delayIndex % 6) * 0.05;
                element.style.setProperty('--text-animation-delay', `${delay}s`);
                this.observer.observe(element);
                delayIndex++;
            }

            processed.add(element);
        });
    }

    // Animate numbers exactly like Eloquent's stats
    animateNumber(element) {
        const text = element.textContent;
        const hasPlus = text.includes('+');
        const hasX = text.includes('x');
        const hasPercent = text.includes('%');
        
        // Extract number
        let targetNumber = parseFloat(text.replace(/[^\d.]/g, ''));
        if (text.includes('K')) targetNumber *= 1000;
        if (text.includes('M')) targetNumber *= 1000000;
        
        const duration = 2000;
        const startTime = performance.now();
        
        const animate = (currentTime) => {
            const elapsed = currentTime - startTime;
            const progress = Math.min(elapsed / duration, 1);
            
            // Easing function (ease-out-cubic)
            const easeOut = 1 - Math.pow(1 - progress, 3);
            const currentNumber = targetNumber * easeOut;
            
            // Format number
            let displayText = '';
            if (text.includes('K')) {
                displayText = Math.floor(currentNumber / 1000) + 'K';
            } else if (text.includes('M')) {
                displayText = (currentNumber / 1000000).toFixed(1) + 'M';
            } else if (text.includes('.')) {
                displayText = currentNumber.toFixed(1);
            } else {
                displayText = Math.floor(currentNumber).toString();
            }
            
            if (hasPlus) displayText += '+';
            if (hasX) displayText += 'x';
            if (hasPercent) displayText += '%';
            
            element.textContent = displayText;
            
            if (progress < 1) {
                requestAnimationFrame(animate);
            }
        };
        
        requestAnimationFrame(animate);
    }

    // Smooth scroll for anchor links
    setupSmoothScroll() {
        document.querySelectorAll('a[href^="#"]').forEach(anchor => {
            anchor.addEventListener('click', (e) => {
                e.preventDefault();
                const target = document.querySelector(anchor.getAttribute('href'));
                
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

    // Scroll effects for header
    setupScrollEffects() {
        let lastScrollTop = 0;
        
        window.addEventListener('scroll', () => {
            if (!this.ticking) {
                requestAnimationFrame(() => {
                    this.updateScrollEffects();
                    this.ticking = false;
                });
                this.ticking = true;
            }
        });
    }

    updateScrollEffects() {
        this.scrollPosition = window.pageYOffset;
        const header = document.querySelector('.header-fixed');
        
        if (this.scrollPosition > 100) {
            header.style.background = 'rgba(255, 255, 255, 0.95)';
            header.style.backdropFilter = 'blur(20px)';
        } else {
            header.style.background = 'rgba(255, 255, 255, 0.9)';
            header.style.backdropFilter = 'blur(20px)';
        }
    }

    // Navigation interactions
    setupNavigation() {
        // Mobile menu toggle (if implemented)
        const mobileToggle = document.querySelector('.mobile-toggle');
        const mobileMenu = document.querySelector('.mobile-menu');
        
        if (mobileToggle && mobileMenu) {
            mobileToggle.addEventListener('click', () => {
                mobileMenu.classList.toggle('active');
            });
        }

        // Active link highlighting
        this.highlightActiveSection();
    }

    highlightActiveSection() {
        const sections = document.querySelectorAll('section[id]');
        const navLinks = document.querySelectorAll('.nav-link');
        
        window.addEventListener('scroll', () => {
            let current = '';
            
            sections.forEach(section => {
                const sectionTop = section.offsetTop - 100;
                if (window.pageYOffset >= sectionTop) {
                    current = section.getAttribute('id');
                }
            });
            
            navLinks.forEach(link => {
                link.classList.remove('active');
                if (link.getAttribute('href') === `#${current}`) {
                    link.classList.add('active');
                }
            });
        });
    }

    // Subtle parallax effects
    setupParallax() {
        const parallaxElements = document.querySelectorAll('.hero-section, .service-card');
        
        window.addEventListener('scroll', () => {
            if (!this.ticking) {
                requestAnimationFrame(() => {
                    this.updateParallax();
                    this.ticking = false;
                });
                this.ticking = true;
            }
        });
    }

    updateParallax() {
        const scrolled = window.pageYOffset;
        const parallaxElements = document.querySelectorAll('.parallax');
        
        parallaxElements.forEach(element => {
            const speed = element.dataset.speed || 0.5;
            const yPos = -(scrolled * speed);
            element.style.transform = `translateY(${yPos}px)`;
        });
    }
}

// Service card interactions
class ServiceCardEffects {
    constructor() {
        this.init();
    }

    init() {
        this.setupHoverEffects();
        this.setupClickTracking();
    }

    setupHoverEffects() {
        const serviceCards = document.querySelectorAll('.service-card');
        
        serviceCards.forEach(card => {
            card.addEventListener('mouseenter', () => {
                this.animateCardEnter(card);
            });
            
            card.addEventListener('mouseleave', () => {
                this.animateCardLeave(card);
            });
        });
    }

    animateCardEnter(card) {
        card.style.transform = 'translateY(-8px)';
        card.style.boxShadow = '0 20px 40px rgba(124, 58, 237, 0.15)';
    }

    animateCardLeave(card) {
        card.style.transform = 'translateY(0)';
        card.style.boxShadow = 'none';
    }

    setupClickTracking() {
        const serviceLinks = document.querySelectorAll('.service-link');
        
        serviceLinks.forEach(link => {
            link.addEventListener('click', (e) => {
                const serviceName = link.closest('.service-card').querySelector('.service-title').textContent;
                console.log(`Service clicked: ${serviceName}`);
                // Add analytics tracking here
            });
        });
    }
}

// Download button interactions
class DownloadButtonEffects {
    constructor() {
        this.init();
    }

    init() {
        this.setupDownloadButtons();
        this.setupCTAButtons();
    }

    setupDownloadButtons() {
        const downloadButtons = document.querySelectorAll('.get-started-link');
        
        downloadButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                e.preventDefault();
                this.handleDownload(button);
            });
        });
    }

    setupCTAButtons() {
        const ctaButtons = document.querySelectorAll('.hero-cta, .nav-cta, .contact-cta');
        
        ctaButtons.forEach(button => {
            button.addEventListener('click', (e) => {
                this.animateButtonClick(button);
            });
        });
    }

    handleDownload(button) {
        const platform = button.textContent.includes('iOS') ? 'iOS' : 'Android';
        
        // Animate button
        this.animateButtonClick(button);
        
        // Show download modal or redirect
        this.showDownloadInfo(platform);
        
        console.log(`Download requested for: ${platform}`);
    }

    animateButtonClick(button) {
        button.style.transform = 'scale(0.95)';
        setTimeout(() => {
            button.style.transform = 'scale(1)';
        }, 150);
    }

    showDownloadInfo(platform) {
        // Create a simple notification
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 100px;
            right: 20px;
            background: var(--color-purple-500);
            color: white;
            padding: 16px 24px;
            border-radius: 8px;
            z-index: 1001;
            animation: slideInRight 0.3s ease-out;
        `;
        notification.textContent = `${platform} app coming soon! Join our waitlist.`;
        
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.style.animation = 'slideOutRight 0.3s ease-out';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// Form interactions
class FormEffects {
    constructor() {
        this.init();
    }

    init() {
        this.setupNewsletterForm();
        this.setupContactForm();
    }

    setupNewsletterForm() {
        const form = document.querySelector('.newsletter-form');
        if (!form) return;
        
        form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.handleNewsletterSubmit(form);
        });
    }

    setupContactForm() {
        const contactCTA = document.querySelector('.contact-cta');
        if (!contactCTA) return;
        
        contactCTA.addEventListener('click', (e) => {
            e.preventDefault();
            this.scrollToElement('#download');
        });
    }

    handleNewsletterSubmit(form) {
        const email = form.querySelector('.newsletter-input').value;
        const submitButton = form.querySelector('.newsletter-submit');
        
        if (!this.validateEmail(email)) {
            this.showFormError('Please enter a valid email address');
            return;
        }
        
        // Animate submit
        submitButton.textContent = 'Submitting...';
        submitButton.disabled = true;
        
        // Simulate API call
        setTimeout(() => {
            submitButton.textContent = 'Subscribed!';
            form.querySelector('.newsletter-input').value = '';
            
            setTimeout(() => {
                submitButton.textContent = 'Submit';
                submitButton.disabled = false;
            }, 2000);
        }, 1000);
        
        console.log(`Newsletter signup: ${email}`);
    }

    validateEmail(email) {
        const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return re.test(email);
    }

    showFormError(message) {
        // Simple error notification
        const error = document.createElement('div');
        error.style.cssText = `
            position: fixed;
            top: 100px;
            right: 20px;
            background: #EF4444;
            color: white;
            padding: 16px 24px;
            border-radius: 8px;
            z-index: 1001;
        `;
        error.textContent = message;
        
        document.body.appendChild(error);
        setTimeout(() => error.remove(), 3000);
    }

    scrollToElement(selector) {
        const element = document.querySelector(selector);
        if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
        }
    }
}

// Performance optimizations
class PerformanceOptimizer {
    constructor() {
        this.init();
    }

    init() {
        this.setupLazyLoading();
        this.setupImageOptimization();
        this.preloadCriticalAssets();
    }

    setupLazyLoading() {
        const images = document.querySelectorAll('img[data-src]');
        
        if ('IntersectionObserver' in window) {
            const imageObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        const img = entry.target;
                        img.src = img.dataset.src;
                        img.classList.remove('lazy');
                        imageObserver.unobserve(img);
                    }
                });
            });
            
            images.forEach(img => imageObserver.observe(img));
        }
    }

    setupImageOptimization() {
        // Add loading="lazy" to images below the fold
        const images = document.querySelectorAll('img');
        images.forEach((img, index) => {
            if (index > 2) { // Skip first 3 images (hero area)
                img.loading = 'lazy';
            }
        });
    }

    preloadCriticalAssets() {
        // Preload critical fonts and assets
        const fontLink = document.createElement('link');
        fontLink.rel = 'preload';
        fontLink.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap';
        fontLink.as = 'style';
        document.head.appendChild(fontLink);
    }
}

// Scroll progress indicator
class ScrollProgress {
    constructor() {
        this.init();
    }

    init() {
        this.createProgressBar();
        this.updateProgress();
    }

    createProgressBar() {
        const progressBar = document.createElement('div');
        progressBar.className = 'scroll-progress';
        progressBar.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 0%;
            height: 2px;
            background: var(--color-purple-500);
            z-index: 1001;
            transition: width 0.1s ease;
        `;
        document.body.appendChild(progressBar);
        this.progressBar = progressBar;
    }

    updateProgress() {
        window.addEventListener('scroll', () => {
            const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
            const scrolled = (window.pageYOffset / scrollHeight) * 100;
            this.progressBar.style.width = `${Math.min(scrolled, 100)}%`;
        });
    }
}

// Initialize everything when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new EloquentStyleAnimations();
    new ServiceCardEffects();
    new DownloadButtonEffects();
    new FormEffects();
    new PerformanceOptimizer();
    new ScrollProgress();
    
    console.log('Colors of Life landing page initialized with Eloquent-style effects');
});

// Handle page visibility changes
document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
        // Pause animations when page is hidden
        document.documentElement.style.animationPlayState = 'paused';
    } else {
        // Resume animations when page is visible
        document.documentElement.style.animationPlayState = 'running';
    }
});

// Add CSS animations via JavaScript
const style = document.createElement('style');
style.textContent = `
    @keyframes slideInRight {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
    }
    
    @keyframes slideOutRight {
        from { transform: translateX(0); opacity: 1; }
        to { transform: translateX(100%); opacity: 0; }
    }
    
    .nav-link.active {
        color: var(--color-purple-500);
        font-weight: var(--font-weight-semibold);
    }
`;
document.head.appendChild(style);
