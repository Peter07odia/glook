// Homepage interactions: header state, scroll reveals, and feature scenes.
(function () {
  var nav = document.getElementById('nav');

  // Solid nav once the page scrolls past the top
  function onScroll() {
    nav.classList.toggle('is-scrolled', window.scrollY > 24);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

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

  // Scroll chapters use natural page scrolling, with one update per frame.
  var occasions = document.getElementById('occasions');
  var chapters = Array.from(occasions.querySelectorAll('.occasion'));
  var currentChapter = occasions.querySelector('.occasion-current');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var chapterFrame = 0;
  var clamp = function (value) { return Math.max(0, Math.min(1, value)); };
  var heroStage = document.querySelector('.hero-stage');
  var featureSection = document.getElementById('features');
  var featureStage = featureSection.querySelector('.feature-sticky');
  var featureScenes = Array.from(featureSection.querySelectorAll('.feature-scene'));
  var featureNav = featureSection.querySelector('.feature-nav');
  var featureTabs = Array.from(featureNav.querySelectorAll('button'));
  var featureFrame = 0;
  var activeFeature = -1;
  var scrollFeaturesEnabled = false;
  var easeProgress = function (value) { return value * value * (3 - 2 * value); };

  function updateScreenMotion() {
    featureFrame = 0;
    if (reducedMotion.matches) return;
    var fan = easeProgress(clamp(window.scrollY / Math.max(heroStage.offsetTop * 0.75, 220)));
    var sectionBounds = featureSection.getBoundingClientRect();
    var travel = featureSection.offsetHeight - featureStage.offsetHeight;
    var position = scrollFeaturesEnabled ? clamp((52 - sectionBounds.top) / travel) * (featureScenes.length - 1) : 0;
    heroStage.style.setProperty('--fan-progress', fan.toFixed(4));
    heroStage.style.setProperty('--fan-opacity', Math.min(1, fan * 6).toFixed(4));
    if (!scrollFeaturesEnabled) return;

    var from = Math.floor(position);
    // Hold each screen before a short, scroll-scrubbed crossfade to the next.
    var blend = easeProgress(clamp((position - from - 0.32) / 0.36));
    var selected = Math.min(featureScenes.length - 1, from + (blend >= 0.5 ? 1 : 0));
    featureScenes.forEach(function (scene, index) {
      var opacity = index === from ? 1 - blend : index === from + 1 ? blend : 0;
      scene.style.setProperty('--feature-opacity', opacity.toFixed(4));
      scene.style.setProperty('--feature-y', ((index <= from ? -1 : 1) * (1 - opacity) * 28).toFixed(2) + 'px');
      scene.style.setProperty('--feature-scale', (0.97 + opacity * 0.03).toFixed(4));
      scene.classList.toggle('is-visible', opacity > 0.001);
      scene.classList.toggle('is-current', index === selected);
      scene.setAttribute('aria-hidden', String(index !== selected));
      scene.inert = index !== selected;
      featureTabs[index].setAttribute('aria-selected', String(index === selected));
      featureTabs[index].tabIndex = index === selected ? 0 : -1;
      featureTabs[index].style.setProperty('--tab-progress', clamp(position - index + 1).toFixed(4));
    });
    if (activeFeature !== selected) {
      activeFeature = selected;
      var gemVideo = featureScenes[0].querySelector('video');
      if (selected === 0) gemVideo.play().catch(function () {});
      else gemVideo.pause();
    }
  }

  function queueScreenMotion() {
    if (!featureFrame && !reducedMotion.matches) featureFrame = requestAnimationFrame(updateScreenMotion);
  }

  function configureScreenMotion() {
    scrollFeaturesEnabled = !reducedMotion.matches && window.innerHeight >= 620;
    featureSection.classList.toggle('is-scroll-feature', scrollFeaturesEnabled);
    activeFeature = -1;
    if (scrollFeaturesEnabled) featureNav.setAttribute('role', 'tablist');
    else featureNav.removeAttribute('role');
    featureScenes.forEach(function (scene, index) {
      if (scrollFeaturesEnabled) {
        scene.setAttribute('role', 'tabpanel');
        featureTabs[index].setAttribute('role', 'tab');
      } else {
        scene.removeAttribute('role');
        scene.removeAttribute('aria-hidden');
        scene.inert = false;
        featureTabs[index].removeAttribute('role');
        featureTabs[index].removeAttribute('aria-selected');
      }
    });
    if (reducedMotion.matches) {
      heroStage.style.setProperty('--fan-progress', '1');
      heroStage.style.setProperty('--fan-opacity', '1');
    } else updateScreenMotion();
  }

  function selectFeature(index) {
    if (!scrollFeaturesEnabled) return;
    var top = window.scrollY + featureSection.getBoundingClientRect().top - 52;
    var travel = featureSection.offsetHeight - featureStage.offsetHeight;
    window.scrollTo({ top: top + travel * index / (featureScenes.length - 1), behavior: 'smooth' });
  }
  featureTabs.forEach(function (tab, index) {
    tab.addEventListener('click', function () { selectFeature(index); });
    tab.addEventListener('keydown', function (event) {
      var next;
      if (event.key === 'ArrowRight') next = (index + 1) % featureTabs.length;
      else if (event.key === 'ArrowLeft') next = (index + featureTabs.length - 1) % featureTabs.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = featureTabs.length - 1;
      else return;
      event.preventDefault();
      featureTabs[next].focus({ preventScroll: true });
      selectFeature(next);
    });
  });
  window.addEventListener('scroll', queueScreenMotion, { passive: true });
  window.addEventListener('resize', configureScreenMotion, { passive: true });

  function updateChapters() {
    chapterFrame = 0;
    if (reducedMotion.matches) return;
    var section = occasions.getBoundingClientRect();
    if (section.bottom < 0 || section.top > window.innerHeight) return;
    var focalPoint = window.innerHeight * 0.5;
    // Read all geometry before updating styles to avoid repeated layout work.
    var bounds = chapters.map(function (chapter) { return chapter.getBoundingClientRect(); });
    var centers = bounds.map(function (rect) { return rect.top + rect.height / 2; });
    var nearest = 0;
    centers.forEach(function (center, index) {
      if (Math.abs(center - focalPoint) < Math.abs(centers[nearest] - focalPoint)) nearest = index;
    });
    bounds.forEach(function (rect, index) {
      var focus = clamp(1 - Math.abs(centers[index] - focalPoint) / (window.innerHeight * 0.65));
      chapters[index].style.setProperty('--chapter-focus', focus.toFixed(4));
      chapters[index].style.setProperty('--chapter-progress', clamp((focalPoint - rect.top) / (rect.height * 0.65)).toFixed(4));
    });
    occasions.style.setProperty('--story-progress', clamp((focalPoint - centers[0]) / (centers[centers.length - 1] - centers[0])).toFixed(4));
    currentChapter.textContent = String(nearest + 1).padStart(2, '0');
  }

  function queueChapters() {
    if (!chapterFrame && !reducedMotion.matches) chapterFrame = requestAnimationFrame(updateChapters);
  }

  function applyMotionPreference() {
    configureScreenMotion();
    occasions.classList.toggle('is-enhanced', !reducedMotion.matches);
    if (reducedMotion.matches) {
      currentChapter.textContent = '01';
      occasions.style.removeProperty('--story-progress');
      document.querySelectorAll('video').forEach(function (video) {
        video.autoplay = false;
        video.pause();
        video.controls = true;
      });
    } else {
      queueChapters();
    }
  }
  window.addEventListener('scroll', queueChapters, { passive: true });
  window.addEventListener('resize', queueChapters, { passive: true });
  reducedMotion.addEventListener('change', applyMotionPreference);
  applyMotionPreference();

  // Autoplay can be blocked until interaction on some browsers; retry once.
  document.querySelectorAll('video[autoplay]').forEach(function (video) {
    var play = video.play();
    if (play && play.catch) {
      play.catch(function () {
        document.addEventListener('touchstart', function retry() {
          if (!reducedMotion.matches) video.play().catch(function () {});
          document.removeEventListener('touchstart', retry);
        }, { once: true });
      });
    }
  });
})();
