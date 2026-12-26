(() => {
  'use strict';

  const root = document.getElementById('shc-loader-root');
  if (!root) return;

  const ring = root.querySelector('.shc-loader-ring');
  const progressCircle = root.querySelector('.shc-loader-progress');
  if (!ring || !progressCircle) {
    root.remove();
    return;
  }

  const MIN_DURATION_MS = 900;
  const MAX_DURATION_MS = 2600;
  const HOLD_PULSE_MS = 150;
  const FAILSAFE_CLEANUP_MS = 1000;

  const radius = Number(progressCircle.getAttribute('r')) || 46;
  const circumference = 2 * Math.PI * radius;
  progressCircle.style.strokeDasharray = circumference.toFixed(3);
  progressCircle.style.strokeDashoffset = circumference.toFixed(3);

  const BLOCKED_KEYS = new Set([
    'Space',
    ' ',
    'ArrowUp',
    'ArrowDown',
    'PageUp',
    'PageDown',
    'Home',
    'End',
  ]);

  let cleaned = false;
  let phase2Started = false;
  let inputGuardsActive = true;
  let rafId = 0;
  let hardCapTimer = 0;
  let pulseTimer = 0;
  let failsafeTimer = 0;
  let observer = null;

  const preventScrollEvent = (event) => {
    event.preventDefault();
  };

  const preventScrollKey = (event) => {
    if (BLOCKED_KEYS.has(event.code) || BLOCKED_KEYS.has(event.key)) {
      event.preventDefault();
    }
  };

  const anchorScrollTop = () => {
    if (window.scrollY !== 0 || window.scrollX !== 0) {
      window.scrollTo(0, 0);
    }
  };

  window.addEventListener('wheel', preventScrollEvent, { passive: false, capture: true });
  window.addEventListener('touchmove', preventScrollEvent, { passive: false, capture: true });
  window.addEventListener('keydown', preventScrollKey, { passive: false, capture: true });
  window.addEventListener('scroll', anchorScrollTop, { passive: true, capture: true });

  const removeInputGuards = () => {
    if (!inputGuardsActive) return;
    inputGuardsActive = false;
    window.removeEventListener('wheel', preventScrollEvent, { capture: true });
    window.removeEventListener('touchmove', preventScrollEvent, { capture: true });
    window.removeEventListener('keydown', preventScrollKey, { capture: true });
    window.removeEventListener('scroll', anchorScrollTop, { capture: true });
  };

  const onTransitionEnd = (event) => {
    if (event.target === root && event.propertyName === 'opacity') {
      cleanup();
    }
  };

  function cleanup() {
    if (cleaned) return;
    cleaned = true;

    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (hardCapTimer) {
      window.clearTimeout(hardCapTimer);
      hardCapTimer = 0;
    }
    if (pulseTimer) {
      window.clearTimeout(pulseTimer);
      pulseTimer = 0;
    }
    if (failsafeTimer) {
      window.clearTimeout(failsafeTimer);
      failsafeTimer = 0;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    removeInputGuards();
    root.removeEventListener('transitionend', onTransitionEnd);
    root.remove();

    try {
      window.lenis?.start?.();
    } catch {}
  }

  let fontsReady = false;
  let windowLoaded = document.readyState === 'complete';
  let heroReady = Boolean(document.querySelector('.hero-bg-canvas.is-ready'));

  if (document.fonts && typeof document.fonts.ready?.then === 'function') {
    document.fonts.ready
      .then(() => {
        fontsReady = true;
      })
      .catch(() => {
        fontsReady = true;
      });
  } else {
    fontsReady = true;
  }

  if (!windowLoaded) {
    window.addEventListener(
      'load',
      () => {
        windowLoaded = true;
      },
      { once: true }
    );
  }

  const checkHeroReady = () => {
    if (heroReady) return true;
    if (document.querySelector('.hero-bg-canvas.is-ready')) {
      heroReady = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      return true;
    }
    return false;
  };

  if (!checkHeroReady() && typeof MutationObserver === 'function') {
    observer = new MutationObserver(() => {
      checkHeroReady();
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class'],
    });
  }

  function startPhase2() {
    if (phase2Started || cleaned) return;
    phase2Started = true;

    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (hardCapTimer) {
      window.clearTimeout(hardCapTimer);
      hardCapTimer = 0;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }

    progressCircle.style.strokeDashoffset = '0';

    window.scrollTo(0, 0);
    try {
      window.lenis?.scrollTo?.(0, { immediate: true, force: true });
    } catch {}

    root.style.pointerEvents = 'none';
    removeInputGuards();

    root.addEventListener('transitionend', onTransitionEnd);
    failsafeTimer = window.setTimeout(cleanup, FAILSAFE_CLEANUP_MS);

    const prefersReduced = Boolean(
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    );

    if (prefersReduced) {
      root.classList.add('shc-loader-is-exiting');
      return;
    }

    ring.classList.add('shc-loader-is-pulsing');
    pulseTimer = window.setTimeout(() => {
      if (cleaned) return;
      ring.style.filter = 'none';
      void ring.offsetWidth;
      ring.classList.remove('shc-loader-is-pulsing');
      ring.classList.add('shc-loader-is-expanding');
      root.classList.add('shc-loader-is-exiting');
    }, HOLD_PULSE_MS);
  }

  const startTime = performance.now();
  let lastNow = startTime;
  let progress = 0;

  hardCapTimer = window.setTimeout(() => {
    if (phase2Started || cleaned) return;
    progress = 1;
    startPhase2();
  }, MAX_DURATION_MS);

  const tick = (now) => {
    if (phase2Started || cleaned) return;

    const elapsed = now - startTime;
    const dt = Math.min(64, Math.max(0, now - lastNow));
    lastNow = now;

    if (!heroReady) {
      checkHeroReady();
    }

    const allSignalsReady = fontsReady && windowLoaded && heroReady;
    const timedOut = elapsed >= MAX_DURATION_MS;
    const readyToComplete = (allSignalsReady && elapsed >= MIN_DURATION_MS) || timedOut;

    let targetProgress;
    if (readyToComplete) {
      targetProgress = 1;
    } else {
      const signalCount = (fontsReady ? 1 : 0) + (windowLoaded ? 1 : 0) + (heroReady ? 1 : 0);
      const timeFactor = Math.min(1, elapsed / MIN_DURATION_MS);
      targetProgress = Math.min(0.82, 0.16 + timeFactor * 0.42 + (signalCount / 3) * 0.24);
    }

    const rate = targetProgress === 1 ? 0.018 : 0.0085;
    const alpha = 1 - Math.exp(-dt * rate);
    progress += (targetProgress - progress) * alpha;

    if (targetProgress === 1 && progress >= 0.998) {
      progress = 1;
    }

    progressCircle.style.strokeDashoffset = (circumference * (1 - progress)).toFixed(3);

    if (progress >= 1) {
      startPhase2();
      return;
    }

    rafId = window.requestAnimationFrame(tick);
  };

  rafId = window.requestAnimationFrame(tick);
})();
