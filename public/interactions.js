
/*
 * Raisul's Marketing Lab — inline page behavior.
 * Core navigation, scroll, reveal, parallax and email-draft behavior is retained
 * from the recovered project. Carousel and previous-work handlers are added
 * for the newer markup; they do not require an external stylesheet or script.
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
    const heroVisual = document.querySelector('.hero-visual');
    const heroOrbs = document.querySelectorAll('.hero-orb');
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
        if (heroVisual) heroVisual.style.transform = parallax ? `translateY(${parallax * 0.035}px)` : '';
        heroOrbs.forEach((orb, index) => {
          const offset = parallax * (index === 0 ? 0.018 : -0.024);
          orb.style.transform = parallax ? `translateY(${offset}px)` : '';
        });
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
        if (link.classList.contains('skip-link')) return;
        const hash = link.hash;
        const target = document.getElementById(hash.slice(1));
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ block: 'start', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
        try { location.hash !== hash && history.pushState(history.state, '', hash); } catch (_) { /* File previews can restrict history. */ }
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


    function whenNear(target, load) {
      if (!('IntersectionObserver' in window)) { load(); return; }
      const observer = watch(new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) initialize();
      }, { rootMargin: '600px 0px' }));
      let ready = false;
      const initialize = () => {
        if (ready) return;
        ready = true;
        observer.disconnect();
        target.removeEventListener('pointerdown', initialize, true);
        target.removeEventListener('focusin', initialize, true);
        load();
      };
      listen(target, 'pointerdown', initialize, true);
      listen(target, 'focusin', initialize, true);
      observer.observe(target);
    }

    const consultationForm = document.getElementById('consultationForm');
    if (consultationForm) whenNear(consultationForm, () => {
      const fields = ['name', 'email', 'website', 'service', 'goal']
        .map((name) => consultationForm.elements.namedItem(name));
      const summary = document.getElementById('formSummary');
      const feedback = document.getElementById('formFeedback');
      const status = document.getElementById('formStatus');
      const draftLink = document.getElementById('emailDraftLink');
      const copyButton = document.getElementById('copyEnquiry');
      const preview = document.getElementById('enquiryPreview');
      const previewText = document.getElementById('enquiryText');
      const goal = consultationForm.elements.namedItem('goal');
      const count = document.getElementById('goalCount');
      const service = consultationForm.elements.namedItem('service');
      const allowedServices = new Set([...service.options].map((option) => option.value).filter(Boolean));
      const touched = new Set();
      let submitted = false;
      let preparedText = '';
      let copying = false;

      const websiteValue = (value) => {
        if (!value) return '';
        const candidate = value.startsWith('//') ? 'https:' + value
          : /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : 'https://' + value;
        try {
          const url = new URL(candidate);
          if (!['http:', 'https:'].includes(url.protocol) || !url.hostname ||
              /\s/.test(candidate) || url.username || url.password) return null;
          return candidate;
        } catch (_) {
          return null;
        }
      };
      const normalize = (field) => {
        if (field.name !== 'goal') field.value = field.value.trim();
        if (field.name === 'website') {
          const normalized = websiteValue(field.value);
          if (normalized !== null) field.value = normalized;
        }
      };
      const errorFor = (field) => {
        const value = field.value.trim();
        if (field.required && !value) {
          if (field.name === 'name') return 'Please enter your name.';
          if (field.name === 'email') return 'Please enter your email address.';
          return 'Choose a service, or select Help me choose.';
        }
        if (field.maxLength > 0 && field.value.length > field.maxLength) {
          return 'Please use ' + field.maxLength + ' characters or fewer.';
        }
        if (field.name === 'name' && value.length < 2) {
          return 'Please use at least 2 characters for your name.';
        }
        if (field.name === 'email' && value && field.validity.typeMismatch) {
          return 'Enter a valid email, such as you@company.com.';
        }
        if (field.name === 'website' && value && websiteValue(value) === null) {
          return 'Enter a valid website, such as example.com.';
        }
        if (field.name === 'service' && !allowedServices.has(value)) {
          return 'Please choose one of the listed services.';
        }
        return '';
      };
      const validate = (field) => {
        const message = errorFor(field);
        const error = document.getElementById('contact-' + field.name + '-error');
        field.setCustomValidity(message);
        field.setAttribute('aria-invalid', String(Boolean(message)));
        error.textContent = message;
        error.hidden = !message;
        return !message;
      };
      const updateSummary = () => {
        const invalid = fields.filter((field) => field.getAttribute('aria-invalid') === 'true');
        summary.hidden = !submitted || invalid.length === 0;
        summary.textContent = summary.hidden ? '' : 'Please review the highlighted fields below.';
      };
      const updateGoal = () => {
        count.textContent = goal.value.length + ' / ' + goal.maxLength;
        goal.style.height = 'auto';
        goal.style.height = Math.max(128, Math.min(goal.scrollHeight, 240)) + 'px';
      };
      const clearDraft = () => {
        preparedText = '';
        feedback.hidden = true;
        preview.hidden = true;
        previewText.value = '';
        status.textContent = '';
        draftLink.href = consultationForm.action;
      };
      fields.forEach((field) => {
        listen(field, 'blur', () => {
          normalize(field);
          touched.add(field.name);
          validate(field);
          updateSummary();
        });
        const onEdit = () => {
          clearDraft();
          if (touched.has(field.name) || submitted) validate(field);
          updateSummary();
          if (field === goal) updateGoal();
        };
        listen(field, 'input', onEdit);
        listen(field, 'change', onEdit);
      });
      listen(copyButton, 'click', async () => {
        if (!preparedText || copying) return;
        const textToCopy = preparedText;
        copying = true;
        copyButton.disabled = true;
        try {
          if (!navigator.clipboard || !window.isSecureContext) throw new Error('Manual copy required');
          await navigator.clipboard.writeText(textToCopy);
          if (preparedText === textToCopy) {
            status.textContent = 'Enquiry copied. Paste it into your email and send when you’re ready.';
          }
        } catch (_) {
          if (preparedText === textToCopy) {
            preview.hidden = false;
            previewText.value = textToCopy;
            previewText.focus();
            previewText.select();
            status.textContent = 'Select and copy the enquiry below, then paste it into your email.';
          }
        } finally {
          copying = false;
          copyButton.disabled = false;
        }
      });
      listen(consultationForm, 'submit', (event) => {
        event.preventDefault();
        submitted = true;
        fields.forEach(normalize);
        const invalid = fields.filter((field) => !validate(field));
        updateSummary();
        if (invalid.length) {
          feedback.hidden = true;
          invalid[0].focus({ preventScroll: true });
          invalid[0].scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
          return;
        }
        const labels = [['name', 'Name'], ['email', 'Email'], ['website', 'Website'], ['service', 'Service'], ['goal', 'Business goal']];
        const details = labels
          .map(([name, label]) => [label, consultationForm.elements.namedItem(name).value.trim()])
          .filter(([, value]) => value)
          .map(([label, value]) => label + ': ' + value);
        const body = ['Hi Raisul,', '', 'I’d like to discuss a free consultation.', '', ...details].join('\r\n');
        const subject = 'Business Growth Consultation';
        const recipient = consultationForm.getAttribute('action').replace(/^mailto:/i, '');
        preparedText = ['To: ' + recipient, 'Subject: ' + subject, '', body].join('\r\n');
        draftLink.href = consultationForm.action + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
        previewText.value = preparedText;
        preview.hidden = true;
        feedback.hidden = false;
        status.textContent = 'Your enquiry is ready. Continue in your email app, or copy the details below.';
        const data = Object.fromEntries(labels.map(([key]) => [key, consultationForm.elements.namedItem(key).value.trim()]));
        if (consultationForm.dataset.online === 'true') {
          consultationForm.dispatchEvent(new CustomEvent('rml:enquiry', { bubbles: true, detail: data }));
        } else if (consultationForm.dataset.online !== 'preview') {
          draftLink.click();
        } else {
          status.textContent = 'Preview mode. This enquiry will not be sent.';
        }
      });
      // Keep native browser validation as the fallback until these handlers are ready.
      consultationForm.noValidate = true;
      updateGoal();
      let goalResizeFrame = null;
      listen(window, 'resize', () => {
        if (goalResizeFrame !== null) cancelAnimationFrame(goalResizeFrame);
        goalResizeFrame = requestAnimationFrame(() => { goalResizeFrame = null; updateGoal(); });
      }, { passive: true });
    });
    // Service inclusions collapse on phones and remain fully visible on desktop.
    const serviceMobileQuery = window.matchMedia('(max-width: 767px)');
    document.querySelectorAll('.service-offerings-grid > article').forEach((card) => {
      const toggle = card.querySelector('[data-service-toggle]');
      const panel = card.querySelector('[data-service-panel]');
      const label = toggle?.querySelector('[data-service-label]');
      const exploreLink = card.querySelector('a[href]');
      const title = card.querySelector('h3')?.textContent.trim() || 'this service';
      if (!toggle || !panel || !label) return;
      let expanded = false;

      const renderService = () => {
        const mobile = serviceMobileQuery.matches;
        const collapsed = mobile && !expanded;
        if (!mobile && document.activeElement === toggle) {
          exploreLink?.focus({ preventScroll: true });
        } else if (collapsed && panel.contains(document.activeElement)) {
          toggle.focus({ preventScroll: true });
        }
        panel.dataset.collapsed = String(collapsed);
        panel.toggleAttribute('inert', collapsed);
        if (collapsed) panel.setAttribute('aria-hidden', 'true');
        else panel.removeAttribute('aria-hidden');
        toggle.dataset.ready = 'true';
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', (collapsed ? 'More' : 'Less') + ' about what is included in ' + title);
        label.textContent = collapsed ? 'More' : 'Less';
      };
      listen(toggle, 'click', () => {
        if (!serviceMobileQuery.matches) return;
        expanded = !expanded;
        renderService();
      });
      listen(card, 'keydown', (event) => {
        if (event.key === 'Escape' && serviceMobileQuery.matches && expanded) {
          event.preventDefault();
          expanded = false;
          renderService();
          toggle.focus({ preventScroll: true });
        }
      });
      listen(serviceMobileQuery, 'change', renderService);
      renderService();
      requestAnimationFrame(() => requestAnimationFrame(() => { panel.dataset.animated = 'true'; }));
    });

    const year = document.getElementById('year');
    if (year) year.textContent = new Date().getFullYear();

    // Stable project accordions: pointer focus never changes layout before a click.
    document.querySelectorAll('[data-pw-accordion]').forEach((accordion) => whenNear(accordion, () => {
      const section = accordion.closest('section') || accordion.parentElement;
      const cards = [...accordion.querySelectorAll('[data-pw-card]')];
      const panel = section.querySelector('[data-pw-samples-panel]');
      const desktopContent = panel?.querySelector('[data-pw-desktop-content]');
      const groups = panel ? [...panel.querySelectorAll('[data-pw-samples]')] : [];
      const mobileDetails = window.matchMedia('(max-width: 767px)');
      if (!cards.length || !panel || !desktopContent) return;
      const records = cards.map((card) => ({
        card,
        key: card.dataset.pwCard,
        button: card.querySelector('[data-pw-open]'),
        media: card.querySelector('.pw-card-media'),
        description: card.querySelector('.pw-card-description'),
        group: groups.find((group) => group.dataset.pwSamples === card.dataset.pwCard),
        host: section.querySelector('[data-pw-mobile-panel="' + card.dataset.pwCard + '"]')
      }));
      const sizeAnimations = new Map();
      const contentAnimations = new Map();
      let activeKey = (cards.find((card) => card.classList.contains('is-active')) || cards[0]).dataset.pwCard;
      let panelOpen = false;
      let previousWidth = window.innerWidth;
      let resizeFrame = null;
      let resumeFrame = null;

      const stopSizes = () => {
        sizeAnimations.forEach((animation) => animation.cancel());
        sizeAnimations.clear();
      };
      const setHeight = (element, from, target, auto, instant) => {
        const prior = sizeAnimations.get(element);
        if (prior) prior.cancel();
        sizeAnimations.delete(element);
        element.style.height = target + 'px';
        if (instant || reducedMotion.matches || !element.animate || Math.abs(from - target) < 1) {
          element.style.height = auto ? 'auto' : '0px';
          return;
        }
        const animation = element.animate(
          [{ height: from + 'px' }, { height: target + 'px' }],
          { duration: 280, easing: 'cubic-bezier(.22,.75,.2,1)' }
        );
        sizeAnimations.set(element, animation);
        animation.finished.then(() => {
          if (sizeAnimations.get(element) !== animation) return;
          sizeAnimations.delete(element);
          element.style.height = auto ? 'auto' : '0px';
        }).catch(() => {});
      };
      const render = ({ instant = false, changedContent = false } = {}) => {
        const mobile = mobileDetails.matches;
        const focused = document.activeElement;
        const focusedInProjects = groups.some((group) => group.contains(focused));
        const fromCards = records.map(({ card }) => card.getBoundingClientRect().height);
        const fromHosts = records.map(({ host }) => host.getBoundingClientRect().height);
        const fromPanel = panel.getBoundingClientRect().height;
        stopSizes();

        // Content has one owner. It moves only when the responsive layout changes.
        records.forEach((record) => {
          const { card, key, button, media, description, group, host } = record;
          const active = key === activeKey;
          const expanded = active && panelOpen;
          const owner = mobile ? host.firstElementChild : desktopContent;
          if (group.parentElement !== owner) owner.append(group);
          card.style.height = 'auto';
          card.classList.toggle('is-active', active);
          group.classList.toggle('is-active', mobile || active);
          group.toggleAttribute('inert', !expanded);
          group.setAttribute('aria-hidden', String(!expanded));
          host.dataset.open = String(mobile && expanded);
          host.toggleAttribute('inert', !mobile || !expanded);
          host.setAttribute('aria-hidden', String(!mobile || !expanded));
          if (button) {
            button.setAttribute('aria-expanded', String(expanded));
            button.setAttribute('aria-controls', mobile ? host.id : panel.id);
            const category = card.querySelector('.pw-card-label')?.textContent.trim() || 'selected';
            button.setAttribute('aria-label', (expanded ? 'Show Less: ' : 'Read More: ') + category + ' projects');
            const label = button.querySelector('[data-pw-label]');
            if (label) label.textContent = expanded ? 'Show Less' : 'Read More';
          }
          if (media) {
            media.tabIndex = active ? 0 : -1;
            media.toggleAttribute('inert', !active);
            if (active) media.removeAttribute('aria-hidden');
            else media.setAttribute('aria-hidden', 'true');
          }
          if (description) description.setAttribute('aria-hidden', String(!active));
        });
        panel.classList.toggle('is-open', !mobile && panelOpen);
        panel.toggleAttribute('inert', mobile || !panelOpen);
        panel.setAttribute('aria-hidden', String(mobile || !panelOpen));

        // Read the final natural sizes once, then let the browser animate those sizes.
        const cardTargets = records.map(({ card }) => card.getBoundingClientRect().height);
        const hostTargets = records.map(({ host, key }) => mobile && panelOpen && key === activeKey
          ? host.firstElementChild.getBoundingClientRect().height : 0);
        const panelTarget = !mobile && panelOpen ? desktopContent.getBoundingClientRect().height : 0;
        records.forEach(({ card, host }, index) => {
          if (mobile) setHeight(card, fromCards[index], cardTargets[index], true, instant);
          else card.style.removeProperty('height');
          setHeight(host, fromHosts[index], hostTargets[index], hostTargets[index] > 0, instant || !mobile);
        });
        setHeight(panel, fromPanel, panelTarget, panelTarget > 0, instant || mobile);

        if (changedContent && panelOpen && !instant && !reducedMotion.matches) {
          const current = records.find((record) => record.key === activeKey)?.group;
          if (current?.animate) {
            contentAnimations.get(current)?.cancel();
            const animation = current.animate(
              [{ opacity: .35, transform: 'translateY(4px)' }, { opacity: 1, transform: 'translateY(0)' }],
              { duration: 200, easing: 'ease-out' }
            );
            contentAnimations.set(current, animation);
            animation.finished.then(() => {
              if (contentAnimations.get(current) === animation) contentAnimations.delete(current);
            }).catch(() => {});
          }
        }
        if (focusedInProjects && focused && document.activeElement !== focused && !focused.closest('[inert]')) {
          focused.focus({ preventScroll: true });
        }
      };
      const choose = (key, toggle) => {
        const nextOpen = toggle ? !(key === activeKey && panelOpen) : panelOpen;
        if (key === activeKey && nextOpen === panelOpen) return;
        const changedContent = key !== activeKey || !panelOpen;
        activeKey = key;
        panelOpen = nextOpen;
        render({ changedContent });
      };
      const resumeSizes = () => {
        if (resumeFrame !== null) cancelAnimationFrame(resumeFrame);
        resumeFrame = requestAnimationFrame(() => {
          resumeFrame = null;
          sizeAnimations.forEach((animation) => {
            if (animation.playState === 'paused') animation.play();
          });
        });
      };
      records.forEach(({ card, key, button }, index) => {
        listen(card, 'click', (event) => {
          if (!event.target.closest('a, button')) choose(key, false);
        });
        if (!button) return;
        listen(button, 'pointerdown', () => {
          // Keep a control still between press and release, even during a rapid toggle.
          sizeAnimations.forEach((animation) => animation.pause());
        });
        listen(button, 'click', () => choose(key, true));
        listen(button, 'keydown', (event) => {
          let next;
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % records.length;
          else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + records.length) % records.length;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = records.length - 1;
          if (next === undefined) return;
          event.preventDefault();
          records[next].button?.focus();
        });
      });
      listen(window, 'pointerup', resumeSizes, { passive: true });
      listen(window, 'pointercancel', resumeSizes, { passive: true });
      listen(section, 'keydown', (event) => {
        if (event.key !== 'Escape' || !panelOpen) return;
        const focusedInProjects = groups.some((group) => group.contains(document.activeElement));
        panelOpen = false;
        render();
        if (focusedInProjects) records.find((record) => record.key === activeKey)?.button?.focus({ preventScroll: true });
      });
      listen(mobileDetails, 'change', () => render({ instant: true }));
      listen(reducedMotion, 'change', () => render({ instant: true }));
      listen(window, 'resize', () => {
        if (window.innerWidth === previousWidth) return;
        previousWidth = window.innerWidth;
        if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
          resizeFrame = null;
          render({ instant: true });
        });
      }, { passive: true });
      render({ instant: true });
    }));

    // Added for the supplied three-second carousel, including seamless wrapping.
    document.querySelectorAll('[data-cap-carousel]').forEach((carousel, carouselNumber) => whenNear(carousel.closest('section') || carousel, () => {
      const track = carousel.querySelector('[data-cap-track]');
      const section = carousel.closest('section') || carousel.parentElement;
      const originals = track ? [...track.querySelectorAll('[data-cap-slide]')] : [];
      const dots = [...section.querySelectorAll('[data-cap-dot]')];
      const count = originals.length;
      if (!track || !count) return;
      const focusable = 'a, button, input, select, textarea, [tabindex]';
      const initial = Math.max(0, originals.findIndex((slide) => slide.classList.contains('is-active')));
      const cloneCount = count > 1 ? count : 0;
      let logicalIndex = initial;
      let position = cloneCount + initial;
      let timer = null;
      let finishTimer = null;
      let resizeFrame = null;
      let hovered = false;
      let animating = false;
      let inViewport = !('IntersectionObserver' in window);
      cleanups.push(()=>{inViewport=false;if(timer!==null)window.clearInterval(timer);if(finishTimer!==null)window.clearTimeout(finishTimer);});
      let motionStartedAt = 0;

      originals.forEach((slide, index) => {
        slide.id ||= `featured-project-${carouselNumber + 1}-${index + 1}`;
        slide.dataset.capIndex = String(index);
        slide.setAttribute('role', 'group');
        const label = slide.getAttribute('aria-label') || 'Featured project';
        slide.setAttribute('aria-label', `${index + 1} of ${count}: ${label}`);
      });
      const makeClone = (slide) => {
        const clone = slide.cloneNode(true);
        clone.dataset.capClone = 'true';
        clone.removeAttribute('id');
        clone.removeAttribute('data-cap-slide');
        clone.setAttribute('aria-hidden', 'true');
        clone.setAttribute('inert', '');
        clone.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
        clone.querySelectorAll(focusable).forEach((node) => node.setAttribute('tabindex', '-1'));
        return clone;
      };
      if (cloneCount) {
        const before = document.createDocumentFragment();
        const after = document.createDocumentFragment();
        originals.forEach((slide) => before.append(makeClone(slide)));
        originals.forEach((slide) => after.append(makeClone(slide)));
        track.prepend(before);
        track.append(after);
      }
      const slides = [...track.children].filter((node) => node.dataset.capIndex !== undefined);
      carousel.tabIndex = 0;
      carousel.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');
      track.setAttribute('aria-live', 'off');
      const pagination = section.querySelector('.cap-pagination');
      if (pagination) pagination.setAttribute('role', 'group');

      const renderState = () => {
        slides.forEach((slide) => {
          // Matching copies have identical visual state, so resetting is invisible.
          slide.classList.toggle('is-active', Number(slide.dataset.capIndex) === logicalIndex);
        });
        originals.forEach((slide, index) => {
          const active = index === logicalIndex;
          slide.toggleAttribute('inert', !active);
          slide.setAttribute('aria-hidden', String(!active));
        });
        dots.forEach((dot) => {
          const index = Number(dot.dataset.capDot);
          const active = index === logicalIndex;
          dot.classList.toggle('is-active', active);
          dot.setAttribute('aria-pressed', String(active));
          if (originals[index]) dot.setAttribute('aria-controls', originals[index].id);
          dot.tabIndex = active ? 0 : -1;
        });
      };
      const paintPosition = (instant = false) => {
        const slide = slides[position];
        if (!slide) return;
        if (instant) track.classList.add('is-resetting');
        // offsetWidth/offsetLeft exclude scale; CSS breakpoints own all dimensions.
        const offset = carousel.clientWidth / 2 - (slide.offsetLeft + slide.offsetWidth / 2);
        track.style.transform = `translate3d(${offset}px, 0, 0)`;
        if (instant) {
          void track.offsetWidth;
          track.classList.remove('is-resetting');
        }
      };
      const finish = () => {
        if (finishTimer !== null) window.clearTimeout(finishTimer);
        finishTimer = null;
        animating = false;
        const realPosition = cloneCount + logicalIndex;
        if (position !== realPosition) {
          position = realPosition;
          paintPosition(true);
        }
      };
      const canAutoplay = () =>
        count > 1 &&
        inViewport &&
        !hovered &&
        !section.contains(document.activeElement) &&
        !reducedMotion.matches &&
        !document.hidden;

      const syncAutoplay = () => {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
        if (canAutoplay()) timer = window.setInterval(() => {
          if (canAutoplay() && !animating) move(logicalIndex + 1, true);
        }, 3000);
      };
      const move = (requested, adjacent = false) => {
        const next = ((requested % count) + count) % count;
        if (next === logicalIndex) return;
        if (finishTimer !== null) window.clearTimeout(finishTimer);
        finishTimer = null;
        if (animating && !reducedMotion.matches) {
          // Retarget from the current visual position instead of resetting mid-slide.
          let currentX;
          try { currentX = new DOMMatrixReadOnly(getComputedStyle(track).transform).m41; }
          catch (_) {
            const current = slides[position];
            currentX = carousel.clientWidth / 2 - (current.offsetLeft + current.offsetWidth / 2);
          }
          let closest = Infinity;
          slides.forEach((slide, index) => {
            if (Number(slide.dataset.capIndex) !== next) return;
            const targetX = carousel.clientWidth / 2 - (slide.offsetLeft + slide.offsetWidth / 2);
            const distance = Math.abs(targetX - currentX);
            if (distance < closest) { closest = distance; position = index; }
          });
        } else {
          position = adjacent ? position + (requested > logicalIndex ? 1 : -1) : cloneCount + next;
        }
        logicalIndex = next;
        renderState();
        animating = !reducedMotion.matches;
        motionStartedAt = performance.now();
        paintPosition(reducedMotion.matches);
        if (animating) finishTimer = window.setTimeout(finish, 650);
        else finish();
      };
      listen(track, 'transitionend', (event) => {
        if (event.target === track && event.propertyName === 'transform' && performance.now() - motionStartedAt > 450) finish();
      });
      dots.forEach((dot) => {
        const index = Number(dot.dataset.capDot);
        if (!Number.isInteger(index) || !originals[index]) return;
        listen(dot, 'click', () => {
          move(index);
          syncAutoplay();
        });
        listen(dot, 'keydown', (event) => {
          let next;
          if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % count;
          else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + count) % count;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = count - 1;
          if (next === undefined) return;
          event.preventDefault();
          move(next);
          dots.find((candidate) => Number(candidate.dataset.capDot) === next)?.focus({ preventScroll: true });
          syncAutoplay();
        });
      });
      listen(carousel, 'keydown', (event) => {
        if (event.target !== carousel) return;
        if (event.key === 'ArrowRight') move(logicalIndex + 1, true);
        else if (event.key === 'ArrowLeft') move(logicalIndex - 1, true);
        else if (event.key === 'Home') move(0);
        else if (event.key === 'End') move(count - 1);
        else return;
        event.preventDefault();
        syncAutoplay();
      });
      listen(carousel, 'pointerenter', (event) => {
        if (event.pointerType === 'touch') return;
        hovered = true;
        syncAutoplay();
      });
      listen(carousel, 'pointerleave', () => {
        hovered = false;
        syncAutoplay();
      });
      listen(section, 'focusin', () => {
        // If a keyboard user reaches a newly selected original during a wrap,
        // snap to that original before focus can remain outside the viewport.
        if (animating && originals.some((slide) => slide.contains(document.activeElement))) {
          finish();
          paintPosition(true);
        }
        syncAutoplay();
      });
      listen(section, 'focusout', () => queueMicrotask(syncAutoplay));
      listen(document, 'visibilitychange', syncAutoplay);
      if ('IntersectionObserver' in window) {
        const visibilityObserver = watch(new IntersectionObserver((entries) => {
          const entry = entries[0];
          inViewport = entry.isIntersecting && entry.intersectionRatio >= 0.1;
          syncAutoplay();
        }, { threshold: [0, 0.1] }));
        visibilityObserver.observe(carousel);
      }
      const refresh = () => {
        if (resizeFrame !== null) cancelAnimationFrame(resizeFrame);
        resizeFrame = requestAnimationFrame(() => {
          resizeFrame = null;
          finish();
          position = cloneCount + logicalIndex;
          paintPosition(true);
        });
      };
      if ('ResizeObserver' in window) watch(new ResizeObserver(refresh)).observe(carousel);
      else listen(window, 'resize', refresh);
      listen(window, 'load', refresh, { once: true });
      if (document.fonts?.ready) document.fonts.ready.then(refresh);
      const updateMotion = () => {
        finish();
        const timing = section.querySelector('.cap-timing');
        if (timing) timing.textContent = reducedMotion.matches ? 'USE THE PROJECT BUTTONS' : 'CHANGES EVERY 3 SECONDS';
        const label = section.querySelector('.cap-auto-label');
        if (label) [...label.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim()).forEach((node) => {
          node.textContent = reducedMotion.matches ? ' MANUAL SHOWCASE ' : ' AUTOMATIC SHOWCASE ';
        });
        syncAutoplay();
      };
      listen(reducedMotion, 'change', updateMotion);
      renderState();
      paintPosition(true);
      updateMotion();
    }));
  };

  window.rmlMountHome=init;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
