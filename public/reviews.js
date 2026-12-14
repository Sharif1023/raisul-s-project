/* Native, progressively enhanced client review carousel. */
(() => {
  'use strict';

  function init() {
    document.querySelectorAll('[data-reviews-carousel]').forEach((section) => {
      if (section.dataset.reviewsReady === 'true' || section.dataset.reviewsEditing === 'true') return;
      const viewport = section.querySelector('[data-reviews-viewport]');
      const cards = viewport ? [...viewport.querySelectorAll('[data-review-card]')] : [];
      const controls = section.querySelector('[data-reviews-controls]');
      const previous = section.querySelector('[data-reviews-prev]');
      const next = section.querySelector('[data-reviews-next]');
      const toggle = section.querySelector('[data-reviews-toggle]');
      const status = section.querySelector('[data-reviews-status]');
      if (!viewport || cards.length < 2 || !previous || !next || !toggle) return;
      section.dataset.reviewsReady = 'true';
      if (controls) controls.hidden = false;
      previous.disabled = next.disabled = toggle.disabled = false;
      viewport.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight Home End');

      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      const listeners = [];
      let index = 0;
      let timer = null;
      let settling = null;
      let paused = false;
      let hovered = false;
      let touching = false;
      let automaticScroll = false;
      let visible = !('IntersectionObserver' in window);
      let destroyed = false;
      let viewportWidth = viewport.clientWidth;

      function listen(target, type, callback, options) {
        target.addEventListener(type, callback, options);
        listeners.push(() => target.removeEventListener(type, callback, options));
      }
      function stop() {
        if (timer !== null) window.clearInterval(timer);
        timer = null;
      }
      function canPlay() {
        return !destroyed && section.isConnected && !paused && !motion.matches && !hovered && !touching &&
          visible && !document.hidden && !section.contains(document.activeElement) &&
          !section.querySelector('[data-review-video-open="true"]') &&
          ![...section.querySelectorAll('video')].some((video) => !video.paused && !video.ended);
      }
      function updateStatus(announce) {
        section.dataset.reviewsIndex = String(index);
        if (status) {
          status.setAttribute('aria-live', announce ? 'polite' : 'off');
          status.textContent = `${index + 1} / ${cards.length}`;
        }
      }
      function positions() {
        const start = cards[0].getBoundingClientRect().left;
        const maximum = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        return cards.map((card) => Math.max(0, Math.min(maximum, card.getBoundingClientRect().left - start)));
      }
      function nearest() {
        const offsets = positions();
        return offsets.reduce((closest, offset, candidate) =>
          Math.abs(offset - viewport.scrollLeft) < Math.abs(offsets[closest] - viewport.scrollLeft) ? candidate : closest, 0);
      }
      function move(target, announce, instant = false) {
        index = (target + cards.length) % cards.length;
        updateStatus(announce);
        viewport.scrollTo({ left: positions()[index], behavior: instant || motion.matches ? 'instant' : 'smooth' });
      }
      function schedule() {
        stop();
        if (!canPlay()) return;
        timer = window.setInterval(() => {
          if (!section.isConnected) { destroy(); return; }
          if (!canPlay()) return;
          automaticScroll = true;
          move(index + 1, false, index === cards.length - 1);
        }, 2000);
      }
      function manual(target) {
        automaticScroll = false;
        move(target, true);
        schedule();
      }
      function updateToggle() {
        toggle.hidden = motion.matches;
        toggle.textContent = paused ? 'Play' : 'Pause';
        toggle.setAttribute('aria-label', paused ? 'Play automatic reviews' : 'Pause automatic reviews');
        section.dataset.reviewsPaused = String(paused || motion.matches);
      }

      listen(previous, 'click', () => manual(index - 1));
      listen(next, 'click', () => manual(index + 1));
      listen(toggle, 'click', () => { paused = !paused; updateToggle(); schedule(); });
      listen(viewport, 'keydown', (event) => {
        if (event.target !== viewport) return;
        const destination = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: cards.length - 1 }[event.key];
        if (destination === undefined) return;
        event.preventDefault();
        manual(destination);
      });
      function finishScroll() {
        if (settling !== null) window.clearTimeout(settling);
        settling = null;
        const wasAutomatic = automaticScroll;
        automaticScroll = false;
        index = nearest();
        updateStatus(status?.getAttribute('aria-live') === 'polite');
        if (!wasAutomatic) schedule();
      }
      listen(viewport, 'scroll', () => {
        if (!automaticScroll) stop();
        if (settling !== null) window.clearTimeout(settling);
        settling = window.setTimeout(finishScroll, 180);
      }, { passive: true });
      listen(viewport, 'scrollend', () => {
        if (settling !== null) finishScroll();
      });
      listen(viewport, 'wheel', () => {
        automaticScroll = false;
        if (status) status.setAttribute('aria-live', 'polite');
      }, { passive: true });
      listen(section, 'pointerenter', (event) => {
        if (event.pointerType === 'touch') return;
        hovered = true; schedule();
      });
      listen(section, 'pointerleave', () => { hovered = false; schedule(); });
      listen(section, 'pointerdown', () => {
        touching = true;
        automaticScroll = false;
        if (status) status.setAttribute('aria-live', 'polite');
        schedule();
      });
      listen(window, 'pointerup', () => { if (touching) { touching = false; schedule(); } });
      listen(window, 'pointercancel', () => { if (touching) { touching = false; schedule(); } });
      listen(section, 'focusin', schedule);
      listen(section, 'focusout', () => queueMicrotask(schedule));
      for (const event of ['play','pause','ended']) listen(section,event,schedule,true);
      listen(document, 'visibilitychange', schedule);

      const changeMotion = () => { updateToggle(); schedule(); };
      if (motion.addEventListener) listen(motion, 'change', changeMotion);
      else if (motion.addListener) {
        motion.addListener(changeMotion);
        listeners.push(() => motion.removeListener(changeMotion));
      }
      index = nearest();
      const observer = 'IntersectionObserver' in window ? new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting; schedule();
      }, { threshold: 0.1 }) : null;
      observer?.observe(section);
      function alignAfterResize() {
        if (viewport.clientWidth === viewportWidth) return;
        viewportWidth = viewport.clientWidth;
        move(index, false, true);
        schedule();
      }
      const resize = 'ResizeObserver' in window ? new ResizeObserver(alignAfterResize) : null;
      if (resize) resize.observe(viewport);
      else listen(window, 'resize', alignAfterResize);

      function destroy() {
        if (destroyed) return;
        destroyed = true;
        stop();
        if (settling !== null) window.clearTimeout(settling);
        observer?.disconnect(); resize?.disconnect();
        listeners.forEach((remove) => remove());
        delete section.dataset.reviewsReady;
      }
      listen(window, 'pagehide', destroy);
      updateToggle(); updateStatus(false); schedule();
    });
  }

  window.rmlReviewsInit = init;
  window.addEventListener('pageshow', init);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
