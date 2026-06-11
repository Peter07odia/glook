// Homepage interactions: nav state, mobile menu, scroll reveals.
(function () {
  var nav = document.getElementById('nav');
  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');

  // Solid nav once the page scrolls past the top
  function onScroll() {
    nav.classList.toggle('is-scrolled', window.scrollY > 24);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile menu
  toggle.addEventListener('click', function () {
    var open = nav.classList.toggle('menu-open');
    toggle.setAttribute('aria-expanded', String(open));
  });

  // Close the menu when a link is chosen
  links.addEventListener('click', function (e) {
    if (e.target.tagName === 'A') {
      nav.classList.remove('menu-open');
      toggle.setAttribute('aria-expanded', 'false');
    }
  });

  // Scroll-triggered reveals
  var revealables = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            io.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.1 }
    );
    revealables.forEach(function (el) { io.observe(el); });
  } else {
    revealables.forEach(function (el) { el.classList.add('in-view'); });
  }

  // Autoplay can be blocked until interaction on some browsers; retry once.
  document.querySelectorAll('video[autoplay]').forEach(function (video) {
    var play = video.play();
    if (play && play.catch) {
      play.catch(function () {
        document.addEventListener('touchstart', function retry() {
          video.play();
          document.removeEventListener('touchstart', retry);
        }, { once: true });
      });
    }
  });
})();
