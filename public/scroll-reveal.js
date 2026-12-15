(() => {
  if (window.rmlMountScrollReveal ||
      typeof IntersectionObserver !== 'function' ||
      typeof MutationObserver !== 'function' ||
      typeof Element.prototype.animate !== 'function' ||
      !window.CSS?.supports('translate', '0 40px')) return;

  const websiteContent = [
    '.reveal:not(.rml-about-journey, .srv-tools)',
    'h1, h2, h3, h4, p, blockquote, figure, img[alt]:not([alt=""])',
    '.rml-page-intro > *, .rml-page-enter:not(.rml-contact-channels)',
    '.rml-about-stats > div, .rml-about-process > li, .rml-why-portrait, .rml-why-contact',
    '.pw-card, .cap-carousel, .cap-carousel-footer, .srv-work-carousel, .rml-about-perspective',
    '.rml-review-marquee, .rml-blog-testimonial > *, .rml-blog-partners li, .rml-blog-related li, .rml-blog-sidebar li',
    '.rml-blog-byline, .rml-blog-profile, .rml-blog-author-card, .rml-blog-share, .rml-blog-contact-inner',
    '.rml-blog-body :is(ul, ol, table, pre, hr)',
    '.rml-contact-channels > *, .rml-contact-socials li, .rml-booking-summary, .rml-booking-steps',
    '.rml-booking-stage, .rml-booking-paused, .inquiry-form',
    '.footer-brand, .footer-column, .footer-bottom, a.ui-action, a.rml-page-button',
    '.srv-tools li',
  ].join(', ');
  const scopes = [
    ['[data-rml-reveal-scope] :is(main, footer)', websiteContent],
    ['.rml-email-confirmation, .rml-login', '.rml-email-confirmation-card, .rml-panel'],
    ['.rml-admin-main', '.rml-top h1, .rml-overview-panel, .rml-overview-highlight, .rml-metric-grid > div'],
  ];
  const excluded = [
    '#home .hero-visual', '.rml-hero-heading', '.rml-blog-sr-only', '.sr-only', 'nav', 'dialog',
    '[aria-hidden="true"]', '[role="alert"]', '[role="status"]',
  ].join(', ');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const smallScreen = matchMedia('(max-width: 767px)');
  const animations = new Map();
  let seen = new WeakSet();
  let frame = 0;
  let route = location.pathname + '?' + new URLSearchParams(location.search).toString();

  function release(element) {
    observer.unobserve(element);
    animations.get(element)?.cancel();
    animations.delete(element);
  }

  function clear() {
    observer.disconnect();
    for (const animation of animations.values()) animation.cancel();
    animations.clear();
  }

  function play(element, delay, distance) {
    const animation = animations.get(element);
    observer.unobserve(element);
    seen.add(element);
    try {
      animation.effect.setKeyframes([
        {opacity: 0, translate: '0 ' + distance + 'px'},
        {opacity: 1, translate: '0 0'},
      ]);
      animation.effect.updateTiming({delay});
      animation.onfinish = () => {
        if (animations.get(element) === animation) animations.delete(element);
      };
      animation.play();
    } catch {
      release(element);
    }
  }

  const observer = new IntersectionObserver((entries) => {
    if (reduced.matches) return;
    const groups = new Map();
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting || !target.isConnected || seen.has(target) || !animations.has(target)) continue;
      const group = target.closest('.pw-accordion') ?? target.parentElement;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(target);
    }

    const distance = smallScreen.matches ? 36 : 40;
    for (const group of groups.values()) {
      group.sort((left, right) => left.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      const interval = Math.min(120, (smallScreen.matches ? 240 : 480) / Math.max(1, group.length - 1));
      group.forEach((element, index) => play(element, interval * index, distance));
    }
  });

  function prepare(element) {
    if (!element.isConnected || seen.has(element) || animations.has(element)) return;
    if (element.matches(':focus-within')) {
      seen.add(element);
      return;
    }
    try {
      // Observe the element in its original position. The upward movement begins at intersection.
      const animation = element.animate([{opacity: 0}, {opacity: 0}], {
        id: 'rml-fade-up',
        duration: 820,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      });
      animations.set(element, animation);
      animation.pause();
      animation.currentTime = 0;
      observer.observe(element);
    } catch {
      release(element);
      seen.add(element);
    }
  }

  function refresh() {
    frame = 0;
    if (reduced.matches) return;
    for (const element of animations.keys()) {
      if (!element.isConnected) release(element);
    }
    for (const [rootSelector, targetSelector] of scopes) {
      document.querySelectorAll(rootSelector).forEach((root) => {
        root.querySelectorAll(targetSelector).forEach((element) => {
          if (element.closest(excluded)) return;
          const parent = element.parentElement?.closest(targetSelector);
          if (!parent || !root.contains(parent)) prepare(element);
        });
      });
    }
    document.querySelectorAll('[data-rml-reveal-item], .next-error-h1, .next-error-h1 + div').forEach(prepare);
  }

  function schedule() {
    if (!frame && !reduced.matches) frame = requestAnimationFrame(refresh);
  }

  const changes = new MutationObserver((records) => {
    if (records.some(({addedNodes, removedNodes}) =>
      [...addedNodes, ...removedNodes].some((node) => node.nodeType === Node.ELEMENT_NODE))) schedule();
  });
  changes.observe(document.documentElement, {childList: true, subtree: true});

  document.addEventListener('focusin', (event) => {
    const keyboardFocus = event.target instanceof Element && event.target.matches(':focus-visible');
    for (let element = event.target; element instanceof Element; element = element.parentElement) {
      const animation = animations.get(element);
      if (animation && (keyboardFocus || animation.playState === 'paused')) {
        seen.add(element);
        release(element);
      }
    }
  });
  reduced.addEventListener('change', () => {
    if (reduced.matches) clear();
    else schedule();
  });

  window.rmlMountScrollReveal = (nextRoute) => {
    if (nextRoute !== route) {
      route = nextRoute;
      clear();
      seen = new WeakSet();
    }
    schedule();
  };
  schedule();
})();
