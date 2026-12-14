
/*
 * Shared navigation, scroll progress and motion for service and contact pages.
 */
(() => {
  'use strict';

  const init = (force=false) => {
    if (document.documentElement.dataset.marketingLabReady === 'true' && force!==true) return;
    window.rmlDisposeInteractions?.();
    const controller=typeof AbortController==='function'?new AbortController():null;
    const observers=new Set();
    const cleanups=[];
    const listen=(target,type,handler,options)=>{
      const config=typeof options==='boolean'?{capture:options}:options;
      target.addEventListener(type,handler,controller?{...config,signal:controller.signal}:options);
    };
    const watch=(observer)=>{observers.add(observer);return observer;};
    window.rmlDisposeInteractions=()=>{
      controller?.abort();
      observers.forEach((observer)=>observer.disconnect?.());
      cleanups.forEach((cleanup)=>cleanup());
      delete document.documentElement.dataset.marketingLabReady;
    };
    document.documentElement.dataset.marketingLabReady = 'true';

    const header = document.getElementById('header');
    const menuToggle = document.getElementById('menuToggle');
    const mobileMenu = document.getElementById('mobileMenu');
    const progress = document.querySelector('#scrollProgress span');
    const backToTop = document.getElementById('backToTop');
    const driftLayers = Array.from(document.querySelectorAll('[data-page-animate] [data-page-drift]'), (element) => ({
      element,
      rate: Number(element.dataset.pageDrift),
    }));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const parallaxQuery = window.matchMedia(
      '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'
    );

    document.querySelectorAll('img').forEach((img) => {
      listen(img, 'error', () => {
        if (img.classList.contains('image-missing')) return;
        img.classList.add('image-missing');
        img.alt = `${img.alt || 'Project image'} (image file not found)`;
        console.warn('Image could not be loaded:', img.currentSrc || img.src);
      });
    });

    // Batch scroll-linked styles into one update per animation frame.
    let scrollFrame = null;
    let previousParallax = 0;
    let headerScrolled = null;
    let topVisible = null;
    const updateScrollUI = () => {
      scrollFrame = null;
      const y = Math.max(0, window.scrollY);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const value = max > 0 ? Math.min(1, y / max) : 0;
      backToTop?.style.setProperty('--rml-scroll-progress',String(value));
      if (progress) progress.style.transform = `scaleX(${value})`;
      const scrolled = y > 24;
      if (header && scrolled !== headerScrolled) {
        headerScrolled = scrolled;
        header.classList.toggle('scrolled', scrolled);
      }
      const visible = y > 350;
      if (backToTop && visible !== topVisible) {
        topVisible = visible;
        backToTop.dataset.visible = String(visible);
        backToTop.setAttribute('aria-hidden', String(!visible));
        backToTop.tabIndex = visible ? 0 : -1;
      }

      const parallax = parallaxQuery.matches ? Math.min(y, 500) : 0;
      if (parallax !== previousParallax) {
        for (const {element, rate} of driftLayers) {
          element.style.setProperty('--page-drift', `${parallax * rate}px`);
        }
        previousParallax = parallax;
      }
    };
    const scheduleScrollUI = () => {
      if (scrollFrame === null) scrollFrame = requestAnimationFrame(updateScrollUI);
    };
    listen(window, 'scroll', scheduleScrollUI, { passive: true });
    listen(window, 'resize', scheduleScrollUI);
    listen(parallaxQuery, 'change', scheduleScrollUI);
    updateScrollUI();
    cleanups.push(()=>{if(scrollFrame!==null)cancelAnimationFrame(scrollFrame);});

    // Floating return control respects the visitor's reduced-motion setting.
    if (backToTop) {
      listen(backToTop, 'click', () => {
        document.querySelector('.site-header .brand-lockup')?.focus({ preventScroll: true });
        window.scrollTo({ top: 0, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
      });
    }

    // Accessible mobile navigation, including focus return after Escape.
    if (menuToggle && mobileMenu) {
      const closeMenu = (returnFocus = false) => {
        const wasOpen = mobileMenu.classList.contains('open');
        mobileMenu.classList.remove('open');
        mobileMenu.querySelectorAll('details[open]').forEach((menu) => { menu.open = false; });
        mobileMenu.setAttribute('inert', '');
        menuToggle.classList.remove('active');
        menuToggle.setAttribute('aria-expanded', 'false');
        menuToggle.setAttribute('aria-label', 'Open navigation');
        if (wasOpen && returnFocus && window.innerWidth <= 950) menuToggle.focus({ preventScroll: true });
      };
      listen(menuToggle, 'click', () => {
        const open = !mobileMenu.classList.contains('open');
        mobileMenu.classList.toggle('open', open);
        menuToggle.classList.toggle('active', open);
        menuToggle.setAttribute('aria-expanded', String(open));
        menuToggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
        mobileMenu.toggleAttribute('inert', !open);
      });
      mobileMenu.querySelectorAll('a').forEach((link) => listen(link, 'click', () => closeMenu()));
      listen(document, 'keydown', (event) => {
        if (event.key === 'Escape' && mobileMenu.classList.contains('open')) {
          closeMenu(true);
        }
      });
      listen(document, 'click', (event) => {
        if (mobileMenu.classList.contains('open') && !mobileMenu.contains(event.target) && !menuToggle.contains(event.target)) closeMenu();
      });
      listen(window, 'resize', () => {
        if (window.innerWidth > 950) {
          if (mobileMenu.contains(document.activeElement)) {
            const activeHref = document.activeElement.getAttribute('href');
            const destination = [...document.querySelectorAll('.desktop-nav a')]
              .find((link) => link.getAttribute('href') === activeHref);
            (destination || document.querySelector('.site-header .brand-lockup'))?.focus({ preventScroll: true });
          }
          closeMenu();
        }
      });
    }

    // Tailwind classes provide anchor offsets and reduced-motion scrolling.
    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      listen(link, 'click', (event) => {
        if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (link.classList.contains('srv-skip')) return;
        const hash = link.hash;
        const target = document.getElementById(hash.slice(1));
        if (!target) return;
        event.preventDefault();
        if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
        target.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        if (location.hash !== hash) history.pushState(history.state, '', hash);
      });
    });

    const navLinks = [...document.querySelectorAll('.desktop-nav a.nav-link')];
    const sections = navLinks.map((link) => document.getElementById(link.hash.slice(1))).filter(Boolean);
    if ('IntersectionObserver' in window) {
      const navObserver = watch(new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          navLinks.forEach((link) => {
            const active = link.getAttribute('href') === `#${entry.target.id}`;
            link.classList.toggle('active', active);
            if (active) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
          });
        });
      }, { rootMargin: '-32% 0px -58% 0px', threshold: 0 }));
      sections.forEach((section) => navObserver.observe(section));
    }


    const serviceMenus = [...document.querySelectorAll('details.rml-service-nav')];
    listen(document, 'click', (event) => {
      serviceMenus.forEach((menu) => {
        if (menu.open && !menu.contains(event.target)) menu.open = false;
      });
    });
    listen(document, 'keydown', (event) => {
      if (event.key !== 'Escape') return;
      const menu = serviceMenus.find((item) => item.open && item.contains(document.activeElement));
      if (menu) {
        menu.open = false;
        menu.querySelector('summary')?.focus();
      }
    });

    const year = document.getElementById('year');
    if (year) year.textContent = new Date().getFullYear();
  };

  window.rmlMountDetail=init;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
  
